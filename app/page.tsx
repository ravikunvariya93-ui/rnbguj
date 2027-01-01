import { Suspense } from 'react';
import dbConnect from '@/lib/db';
import { getDashboardBaseData } from '@/lib/dashboardData';
import { timed } from '@/lib/perf';
import Tender from '@/models/Tender';
import Approval from '@/models/Approval';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import ApprovedWork from '@/models/ApprovedWork';
import DataTable from '@/components/DataTable';
import Badge, { toneForTenderStatus } from '@/components/ui/Badge';
import SearchBar from '@/components/SearchBar';
import PendingWorksYearFilter from '@/components/PendingWorksYearFilter';
import { Search } from 'lucide-react';
import { formatShortDate } from '@/lib/dateUtils';
import { getScopedSubDivision } from '@/lib/access';
import { auth } from '@/auth';
import type { Column } from '@/lib/types';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<{
        page?: string;
        limit?: string;
        search?: string;
        approvalYear?: string;
        debugPerf?: string;
    }>;
}

type LeanId = { toString(): string };
interface PkgWorkEntry {
    workName?: string;
    amount?: number | string;
    [key: string]: unknown;
}
interface PkgDoc {
    _id: LeanId;
    packageName?: string;
    workType?: string;
    works?: PkgWorkEntry[];
    [key: string]: unknown;
}
interface TenderDoc {
    _id: LeanId;
    packageId?: LeanId | string | null;
    estimatedAmount?: number;
    contractPrice?: number;
    proposalDate?: unknown;
    tenderApprovalDate?: unknown;
    [key: string]: unknown;
}
interface ApprovalDoc {
    tenderId?: LeanId | string | null;
    proposalDate?: unknown;
    tenderApprovalDate?: unknown;
    notRequired?: boolean;
    [key: string]: unknown;
}
interface LoaDoc {
    _id: LeanId;
    tenderId?: LeanId | string | null;
    acceptanceLetterDate?: unknown;
    [key: string]: unknown;
}
interface WorkOrderDoc {
    _id?: LeanId;
    loaId?: LeanId | string | null;
    workOrderDate?: unknown;
    [key: string]: unknown;
}
interface MasterRow {
    _id: string;
    [key: string]: unknown;
}
interface SearchTenderDoc {
    _id: LeanId;
    packageId?: LeanId | string | null;
    estimatedAmount?: number;
    contractPrice?: number;
    proposalDate?: unknown;
    tenderApprovalDate?: unknown;
    acceptanceLetterDate?: unknown;
    workOrderDate?: unknown;
    [key: string]: unknown;
}
interface SearchApprovedWorkDoc {
    _id: LeanId;
    workName?: string;
    [key: string]: unknown;
}
interface TsNameDoc {
    workName?: string;
    [key: string]: unknown;
}
interface DtpDoc {
    tsId?: LeanId | string | null;
    dtpApprovalDate?: unknown;
    tenderAmount?: number;
    [key: string]: unknown;
}
export default async function Home({ searchParams }: Props) {
    const params = await searchParams;
    const debugPerf = params.debugPerf === '1';

    await timed('dbConnect', dbConnect, debugPerf);

    const searchQuery = params.search?.trim();

    const session = await timed('auth', () => auth(), debugPerf);
    const auditorSubDivision = getScopedSubDivision(session?.user);

    const {
        allPackages,
        allApprovedWorks,
        allTechnicalSanctions,
        allDTPs,
        allTenders,
        allApprovals,
        allLOAs,
        allWorkOrders,
    } = await timed('dashboard queries', () => getDashboardBaseData(auditorSubDivision || ''), debugPerf);

    // Normalize strings for fuzzy matching
    const normalizeString = (str: string | null | undefined) => (str || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const tsCountMap: Record<string, number> = {};
    (allTechnicalSanctions as unknown as TsNameDoc[]).forEach((ts) => {
        const name = normalizeString(ts.workName);
        tsCountMap[name] = (tsCountMap[name] || 0) + 1;
    });

    const pendingTSIds = new Set<string>();
    (allApprovedWorks as unknown as SearchApprovedWorkDoc[]).forEach((work) => {
        const safeName = normalizeString(work.workName);
        if (tsCountMap[safeName] > 0) {
            tsCountMap[safeName]--;
        } else {
            pendingTSIds.add(work._id.toString());
        }
    });

    const packagesWithDTP = new Set<string>();
    (allDTPs as unknown as DtpDoc[]).forEach((dtp) => {
        if (dtp.tsId) packagesWithDTP.add(String(dtp.tsId));
    });

    const packagesWithTender = new Set<string>();
    (allTenders as unknown as TenderDoc[]).forEach((tender) => {
        if (tender.packageId) packagesWithTender.add(String(tender.packageId));
    });

    const roadStructureWorkNames = new Set(
        (allApprovedWorks as unknown as SearchApprovedWorkDoc[])
            .map((work) => normalizeString(work.workName))
            .filter(Boolean)
    );
    const isRoadOrStructurePackage = (pkg: PkgDoc) =>
        ['Road', 'Structure'].includes(pkg.workType || '') ||
        Boolean(pkg.works?.some((work) => work.workName && roadStructureWorkNames.has(normalizeString(work.workName))));

    const hasValue = (value: unknown) => value !== null && value !== undefined;

    const selectedYear = params.approvalYear?.trim() || '';
    const approvalYearByWorkName = new Map<string, string>();
    (allApprovedWorks as unknown as SearchApprovedWorkDoc[]).forEach((work) => {
        const key = normalizeString(work.workName);
        const year = String((work as { approvalYear?: unknown }).approvalYear || '').trim();
        if (key && year) approvalYearByWorkName.set(key, year);
    });
    const normalizedYear = (year: string) => year.trim() || 'Unspecified';
    const yearsOfApproval = [
        ...Array.from(new Set(Array.from(approvalYearByWorkName.values()).map(normalizedYear)))
            .filter((year) => year !== 'Unspecified')
            .sort(),
        'Unspecified',
    ];
    const packageApprovalYear = (pkg: PkgDoc): string => {
        const names = [pkg.packageName, ...(pkg.works || []).map((work) => work.workName)].filter(Boolean) as string[];
        for (const name of names) {
            const year = approvalYearByWorkName.get(normalizeString(name));
            if (year) return normalizedYear(year);
        }
        return 'Unspecified';
    };
    const matchesSelectedYear = (year: string) => !selectedYear || normalizedYear(year) === selectedYear;
    const yearQuery = selectedYear ? `&approvalYear=${encodeURIComponent(selectedYear)}` : '';

    const approvalByTenderId = new Map(
        (allApprovals as unknown as ApprovalDoc[])
            .filter((approval) => approval.tenderId)
            .map((approval) => [String(approval.tenderId), approval])
    );
    const approvalsWithProposal = new Set<string>();
    const approvalsWithApproval = new Set<string>();
    (allApprovals as unknown as ApprovalDoc[]).forEach((approval) => {
        if (!approval.tenderId) return;
        const tenderId = String(approval.tenderId);
        if (hasValue(approval.proposalDate) || approval.notRequired === true) approvalsWithProposal.add(tenderId);
        if (hasValue(approval.tenderApprovalDate) || approval.notRequired === true) approvalsWithApproval.add(tenderId);
    });

    const tenderIdsWithProposal = new Set<string>();
    const tenderIdsWithApproval = new Set<string>();
    const lowPriceTenderIds = new Set<string>();
    const tenderIdsWithLoa = new Set<string>();
    const tenderIdsWithWorkOrder = new Set<string>();
    (allTenders as unknown as TenderDoc[]).forEach((tender) => {
        const id = String(tender._id);
        if (hasValue(tender.proposalDate)) tenderIdsWithProposal.add(id);
        if (hasValue(tender.tenderApprovalDate)) tenderIdsWithApproval.add(id);
        if (hasValue(tender.acceptanceLetterDate)) tenderIdsWithLoa.add(id);
        if (hasValue(tender.workOrderDate)) tenderIdsWithWorkOrder.add(id);

        const estimated = Number(tender.estimatedAmount);
        const contractPrice = Number(tender.contractPrice);
        if ((hasValue(tender.estimatedAmount) && estimated > 0 && estimated < 5000000) ||
            (!hasValue(tender.estimatedAmount) && hasValue(tender.contractPrice) && contractPrice > 0 && contractPrice < 5000000)) {
            lowPriceTenderIds.add(id);
        }
    });
    const tendersApprovedForLoa = new Set([...tenderIdsWithApproval, ...approvalsWithApproval, ...lowPriceTenderIds]);

    const loaIdsWithWorkOrder = new Set<string>();
    (allWorkOrders as unknown as WorkOrderDoc[]).forEach((workOrder) => {
        if (workOrder.loaId) loaIdsWithWorkOrder.add(String(workOrder.loaId));
    });

    (allLOAs as unknown as LoaDoc[]).forEach((loa) => {
        if (!loa.tenderId) return;
        const tenderId = String(loa.tenderId);
        tenderIdsWithLoa.add(tenderId);
        if (loaIdsWithWorkOrder.has(String(loa._id))) tenderIdsWithWorkOrder.add(tenderId);
    });

    const packageById = new Map((allPackages as unknown as PkgDoc[]).map((pkg) => [String(pkg._id), pkg]));
    const scopedTenders = (allTenders as unknown as TenderDoc[]).filter((tender) => {
        const pkg = tender.packageId ? packageById.get(String(tender.packageId)) : null;
        return Boolean(pkg && isRoadOrStructurePackage(pkg));
    });
    const requiresApproval = (tender: TenderDoc) => {
        const estimated = Number(tender.estimatedAmount);
        const contractPrice = Number(tender.contractPrice);
        return (hasValue(tender.estimatedAmount) && estimated >= 5000000) ||
            (!hasValue(tender.estimatedAmount) && (!hasValue(tender.contractPrice) || contractPrice >= 5000000));
    };

    const summaryStats = { tsPending: 0, dtpPending: 0, pendingTender: 0, pendingProposal: 0, pendingApproval: 0, pendingLoa: 0, pendingWorkOrder: 0 };
    (allApprovedWorks as unknown as SearchApprovedWorkDoc[]).forEach((work) => {
        if (pendingTSIds.has(work._id.toString()) &&
            matchesSelectedYear(normalizedYear(String((work as { approvalYear?: unknown }).approvalYear || '')))) summaryStats.tsPending++;
    });
    summaryStats.dtpPending = (allPackages as unknown as PkgDoc[]).filter(
        (pkg) => isRoadOrStructurePackage(pkg) && !packagesWithDTP.has(pkg._id.toString()) && matchesSelectedYear(packageApprovalYear(pkg))
    ).length;
    summaryStats.pendingTender = (allPackages as unknown as PkgDoc[]).filter(
        (pkg) => isRoadOrStructurePackage(pkg) && !packagesWithTender.has(pkg._id.toString()) && matchesSelectedYear(packageApprovalYear(pkg))
    ).length;
    scopedTenders.forEach((tender) => {
        if (tender.cancelled === true) return;
        const pkg = tender.packageId ? packageById.get(String(tender.packageId)) : null;
        if (!matchesSelectedYear(pkg ? packageApprovalYear(pkg) : '')) return;
        const id = String(tender._id);
        if (!hasValue(tender.proposalDate) && !approvalsWithProposal.has(id) && requiresApproval(tender)) summaryStats.pendingProposal++;
        const approval = approvalByTenderId.get(id);
        const hasProposal = hasValue(tender.proposalDate) || Boolean(approval && hasValue(approval.proposalDate));
        const hasApproval = hasValue(tender.tenderApprovalDate) || Boolean(approval && hasValue(approval.tenderApprovalDate));
        if (hasProposal && !hasApproval) summaryStats.pendingApproval++;
        if (tendersApprovedForLoa.has(id) && !tenderIdsWithLoa.has(id)) summaryStats.pendingLoa++;
        if (tenderIdsWithLoa.has(id) && !tenderIdsWithWorkOrder.has(id)) summaryStats.pendingWorkOrder++;
    });

    const approvedWorksLink = '/approved-works?workType=Road%2CStructure';
    const summaryCards = [
        { label: 'TS Pending', value: summaryStats.tsPending, href: `${approvedWorksLink}&filter=pending${yearQuery}`, tone: 'amber' as const },
        { label: 'DTP Pending', value: summaryStats.dtpPending, href: `/packages?filter=pending_dtp&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const },
        { label: 'Pending Tender', value: summaryStats.pendingTender, href: `/packages?filter=pending_tender&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const },
        { label: 'Pending Proposal', value: summaryStats.pendingProposal, href: `/tenders?filter=pending_proposal&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const },
        { label: 'Pending Approval', value: summaryStats.pendingApproval, href: `/tenders?filter=pending_approval&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const },
        { label: 'Pending LOA', value: summaryStats.pendingLoa, href: `/tenders?filter=pending_loa&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const },
        { label: 'Pending Work Order', value: summaryStats.pendingWorkOrder, href: `/tenders?filter=pending_work_order&workType=Road%2CStructure${yearQuery}`, tone: 'amber' as const }
    ];
    const statToneClasses: Record<'amber', string> = {
        amber: 'border-amber-200 text-amber-700'
    };

    const searchApprovedWorksColumns: Column[] = [
        { 
            key: 'srNo', 
            label: 'Sr. No.',
            cellClassName: 'whitespace-nowrap',
            render: (row, idx) => idx + 1, 
            align: 'center',
            width: '5%'
        },
        { 
            key: 'workName', 
            label: 'Name of Work', 
            width: '26%',
            render: (row) => (
                <div className="flex flex-col gap-0.5">
                    <Link
                        href={`/approved-works/${row._id}`}
                        className="font-semibold text-emerald-600 hover:underline break-words leading-tight"
                    >
                        {row.workName}
                    </Link>
                </div>
            )
        },
        { 
            key: 'packageName', 
            label: 'Package Name', 
            width: '18%',
            render: (row) => row.packageId ? (
                <Link href={`/packages/${row.packageId}`} className="text-emerald-600 hover:underline font-semibold break-words">
                    {row.packageName}
                </Link>
            ) : (
                <span className="text-slate-400 italic">Unpackaged</span>
            )
        },
        { key: 'jobNumberAmount', label: 'Amount (Lakh)', align: 'center', width: '10%', cellClassName: 'whitespace-nowrap', render: (row) => row.jobNumberAmount || '-' },
        { key: 'approvalYear', label: 'Approval Year', align: 'center', width: '12%', cellClassName: 'whitespace-nowrap' },
        { key: 'workType', label: 'Work Type', width: '12%' },
        { key: 'estimateConsultant', label: 'Estimate Consultant', width: '17%', cellClassName: 'break-words' }
    ];

    // 4. Search Results Report (If search query exists)
    let searchResultsData: MasterRow[] = [];
    let searchApprovedWorksData: MasterRow[] = [];
    if (searchQuery) {
        // Find packages whose packageName matches OR which contain a work matching the search query
        const searchPackages = (allPackages as unknown as PkgDoc[]).filter((pkg: PkgDoc) => {
            const pkgNameMatch = pkg.packageName?.toLowerCase().includes(searchQuery.toLowerCase());
            const workNameMatch = pkg.works?.some((w: PkgWorkEntry) => w.workName?.toLowerCase().includes(searchQuery.toLowerCase()));
            return pkgNameMatch || workNameMatch;
        });
        const searchPackageIds = (searchPackages as unknown as PkgDoc[]).map((pkg: PkgDoc) => pkg._id);

        // Tender branch + approved-works branch run concurrently (were sequential).
        const [searchTendersRaw, matchedApprovedWorksRaw] = await Promise.all([
            Tender.find({
                $or: [
                    { packageName: { $regex: searchQuery, $options: 'i' } },
                    { packageId: { $in: searchPackageIds } },
                    { tenderId: { $regex: searchQuery, $options: 'i' } }
                ]
            } as unknown as Parameters<typeof Tender.find>[0])
            .select('_id tenderId tenderNoticeYear noticeNo srNo packageName packageId contractorName proposalDate tenderApprovalDate acceptanceLetterDate workOrderDate cancelled cancellationReason')
            .sort({ tenderNoticeYear: -1, noticeNo: 1, srNo: 1 })
            .lean(),
            ApprovedWork.find({
                $or: [
                    { workName: { $regex: searchQuery, $options: 'i' } }
                ]
            })
            .select('_id workName circle district subDivision taluka approvalYear jobNumberAmount workType estimateConsultant remarks')
            .limit(100)
            .lean(),
        ]);

        const searchTenderIds = (searchTendersRaw as unknown as SearchTenderDoc[]).map((t: SearchTenderDoc) => t._id);

        // Fetch related records for matched search tenders
        const [searchApprovals, searchLOAs] = await Promise.all([
            Approval.find({ tenderId: { $in: searchTenderIds } } as unknown as Parameters<typeof Approval.find>[0]).select('tenderId notRequired proposalDate tenderApprovalDate').lean() as unknown as ApprovalDoc[],
            LOA.find({ tenderId: { $in: searchTenderIds } }).select('_id tenderId acceptanceLetterDate').lean() as unknown as LoaDoc[]
        ]);

        const searchLoaIds = searchLOAs.map((l: LoaDoc) => l._id);
        const searchWorkOrders = await WorkOrder.find({ loaId: { $in: searchLoaIds } } as unknown as Parameters<typeof WorkOrder.find>[0]).select('loaId workOrderDate').lean() as unknown as WorkOrderDoc[];

        const searchApprovalMap = new Map(searchApprovals.map((a: ApprovalDoc) => [String(a.tenderId), a]));
        const searchLoaMap = new Map(searchLOAs.map((l: LoaDoc) => [String(l.tenderId), l]));
        const searchWorkOrderMap = new Map(searchWorkOrders.map((wo: WorkOrderDoc) => [String(wo.loaId), wo]));
        const searchPackageMap = new Map((allPackages as unknown as PkgDoc[]).map((p: PkgDoc) => [p._id.toString(), p]));

        searchResultsData = (searchTendersRaw as unknown as (SearchTenderDoc & Record<string, unknown>)[]).map((tender: SearchTenderDoc & Record<string, unknown>) => {
            const tIdStr = tender._id.toString();
            const approval = searchApprovalMap.get(tIdStr);
            const loa = searchLoaMap.get(tIdStr);
            const workOrder = loa ? searchWorkOrderMap.get(loa._id.toString()) : null;

            const isApprovalNotRequired = approval?.notRequired === true || (
                (tender.estimatedAmount !== undefined && tender.estimatedAmount !== null)
                    ? Number(tender.estimatedAmount) < 5000000
                    : (tender.contractPrice !== undefined && Number(tender.contractPrice) < 5000000)
            );
            const proposalDate = isApprovalNotRequired ? 'Not Required' : (tender.proposalDate || approval?.proposalDate || null);
            const tenderApprovalDate = isApprovalNotRequired ? 'Not Required' : (tender.tenderApprovalDate || approval?.tenderApprovalDate || null);
            const acceptanceLetterDate = tender.acceptanceLetterDate || loa?.acceptanceLetterDate || null;
            const workOrderDate = tender.workOrderDate || workOrder?.workOrderDate || null;

            const pkg = tender.packageId ? searchPackageMap.get(String(tender.packageId)) : null;
            const approvedWorks = pkg && pkg.works && pkg.works.length > 0 
                ? pkg.works.map((w: PkgWorkEntry) => w.workName).filter(Boolean)
                : [];

            // Compute lifecycle status
            let status = 'Tendered';
            if (tender.cancelled) {
                status = 'Cancelled';
            } else if (workOrderDate) {
                status = 'Work Order Issued';
            } else if (acceptanceLetterDate) {
                status = 'LOA Issued';
            } else if (isApprovalNotRequired) {
                status = 'Approved (No Sanction Req.)';
            } else if (tenderApprovalDate) {
                status = 'Tender Approved';
            } else if (proposalDate) {
                status = 'Proposal Submitted';
            }

            return {
                _id: tIdStr,
                tenderId: tender.tenderId || '-',
                tenderNoticeYear: tender.tenderNoticeYear || '-',
                noticeNo: tender.noticeNo || '-',
                srNo: tender.srNo || '-',
                packageName: tender.packageName || 'Unspecified Package',
                approvedWorks,
                packageId: tender.packageId ? String(tender.packageId) : null,
                contractorName: tender.contractorName || '-',
                proposalDate,
                tenderApprovalDate,
                acceptanceLetterDate,
                workOrderDate,
                cancelled: tender.cancelled || false,
                cancellationReason: tender.cancellationReason || '',
                status,
            };
        });

        // Search Approved Works directly (already fetched above in parallel)
        const workNameToPkgInfo = new Map<string, { _id: string, packageName: string }>();
        (allPackages as unknown as PkgDoc[]).forEach((pkg: PkgDoc) => {
            if (pkg.works) {
                pkg.works.forEach((pw: PkgWorkEntry) => {
                    if (pw.workName) {
                        workNameToPkgInfo.set(normalizeString(pw.workName), {
                            _id: pkg._id.toString(),
                            packageName: pkg.packageName as string
                        });
                    }
                });
            }
        });

        searchApprovedWorksData = (matchedApprovedWorksRaw as unknown as (SearchApprovedWorkDoc & Record<string, unknown>)[]).map((w: SearchApprovedWorkDoc & Record<string, unknown>) => {
            const pkgInfo = workNameToPkgInfo.get(normalizeString(w.workName));
            return {
                ...w,
                _id: w._id.toString(),
                packageName: pkgInfo ? pkgInfo.packageName : null,
                packageId: pkgInfo ? pkgInfo._id : null
            };
        });
    }

    const searchColumns: Column[] = [
        { key: 'tenderNoticeYear', label: 'Notice Year', width: '6%', cellClassName: 'whitespace-nowrap' },
        { key: 'noticeNo', label: 'Notice No.', width: '6%', cellClassName: 'whitespace-nowrap' },
        { key: 'srNo', label: 'Sr No.', align: 'center', width: '4%', cellClassName: 'whitespace-nowrap' },
        { key: 'tenderId', label: 'Tender ID', width: '8%', cellClassName: 'whitespace-nowrap' },
        { 
            key: 'packageName', 
            label: 'Package Name', 
            width: '13%',
            render: (row) => (
                <div className="flex flex-col gap-1">
                    {row.packageId ? (
                        <Link href={`/packages/${row.packageId}`} className="text-emerald-600 hover:underline font-semibold break-words">
                            {row.packageName}
                        </Link>
                    ) : (
                        <span className="break-words font-medium text-slate-700">{row.packageName}</span>
                    )}
                </div>
            ) 
        },
        { 
            key: 'approvedWorks', 
            label: 'Approved Works', 
            width: '14%',
            render: (row) => row.approvedWorks.length > 0 ? (
                <div className="space-y-1">
                    {row.approvedWorks.map((work: string, idx: number) => (
                        <div key={idx} className="text-xs leading-tight">
                            {idx + 1}. {work}
                        </div>
                    ))}
                </div>
            ) : <span className="text-slate-400 italic">No works found</span>
        },
        { key: 'contractorName', label: 'Contractor Name', width: '9%', cellClassName: 'break-words' },
        { 
            key: 'proposalDate',
            cellClassName: 'whitespace-nowrap',
            label: 'Proposal Date', 
            width: '8%',
            render: (row) => row.proposalDate === 'Not Required' ? (
                <span className="text-slate-500 italic font-semibold whitespace-normal">Not Required</span>
            ) : <span className="text-slate-600">{formatShortDate(row.proposalDate)}</span> 
        },
        { 
            key: 'tenderApprovalDate',
            cellClassName: 'whitespace-nowrap',
            label: 'Approval Date', 
            width: '8%',
            render: (row) => row.tenderApprovalDate === 'Not Required' ? (
                <span className="text-slate-500 italic font-semibold whitespace-normal">Not Required</span>
            ) : <span className="text-slate-600">{formatShortDate(row.tenderApprovalDate)}</span> 
        },
        { 
            key: 'acceptanceLetterDate',
            cellClassName: 'whitespace-nowrap',
            label: 'Acceptance Date', 
            width: '8%',
            render: (row) => <span className="text-slate-600">{formatShortDate(row.acceptanceLetterDate)}</span>  
        },
        { 
            key: 'workOrderDate',
            cellClassName: 'whitespace-nowrap',
            label: 'Work Order Date', 
            width: '8%',
            render: (row) => <span className="text-slate-600">{formatShortDate(row.workOrderDate)}</span>  
        },
        {
            key: 'status',
            label: 'Status',
            width: '8%',
            render: (row) => <Badge tone={toneForTenderStatus(row.status)}>{row.status}</Badge>,
        }
    ];

    return (
        <div className="min-h-screen bg-slate-50/50 p-4 sm:p-8 space-y-12">
            <div className="max-w-[100%] mx-auto space-y-12">
                {/* Advanced Search */}
                <div className="bg-white p-6 shadow-sm rounded-xl border border-slate-100 space-y-4">
                    <div className="flex items-center gap-3">
                        <div className="bg-emerald-600 p-2 rounded-xl shadow-sm">
                            <Search className="h-5 w-5 text-white" />
                        </div>
                        <div className="flex flex-col gap-0.5">
                            <h2 className="text-lg font-bold text-slate-800 tracking-tight">Search Works & Tenders</h2>
                            <p className="text-xs text-slate-500 font-medium">Find any approved work, package, or tender across the division</p>
                        </div>
                    </div>
                    <div className="w-full">
                        <Suspense fallback={<div className="h-10 bg-slate-200 animate-pulse rounded-md" />}>
                            <SearchBar placeholder="Type a work name, package name, or tender ID…" />
                        </Suspense>
                    </div>
                    <p className="text-xs text-slate-400 font-medium">
                        Case-insensitive partial match on work name, package name, or tender ID — results appear below in Tenders & Packages and Approved Works tables. Clear the box to hide results.
                    </p>
                </div>

                {/* Search Results Section */}
                {searchQuery && (
                    <div className="bg-white p-6 shadow-sm rounded-xl border border-slate-100 space-y-6">
                        <div className="border-b border-slate-100 pb-3">
                            <h2 className="text-xl font-extrabold text-slate-800 tracking-tight">Search Results</h2>
                            <p className="text-xs text-slate-400 font-semibold mt-0.5">Matching results for &quot;{searchQuery}&quot;</p>
                        </div>

                        {/* Matching Tenders & Packages Table */}
                        <div className="space-y-3">
                            <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">Matching Tenders & Packages</h3>
                            <DataTable 
                                columns={searchColumns} 
                                data={searchResultsData} 
                                emptyMessage="No matching tenders or packages found."
                                exportFilename="Tenders_Search_Results.xlsx"
                                fixedLayout
                                minWidth={1040}
                            />
                        </div>

                        {/* Matching Approved Works Table */}
                        <div className="space-y-3 pt-4 border-t border-slate-100">
                            <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">Matching Approved Works</h3>
                            <DataTable 
                                columns={searchApprovedWorksColumns} 
                                data={searchApprovedWorksData} 
                                emptyMessage="No matching approved works found."
                                exportFilename="Approved_Works_Search_Results.xlsx"
                                fixedLayout
                                minWidth={820}
                            />
                        </div>
                    </div>
                )}

                {/* Pending Works Summary */}
                <div className="bg-white p-6 shadow-sm rounded-xl border border-slate-100 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                            <h2 className="text-lg font-bold text-slate-800 tracking-tight">Pending Works Summary</h2>
                            <p className="text-xs text-slate-500 font-medium">
                                Road and Structure works and packages only{selectedYear ? ` · Year of Approval: ${selectedYear}` : ''}
                            </p>
                        </div>
                        <PendingWorksYearFilter years={yearsOfApproval} selectedYear={selectedYear} />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {summaryCards.map((card) => (
                            <Link
                                key={card.label}
                                href={card.href}
                                className={`flex flex-col gap-1 rounded-xl border p-4 transition-colors hover:bg-slate-50 ${statToneClasses[card.tone]}`}
                            >
                                <span className="text-xs font-semibold text-slate-500 leading-snug">{card.label}</span>
                                <span className="text-2xl font-black tabular-nums">{card.value.toLocaleString('en-IN')}</span>
                                <span className="text-[11px] font-medium text-slate-400">View details</span>
                            </Link>
                        ))}
                    </div>
                </div>

            </div>
        </div>
    );
}
