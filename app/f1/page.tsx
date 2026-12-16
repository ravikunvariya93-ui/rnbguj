import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import dbConnect from '@/lib/db';
import { escapeF1Regex, F1_FILTER_FIELDS } from '@/lib/f1Data';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import type { Column, ListPageSearchParams } from '@/lib/types';
import ListPageLayout from '@/components/ListPageLayout';
import QueryFilterBar from '@/components/QueryFilterBar';
import DataTable from '@/components/DataTable';
import Pagination from '@/components/Pagination';
import F1 from '@/models/F1';

export const dynamic = 'force-dynamic';

interface F1Row extends Record<string, unknown> {
    _id: string;
    sourceRow: number;
    searchText: string;
}

export default async function F1ListPage({ searchParams }: { searchParams: Promise<ListPageSearchParams> }) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'f1'))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">Your role does not have access to F1. Please re-login; if the problem persists, contact your administrator.</p>
            </div>
        );
    }

    await dbConnect();
    const params = await searchParams;
    const typedParams = params as Record<string, string | undefined>;
    const query: Record<string, unknown> = {};
    if (params.search) {
        query.searchText = { $regex: escapeF1Regex(params.search), $options: 'i' };
    }
    for (const field of F1_FILTER_FIELDS) {
        const value = typedParams[field.key];
        if (value) query[field.key] = value;
    }

    const options: string[][] = await Promise.all(
        F1_FILTER_FIELDS.map(async (field) => {
            const values = (await F1.distinct(field.key)) as string[];
            return values
                .filter((value): value is string => typeof value === 'string' && !!value.trim())
                .sort((a, b) => a.localeCompare(b));
        })
    );
    const filterFields = F1_FILTER_FIELDS.map((field, index) => ({
        kind: 'select' as const,
        name: field.key,
        label: field.label,
        options: options[index],
    }));
    const filterActive = filterFields.some((field) => !!typedParams[field.name]);

    const { page, limit, skip } = parsePagination(params);
    const sort = parseSort(params, { sourceRow: 1 });
    const [records, total] = await Promise.all([
        F1.find(query).sort(sort).skip(skip).limit(limit).lean(),
        F1.countDocuments(query),
    ]);

    const rows: F1Row[] = records.map((record) => ({
        ...record,
        _id: record._id.toString(),
        importedAt: record.importedAt ? new Date(record.importedAt).toISOString() : '',
        createdAt: new Date(record.createdAt).toISOString(),
        updatedAt: new Date(record.updatedAt).toISOString(),
    }));
    const totalPages = Math.ceil(total / limit);

    const columns: Column[] = [
        { key: 'srNo', label: 'Sr No', width: '5%', render: (_row, index) => skip + index + 1 },
        {
            key: 'roadName',
            label: 'NAME OF ROAD',
            sortable: true,
            minWidth: '240px',
            render: (row) => (
                <Link href={`/f1/${row._id}`} className="font-semibold text-emerald-700 hover:text-emerald-900">
                    {String(row.roadName || '—')}
                </Link>
            ),
        },
        { key: 'division', label: 'DIVISION', sortable: true, minWidth: '140px' },
        { key: 'districtName', label: 'DISTRICT NAME', sortable: true, minWidth: '110px' },
        { key: 'taluka', label: 'TALUKA', sortable: true, minWidth: '90px' },
        {
            key: 'savedVillages',
            label: 'ROUTE VILLAGES',
            minWidth: '220px',
            render: (row) => (
                <span className="block break-words">
                    {Array.isArray(row.savedVillages) && row.savedVillages.length > 0
                        ? row.savedVillages.join(' → ')
                        : '—'}
                </span>
            ),
        },
        { key: 'areaType', label: 'AREA', sortable: true, minWidth: '90px' },
        { key: 'planNo', label: '20 YEAR PLAN NO', sortable: true, minWidth: '100px' },
        { key: 'roadCategory', label: 'ROAD CATEGORY', sortable: true, minWidth: '100px' },
        { key: 'roadNumber', label: 'ROAD NO', sortable: true, minWidth: '90px' },
        { key: 'schemeType', label: 'SCHEME', sortable: true, minWidth: '110px' },
        { key: 'surfaceType', label: 'SURFACE', sortable: true, minWidth: '90px' },
        { key: 'carriageWayType', label: 'CARRIAGE WAY', sortable: true, minWidth: '100px' },
        { key: 'chainageFrom', label: 'CHAINAGE FROM', sortable: true, minWidth: '100px' },
        { key: 'chainageTo', label: 'CHAINAGE TO', sortable: true, minWidth: '100px' },
        { key: 'lengthKm', label: 'LENGTH (Km.)', sortable: true, align: 'right', minWidth: '90px' },
    ];

    return (
        <ListPageLayout
            title="F1"
            subtitle="Road length information from the F1 statement · As on 31/03/2025"
            addHref="/f1/new"
            addLabel="Add F1 Record"
            searchPlaceholder="Search F1 records by road, taluka, category..."
            filterActive={filterActive}
            clearFiltersHref="/f1"
        >
            <Suspense fallback={<div className="h-16 animate-pulse rounded-xl bg-slate-100" />}>
                <QueryFilterBar title="F1 Filters" fields={filterFields} />
            </Suspense>
            <DataTable columns={columns} data={rows} exportFilename="F1.xlsx" theme="emerald" emptyMessage="No F1 records found." />
            <Suspense fallback={<div className="h-14 animate-pulse rounded-xl bg-slate-100" />}>
                <Pagination currentPage={page} totalPages={totalPages} totalItems={total} />
            </Suspense>
        </ListPageLayout>
    );
}
