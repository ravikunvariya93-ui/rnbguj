import { unstable_cache } from 'next/cache';
import Package from '@/models/Package';
import ApprovedWork from '@/models/ApprovedWork';
import TechnicalSanction from '@/models/TechnicalSanction';
import DTP from '@/models/DTP';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';

// The dashboard reads eight collections on every render. The underlying data
// only changes when a record is written, so a short cache is safe and removes
// the bulk of the page's database work. The scope argument becomes part of the
// cache key automatically, so each auditor sees only their sub-division.
const getDashboardBaseDataCached = unstable_cache(
  async (scope: string) => {
    const approvedWorkFilter: Record<string, unknown> = { workType: { $in: ['Road', 'Structure'] } };
    if (scope) approvedWorkFilter.subDivision = scope;

    const [
      allPackages,
      allApprovedWorks,
      allTechnicalSanctions,
      allDTPs,
      allTenders,
      allApprovals,
      allLOAs,
      allWorkOrders,
    ] = await Promise.all([
      Package.find({}).select('_id packageName workType works.workName').lean(),
      ApprovedWork.find(approvedWorkFilter as unknown as Parameters<typeof ApprovedWork.find>[0]).select('_id workName approvalYear').lean(),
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
      allTechnicalSanctions,
      allDTPs,
      allTenders,
      allApprovals,
      allLOAs,
      allWorkOrders,
    };
  },
  ['dashboard:base:v2'],
  { revalidate: 20 },
);

export function getDashboardBaseData(scope: string) {
  return getDashboardBaseDataCached(scope);
}
