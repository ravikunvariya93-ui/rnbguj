import { Suspense } from 'react';
import dbConnect from '@/lib/db';
import TechnicalSanction from '@/models/TechnicalSanction';
import ApprovedWork from '@/models/ApprovedWork';
import Package from '@/models/Package';
import Link from 'next/link';
import Pagination from '@/components/Pagination';
import ListPageLayout from '@/components/ListPageLayout';
import DataTable from '@/components/DataTable';
import QueryFilterBar from '@/components/QueryFilterBar';
import { cleanOptions, csvValues, withCurrentValue } from '@/lib/filterParams';
import { getISTYear, istMidnightUTC } from '@/lib/dateUtils';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import type { ListPageSearchParams, Column } from '@/lib/types';

import { auth } from '@/auth';
import { getScopedSubDivision } from '@/lib/access';

export const dynamic = 'force-dynamic';

import type { QueryFilter } from 'mongoose';
import type { ITechnicalSanction } from '@/models/TechnicalSanction';

type TechnicalSanctionFilter = QueryFilter<ITechnicalSanction>;

interface Props {
    searchParams: Promise<ListPageSearchParams>;
}

export default async function TechnicalSanctionsListPage({ searchParams }: Props) {
    await dbConnect();
    const session = await auth();
    const auditorSubDivision = getScopedSubDivision(session?.user);
    const isAuditor = auditorSubDivision !== null;

    const params = await searchParams;
    const normalizeString = (str: string | null | undefined) => (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const hasPlainScope = !!auditorSubDivision && !/[.*+?^${}()|[\]\\]/.test(auditorSubDivision);
    const allApprovedWorks = await ApprovedWork.find({}).select('_id workName workType subDivision').lean();
    const scopedWorks = hasPlainScope
        ? allApprovedWorks.filter((work) => work.subDivision === auditorSubDivision)
        : allApprovedWorks;

    const [authorityOptions, tsDateDocs] = await Promise.all([
        TechnicalSanction.distinct('tsAuthority'),
        TechnicalSanction.find({}).select('tsDate').lean(),
    ]);
    const authorityValues = cleanOptions(authorityOptions);
    const yearValues = cleanOptions(tsDateDocs.map((ts) => String(getISTYear(ts.tsDate as Date))).filter((year) => /^\d{4}$/.test(year)));
    const subDivisionValues = cleanOptions(scopedWorks.map((work) => work.subDivision));
    const workTypeValues = cleanOptions(scopedWorks.map((work) => work.workType));

    const filterLabels: string[] = [];
    const andClauses: TechnicalSanctionFilter[] = [];
    const selectedWorkTypes = csvValues(params.workType);

    if (params.subDivision || selectedWorkTypes.length > 0) {
        const matchedNames = scopedWorks
            .filter((work) =>
                (!params.subDivision || work.subDivision === params.subDivision)
                && (selectedWorkTypes.length === 0 || selectedWorkTypes.includes(String(work.workType))))
            .map((work) => work.workName)
            .filter(Boolean);
        andClauses.push({ workName: { $in: matchedNames } });
        if (params.subDivision) filterLabels.push(`Sub Division: ${params.subDivision}`);
        if (selectedWorkTypes.length > 0) filterLabels.push(`Work Type: ${selectedWorkTypes.join(', ')}`);
    }
    if (params.tsAuthority) {
        andClauses.push({ tsAuthority: params.tsAuthority });
        filterLabels.push(`TS Authority: ${params.tsAuthority}`);
    }
    if (params.tsYear && /^\d{4}$/.test(params.tsYear)) {
        const year = Number(params.tsYear);
        andClauses.push({
            tsDate: {
                $gte: istMidnightUTC(year, 1, 1),
                $lt: istMidnightUTC(year + 1, 1, 1),
            },
        });
        filterLabels.push(`TS Year: ${params.tsYear}`);
    }

    let query: TechnicalSanctionFilter = {};

    if (isAuditor && auditorSubDivision) {
        const workNamesInSubDiv = allApprovedWorks
            .filter((work) => work.subDivision === auditorSubDivision)
            .map((work) => work.workName)
            .filter(Boolean);

        const packagesInSubDiv = await Package.find({
            $or: [
                { subDivision: auditorSubDivision },
                { 'works.workName': { $in: workNamesInSubDiv } }
            ]
        }).select('works').lean();

        const tsIdsFromPackages: string[] = [];
        packagesInSubDiv.forEach((pkg) => {
            (pkg.works || []).forEach((w) => {
                if (w.workId) tsIdsFromPackages.push(w.workId.toString());
            });
        });

        query.$or = [
            { workName: { $in: workNamesInSubDiv } },
            { _id: { $in: tsIdsFromPackages } }
        ];
    }

    if (params.search) {
        if (query.$or) {
            query = {
                $and: [
                    { $or: query.$or },
                    { workName: { $regex: params.search, $options: 'i' } }
                ]
            };
        } else {
            query.workName = { $regex: params.search, $options: 'i' };
        }
    }

    if (andClauses.length > 0) {
        query = { $and: [query, ...andClauses] };
    }

    const { page, limit, skip } = parsePagination(params);
    const sortObj = parseSort(params, { createdAt: -1 });

    const totalItems = await TechnicalSanction.countDocuments(query);
    const totalPages = Math.ceil(totalItems / limit);

    const sanctionsRaw = await TechnicalSanction.find(query)
        .sort(sortObj)
        .skip(skip)
        .limit(limit)
        .lean();

    const workNameToApprovedId = new Map<string, string>();
    const workNameToWorkType = new Map<string, string>();
    allApprovedWorks.forEach((w) => {
        const key = normalizeString(w.workName as string);
        if (key && !workNameToApprovedId.has(key)) {
            workNameToApprovedId.set(key, w._id.toString());
            workNameToWorkType.set(key, String(w.workType || ''));
        }
    });

    const allPackages = await Package.find({}).select('packageName works').lean();
    const tsIdToPkgInfo = new Map<string, { _id: string, packageName: string }>();
    allPackages.forEach(pkg => {
        if (pkg.works) {
            pkg.works.forEach((w) => {
                if (w.workId) {
                    tsIdToPkgInfo.set(w.workId.toString(), {
                        _id: pkg._id.toString(),
                        packageName: pkg.packageName
                    });
                }
            });
        }
    });
        
    const sanctions = sanctionsRaw.map((ts) => {
        const pkgInfo = tsIdToPkgInfo.get(String(ts._id));
        return {
            ...ts,
            _id: String(ts._id),
            approvedWorkId: workNameToApprovedId.get(normalizeString(ts.workName as string)) || null,
            workType: workNameToWorkType.get(normalizeString(ts.workName as string)) || '',
            packageId: pkgInfo?._id || null,
            packageName: pkgInfo?.packageName || null,
        };
    });

    const columns: Column[] = [
        { 
            key: 'srNo',
            label: 'Sr. No.',
            width: '5%',
            render: (row, index) => skip + index + 1
        },
        { 
            key: 'workName', 
            label: 'Name of Work', 
            sortable: true,
            width: '16%',
            render: (row) => (
                <Link
                    href={row.approvedWorkId
                        ? `/approved-works/${String(row.approvedWorkId)}`
                        : `/technical-sanctions/${String(row._id)}`}
                    className="whitespace-normal break-words font-semibold text-emerald-600 hover:underline"
                    title={row.workName}
                >
                    {row.workName}
                </Link>
            )
        },
        { 
            key: 'packageName', 
            label: 'Package Name', 
            sortable: true,
            width: '20%',
            render: (row) => row.packageId ? (
                <Link href={`/packages/${row.packageId}`} className="text-emerald-600 hover:underline font-semibold break-words">
                    {row.packageName}
                </Link>
            ) : (
                <span className="text-slate-400 italic">Unpackaged</span>
            )
        },
        {
            key: 'workType',
            label: 'Work Type',
            sortable: true,
            width: '8%',
            render: (row) => row.workType || '-'
        },
        { 
            key: 'tsAmount',
            label: 'TS Amount in Lacs', 
            sortable: true,
            width: '9%',
            align: 'center',
            render: (row) => (row.tsAmount || 0).toLocaleString('en-IN')
        },
        { 
            key: 'tsDate',
            label: 'T.S. Date',
            sortable: true,
            width: '9%',
            render: (row) => row.tsDate ? new Date(row.tsDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'
        },
        { 
            key: 'remarks', 
            label: 'Remarks', 
            sortable: true,
            width: '9%',
            render: (row) => (
                <div className="whitespace-normal break-words" title={row.remarks}>
                    {row.remarks || '-'}
                </div>
            )
        }
    ];

    const filterActive = !!params.search || !!params.subDivision || !!params.workType || !!params.tsAuthority || !!params.tsYear;
    const subtitle = filterLabels.length > 0 ? `Filtered by: ${filterLabels.join(' | ')}` : 'List of Technical Sanctions.';

    return (
        <ListPageLayout
            title="TS (Technical Sanction)"
            subtitle={subtitle}
            addHref="/technical-sanctions/new"
            addLabel="Add New T.S."
            searchPlaceholder="Search by name of work..."
            filterActive={filterActive}
            clearFiltersHref="/technical-sanctions"
        >
            <Suspense fallback={<div className="mb-6 h-24 animate-pulse rounded-2xl bg-slate-50" />}>
                <QueryFilterBar
                    title="Filter Technical Sanctions"
                    fields={[
                        { kind: 'select', name: 'subDivision', label: 'Sub Division', options: withCurrentValue(subDivisionValues, params.subDivision) },
                        { kind: 'multi', name: 'workType', label: 'Work Type', options: workTypeValues },
                        { kind: 'select', name: 'tsAuthority', label: 'TS Authority', options: withCurrentValue(authorityValues, params.tsAuthority) },
                        { kind: 'select', name: 'tsYear', label: 'TS Year', options: withCurrentValue(yearValues, params.tsYear) },
                    ]}
                />
            </Suspense>
            <DataTable
                columns={columns} 
                data={sanctions}
                emptyMessage="No technical sanctions found matching the search."
                fixedLayout
            />
            <Suspense fallback={<div className="h-10 w-full bg-gray-50 animate-pulse mt-4 rounded-md" />}>
                <Pagination currentPage={page} totalPages={totalPages} totalItems={totalItems} />
            </Suspense>
        </ListPageLayout>
    );
}
