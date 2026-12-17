import ApprovedWork from '@/models/ApprovedWork';
import LOA from '@/models/LOA';
import Package from '@/models/Package';
import Tender from '@/models/Tender';
import WorkOrder from '@/models/WorkOrder';

interface RoadAgreementSource {
    name?: string;
    approvedWork?: unknown;
    f1?: unknown;
}

export interface RoadAgreement {
    agreementNo: string;
    agreementYear: string;
    agreementDate: string;
    contractorName: string;
    packageName: string;
    workName: string;
    schemeName: string;
    workOrderDate: string;
    timeLimitStartsFrom: string;
    stipulatedCompletionDate: string;
    packageId: string;
    approvedWorkId: string;
    workOrderId: string;
}

interface PackageLean { _id: unknown; packageName?: string }
interface TenderLean { _id: unknown; packageName?: string; contractorName?: string }
interface LoaLean { _id: unknown; tenderId?: TenderLean & { packageId?: PackageLean } }
interface WorkOrderLean {
    _id: unknown;
    agreementNo?: string;
    agreementYear?: string;
    agreementDate?: Date;
    workOrderDate?: Date;
    timeLimitStartsFrom?: Date;
    stipulatedCompletionDate?: Date;
    loaId?: LoaLean;
}
interface ApprovedWorkLean { _id: unknown; workName?: string; schemeName?: string }

function idString(value: unknown): string {
    return value === null || value === undefined ? '' : String(value);
}

function dateString(value: unknown): string {
    if (value === null || value === undefined) return '';
    const date = new Date(value as string | number | Date);
    return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

export async function resolveRoadAgreement(road: RoadAgreementSource): Promise<RoadAgreement | null> {
    const approvedWorkId = idString(road.approvedWork);
    const f1Id = idString(road.f1);
    const approvedWork = approvedWorkId
        ? await ApprovedWork.findById(approvedWorkId).select('workName schemeName').lean() as unknown as ApprovedWorkLean | null
        : f1Id
            ? await ApprovedWork.findOne({ f1: f1Id }).select('workName schemeName').lean() as unknown as ApprovedWorkLean | null
            : null;

    const workNames = [approvedWork?.workName, road.name].filter((value): value is string => !!value);
    if (workNames.length === 0) return null;

    let packages: PackageLean[] = [];
    if (approvedWork?.workName) {
        packages = await Package.find({ 'works.workName': approvedWork.workName }).select('packageName').lean() as unknown as PackageLean[];
    }
    if (packages.length === 0 && road.name) {
        packages = await Package.find({ 'works.workName': road.name }).select('packageName').lean() as unknown as PackageLean[];
    }
    const packageIds = packages.map((item) => item._id);
    if (packageIds.length === 0) return null;

    const tenders = await Tender.find({ packageId: { $in: packageIds }, cancelled: { $ne: true } } as unknown as Parameters<typeof Tender.find>[0])
        .select('packageId packageName contractorName')
        .lean() as unknown as TenderLean[];
    const tenderIds = tenders.map((item) => item._id);
    if (tenderIds.length === 0) return null;

    const loas = await LOA.find({ tenderId: { $in: tenderIds } } as unknown as Parameters<typeof LOA.find>[0]).select('tenderId').lean() as unknown as Array<{ _id: unknown }>;
    const loaIds = loas.map((item) => item._id);
    if (loaIds.length === 0) return null;

    const workOrder = await WorkOrder.findOne({ loaId: { $in: loaIds }, notRequired: { $ne: true } } as unknown as Parameters<typeof WorkOrder.findOne>[0])
        .populate({ path: 'loaId', populate: { path: 'tenderId', populate: { path: 'packageId' } } })
        .lean() as unknown as WorkOrderLean | null;
    if (!workOrder) return null;

    const tender = workOrder.loaId?.tenderId;
    const packageRef = tender?.packageId;
    return {
        agreementNo: workOrder.agreementNo || '',
        agreementYear: workOrder.agreementYear || '',
        agreementDate: dateString(workOrder.agreementDate),
        contractorName: tender?.contractorName || '',
        packageName: packageRef?.packageName || tender?.packageName || '',
        workName: approvedWork?.workName || road.name || '',
        schemeName: approvedWork?.schemeName || '',
        workOrderDate: dateString(workOrder.workOrderDate),
        timeLimitStartsFrom: dateString(workOrder.timeLimitStartsFrom),
        stipulatedCompletionDate: dateString(workOrder.stipulatedCompletionDate),
        packageId: idString(packageRef?._id),
        approvedWorkId: idString(approvedWork?._id),
        workOrderId: idString(workOrder._id),
    };
}
