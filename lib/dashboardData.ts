import Package from '@/models/Package';
import ApprovedWork from '@/models/ApprovedWork';
import TechnicalSanction from '@/models/TechnicalSanction';
import DTP from '@/models/DTP';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';

// Live queries so dashboard pending counts always agree with /approved-works.
// The scope argument is applied to the Road/Structure approved works filter.
export async function getDashboardBaseData(scope: string) {
    const approvedWorkFilter: Record<string, unknown> = { workType: { $in: ['Road', 'Structure'] } };
    if (scope) approvedWorkFilter.subDivision = scope;

    const [
        allPackages,
        allApprovedWorks,
        allApprovedWorksGlobal,
        allTechnicalSanctions,
        allDTPs,
        allTenders,
        allApprovals,
        allLOAs,
        allWorkOrders,
    ] = await Promise.all([
        Package.find({}).select('_id packageName workType works.workName').lean(),
        ApprovedWork.find(approvedWorkFilter as unknown as Parameters<typeof ApprovedWork.find>[0]).select('_id workName approvalYear').lean(),
        ApprovedWork.find({}).select('_id workName').lean(),
        TechnicalSanction.find({}).select('workName').lean(),
        DTP.find({}).select('tsId dtpApprovalDate tenderAmount').lean(),
        Tender.find({}).select('_id packageId proposalDate tenderApprovalDate acceptanceLetterDate workOrderDate estimatedAmount contractPrice cancelled').lean(),
        Approval.find({}).select('tenderId proposalDate tenderApprovalDate notRequired').lean(),
        LOA.find({}).select('_id tenderId acceptanceLetterDate').lean(),
        WorkOrder.find({}).select('loaId workOrderDate').lean(),
    ]);
    return {
        allPackages,
        allApprovedWorks,
        allApprovedWorksGlobal,
        allTechnicalSanctions,
        allDTPs,
        allTenders,
        allApprovals,
        allLOAs,
        allWorkOrders,
    };
}
