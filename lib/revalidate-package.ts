import { revalidateTag } from 'next/cache';
import WorkOrder from '@/models/WorkOrder';
import LOA from '@/models/LOA';
import Tender from '@/models/Tender';

export async function revalidatePackageForWorkOrder(workOrderId: unknown): Promise<void> {
    const workOrder = await WorkOrder.findById(workOrderId).select('loaId').lean();
    if (!workOrder) return;
    const loa = await LOA.findById(workOrder.loaId).select('tenderId').lean();
    if (!loa) return;
    const tender = await Tender.findById(loa.tenderId).select('packageId').lean();
    if (tender?.packageId) revalidateTag(`package-detail:${tender.packageId}`);
}
