import dbConnect from '@/lib/db';
import mongoose from 'mongoose';
import { unstable_cache } from 'next/cache';
import Package from '@/models/Package';
import ApprovedWork from '@/models/ApprovedWork';
import DTP from '@/models/DTP';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import Bill from '@/models/Bill';
import BOQ from '@/models/BOQ';
import ExcessProposal from '@/models/ExcessProposal';
import TimeLimitProposal from '@/models/TimeLimitProposal';
import DepositRefund from '@/models/DepositRefund';
import { notFound } from 'next/navigation';
import PackageDetailClient from './PackageDetailClient';
import Link from 'next/link';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import type { ComponentProps } from 'react';

import { auth } from '@/auth';
import { getScopedSubDivision } from '@/lib/access';

export const dynamic = 'force-dynamic';

type LeanId = { toString(): string };
interface WorkNameDoc {
    workName?: string;
    [key: string]: unknown;
}
interface PkgLeanDoc {
    _id: LeanId;
    subDivision?: string;
    works?: WorkNameDoc[];
    [key: string]: unknown;
}
interface TenderLeanDoc {
    _id: LeanId;
    cancelled?: boolean;
    [key: string]: unknown;
}
interface RefLeanDoc {
    _id: LeanId;
    [key: string]: unknown;
}
type DetailProps = ComponentProps<typeof PackageDetailClient>;

function serialize<T>(obj: T): T {
    if (obj === null || obj === undefined) return obj;
    const sanitized = JSON.parse(
        JSON.stringify(obj, (_key, value) => {
            if (value && typeof value === 'object') {
                if (value._bsontype || (value.constructor && (value.constructor.name === 'ObjectId' || value.constructor.name === 'ObjectID'))) {
                    return value.toString();
                }
                if (value.type === 'Buffer' || value.buffer) {
                    return typeof value.toString === 'function' ? value.toString() : String(value);
                }
            }
            return value;
        })
    );

    const clean = (val: unknown): unknown => {
        if (!val || typeof val !== 'object') return val;
        if (Array.isArray(val)) return val.map(clean);
        const res: Record<string, unknown> = {};
        for (const k of Object.keys(val as Record<string, unknown>)) {
            const v = (val as Record<string, unknown>)[k];
            if (v && typeof v === 'object' && (v as Record<string, unknown>).buffer && typeof (v as Record<string, unknown>).buffer === 'object') {
                res[k] = String(v);
            } else {
                res[k] = clean(v);
            }
        }
        return res;
    };

    return clean(sanitized) as T;
}

function sortBills<T extends Record<string, unknown>>(bills: T[]): T[] {
    return [...bills].sort((a, b) => {
        const ta = a.billDate ? new Date(a.billDate as string | Date).getTime() : 0;
        const tb = b.billDate ? new Date(b.billDate as string | Date).getTime() : 0;
        return (ta - tb) || ((Number(a.runningBillNumber) || 0) - (Number(b.runningBillNumber) || 0));
    });
}

function toMaxAgreementMap(rows: unknown): Record<string, number> {
    const out: Record<string, number> = {};
    for (const row of (rows as { _id?: string; max?: number }[]) || []) {
        if (row && row._id) out[row._id] = Number(row.max) || 0;
    }
    return out;
}

const maxAgreementPipeline = [
    { $match: { notRequired: { $ne: true }, agreementYear: { $nin: [null, ''] }, agreementNo: { $nin: [null, ''] } } },
    { $addFields: { __num: { $convert: { input: '$agreementNo', to: 'int', onError: null, onNull: null } } } },
    { $match: { __num: { $ne: null } } },
    { $group: { _id: '$agreementYear', max: { $max: '$__num' } } },
];

const loadPackageDetail = (id: string) => unstable_cache(
    async () => {
        await dbConnect();
        const oid = new mongoose.Types.ObjectId(id);

        const [
            pkg,
            approvedWorks,
            dtp,
            tenders,
            excessProposals,
            timeLimitProposals,
            depositRefunds,
            tenderChainRows,
            maxAgreementRows,
        ] = await Promise.all([
            Package.findById(id).populate('works.workId').lean() as unknown as Promise<PkgLeanDoc | null>,
            ApprovedWork.find({})
                .select('workName subDivision workType budgetHead jobNumberAmount approvalYear jobNumberApprovalDate')
                .lean() as unknown as Promise<WorkNameDoc[]>,
            DTP.findOne({ tsId: oid } as unknown as Parameters<typeof DTP.findOne>[0]).lean() as unknown as Promise<RefLeanDoc | null>,
            Tender.find({ packageId: oid } as unknown as Parameters<typeof Tender.find>[0]).sort({ trialNo: -1 }).lean() as unknown as Promise<TenderLeanDoc[]>,
            ExcessProposal.find({ packageId: oid } as unknown as Parameters<typeof ExcessProposal.find>[0])
                .sort({ proposalDate: -1, createdAt: -1 })
                .lean() as unknown as Promise<RefLeanDoc[]>,
            TimeLimitProposal.find({ packageId: oid } as unknown as Parameters<typeof TimeLimitProposal.find>[0])
                .sort({ proposalDate: -1, createdAt: -1 })
                .lean() as unknown as Promise<RefLeanDoc[]>,
            DepositRefund.find({ packageId: oid } as unknown as Parameters<typeof DepositRefund.find>[0])
                .sort({ orderDate: -1, createdAt: -1 })
                .lean() as unknown as Promise<RefLeanDoc[]>,
            // Resolve latest non-cancelled tender + approval/LOA/BOQ/workOrder/bills in one round-trip.
            Tender.aggregate([
                { $match: { packageId: oid, cancelled: { $ne: true } } },
                { $sort: { trialNo: -1 } },
                { $limit: 1 },
                { $lookup: { from: Approval.collection.name, localField: '_id', foreignField: 'tenderId', as: '__approval' } },
                { $lookup: { from: LOA.collection.name, localField: '_id', foreignField: 'tenderId', as: '__loa' } },
                { $lookup: { from: BOQ.collection.name, localField: '_id', foreignField: 'tenderId', as: '__boq' } },
                {
                    $addFields: {
                        __approval: { $arrayElemAt: ['$__approval', 0] },
                        __loa: { $arrayElemAt: ['$__loa', 0] },
                        __boq: { $arrayElemAt: ['$__boq', 0] },
                    },
                },
                { $lookup: { from: WorkOrder.collection.name, localField: '__loa._id', foreignField: 'loaId', as: '__workOrder' } },
                { $addFields: { __workOrder: { $arrayElemAt: ['$__workOrder', 0] } } },
                { $lookup: { from: Bill.collection.name, localField: '__workOrder._id', foreignField: 'workOrderId', as: '__bills' } },
            ]),
            WorkOrder.aggregate(maxAgreementPipeline),
        ]);

        if (!pkg) return null;

        const chainRow = (tenderChainRows as Record<string, unknown>[])[0];
        let tender: Record<string, unknown> | null = null;
        let approval: RefLeanDoc | null = null;
        let loa: RefLeanDoc | null = null;
        let boq: RefLeanDoc | null = null;
        let workOrder: RefLeanDoc | null = null;
        let bills: RefLeanDoc[] = [];
        if (chainRow) {
            const { __approval, __loa, __boq, __workOrder, __bills, ...tenderDoc } = chainRow;
            tender = tenderDoc;
            approval = (__approval as RefLeanDoc | undefined) || null;
            loa = (__loa as RefLeanDoc | undefined) || null;
            boq = (__boq as RefLeanDoc | undefined) || null;
            workOrder = (__workOrder as RefLeanDoc | undefined) || null;
            bills = sortBills((__bills as RefLeanDoc[] | undefined) || []);
        }

        return {
            pkg,
            approvedWorks,
            dtp,
            tenders,
            excessProposals,
            timeLimitProposals,
            depositRefunds,
            tender,
            approval,
            loa,
            boq,
            workOrder,
            bills,
            maxAgreementNos: toMaxAgreementMap(maxAgreementRows),
        };
    },
        ['package-detail:v1', id],
        { revalidate: 15, tags: [`package-detail:${id}`] },
    )();

export default async function PackageDetailPage({ params }: { params: Promise<{ id: string }> }) {
    await dbConnect();
    const session = await auth();
    const auditorSubDivision = getScopedSubDivision(session?.user);

    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) notFound();

    const [data, scopedWorks] = await Promise.all([
        loadPackageDetail(id),
        auditorSubDivision
            ? ApprovedWork.find({ subDivision: auditorSubDivision }).select('workName').lean() as unknown as Promise<WorkNameDoc[]>
            : Promise.resolve(null as WorkNameDoc[] | null),
    ]);

    if (!data) notFound();
    const {
        pkg,
        approvedWorks,
        dtp,
        tenders,
        excessProposals,
        timeLimitProposals,
        depositRefunds,
        tender,
        approval,
        loa,
        boq,
        workOrder,
        bills,
        maxAgreementNos,
    } = data;

    // Auditor access check: verify package belongs to auditor's sub-division
    if (auditorSubDivision) {
        const workNames = new Set((scopedWorks || []).map((aw) => (aw.workName || '').toLowerCase().trim()));
        const pkgSubDiv = (pkg.subDivision || '').toLowerCase().trim();
        const hasMatchingWork = (pkg.works || []).some((w: WorkNameDoc) => workNames.has((w.workName || '').toLowerCase().trim()));
        const isAllowed = pkgSubDiv === auditorSubDivision.toLowerCase().trim() || hasMatchingWork;

        if (!isAllowed) {
            return (
                <div className="max-w-xl mx-auto mt-24 text-center px-4">
                    <div className="bg-red-50 border border-red-200 rounded-2xl p-10">
                        <ShieldAlert className="w-12 h-12 text-red-400 mx-auto mb-4" />
                        <h2 className="text-xl font-bold text-red-700 mb-2">Access Denied</h2>
                        <p className="text-sm text-red-600 mb-6">
                            You are assigned to <strong>{auditorSubDivision}</strong> sub-division only.
                            This package belongs to <strong>{pkg.subDivision || 'a different sub-division'}</strong>.
                        </p>
                        <Link href="/packages" className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold transition-colors">
                            <ArrowLeft className="w-4 h-4" /> Back to Packages
                        </Link>
                    </div>
                </div>
            );
        }
    }

    return (
        <PackageDetailClient
            packageId={id}
            pkg={serialize(pkg) as unknown as DetailProps['pkg']}
            approvedWorks={serialize(approvedWorks)}
            dtp={(dtp ? serialize(dtp) : null) as unknown as DetailProps['dtp']}
            tender={(tender ? serialize(tender) : null) as unknown as DetailProps['tender']}
            tenders={serialize(tenders) as unknown as DetailProps['tenders']}
            boq={(boq ? serialize(boq) : null) as unknown as DetailProps['boq']}
            approval={(approval ? serialize(approval) : null) as unknown as DetailProps['approval']}
            loa={(loa ? serialize(loa) : null) as unknown as DetailProps['loa']}
            workOrder={(workOrder ? serialize(workOrder) : null) as unknown as DetailProps['workOrder']}
            bills={serialize(bills) as unknown as DetailProps['bills']}
            excessProposals={serialize(excessProposals) as unknown as DetailProps['excessProposals']}
            timeLimitProposals={serialize(timeLimitProposals) as unknown as DetailProps['timeLimitProposals']}
            depositRefunds={serialize(depositRefunds) as unknown as DetailProps['depositRefunds']}
            maxAgreementNos={maxAgreementNos}
        />
    );
}
