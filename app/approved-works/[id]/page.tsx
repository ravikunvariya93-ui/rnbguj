import dbConnect from '@/lib/db';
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
interface WorkOrderBrief {
    agreementYear?: string;
    agreementNo?: string;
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

export default async function ApprovedWorkDetailPage({ params }: { params: Promise<{ id: string }> }) {
    await dbConnect();
    const { id } = await params;

    const work = await ApprovedWork.findById(id).lean() as unknown as WorkLeanDoc | null;
    if (!work) notFound();

    const linkedRoadQuery = work.f1
        ? { $or: [{ f1: work.f1 }, { approvedWork: work._id }] }
        : { approvedWork: work._id };
    const linkedRoadDoc = await RuralRoad.findOne(linkedRoadQuery)
        .select('name fromVillage toVillage hasSurvey featureCount taluka')
        .lean()
        .catch(() => null);
    const linkedRoad = linkedRoadDoc ? {
        _id: linkedRoadDoc._id.toString(),
        name: linkedRoadDoc.name,
        fromVillage: linkedRoadDoc.fromVillage,
        toVillage: linkedRoadDoc.toVillage,
        hasSurvey: Boolean(linkedRoadDoc.hasSurvey),
        featureCount: linkedRoadDoc.featureCount || 0,
    } : null;

    const [linkedF1Doc, f1Options] = await Promise.all([
        work.f1
            ? F1.findById(work.f1)
                .select('roadName roadNumber taluka districtName roadCategory lengthKm savedVillages')
                .lean()
                .catch(() => null)
            : Promise.resolve(null),
        getF1SelectOptions(),
    ]);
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

    const session = await auth();
    const canWriteRegistry = await canWriteRoadRegistry(session);

    const normalize = (s: string | null | undefined) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const workNameNorm = normalize(work.workName);

    // TS + Package are independent; load projected documents in parallel.
    const [allTS, allPackages] = await Promise.all([
        TechnicalSanction.find({})
            .select('_id workName tsNumber tsDate tsAmount tsAuthority dateSendingTS remarks')
            .lean() as unknown as Promise<TSLeanDoc[]>,
        Package.find({})
            .select('packageName subDivision dtpConsultant works')
            .lean() as unknown as Promise<PkgLeanDoc[]>,
    ]);

    // TS — name-match
    const ts = allTS.find((t: TSLeanDoc) => normalize(t.workName) === workNameNorm) || null;

    // Package — contains this work name
    const pkg = allPackages.find((p: PkgLeanDoc) =>
        p.works?.some((w: PkgWorkEntry) => normalize(w.workName) === workNameNorm)
    ) || null;

    // DTP / Tender / agreement numbers only depend on pkg, so batch them.
    const [dtp, tender, allWorkOrders] = await Promise.all([
        pkg ? DTP.findOne({ tsId: pkg._id }).lean() as unknown as Promise<RefLeanDoc | null> : Promise.resolve(null),
        pkg
            ? Tender.findOne({ packageId: pkg._id, cancelled: { $ne: true } })
                .sort({ trialNo: -1 }).lean() as unknown as Promise<TenderLeanDoc | null>
            : Promise.resolve(null),
        WorkOrder.find({ notRequired: { $ne: true } }, 'agreementYear agreementNo').lean() as unknown as Promise<WorkOrderBrief[]>,
    ]);

    // Approval + LOA
    const [approval, loa] = tender
        ? await Promise.all([
            Approval.findOne({ tenderId: tender._id }).lean() as unknown as RefLeanDoc | null,
            LOA.findOne({ tenderId: tender._id }).lean() as unknown as RefLeanDoc | null,
        ])
        : [null, null];

    // WorkOrder
    const workOrder = loa ? await WorkOrder.findOne({ loaId: loa._id }).lean() as unknown as RefLeanDoc | null : null;

    // Bills
    const bills = workOrder
        ? await Bill.find({ workOrderId: workOrder._id })
            .sort({ billDate: 1, runningBillNumber: 1 }).lean() as unknown as RefLeanDoc[]
        : [];
    const maxAgreementNos: Record<string, number> = {};
    for (const wo of allWorkOrders) {
        if (wo.agreementYear && wo.agreementNo) {
            const num = parseInt(wo.agreementNo, 10);
            if (!isNaN(num)) {
                maxAgreementNos[wo.agreementYear] = Math.max(maxAgreementNos[wo.agreementYear] || 0, num);
            }
        }
    }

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
