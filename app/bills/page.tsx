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
    grossAmount?: { toLocaleString(locales: string): string } | number | null;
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

    // If auditor, find WorkOrder IDs that belong to their subDivision (via Package.subDivision)
    if (isAuditor && auditorSubDivision) {
        const packageIds = await Package.find({
            subDivision: { $regex: new RegExp(`^${auditorSubDivision}$`, 'i') }
        }).distinct('_id');
        const tenderIds = await Tender.find({ packageId: { $in: packageIds } } as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        const loaIds = await LOA.find({ tenderId: { $in: tenderIds } }).distinct('_id');
        const workOrderIds = await WorkOrder.find({ loaId: { $in: loaIds } }).distinct('_id');
        query.workOrderId = { $in: workOrderIds };
    }

    if (params.search) {
        // Find matching Tenders by package name or contractor name
        let matchingPackageIds: unknown[] = [];
        const packageSearchFilter: Record<string, unknown> = {
            packageName: { $regex: params.search, $options: 'i' }
        };
        // Restrict to auditor's subDivision if applicable
        if (isAuditor && auditorSubDivision) {
            packageSearchFilter.subDivision = { $regex: new RegExp(`^${auditorSubDivision}$`, 'i') };
        }
        matchingPackageIds = await Package.find(packageSearchFilter as unknown as Parameters<typeof Package.find>[0]).distinct('_id');

        const tenderSearchFilter: Record<string, unknown> = {
            $or: [
                { packageId: { $in: matchingPackageIds } },
                { contractorName: { $regex: params.search, $options: 'i' } }
            ]
        };

        const matchingTenders = await Tender.find(tenderSearchFilter as unknown as Parameters<typeof Tender.find>[0]).distinct('_id');
        const matchingLOAs = await LOA.find({ tenderId: { $in: matchingTenders } }).distinct('_id');
        const matchingWorkOrders = await WorkOrder.find({ loaId: { $in: matchingLOAs } }).distinct('_id');
        query.workOrderId = { $in: matchingWorkOrders };
    }

    const { page, limit, skip } = parsePagination(params);
    const sortObj = parseSort(params, { createdAt: -1 });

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
            key: 'grossamount', 
            label: 'Gross Amount', 
            sortable: true,
            render: (row) => <span className="font-mono font-semibold text-slate-800">₹{row.grossAmount?.toLocaleString('en-IN')}</span>
        },
        { 
            key: 'billdate', 
            label: 'Bill Date', 
            sortable: true,
            render: (row) => row.billDate ? new Date(row.billDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'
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
            filterActive={!!params.search}
            clearFiltersHref="/bills"
        >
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
