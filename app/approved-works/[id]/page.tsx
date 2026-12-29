import dbConnect from '@/lib/db';
import mongoose from 'mongoose';
import { unstable_cache } from 'next/cache';
import ApprovedWork from '@/models/ApprovedWork';
import TechnicalSanction from '@/models/TechnicalSanction';
import Package from '@/models/Package';
import DTP from '@/models/DTP';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import Bill from '@/models/Bill';
import RuralRoad from '@/models/RuralRoad';
import F1 from '@/models/F1';
import { getF1SelectOptions } from '@/lib/f1Options';
import { auth } from '@/auth';
import { canWriteRoadRegistry } from '@/lib/roadRegistryAccess';
import { notFound } from 'next/navigation';
import ApprovedWorkDetailClient from './ApprovedWorkDetailClient';

export const dynamic = 'force-dynamic';

type LeanId = { toString(): string };
interface TSLeanDoc {
    _id?: LeanId;
    workName?: string;
    [key: string]: unknown;
}
interface PkgWorkEntry {
    workName?: string;
    [key: string]: unknown;
}
interface PkgLeanDoc {
    _id: LeanId;
    works?: PkgWorkEntry[];
    [key: string]: unknown;
}
interface WorkLeanDoc {
    _id: LeanId;
    workName?: string;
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

function serialize<T>(obj: T): T {
    if (obj === null || obj === undefined) return obj;
    return JSON.parse(
        JSON.stringify(obj, (_key, value) => {
            if (value && typeof value === 'object') {
                if (value._bsontype || (value.constructor && (value.constructor.name === 'ObjectId' || value.constructor.name === 'ObjectID'))) {
                    return value.toString();
                }
                if (value.type === 'Buffer' || (value.buffer && (value.buffer instanceof ArrayBuffer || ArrayBuffer.isView(value.buffer)))) {
                    return typeof value.toString === 'function' ? value.toString() : String(value);
                }
            }
            return value;
        })
    );
}

type DetailProps = Parameters<typeof ApprovedWorkDetailClient>[0];

function normalizeName(s: string | null | undefined) {
    return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegex(s: string) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

const loadApprovedWorkDetail = unstable_cache(
    async (id: string) => {
        await dbConnect();
        const work = await ApprovedWork.findById(id).lean() as unknown as WorkLeanDoc | null;
        if (!work) return null;

        const workNameNorm = normalizeName(work.workName);
        const pattern = workNameNorm
            ? '^' + workNameNorm.split(' ').map(escapeRegex).join('\\s+') + '\\s*$'
            : null;

        const linkedRoadQuery = work.f1
            ? { $or: [{ f1: work.f1 }, { approvedWork: work._id }] }
            : { approvedWork: work._id };

        const [linkedRoadDoc, linkedF1Doc, tsDoc, pkgChainRows, maxAgreementRows] = await Promise.all([
            RuralRoad.findOne(linkedRoadQuery)
                .select('name fromVillage toVillage hasSurvey featureCount taluka')
                .lean()
                .catch(() => null),
            work.f1
                ? F1.findById(work.f1)
                    .select('roadName roadNumber taluka districtName roadCategory lengthKm savedVillages')
                    .lean()
                    .catch(() => null)
                : Promise.resolve(null),
            pattern
                ? TechnicalSanction.findOne({ workName: { $regex: pattern, $options: 'i' } })
                    .select('_id workName tsNumber tsDate tsAmount tsAuthority dateSendingTS remarks')
                    .lean()
                    .catch(() => null)
                : Promise.resolve(null),
            // Package -> DTP / latest Tender -> Approval + LOA -> WorkOrder -> Bills in one round-trip.
            pattern
                ? Package.aggregate([
                    { $match: { 'works.workName': { $regex: pattern, $options: 'i' } } },
                    { $limit: 1 },
                    { $lookup: { from: DTP.collection.name, localField: '_id', foreignField: 'tsId', as: '__dtp' } },
                    { $addFields: { __dtp: { $arrayElemAt: ['$__dtp', 0] } } },
                    {
                        $lookup: {
                            from: Tender.collection.name,
                            let: { pid: '$_id' },
                            pipeline: [
                                { $match: { $expr: { $eq: ['$packageId', '$$pid'] }, cancelled: { $ne: true } } },
                                { $sort: { trialNo: -1 } },
                                { $limit: 1 },
                                { $lookup: { from: Approval.collection.name, localField: '_id', foreignField: 'tenderId', as: '__approval' } },
                                { $lookup: { from: LOA.collection.name, localField: '_id', foreignField: 'tenderId', as: '__loa' } },
                                {
                                    $addFields: {
                                        __approval: { $arrayElemAt: ['$__approval', 0] },
                                        __loa: { $arrayElemAt: ['$__loa', 0] },
                                    },
                                },
                            ],
                            as: '__tenderArr',
                        },
                    },
                    { $addFields: { __tender: { $arrayElemAt: ['$__tenderArr', 0] } } },
                    { $lookup: { from: WorkOrder.collection.name, localField: '__tender.__loa._id', foreignField: 'loaId', as: '__workOrderArr' } },
                    { $addFields: { __workOrder: { $arrayElemAt: ['$__workOrderArr', 0] } } },
                    { $lookup: { from: Bill.collection.name, localField: '__workOrder._id', foreignField: 'workOrderId', as: '__bills' } },
                ])
                : Promise.resolve([]),
            WorkOrder.aggregate(maxAgreementPipeline),
        ]);

        const linkedRoad = linkedRoadDoc ? {
            _id: linkedRoadDoc._id.toString(),
            name: linkedRoadDoc.name,
            fromVillage: linkedRoadDoc.fromVillage,
            toVillage: linkedRoadDoc.toVillage,
            hasSurvey: Boolean(linkedRoadDoc.hasSurvey),
            featureCount: linkedRoadDoc.featureCount || 0,
        } : null;

        const linkedF1 = linkedF1Doc ? {
            _id: linkedF1Doc._id.toString(),
            roadName: linkedF1Doc.roadName || '',
            roadNumber: linkedF1Doc.roadNumber || '',
            taluka: linkedF1Doc.taluka || '',
            districtName: linkedF1Doc.districtName || '',
            roadCategory: linkedF1Doc.roadCategory || '',
            lengthKm: Number(linkedF1Doc.lengthKm) || 0,
            savedVillages: Array.isArray(linkedF1Doc.savedVillages) ? linkedF1Doc.savedVillages.map(String) : [],
        } : null;

        const ts = (tsDoc as unknown as TSLeanDoc | null) || null;

        let pkg: PkgLeanDoc | null = null;
        let dtp: RefLeanDoc | null = null;
        let tender: TenderLeanDoc | null = null;
        let approval: RefLeanDoc | null = null;
        let loa: RefLeanDoc | null = null;
        let workOrder: RefLeanDoc | null = null;
        let bills: RefLeanDoc[] = [];

        const chainRow = (pkgChainRows as Record<string, unknown>[])[0];
        if (chainRow) {
            const { __dtp, __tenderArr, __tender, __workOrderArr, __workOrder, __bills, ...pkgDoc } = chainRow;
            pkg = pkgDoc as unknown as PkgLeanDoc;
            dtp = (__dtp as RefLeanDoc | undefined) || null;
            const tenderRaw = __tender as Record<string, unknown> | undefined;
            if (tenderRaw) {
                const { __approval, __loa, ...tenderDoc } = tenderRaw;
                tender = tenderDoc as unknown as TenderLeanDoc;
                approval = (__approval as RefLeanDoc | undefined) || null;
                loa = (__loa as RefLeanDoc | undefined) || null;
            }
            workOrder = (__workOrder as RefLeanDoc | undefined) || null;
            bills = sortBills((__bills as RefLeanDoc[] | undefined) || []);
        }

        return {
            work,
            ts,
            pkg,
            dtp,
            tender,
            approval,
            loa,
            workOrder,
            bills,
            maxAgreementNos: toMaxAgreementMap(maxAgreementRows),
            linkedRoad,
            linkedF1,
        };
    },
    ['approved-work-detail:v1'],
    { revalidate: 15 },
);

export default async function ApprovedWorkDetailPage({ params }: { params: Promise<{ id: string }> }) {
    await dbConnect();
    const session = await auth();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) notFound();

    const [data, f1Options, canWriteRegistry] = await Promise.all([
        loadApprovedWorkDetail(id),
        getF1SelectOptions(),
        canWriteRoadRegistry(session),
    ]);

    if (!data) notFound();
    const { work, ts, pkg, dtp, tender, approval, loa, workOrder, bills, maxAgreementNos, linkedRoad, linkedF1 } = data;

    return (
        <ApprovedWorkDetailClient
            workId={id}
            work={serialize(work)}
            ts={(ts ? serialize(ts) : null) as unknown as DetailProps['ts']}
            pkg={(pkg ? serialize(pkg) : null) as unknown as DetailProps['pkg']}
            dtp={(dtp ? serialize(dtp) : null) as unknown as DetailProps['dtp']}
            tender={(tender ? serialize(tender) : null) as unknown as DetailProps['tender']}
            approval={(approval ? serialize(approval) : null) as unknown as DetailProps['approval']}
            loa={(loa ? serialize(loa) : null) as unknown as DetailProps['loa']}
            workOrder={(workOrder ? serialize(workOrder) : null) as unknown as DetailProps['workOrder']}
            bills={serialize(bills) as unknown as DetailProps['bills']}
            maxAgreementNos={maxAgreementNos}
            linkedRoad={linkedRoad}
            linkedF1={linkedF1}
            f1Options={f1Options}
            canWriteRegistry={canWriteRegistry}
        />
    );
}
