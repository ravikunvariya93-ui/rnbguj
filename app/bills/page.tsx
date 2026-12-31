import { Suspense } from 'react';
import dbConnect from '@/lib/db';
import Bill from '@/models/Bill';
import WorkOrder from '@/models/WorkOrder';
import LOA from '@/models/LOA';
import Tender from '@/models/Tender';
import Package from '@/models/Package';
import Link from 'next/link';
import { Eye, Edit2, ClipboardCheck } from 'lucide-react';
import Pagination from '@/components/Pagination';
import ListPageLayout from '@/components/ListPageLayout';
import DataTable from '@/components/DataTable';
import QueryFilterBar from '@/components/QueryFilterBar';
import { withCurrentValue } from '@/lib/filterParams';
import { getPackageFilterOptions } from '@/lib/referenceData';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import type { ListPageSearchParams, Column } from '@/lib/types';

// Ensure models are registered for populate
void WorkOrder;
void LOA;
void Tender;
void Package;

import { auth } from '@/auth';
import { getScopedSubDivision } from '@/lib/access';
import { canAccessModuleServer } from '@/lib/accessServer';
import BillDeleteButton from '@/components/BillDeleteButton';

export const dynamic = 'force-dynamic';

type LeanId = { toString(): string };
interface PopulatedTender {
    packageId?: unknown;
    packageName?: string;
    contractorName?: string;
}
interface PopulatedLoa {
    tenderId?: PopulatedTender | null;
}
interface PopulatedWorkOrder {
    loaId?: PopulatedLoa | null;
}
interface BillRow {
    _id: LeanId | string;
    workOrderId?: unknown;
    runningBillNumber?: number;
    billType?: string;
    netPaidAmount?: { toLocaleString(locales: string): string } | number | null;
    billDate?: string | Date | null;
    [key: string]: unknown;
}
const getTender = (workOrderId: unknown): PopulatedTender | undefined => {
    if (!workOrderId || typeof workOrderId !== 'object') return undefined;
    const loa = (workOrderId as PopulatedWorkOrder).loaId;
    if (!loa || typeof loa !== 'object') return undefined;
    const tender = (loa as PopulatedLoa).tenderId;
    if (!tender || typeof tender !== 'object') return undefined;
    return tender as PopulatedTender;
};

/** e.g. "2nd and Running Bill" — used by the table column and the delete dialog. */
const getBillLabel = (row: Record<string, unknown>): string => {
    const billNumber = typeof row.runningBillNumber === 'number' ? row.runningBillNumber : undefined;
    const billType = typeof row.billType === 'string' ? row.billType : '';
    const nth = billNumber === 1 ? 'st' : billNumber === 2 ? 'nd' : billNumber === 3 ? 'rd' : 'th';
    return `${billNumber}${nth} and ${billType} Bill`;
};

interface Props {
    searchParams: Promise<ListPageSearchParams>;
}

export default async function BillsPage({ searchParams }: Props) {
    await dbConnect();
    const session = await auth();
    const auditorSubDivision = getScopedSubDivision(session?.user);
    const isAuditor = auditorSubDivision !== null;
    const canDeleteBills = await canAccessModuleServer(session, 'bills');

    const params = await searchParams;

    // Build base query — auditors are limited to their subDivision
    const query: Record<string, unknown> = {};
    let scopedWorkOrderIds: string[] | null = null;
    const restrictWorkOrders = (ids: unknown[]) => {
        const next = ids.map((id) => String(id));
        scopedWorkOrderIds = scopedWorkOrderIds === null ? next : scopedWorkOrderIds.filter((id) => next.includes(id));
    };
    const workOrdersForTenders = async (tenderIds: unknown[]) => {
        if (tenderIds.length === 0) return [];
        const loaIds = await LOA.find({ tenderId: { $in: tenderIds } }).distinct('_id');
        return WorkOrder.find({ loaId: { $in: loaIds } }).distinct('_id');
    };

    // If auditor, find WorkOrder IDs that belong to their subDivision (via Package.subDivision)
    if (isAuditor && auditorSubDivision) {
        const packageIds = await Package.find({ subDivision: auditorSubDivision }).distinct('_id');
        const tenderIds = await Tender.find({ packageId: { $in: packageIds } } as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        restrictWorkOrders(await workOrdersForTenders(tenderIds));
    }

    if (params.search) {
        const packageSearchFilter: Record<string, unknown> = {
            packageName: { $regex: params.search, $options: 'i' }
        };
        if (isAuditor && auditorSubDivision) {
            packageSearchFilter.subDivision = auditorSubDivision;
        }
        const matchingPackageIds = await Package.find(packageSearchFilter as unknown as Parameters<typeof Package.find>[0]).distinct('_id');

        const tenderSearchFilter: Record<string, unknown> = {
            $or: [
                { packageId: { $in: matchingPackageIds } },
                { contractorName: { $regex: params.search, $options: 'i' } }
            ]
        };
        const matchingTenders = await Tender.find(tenderSearchFilter as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        restrictWorkOrders(await workOrdersForTenders(matchingTenders));
    }

    if (params.contractorName) {
        const matchingTenders = await Tender.find({ contractorName: params.contractorName } as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        restrictWorkOrders(await workOrdersForTenders(matchingTenders));
    }

    if (params.subDivision) {
        const packageIds = await Package.find({ subDivision: params.subDivision }).distinct('_id');
        const tenderIds = await Tender.find({ packageId: { $in: packageIds } } as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        restrictWorkOrders(await workOrdersForTenders(tenderIds));
    }

    if (params.billType === 'Running' || params.billType === 'Final') {
        query.billType = params.billType;
    }

    const billDateRange: Record<string, Date> = {};
    if (params.fromDate) billDateRange.$gte = new Date(`${params.fromDate}T00:00:00+05:30`);
    if (params.toDate) billDateRange.$lte = new Date(`${params.toDate}T23:59:59+05:30`);
    if (Object.keys(billDateRange).length > 0) query.billDate = billDateRange;

    if (scopedWorkOrderIds) query.workOrderId = { $in: scopedWorkOrderIds };

    const [contractorNames, packageFilterOptions] = await Promise.all([
        Tender.distinct('contractorName') as Promise<string[]>,
        getPackageFilterOptions(),
    ]);
    const contractors = contractorNames.filter(Boolean).sort() as string[];
    const subDivisions = Array.from(new Set([
        ...packageFilterOptions.subDivisionsPkg,
        ...packageFilterOptions.subDivisionsAw,
    ])).filter(Boolean).sort() as string[];
    const subDivisionOptions = isAuditor && auditorSubDivision ? [auditorSubDivision] : subDivisions;

    const { page, limit, skip } = parsePagination(params);
    const sortObj = parseSort(params, { billDate: -1 });

    const totalItems = await Bill.countDocuments(query as unknown as Parameters<typeof Bill.countDocuments>[0]);
    const totalPages = Math.ceil(totalItems / limit);

    const billsRaw = await Bill.find(query as unknown as Parameters<typeof Bill.find>[0])
        .populate({
            path: 'workOrderId',
            populate: {
                path: 'loaId',
                populate: { path: 'tenderId' }
            }
        })
        .sort(sortObj)
        .skip(skip)
        .limit(limit)
        .lean();

    const bills = billsRaw.map((bill) => ({
        ...bill,
        _id: bill._id.toString(),
    }));

    const columns: Column[] = [
        {
            key: 'billDate',
            label: 'Bill Date',
            sortable: true,
            render: (row) => row.billDate ? new Date(row.billDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'
        },
        { 
            key: 'billtype/no.', 
            label: 'Bill Type / No.', 
            sortable: true,
            render: (row) => {
                const tender = getTender(row.workOrderId);
                const packageId = tender?.packageId;
                const label = getBillLabel(row);
                return packageId ? (
                    <Link href={`/packages/${packageId}/bills/${row._id}/deduction`} className="text-emerald-700 hover:underline font-semibold" target="_blank" rel="noopener noreferrer">
                        {label}
                    </Link>
                ) : (
                    <span>{label}</span>
                );
            }
        },
        { 
            key: 'package/workorder', 
            label: 'Package / Work Order', 
            sortable: true,
            minWidth: '200px',
            render: (row) => {
                const tender = getTender(row.workOrderId);
                return tender?.packageId ? (
                    <Link href={`/packages/${tender.packageId}`} className="text-emerald-600 hover:underline font-semibold max-w-xs whitespace-normal break-words">
                        {tender.packageName || 'Unknown Package'}
                    </Link>
                ) : (
                    <span className="max-w-xs whitespace-normal break-words font-medium">{tender?.packageName || 'Unknown Package'}</span>
                )
            }
        },
        {
            key: 'contractorName',
            label: 'Contractor Name',
            sortable: true,
            minWidth: '160px',
            render: (row) => {
                const tender = getTender(row.workOrderId);
                return <span className="font-medium text-slate-800">{tender?.contractorName || '-'}</span>;
            }
        },
        {
            key: 'netPaidAmount',
            label: 'Net Paid',
            sortable: true,
            render: (row) => <span className="font-mono font-semibold text-slate-800">₹{row.netPaidAmount?.toLocaleString('en-IN') ?? '-'}</span>
        }
    ];

    const renderActions = (row: { _id?: unknown; [key: string]: unknown }) => {
        const tender = getTender(row.workOrderId);
        const packageId = tender?.packageId;
        const viewHref = packageId ? `/packages/${packageId}/bills/${row._id}/deduction` : `/bills`;
        const checklistHref = packageId ? `/packages/${packageId}/bills/${row._id}/checklist` : `/bills/${row._id}/checklist`;
        const editHref = packageId ? `/packages/${packageId}/bills/${row._id}/edit` : `/bills`;

        return (
            <div className="flex items-center justify-end space-x-3">
                <Link href={viewHref} target="_blank" rel="noopener noreferrer" className="text-gray-600 hover:text-emerald-700 p-1 transition-colors" title="View Deduction Statement">
                    <Eye className="w-5 h-5" />
                </Link>
                <Link href={checklistHref} target="_blank" rel="noopener noreferrer" className="text-emerald-700 hover:text-emerald-900 p-1 transition-colors" title="View Bill Checklist">
                    <ClipboardCheck className="w-5 h-5" />
                </Link>
                <Link href={editHref} className="text-emerald-600 hover:text-emerald-900 p-1 transition-colors" title="Edit Item">
                    <Edit2 className="w-5 h-5" />
                </Link>
                {canDeleteBills && (
                    <BillDeleteButton billId={String(row._id)} billLabel={getBillLabel(row)} />
                )}
            </div>
        );
    };

    return (
        <ListPageLayout
            title={isAuditor ? `Bills — ${auditorSubDivision}` : 'Bills'}
            subtitle={isAuditor 
                ? `Showing bills for ${auditorSubDivision} sub-division only.`
                : 'A list of all project bills including running and final bills.'
            }
            addHref="/bills/new"
            addLabel="Add Bill"
            searchPlaceholder="Search by package or contractor name..."
            filterActive={!!params.search || !!params.contractorName || !!params.subDivision || !!params.billType || !!params.fromDate || !!params.toDate}
            clearFiltersHref="/bills"
        >
            <Suspense fallback={<div className="mb-6 h-24 animate-pulse rounded-2xl bg-slate-50" />}>
                <QueryFilterBar
                    title="Filter Bills"
                    fields={[
                        { kind: 'select', name: 'billType', label: 'Bill Type', options: ['Running', 'Final'] },
                        { kind: 'select', name: 'contractorName', label: 'Contractor', options: withCurrentValue(contractors, params.contractorName) },
                        { kind: 'select', name: 'subDivision', label: 'Sub Division', options: withCurrentValue(subDivisionOptions, params.subDivision) },
                        { kind: 'date', name: 'fromDate', label: 'Bill Date From', urlFormat: 'DD/MM/YYYY' },
                        { kind: 'date', name: 'toDate', label: 'Bill Date To', urlFormat: 'DD/MM/YYYY' },
                    ]}
                />
            </Suspense>
            <DataTable 
                columns={columns} 
                data={bills} 
                emptyMessage="No bills found."
                actions={renderActions}
            />
            <Suspense fallback={<div className="h-10 w-full bg-gray-50 animate-pulse mt-4 rounded-md" />}>
                <Pagination currentPage={page} totalPages={totalPages} totalItems={totalItems} />
            </Suspense>
        </ListPageLayout>
    );
}
