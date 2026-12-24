import { Suspense } from 'react';
import dbConnect from '@/lib/db';
import ApprovedWork from '@/models/ApprovedWork';
import TechnicalSanction from '@/models/TechnicalSanction';
import Package from '@/models/Package';
import DTP from '@/models/DTP';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import Link from 'next/link';
import Pagination from '@/components/Pagination';
import ListPageLayout from '@/components/ListPageLayout';
import DataTable from '@/components/DataTable';
import QueryFilterBar from '@/components/QueryFilterBar';
import { withCurrentValue } from '@/lib/filterParams';
import { getApprovedWorkFilterOptions } from '@/lib/referenceData';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import type { ListPageSearchParams, Column } from '@/lib/types';

import { auth } from '@/auth';
import { getScopedSubDivision } from '@/lib/access';

export const dynamic = 'force-dynamic';

type LeanId = { toString(): string };
interface WorkDoc {
    _id: LeanId;
    workName?: string;
    [key: string]: unknown;
}
interface PkgWorkEntry {
    workName?: string;
    [key: string]: unknown;
}
interface PkgLean {
    _id: LeanId;
    packageName?: string;
    works?: PkgWorkEntry[];
    [key: string]: unknown;
}
interface TenderLean {
    _id: LeanId;
    packageId?: LeanId | string | null;
    proposalDate?: unknown;
    tenderApprovalDate?: unknown;
    estimatedAmount?: number;
    contractPrice?: number;
    [key: string]: unknown;
}
interface ApprovalLean {
    _id?: LeanId;
    tenderId?: LeanId | null;
    proposalDate?: unknown;
    tenderApprovalDate?: unknown;
    notRequired?: boolean;
    [key: string]: unknown;
}
interface LoaLean {
    _id: LeanId;
    tenderId?: LeanId | string | null;
    [key: string]: unknown;
}
interface WorkOrderLean {
    _id?: LeanId;
    loaId?: LeanId | string | null;
    [key: string]: unknown;
}
interface SerializedWorkRow {
    _id: string;
    workName?: string;
    [key: string]: unknown;
}
type MongoFilter = Record<string, unknown>;

interface Props {
    searchParams: Promise<ListPageSearchParams>;
}

const WORKFLOW_FILTERS = [
    { value: 'pending', label: 'Awaiting Technical Sanction' },
    { value: 'preparedTS', label: 'Technical Sanction Prepared' },
    { value: 'pendingPackage', label: 'Pending Package' },
    { value: 'pendingDTP', label: 'Awaiting DTP Approval' },
    { value: 'preparedDTP', label: 'DTP Approved' },
    { value: 'pendingTender', label: 'Pending Tender' },
    { value: 'pendingProposal', label: 'Pending Proposal' },
    { value: 'pendingApproval', label: 'Pending Approval' },
    { value: 'pendingLOA', label: 'Pending LOA' },
    { value: 'pendingWorkOrder', label: 'Pending Work Order' },
    { value: 'workOrderGiven', label: 'Work Order Given' },
];

const STATUS_TABS = [
    { value: undefined, label: 'All Works' },
    { value: 'pendingProposal', label: 'Pending Proposal' },
    { value: 'pendingApproval', label: 'Pending Approval' },
    { value: 'pendingLOA', label: 'Pending LOA' },
    { value: 'pendingWorkOrder', label: 'Pending Work Order' },
    { value: 'workOrderGiven', label: 'Work Order Given' },
];

export default async function ApprovedWorksListPage({ searchParams }: Props) {
    await dbConnect();
    const session = await auth();
    const auditorSubDivision = getScopedSubDivision(session?.user);
    const isAuditor = auditorSubDivision !== null;

    const params = await searchParams;
    const normalizeString = (str: string | null | undefined) => (str || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const { subDivisions, consultants, approvalYears, roadCategories, workTypes, schemes, natures } =
        await getApprovedWorkFilterOptions();

    const query: MongoFilter = {};
    const filterLabels: string[] = [];

    // These three are independent reference sets — fetch them together.
    const [allTS, allApprovedGlobal, allPackages] = await Promise.all([
        TechnicalSanction.find({}).select('workName').lean(),
        // Align in-memory matching with Dashboard global calculations
        ApprovedWork.find({}).select('_id workName').lean(),
        Package.find({}).select('packageName works').lean(),
    ]);
    const tsCountMap: Record<string, number> = {};
    allTS.forEach(ts => {
        const name = normalizeString(ts.workName as string);
        tsCountMap[name] = (tsCountMap[name] || 0) + 1;
    });


    const globalPendingTSIds = new Set<string>();
    const tempTSCountMap = { ...tsCountMap };
    allApprovedGlobal.forEach(w => {
        const safeName = normalizeString(w.workName as string);
        if (tempTSCountMap[safeName] > 0) {
            tempTSCountMap[safeName]--;
        } else {
            globalPendingTSIds.add(w._id.toString());
        }
    });
    
    if (params.filter === 'pending') {
        filterLabels.push("Awaiting Technical Sanction (Pending TS)");
    } else if (params.filter === 'preparedTS') {
        filterLabels.push("Technical Sanction Prepared");
    } else if (params.filter === 'pendingPackage') {
        filterLabels.push("Pending Package");
    }

    if (['pendingDTP', 'preparedDTP', 'pendingTender', 'pendingProposal', 'pendingApproval', 'pendingLOA', 'pendingWorkOrder', 'workOrderGiven'].includes(params.filter || '')) {
        const filterNames: Record<string, string> = {
            pendingDTP: "Awaiting DTP Approval",
            preparedDTP: "DTP Approved",
            pendingTender: "Pending Tender",
            pendingProposal: "Pending Proposal",
            pendingApproval: "Pending Approval",
            pendingLOA: "Pending LOA",
            pendingWorkOrder: "Pending Work Order",
            workOrderGiven: "Work Order Given"
        };
        if (params.filter) {
            filterLabels.push(filterNames[params.filter] || params.filter);
        }
    }

    // Standard Filters
    if (params.search) {
        query.workName = { $regex: params.search, $options: 'i' };
    }

    // Explicit cast for TS to avoid union type issues
    const typedParams = params as Record<string, string | undefined>;

    const filterFields: Record<string, { label: string, val: string | undefined }> = {
        subDivision: { label: 'Sub Division', val: typedParams.subDivision },
        estimateConsultant: { label: 'Consultant', val: typedParams.estimateConsultant },
        approvalYear: { label: 'Year', val: typedParams.approvalYear },
        roadCategory: { label: 'Road Category', val: typedParams.roadCategory },
        workType: { label: 'Work Type', val: typedParams.workType },
        schemeName: { label: 'Scheme', val: typedParams.schemeName },
        natureOfWork: { label: 'Nature', val: typedParams.natureOfWork },
        jobNumberApprovalDate: { label: 'Date', val: typedParams.jobNumberApprovalDate }
    };

    const emptyQuery = (field: string) => ({
        $or: [
            { [field]: { $exists: false } },
            { [field]: null },
            { [field]: '' }
        ]
    });

    const andConditions: MongoFilter[] = [];

    Object.entries(filterFields).forEach(([field, config]) => {
        if (config.val) {
            if (config.val === 'Unspecified' || config.val === 'Unclassified') {
                andConditions.push(emptyQuery(field));
                filterLabels.push(`${config.label}: Unspecified`);
            } else if (field === 'jobNumberApprovalDate') {
                const [day, month, year] = config.val.split('/').map(Number);
                const startDate = new Date(year, month - 1, day);
                const endDate = new Date(year, month - 1, day, 23, 59, 59, 999);
                query[field] = { $gte: startDate, $lte: endDate };
                filterLabels.push(`${config.label}: ${config.val}`);
            } else if (field === 'workType') {
                if (config.val !== 'all') {
                    const types = config.val.split(',').filter(Boolean);
                    if (types.length > 1) {
                        query[field] = { $in: types };
                    } else if (types.length === 1) {
                        query[field] = types[0];
                    }
                    filterLabels.push(`${config.label}: ${config.val}`);
                }
            } else {
                query[field] = config.val;
                filterLabels.push(`${config.label}: ${config.val}`);
            }
        }
    });

    if (isAuditor && auditorSubDivision) {
        andConditions.push({ subDivision: auditorSubDivision });
        if (!typedParams.subDivision) {
            filterLabels.push(`Sub Division: ${auditorSubDivision}`);
        }
    }

    if (andConditions.length > 0) {
        query.$and = andConditions;
    }

    const filterLabel = filterLabels.length > 0 
        ? `Filtered by: ${filterLabels.join(' | ')}`
        : "A list of all approved works including budget details, approval dates, amounts, and classifications.";

    const { page, limit, skip } = parsePagination(params);
    const sortObj = parseSort(params, { createdAt: -1 });

    const workNameToPkgInfo = new Map<string, { _id: string, packageName: string }>();
    allPackages.forEach(pkg => {
        if (pkg.works) {
            pkg.works.forEach((w) => {
                if (w.workName) {
                    workNameToPkgInfo.set(normalizeString(w.workName), {
                        _id: pkg._id.toString(),
                        packageName: pkg.packageName
                    });
                }
            });
        }
    });

    let finalWorks: WorkDoc[] = [];
    let totalItems = 0;

    if (params.filter && params.filter !== 'none') {
        const [
            allDTPs,
            allTenders,
            allApprovals,
            allLOAs,
            allWorkOrders,
            allPotentialWorksRaw,
        ] = await Promise.all([
            DTP.find({}).select('tsId dtpApprovalDate tenderAmount').lean(),
            Tender.find({}).sort({ trialNo: 1 }).select('packageId proposalDate tenderApprovalDate').lean(),
            Approval.find({}).select('tenderId proposalDate tenderApprovalDate notRequired').lean(),
            LOA.find({}).select('tenderId').lean(),
            WorkOrder.find({}).select('loaId').lean(),
            ApprovedWork.find(query as unknown as Parameters<typeof ApprovedWork.find>[0]).sort(sortObj).lean(),
        ]);
        const allPotentialWorks = allPotentialWorksRaw as unknown as WorkDoc[];

        const dtpPkgIds = new Set(allDTPs.map(d => d.tsId?.toString()));
        const approvedDtpPkgIds = new Set(allDTPs.filter(d => Boolean(d.dtpApprovalDate || (d.tenderAmount !== undefined && d.tenderAmount !== null))).map(d => d.tsId?.toString()));
        const tenderPkgIds = new Set(allTenders.map(t => t.packageId?.toString()));
        const approvalByTenderId = new Map<string, (typeof allApprovals)[number]>();
        allApprovals.forEach(a => {
            if (a.tenderId) {
                const tIdStr = a.tenderId.toString();
                const existing = approvalByTenderId.get(tIdStr);
                if (!existing || (!existing.tenderApprovalDate && a.tenderApprovalDate)) {
                    approvalByTenderId.set(tIdStr, a);
                }
            }
        });
        const loaTenderIds = new Set(allLOAs.map(l => l.tenderId?.toString()));
        const woLoaIds = new Set(allWorkOrders.map(wo => wo.loaId?.toString()));

        const workNameToPkgId = new Map<string, string>();
        allPackages.forEach(pkg => {
            if (pkg.works) {
                pkg.works.forEach((w) => {
                    if (w.workName) workNameToPkgId.set(normalizeString(w.workName), pkg._id.toString());
                });
            }
        });

        const tenderByPkgId = new Map(allTenders.map(t => [t.packageId?.toString(), t]));
        const loaByTenderId = new Map(allLOAs.map(l => [l.tenderId?.toString(), l]));

        const filtered = allPotentialWorks.filter(w => {
            const safeName = normalizeString(w.workName as string);
            const pkgId = workNameToPkgId.get(safeName);
            
            if (params.filter === 'pending') {
                return globalPendingTSIds.has(w._id.toString());
            }
            if (params.filter === 'preparedTS') {
                return !globalPendingTSIds.has(w._id.toString());
            }

            if (params.filter === 'pendingPackage') {
                const isPendingTS = globalPendingTSIds.has(w._id.toString());
                return !isPendingTS && !pkgId;
            }

            // DTP logic: DTP is pending if TS is prepared but DTP is not approved
            if (params.filter === 'pendingDTP') {
                const isPendingTS = globalPendingTSIds.has(w._id.toString());
                if (isPendingTS) return false;
                return !pkgId || !approvedDtpPkgIds.has(pkgId);
            }
            if (params.filter === 'preparedDTP') {
                const isPendingTS = globalPendingTSIds.has(w._id.toString());
                if (isPendingTS) return false;
                return pkgId && approvedDtpPkgIds.has(pkgId);
            }

            if (!pkgId) return false;
            
            const hasDTP = dtpPkgIds.has(pkgId);
            if (!hasDTP) return false;
            if (params.filter === 'pendingTender') return !tenderPkgIds.has(pkgId);

            const hasTender = tenderPkgIds.has(pkgId);
            if (!hasTender) return false;
            
            const tender = tenderByPkgId.get(pkgId);
            if (!tender) return false;
            const tId = tender._id.toString();
            const approval = approvalByTenderId.get(tId);
            const isApprovalNotRequired = approval?.notRequired === true || (
                (tender.estimatedAmount !== undefined && tender.estimatedAmount !== null)
                    ? Number(tender.estimatedAmount) < 5000000
                    : (tender.contractPrice !== undefined && Number(tender.contractPrice) < 5000000)
            );
            const hasProposalDate = isApprovalNotRequired || Boolean(tender.proposalDate) || Boolean(approval?.proposalDate);
            const hasApproval = isApprovalNotRequired || Boolean(tender.tenderApprovalDate) || Boolean(approval?.tenderApprovalDate);

            if (hasApproval) {
                if (params.filter === 'pendingProposal') return false;
                if (params.filter === 'pendingApproval') return false;

                const hasLOA = loaTenderIds.has(tId);
                if (params.filter === 'pendingLOA') return !hasLOA;
                if (!hasLOA) return false;

                if (params.filter === 'pendingWorkOrder') {
                    const loa = loaByTenderId.get(tId);
                    return loa ? !woLoaIds.has(loa._id.toString()) : false;
                }
                if (params.filter === 'workOrderGiven') {
                    const loa = loaByTenderId.get(tId);
                    return loa ? woLoaIds.has(loa._id.toString()) : false;
                }
            } else {
                if (params.filter === 'pendingProposal') return !hasProposalDate;
                if (!hasProposalDate) return false;

                if (params.filter === 'pendingApproval') return !hasApproval;
                return false;
            }

            return true;
        });

        totalItems = filtered.length;
        finalWorks = filtered.slice(skip, skip + limit);
    } else {
        totalItems = await ApprovedWork.countDocuments(query as unknown as Parameters<typeof ApprovedWork.countDocuments>[0]);
        finalWorks = await ApprovedWork.find(query as unknown as Parameters<typeof ApprovedWork.find>[0])
            .sort(sortObj)
            .skip(skip)
            .limit(limit)
            .lean() as unknown as WorkDoc[];
    }

    const totalPages = Math.ceil(totalItems / limit);

    const serializedWorks = finalWorks.map((w) => {
        const pkgInfo = workNameToPkgInfo.get(normalizeString(w.workName));
        return {
            ...w,
            _id: w._id.toString(),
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
                    href={`/approved-works/${String(row._id)}`}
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
            key: 'jobNumberAmount',
            label: 'Job Number Amount (in Lakh)',
            sortable: true,
            width: '9%',
            align: 'center',
            render: (row) => row.jobNumberAmount || '-'
        },
        {
            key: 'jobNumberApprovalDate',
            label: 'Approval Date',
            sortable: true,
            width: '9%',
            render: (row) => row.jobNumberApprovalDate ? new Date(row.jobNumberApprovalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'
        },
        {
            key: 'workType',
            label: 'Work Type',
            sortable: true,
            width: '8%',
            render: (row) => row.workType || '-'
        },
        {
            key: 'estimateConsultant',
            label: 'Estimate Consultant',
            sortable: true,
            width: '10%',
            render: (row) => row.estimateConsultant || '-'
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

    const statusTabHref = (filterValue?: string) => {
        const sp = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (key !== 'filter' && key !== 'page' && typeof value === 'string' && value) {
                sp.set(key, value);
            }
        });
        if (filterValue) sp.set('filter', filterValue);
        const qs = sp.toString();
        return qs ? `/approved-works?${qs}` : '/approved-works';
    };

    return (
        <ListPageLayout
            title="Approved Works"
            subtitle={filterLabel}
            addHref="/approved-works/new"
            addLabel="Add New Work"
            searchPlaceholder="Search by name of work..."
            filterActive={!!params.filter || !!params.search || Object.values(filterFields).some(f => f.val)}
            clearFiltersHref="/approved-works"
        >
            <Suspense fallback={<div className="mb-6 h-24 animate-pulse rounded-2xl bg-slate-50" />}>
                <QueryFilterBar
                    title="Filter Approved Works"
                    fields={[
                        {
                            kind: 'select',
                            name: 'filter',
                            label: 'Workflow stage',
                            options: withCurrentValue(WORKFLOW_FILTERS.map((item) => item.value), params.filter),
                            labels: Object.fromEntries(WORKFLOW_FILTERS.map((item) => [item.value, item.label])),
                        },
                        { kind: 'select', name: 'subDivision', label: 'Sub Division', options: withCurrentValue(subDivisions, typedParams.subDivision), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'estimateConsultant', label: 'Consultant', options: withCurrentValue(consultants, typedParams.estimateConsultant), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'approvalYear', label: 'Approval Year', options: withCurrentValue(approvalYears, typedParams.approvalYear), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'roadCategory', label: 'Road Category', options: withCurrentValue(roadCategories, typedParams.roadCategory), sentinel: ['Unspecified'] },
                        { kind: 'multi', name: 'workType', label: 'Work Type', options: workTypes, sentinel: 'Unspecified' },
                        { kind: 'select', name: 'schemeName', label: 'Scheme', options: withCurrentValue(schemes, typedParams.schemeName), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'natureOfWork', label: 'Nature of Work', options: withCurrentValue(natures, typedParams.natureOfWork), sentinel: ['Unclassified'] },
                        { kind: 'date', name: 'jobNumberApprovalDate', label: 'Approval Date', urlFormat: 'DD/MM/YYYY' },
                    ]}
                />
            </Suspense>
            <div className="mb-4 flex flex-wrap items-center gap-2">
                {STATUS_TABS.map((tab) => {
                    const active = tab.value === (params.filter || undefined);
                    return (
                        <Link
                            key={tab.label}
                            href={statusTabHref(tab.value)}
                            className={`rounded-full border px-4 py-2 text-xs font-bold transition-all ${
                                active
                                    ? 'border-sky-300 bg-sky-100 text-sky-800'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            {tab.label}
                        </Link>
                    );
                })}
            </div>
            <div className="approved-works-table">
                <DataTable
                    columns={columns}
                    data={serializedWorks}
                    emptyMessage="No works found matching the criteria."
                    fixedLayout
                />
                <Suspense fallback={<div className="h-10 w-full bg-gray-50 animate-pulse mt-4 rounded-md" />}>
                    <Pagination currentPage={page} totalPages={totalPages} totalItems={totalItems} />
                </Suspense>
            </div>
        </ListPageLayout>
    );
}
