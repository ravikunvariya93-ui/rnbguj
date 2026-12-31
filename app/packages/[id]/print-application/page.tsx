import dbConnect from '@/lib/db';
import Package from '@/models/Package';
import Tender from '@/models/Tender';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import Bill from '@/models/Bill';
import mongoose from 'mongoose';
import { notFound } from 'next/navigation';
import ApplicationPrintClient from './ApplicationPrintClient';

export const dynamic = 'force-dynamic';

export default async function PrintApplicationPage({ params }: { params: Promise<{ id: string }> }) {
    await dbConnect();
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) notFound();
    const oid = new mongoose.Types.ObjectId(id);

    const pkg = await Package.findById(oid).lean();
    if (!pkg) notFound();

    const tender = await Tender.findOne(
        { packageId: oid, cancelled: { $ne: true } } as unknown as Parameters<typeof Tender.findOne>[0]
    ).sort({ trialNo: -1 }).lean();
    const loa = tender
        ? await LOA.findOne({ tenderId: tender._id } as unknown as Parameters<typeof LOA.findOne>[0]).lean()
        : null;
    const workOrder = loa
        ? await WorkOrder.findOne({ loaId: loa._id } as unknown as Parameters<typeof WorkOrder.findOne>[0]).lean()
        : null;
    const finalBill = workOrder
        ? await Bill.findOne(
            { workOrderId: workOrder._id, billType: 'Final' } as unknown as Parameters<typeof Bill.findOne>[0]
        ).sort({ billDate: -1 }).lean()
        : null;

    return (
        <ApplicationPrintClient
            packageName={pkg.packageName || '-'}
            bankName={workOrder?.additionalSecurityDepositBankName || '-'}
            asdType={workOrder?.additionalSecurityDepositType || '-'}
            fdrNumber={workOrder?.additionalSecurityDepositNumber || '-'}
            fdrDate={workOrder?.additionalSecurityDepositDate ? new Date(workOrder.additionalSecurityDepositDate).toISOString() : null}
            amount={workOrder?.additionalSecurityDepositAmount}
            actualCompletionDate={finalBill?.actualCompletionDate ? new Date(finalBill.actualCompletionDate).toISOString() : null}
        />
    );
}
