import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import dbConnect from '@/lib/db';
import RuralRoad from '@/models/RuralRoad';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import { canWriteRoadRegistry } from '@/lib/roadRegistryAccess';
import { getRoadFilterOptions } from '@/lib/referenceData';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import { withCurrentValue } from '@/lib/filterParams';
import ListPageLayout from '@/components/ListPageLayout';
import QueryFilterBar from '@/components/QueryFilterBar';
import DataTable from '@/components/DataTable';
import Pagination from '@/components/Pagination';
import RoadRegistryMapToggle from '@/components/RoadRegistryMapToggle';
import type { ListPageSearchParams, Column } from '@/lib/types';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<ListPageSearchParams>;
}

export default async function RoadRegistryListPage({ searchParams }: Props) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'road-registry'))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">Your role does not have access to Road Registry. Please re-login; if the problem persists, contact your administrator.</p>
            </div>
        );
    }

    const canWrite = await canWriteRoadRegistry(session);
    await dbConnect();
    const params = await searchParams;
    const typedParams = params as Record<string, string | undefined>;
    const options = await getRoadFilterOptions();

    const query: Record<string, unknown> = {};
    const filterLabels: string[] = [];

    if (params.search) {
        query.$or = [
            { name: { $regex: params.search, $options: 'i' } },
            { fromVillage: { $regex: params.search, $options: 'i' } },
            { toVillage: { $regex: params.search, $options: 'i' } },
        ];
        filterLabels.push(`Search: ${params.search}`);
    }

    const filterFields: Record<string, { label: string; val: string | undefined }> = {
        taluka: { label: 'Taluka', val: typedParams.taluka },
        subDivision: { label: 'Sub Division', val: typedParams.subDivision },
        roadCategory: { label: 'Category', val: typedParams.roadCategory },
        surfaceType: { label: 'Surface', val: typedParams.surfaceType },
        fromVillage: { label: 'From Village', val: typedParams.fromVillage },
        toVillage: { label: 'To Village', val: typedParams.toVillage },
        hasSurvey: { label: 'Survey', val: typedParams.hasSurvey },
    };

    const andConditions: Record<string, unknown>[] = [];
    Object.entries(filterFields).forEach(([field, config]) => {
        if (!config.val || config.val === 'all') return;
        if (config.val === 'Unspecified') {
            andConditions.push({
                $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: '' }],
            });
            filterLabels.push(`${config.label}: Unspecified`);
        } else if (field === 'hasSurvey') {
            query.hasSurvey = config.val === 'true';
            filterLabels.push(`Survey: ${config.val === 'true' ? 'Surveyed' : 'Pending'}`);
        } else {
            query[field] = config.val;
            filterLabels.push(`${config.label}: ${config.val}`);
        }
    });
    if (andConditions.length > 0) query.$and = andConditions;

    const { page, limit, skip } = parsePagination(params);
    const sortObj = parseSort(params, { createdAt: -1 });

    const [totalItems, roads] = await Promise.all([
        RuralRoad.countDocuments(query),
        RuralRoad.find(query).select('-survey.path').sort(sortObj).skip(skip).limit(limit).lean(),
    ]);

    const totalPages = Math.ceil(totalItems / limit);
    const serializedRoads = roads.map((r) => ({ ...r, _id: r._id.toString(), approvedWork: r.approvedWork?.toString() || null }));

    const columns: Column[] = [
        { key: 'srNo', label: 'Sr. No.', width: '5%', render: (_row, index) => skip + index + 1 },
        {
            key: 'name',
            label: 'Road Name',
            sortable: true,
            width: '22%',
            render: (row) => (
                <Link href={`/road-registry/${String(row._id)}`} className="whitespace-normal break-words font-semibold text-emerald-600 hover:underline" title={row.name}>
                    {row.name}
                </Link>
            ),
        },
        {
            key: 'villages',
            label: 'From – To Village',
            width: '16%',
            render: (row) => `${row.fromVillage || '-'} to ${row.toVillage || '-'}`,
        },
        { key: 'taluka', label: 'Taluka', width: '10%', render: (row) => row.taluka || '-' },
        { key: 'roadCategory', label: 'Category', width: '9%', align: 'center', render: (row) => row.roadCategory || '-' },
        { key: 'lengthKm', label: 'Length (km)', sortable: true, width: '9%', align: 'center', render: (row) => (typeof row.lengthKm === 'number' ? row.lengthKm.toFixed(3) : '-') },
        { key: 'surfaceType', label: 'Surface', width: '10%', render: (row) => row.surfaceType || '-' },
        {
            key: 'hasSurvey',
            label: 'Survey',
            width: '10%',
            align: 'center',
            render: (row) => row.hasSurvey
                ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Surveyed</span>
                : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">Pending</span>,
        },
        { key: 'featureCount', label: 'Features', sortable: true, width: '9%', align: 'center', render: (row) => row.featureCount || 0 },
    ];

    const filterActive = !!(params.search || Object.values(filterFields).some((f) => f.val));
    const subtitle = filterLabels.length > 0
        ? `Filtered by: ${filterLabels.join(' | ')}`
        : 'Master register of rural roads in the division with GPS condition surveys.';

    return (
        <ListPageLayout
            title="Road Registry"
            subtitle={subtitle}
            addHref="/road-registry/new"
            addLabel="Add New Road"
            extraActions={canWrite ? (
                <Link href="/road-registry/mobile-survey" className="inline-flex min-h-11 items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-700 hover:bg-emerald-100">
                    Mobile survey
                </Link>
            ) : undefined}
            searchPlaceholder="Search road or village..."
            filterActive={filterActive}
            clearFiltersHref="/road-registry"
        >
            <RoadRegistryMapToggle />
            <Suspense fallback={<div className="mb-6 h-24 animate-pulse rounded-2xl bg-slate-50" />}>
                <QueryFilterBar
                    title="Filter Roads"
                    fields={[
                        { kind: 'select', name: 'taluka', label: 'Taluka', options: withCurrentValue(options.talukas, typedParams.taluka), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'subDivision', label: 'Sub Division', options: withCurrentValue(options.subDivisions, typedParams.subDivision), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'roadCategory', label: 'Category', options: withCurrentValue(options.roadCategories, typedParams.roadCategory), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'surfaceType', label: 'Surface', options: withCurrentValue(options.surfaceTypes, typedParams.surfaceType), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'fromVillage', label: 'From Village', options: withCurrentValue(options.fromVillages, typedParams.fromVillage), sentinel: ['Unspecified'] },
                        { kind: 'select', name: 'toVillage', label: 'To Village', options: withCurrentValue(options.toVillages, typedParams.toVillage), sentinel: ['Unspecified'] },
                        {
                            kind: 'select',
                            name: 'hasSurvey',
                            label: 'Survey Status',
                            options: withCurrentValue(['true', 'false'], typedParams.hasSurvey),
                            labels: { true: 'Surveyed', false: 'Pending' },
                        },
                    ]}
                />
            </Suspense>
            <div className="road-registry-table">
                <DataTable
                    columns={columns}
                    data={serializedRoads}
                    emptyMessage="No roads found matching the criteria."
                    fixedLayout
                />
                <Suspense fallback={<div className="h-10 w-full bg-gray-50 animate-pulse mt-4 rounded-md" />}>
                    <Pagination currentPage={page} totalPages={totalPages} totalItems={totalItems} />
                </Suspense>
            </div>
        </ListPageLayout>
    );
}
