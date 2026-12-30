'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
    ArrowLeft, Save, Edit2, Plus, Trash2, CheckCircle2, XCircle, X, Loader2, 
    FileText, Check, ChevronDown, ChevronUp, Printer, 
    Receipt, Eye, AlertCircle, ClipboardCheck,
    FileSpreadsheet, Upload, CreditCard, TrendingUp, Clock
} from 'lucide-react';
import { parseDateStr, formatDate, formatDateForInput, formatShortDate, getISTCalendar, IST_OFFSET_MS } from '@/lib/dateUtils';
import SearchableSelect from '@/components/SearchableSelect';
import BillForm from '@/components/BillForm';
import ProgressSection from '@/components/ProgressSection';

const blobViewUrl = (url?: string) =>
    url && url.startsWith('http') ? `/api/blob?url=${encodeURIComponent(url)}` : url || '#';

const formatInputDateIST = (d: Date | string | number | null | undefined): string => {
    if (!d) return '';
    const date = new Date(d);
    if (isNaN(date.getTime())) return '';
    const { year, month, day } = getISTCalendar(date);
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

const formatDisplayDateIST = (d: Date | string | number | null | undefined): string => {
    if (!d) return '-';
    const date = new Date(d);
    return isNaN(date.getTime()) ? '-' : date.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' });
};

const addMonthsDateIST = (date: Date, months: number): Date => {
    const { year, month, day } = getISTCalendar(date);
    const total = year * 12 + (month - 1) + months;
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1, Math.min(day, lastDay)) - IST_OFFSET_MS);
};

const monsoonEndDateIST = (date: Date, count: number): Date => {
    const { year, month, day } = getISTCalendar(date);
    const firstMonsoonYear = (month < 9 || (month === 9 && day <= 30)) ? year : year + 1;
    return new Date(Date.UTC(firstMonsoonYear + count - 1, 8, 30) - IST_OFFSET_MS);
};

const calculateDlpEndDateInput = (
    completionDate: Date | string | null | undefined,
    tenderAmount?: number | string,
    workType?: string,
): string => {
    const date = completionDate ? new Date(completionDate) : null;
    if (!date || isNaN(date.getTime())) return '';
    const amount = Number(tenderAmount || 0);
    const later = (a: Date, b: Date) => (a.getTime() >= b.getTime() ? a : b);
    let end: Date;
    if (String(workType || '').toLowerCase().includes('building')) {
        end = later(addMonthsDateIST(date, 48), monsoonEndDateIST(date, 4));
    } else if (amount > 10000000) {
        end = later(addMonthsDateIST(date, 36), monsoonEndDateIST(date, 3));
    } else if (amount > 50000) {
        end = later(addMonthsDateIST(date, 12), monsoonEndDateIST(date, 1));
    } else {
        end = addMonthsDateIST(date, 3);
    }
    return formatInputDateIST(end);
};

const SD_BILL_COMPLETION_REFUND = 'Security Deposit deducted from Bill — 50% is releasable on Date of Completion (Actual)';
const SD_BILL_DLP_REFUND = 'Security Deposit deducted from Bill — 50% is releasable on end of Defect Liability Period';

const DEPOSIT_REFUND_TYPES = [
    'Security Deposit',
    'Additional SD',
    SD_BILL_COMPLETION_REFUND,
    SD_BILL_DLP_REFUND,
    'Free Maintenance Deposit',
    'Asphalt Deposit',
    'Core Sample Deposit',
    'TPI',
    'Time Limit Deposit',
    'Testing Charges',
    'Other Deposit',
    'Other Deposit 2',
    'Excess / Extra Items',
    'Administrative Approval',
    'Withheld Deposit',
] as const;

type DepositRefundType = (typeof DEPOSIT_REFUND_TYPES)[number];

const WORK_ORDER_REFUND_FIELD: Partial<Record<DepositRefundType, keyof WorkOrderDoc>> = {
    'Security Deposit': 'securityDepositAmount',
    'Additional SD': 'additionalSecurityDepositAmount',
};

const BILL_REFUND_FIELD: Partial<Record<DepositRefundType, keyof BillRef>> = {
    [SD_BILL_COMPLETION_REFUND]: 'securityDeposit',
    [SD_BILL_DLP_REFUND]: 'securityDeposit',
    'Free Maintenance Deposit': 'freeMaintenanceDeposit',
    'Asphalt Deposit': 'asphaltDeposit',
    'Core Sample Deposit': 'coreSampleDeposit',
    'TPI': 'tpi',
    'Time Limit Deposit': 'timeLimitDeposit',
    'Testing Charges': 'testingCharges',
    'Other Deposit': 'otherDeposit',
    'Other Deposit 2': 'otherDeposit2',
    'Excess / Extra Items': 'excessExtraAmount',
    'Administrative Approval': 'adminApprovalAmount',
    'Withheld Deposit': 'withheldDeposit',
};

const PACKAGE_TABS = ['Package', 'DTP', 'Tender', 'Approval', 'LOA', 'Work Order', 'Progress', 'BOQ', 'Bills', 'Proposals', 'Refund'] as const;
type PackageTab = (typeof PACKAGE_TABS)[number];

interface PkgWorkEntry {
    workId?: string | { _id?: string; workName?: string; tsAmount?: number | string } | null;
    workName?: string;
    amount?: number | string;
    tsNotRequired?: boolean;
    jobNumberApprovalDate?: string;
}

interface ApprovedWorkRef {
    _id?: string;
    workName?: string;
    subDivision?: string;
    workType?: string;
    budgetHead?: string;
    jobNumberAmount?: number | string;
    approvalYear?: string;
    jobNumberApprovalDate?: string;
}

interface PackageDoc {
    _id?: string;
    packageId?: number;
    packageName?: string;
    subDivision?: string;
    workType?: string;
    buildingType?: string;
    budgetHead?: string;
    dtpConsultant?: string;
    committee?: string;
    committeeDate?: string;
    works?: PkgWorkEntry[];
}

interface DtpDoc {
    _id?: string;
    dtpSendingNo?: string;
    dtpSendingDate?: string;
    dtpApprovingAuthority?: string;
    dtpApprovalNo?: string;
    dtpApprovalDate?: string;
    tenderAmount?: number | string;
    remarks?: string;
}

interface BidderEntry {
    rank?: string;
    contractorName?: string;
    aboveBelow?: string;
    percentage?: number | string;
    totalAmount?: number | string;
    tenderFeeBankName?: string;
    tenderFeeDdNo?: string;
    tenderFeeDdDate?: string;
    tenderFeeDdAmount?: number | string;
    tenderFeeChallanDate?: string;
}

interface TenderDoc {
    _id?: string;
    packageId?: string;
    packageName?: string;
    tenderId?: string;
    tenderNoticeYear?: string;
    noticeNo?: string;
    srNo?: string;
    trialNo?: number | string;
    tenderCreationDate?: string;
    lastDateOfSubmission?: string;
    tenderOpeningDate?: string;
    tenderValidityDate?: string;
    reInvite?: boolean;
    cancelled?: boolean;
    cancellationReason?: string;
    contractorId?: string;
    contractorName?: string;
    contractPrice?: number | string;
    estimatedAmount?: number | string;
    aboveBelowPercentage?: number | string;
    aboveBelowInWord?: string;
    remarks?: string;
    bidders?: BidderEntry[];
    workDurationMonths?: number | string;
    securityDepositAmount?: number | string;
}

interface BoqItemEntry {
    itemNo?: string;
    description?: string;
    quantity?: number | string;
    unit?: string;
    rate?: number | string;
    amount?: number | string;
    itemType?: string;
}

interface BoqDoc {
    _id?: string;
    items?: BoqItemEntry[];
    totalAmount?: number | string;
}

interface ApprovalDoc {
    _id?: string;
    tenderId?: string;
    notRequired?: boolean;
    proposalDate?: string;
    tenderApprovalOffice?: string;
    tenderApprovalNo?: string;
    tenderApprovalDate?: string;
}

interface LoaNoticeEntry {
    _id?: string;
    wsNo?: string;
    noticeDate?: string | null;
}

interface LoaDoc {
    _id?: string;
    tenderId?: string;
    stampDuty?: number | string;
    defectLiabilityPeriod?: string;
    workDurationMonths?: number | string;
    acceptanceLetterWorksheetNo?: string;
    acceptanceLetterDate?: string;
    notices?: LoaNoticeEntry[];
}

interface WorkOrderDoc {
    _id?: string;
    loaId?: string;
    notRequired?: boolean;
    agreementYear?: string;
    agreementNo?: string;
    agreementDate?: string | null;
    securityDepositType?: string;
    securityDepositBankName?: string;
    securityDepositNumber?: string;
    securityDepositAmount?: number | string;
    securityDepositDate?: string;
    additionalSecurityDepositType?: string;
    additionalSecurityDepositBankName?: string;
    additionalSecurityDepositNumber?: string;
    additionalSecurityDepositAmount?: number | string;
    additionalSecurityDepositDate?: string;
    workOrderWorksheetNo?: string;
    workOrderDate?: string;
    timeLimitStartsFrom?: string;
    workDurationMonths?: number | string;
    stipulatedCompletionDate?: string;
    fileSentOnDate?: string;
    potakaNo?: string;
}

interface BillRef {
    _id?: string;
    billType?: string;
    billDate?: string;
    runningBillNumber?: string | number;
    lastRecordEntryDate?: string;
    actualCompletionDate?: string;
    grossAmount?: number | string;
    totalDeduction?: number | string;
    netPaidAmount?: number | string;
    securityDeposit?: number | string;
    freeMaintenanceDeposit?: number | string;
    asphaltDeposit?: number | string;
    coreSampleDeposit?: number | string;
    tpi?: number | string;
    esmp?: number | string;
    timeLimitDeposit?: number | string;
    testingCharges?: number | string;
    otherDeposit?: number | string;
    otherDepositLabel?: string;
    otherDeposit2?: number | string;
    otherDeposit2Label?: string;
    excessExtraAmount?: number | string;
    adminApprovalAmount?: number | string;
    withheldDeposit?: number | string;
}

interface ExcessProposalDoc {
    _id?: string;
    proposalNo?: string;
    proposalDate?: string;
    pdfUrl?: string;
    fileName?: string;
    fileSize?: number | string;
    remarks?: string;
    status?: string;
}

interface TimeLimitProposalDoc {
    _id?: string;
    proposalNo?: string;
    proposalDate?: string;
    pdfUrl?: string;
    fileName?: string;
    fileSize?: number | string;
    remarks?: string;
    status?: string;
}

interface DepositRefundDoc {
    _id?: string;
    refundType?: string;
    packageId?: string;
    workOrderId?: string;
    orderNo?: string;
    orderDate?: string;
    applicationRef?: string;
    applicationDate?: string;
    actualCompletionDate?: string;
    releasableOn?: string;
    releasedOn?: string;
    bankName?: string;
    fdrNumber?: string;
    fdrDate?: string;
    amount?: number | string;
    status?: string;
    remarks?: string;
}

interface ParsedBidderEntry {
    rank?: string;
    contractorName?: string;
    aboveBelow?: string;
    percentage?: number | string;
    totalAmount?: number | string;
}

interface ParsedTenderInfo {
    tenderId?: string;
    noticeYear?: string;
    noticeNo?: string;
    srNo?: string;
    estimatedAmount?: number | string;
}

interface BankEntry {
    _id: string;
    name?: string;
    [key: string]: string | undefined;
}

interface AgencyEntry {
    _id: string;
    name?: string;
    proprietorName?: string;
    address?: string;
    mobileNo?: string;
    agencyType?: string;
    gstNo?: string;
    [key: string]: string | undefined;
}

interface TechnicalSanctionRef {
    _id?: string;
    workName?: string;
    tsDate?: string;
    tsAmount?: number | string;
}

interface PackageListEntry {
    _id?: string;
    works?: PkgWorkEntry[];
}

interface PkgFormState {
    packageName?: string;
    subDivision?: string;
    workType?: string;
    buildingType?: string;
    dtpConsultant?: string;
    works?: PkgWorkEntry[];
    budgetHead?: string;
    committee?: string;
    committeeDate?: string;
}

interface DtpFormState {
    tsId?: string;
    dtpSendingNo?: string;
    dtpSendingDate?: string;
    dtpApprovingAuthority?: string;
    dtpApprovalNo?: string;
    dtpApprovalDate?: string;
    tenderAmount?: number | string;
    remarks?: string;
}

interface TenderFormState {
    packageId?: string;
    packageName?: string;
    tenderId?: string;
    tenderNoticeYear?: string;
    noticeNo?: string;
    srNo?: string;
    trialNo?: number | string;
    tenderCreationDate?: string;
    lastDateOfSubmission?: string;
    tenderOpeningDate?: string;
    tenderValidityDate?: string;
    reInvite?: boolean;
    cancelled?: boolean;
    cancellationReason?: string;
    contractorName?: string;
    contractPrice?: number | string;
    estimatedAmount?: number | string;
    aboveBelowPercentage?: number | string;
    aboveBelowInWord?: string;
    remarks?: string;
    bidders?: BidderEntry[];
}

interface ApprovalFormState {
    tenderId?: string;
    notRequired?: boolean;
    proposalDate?: string;
    tenderApprovalOffice?: string;
    tenderApprovalNo?: string;
    tenderApprovalDate?: string;
}

interface LoaFormState {
    tenderId?: string;
    stampDuty?: number | string;
    defectLiabilityPeriod?: string;
    workDurationMonths?: number | string;
    acceptanceLetterWorksheetNo?: string;
    acceptanceLetterDate?: string;
}

interface NoticeFormState {
    wsNo?: string;
    noticeDate?: string;
}

interface WoFormState {
    loaId?: string;
    notRequired?: boolean;
    agreementYear?: string;
    agreementNo?: string;
    agreementDate?: string | null;
    securityDepositType?: string;
    securityDepositBankName?: string;
    securityDepositNumber?: string;
    securityDepositAmount?: number | string;
    securityDepositDate?: string;
    additionalSecurityDepositType?: string;
    additionalSecurityDepositBankName?: string;
    additionalSecurityDepositNumber?: string;
    additionalSecurityDepositAmount?: number | string;
    additionalSecurityDepositDate?: string;
    workOrderWorksheetNo?: string;
    workOrderDate?: string;
    timeLimitStartsFrom?: string;
    workDurationMonths?: number | string;
    stipulatedCompletionDate?: string;
    fileSentOnDate?: string;
    potakaNo?: string;
}

interface AdditionalSdFormState {
    _id?: string;
    packageId?: string;
    workOrderId?: string;
    refundType?: string;
    orderNo?: string;
    orderDate?: string;
    applicationRef?: string;
    applicationDate?: string;
    actualCompletionDate?: string;
    releasableOn?: string;
    releasedOn?: string;
    asdType?: string;
    bankName?: string;
    fdrNumber?: string;
    fdrDate?: string;
    amount?: number | string;
    status?: string;
}

interface BoqFormState {
    items: BoqItemEntry[];
    totalAmount: number | string;
}

interface PackageDetailClientProps {
    packageId: string;
    pkg: PackageDoc;
    approvedWorks: ApprovedWorkRef[];
    dtp: DtpDoc;
    tender: TenderDoc;
    tenders?: TenderDoc[];
    boq: BoqDoc;
    approval: ApprovalDoc;
    loa: LoaDoc;
    workOrder: WorkOrderDoc;
    bills: BillRef[];
    excessProposals?: ExcessProposalDoc[];
    timeLimitProposals?: TimeLimitProposalDoc[];
    depositRefunds?: DepositRefundDoc[];
    maxAgreementNos?: Record<string, number>;
}

type SectionType = 'package' | 'dtp' | 'tender' | 'boq' | 'approval' | 'loa' | 'loaNotice' | 'workOrder' | 'bills' | 'depositRefund';

export default function PackageDetailClient({
    packageId,
    pkg: initialPkg,
    approvedWorks,
    dtp: initialDtp,
    tender: initialTender,
    tenders: initialTenders = [],
    boq: initialBoq,
    approval: initialApproval,
    loa: initialLoa,
    workOrder: initialWorkOrder,
    bills: initialBills,
    excessProposals: initialExcessProposals = [],
    timeLimitProposals: initialTimeLimitProposals = [],
    depositRefunds: initialDepositRefunds = [],
    maxAgreementNos = {},
}: PackageDetailClientProps) {
    const router = useRouter();

    // States for data
    const [pkg, setPkg] = useState(initialPkg);
    const [dtp, setDtp] = useState(initialDtp);
    const [tender, setTender] = useState(initialTender);
    const [tenders, setTenders] = useState<TenderDoc[]>(initialTenders || []);
    const [selectedTrialId, setSelectedTrialId] = useState<string | null>(null);
    const [boq, setBoq] = useState(initialBoq);
    const [isBoqExpanded, setIsBoqExpanded] = useState<boolean>(false);
    const [boqForm, setBoqForm] = useState<BoqFormState>({ items: [], totalAmount: 0 });
    const [parsingBoq, setParsingBoq] = useState(false);
    const [approval, setApproval] = useState(initialApproval);
    const [loa, setLoa] = useState(initialLoa);
    const [workOrder, setWorkOrder] = useState(initialWorkOrder);
    const [bills, setBills] = useState(initialBills);
    const [excessProposals, setExcessProposals] = useState<ExcessProposalDoc[]>(initialExcessProposals || []);
    const [timeLimitProposals, setTimeLimitProposals] = useState<TimeLimitProposalDoc[]>(initialTimeLimitProposals || []);
    const [depositRefunds, setDepositRefunds] = useState<DepositRefundDoc[]>(initialDepositRefunds || []);

    const additionalSdRefund = useMemo(() => {
        return depositRefunds.find((dr) => dr.refundType === 'Additional SD') || null;
    }, [depositRefunds]);

    const finalBillForRefund = useMemo(() => bills?.find((b) => b.billType === 'Final') || null, [bills]);
    const dlpEndsOn = formatDisplayDateIST(
        calculateDlpEndDateInput(finalBillForRefund?.actualCompletionDate, tender?.estimatedAmount ?? tender?.contractPrice, pkg?.workType)
    );

    const [additionalSdForm, setAdditionalSdForm] = useState<AdditionalSdFormState>({
        orderNo: '',
        orderDate: formatInputDateIST(new Date()),
        applicationRef: '',
        applicationDate: '',
        actualCompletionDate: '',
        releasableOn: '',
        releasedOn: '',
        asdType: '',
        bankName: '',
        fdrNumber: '',
        fdrDate: '',
        amount: '',
        status: 'Pending',
    });

    // Excess Proposal modal states
    const [isExcessModalOpen, setIsExcessModalOpen] = useState(false);
    const [editingExcessProposal, setEditingExcessProposal] = useState<ExcessProposalDoc | null>(null);
    const [uploadingExcessPdf, setUploadingExcessPdf] = useState(false);
    const [savingExcessProposal, setSavingExcessProposal] = useState(false);
    const [deletingExcessId, setDeletingExcessId] = useState<string | null>(null);
    const [excessForm, setExcessForm] = useState({
        proposalNo: '',
        proposalDate: new Date().toISOString().split('T')[0],
        pdfUrl: '',
        fileName: '',
        fileSize: 0,
        remarks: '',
        status: 'Submitted',
    });

    // Time Limit Proposal modal states
    const [isTimeLimitModalOpen, setIsTimeLimitModalOpen] = useState(false);
    const [editingTimeLimitProposal, setEditingTimeLimitProposal] = useState<TimeLimitProposalDoc | null>(null);
    const [uploadingTimeLimitPdf, setUploadingTimeLimitPdf] = useState(false);
    const [savingTimeLimitProposal, setSavingTimeLimitProposal] = useState(false);
    const [deletingTimeLimitId, setDeletingTimeLimitId] = useState<string | null>(null);
    const [timeLimitForm, setTimeLimitForm] = useState({
        proposalNo: '',
        proposalDate: new Date().toISOString().split('T')[0],
        pdfUrl: '',
        fileName: '',
        fileSize: 0,
        remarks: '',
        status: 'Submitted',
    });

    // Active edit section
    const [editingSection, setEditingSection] = useState<SectionType | null>(null);
    const [activeTab, setActiveTab] = useState<PackageTab>('Package');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const tab = new URLSearchParams(window.location.search).get('tab');
        if (tab && (PACKAGE_TABS as readonly string[]).includes(tab)) {
            setActiveTab(tab as PackageTab);
        }
    }, []);

    // Toast notification state
    const [toast, setToast] = useState<{ visible: boolean; type: 'success' | 'error'; message: string }>({
        visible: false,
        type: 'success',
        message: '',
    });

    const showToast = useCallback((type: 'success' | 'error', message: string) => {
        setToast({ visible: true, type, message });
        setTimeout(() => {
            setToast(prev => ({ ...prev, visible: false }));
        }, 3000);
    }, []);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const urlParams = new URLSearchParams(window.location.search);
            if (urlParams.get('openBill') === 'true' || window.location.hash === '#bill-form-section') {
                setIsBillModalOpen(true);
                setTimeout(() => {
                    const el = document.getElementById('package-bill-form-section');
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                }, 200);
            }
        }
    }, []);

    const findApprovedWork = useCallback((workName: string | undefined) => {
        if (!approvedWorks || !workName) return null;
        const normalize = (s: string | undefined) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const target = normalize(workName);
        return approvedWorks.find((aw) => normalize(aw.workName) === target);
    }, [approvedWorks]);

    const displayedSubDivision = useMemo(() => {
        if (pkg.subDivision) return pkg.subDivision;
        const firstWorkName = pkg.works && pkg.works[0]?.workName;
        if (firstWorkName) {
            const aw = findApprovedWork(firstWorkName);
            if (aw?.subDivision) return aw.subDivision;
        }
        return '';
    }, [pkg, findApprovedWork]);

    const displayedWorkType = useMemo(() => {
        if (pkg.workType) return pkg.workType;
        const firstWorkName = pkg.works && pkg.works[0]?.workName;
        if (firstWorkName) {
            const aw = findApprovedWork(firstWorkName);
            if (aw?.workType) return aw.workType;
        }
        return '';
    }, [pkg, findApprovedWork]);

    const isBuildingWork = /^build/i.test(displayedWorkType || '') || !!pkg.buildingType;

    // Form states
    const [pkgForm, setPkgForm] = useState<PkgFormState>({});
    const [dtpForm, setDtpForm] = useState<DtpFormState>({});
    const [tenderForm, setTenderForm] = useState<TenderFormState>({});
    const [approvalForm, setApprovalForm] = useState<ApprovalFormState>({});
    const [loaForm, setLoaForm] = useState<LoaFormState>({});
    const [noticeForm, setNoticeForm] = useState<NoticeFormState>({});
    const [editingNoticeIndex, setEditingNoticeIndex] = useState<number | 'new' | null>(null);
    const [woForm, setWoForm] = useState<WoFormState>({});

    const NOTICE_ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
    const noticeOrdinal = (i: number) => NOTICE_ORDINALS[i] || `${i + 1}th`;

    // Helper to determine if tender approval is not required based on tender amount or contract price
    const isTenderApprovalNotRequired = useMemo(() => {
        if (!tender) return false;
        const tenderAmt = tender.estimatedAmount !== undefined && tender.estimatedAmount !== null 
            ? Number(tender.estimatedAmount) 
            : Number(tender.contractPrice || 0);
        return tenderAmt > 0 && tenderAmt < 5000000;
    }, [tender]);

    // Dropdown dependency states
    const [banks, setBanks] = useState<BankEntry[]>([]);
    const [agencies, setAgencies] = useState<AgencyEntry[]>([]);
    const [buildingTypeOptions, setBuildingTypeOptions] = useState<string[]>([]);
    const [isAddingNewBuildingType, setIsAddingNewBuildingType] = useState(false);
    const [newBuildingTypeValue, setNewBuildingTypeValue] = useState('');
    const [budgetHeadOptions, setBudgetHeadOptions] = useState<string[]>([]);
    const [isAddingNewBudgetHead, setIsAddingNewBudgetHead] = useState(false);
    const [newBudgetHeadValue, setNewBudgetHeadValue] = useState('');
    const [isBankModalOpen, setIsBankModalOpen] = useState(false);
    const [newBankName, setNewBankName] = useState('');
    const [bankSaving, setBankSaving] = useState(false);
    const [activeBankField, setActiveBankField] = useState<'security' | 'additional'>('security');

    const [isContractorModalOpen, setIsContractorModalOpen] = useState(false);
    const [newContractor, setNewContractor] = useState({
        name: '', proprietorName: '', address: '', mobileNo: '', agencyType: '', gstNo: ''
    });
    const [editingContractorId, setEditingContractorId] = useState<string | null>(null);
    const [contractorSaving, setContractorSaving] = useState(false);
    const [selectedAgencyId, setSelectedAgencyId] = useState<string | null>(null);


    // Package Edit Works States
    const [availableWorks, setAvailableWorks] = useState<TechnicalSanctionRef[]>([]);
    const [allPackagesData, setAllPackagesData] = useState<PackageListEntry[]>([]);
    const [tsNotRequiredCheckbox, setTsNotRequiredCheckbox] = useState(false);
    const [currentSelectionId, setCurrentSelectionId] = useState('');

    // Tender Fee Modal States
    const [isTenderFeeModalOpen, setIsTenderFeeModalOpen] = useState(false);
    const [tenderFeeBidders, setTenderFeeBidders] = useState<BidderEntry[]>([]);
    const [savingTenderFee, setSavingTenderFee] = useState(false);

    // Bill Modal States
    const [isBillModalOpen, setIsBillModalOpen] = useState(false);
    const [isReTenderModalOpen, setIsReTenderModalOpen] = useState(false);
    const [reTenderReason, setReTenderReason] = useState('');
    const [editingBill, setEditingBill] = useState<BillRef | null>(null);
    // PDF Parse States
    const [parsingTenderPdf, setParsingTenderPdf] = useState(false);
    const [parsedBidders, setParsedBidders] = useState<ParsedBidderEntry[]>([]);
    const [parsedTenderInfo, setParsedTenderInfo] = useState<ParsedTenderInfo | null>(null);
    const [isBiddersModalOpen, setIsBiddersModalOpen] = useState(false);

    // Sync state with props
    useEffect(() => {
        setPkg(initialPkg);
        setDtp(initialDtp);
        setTender(initialTender);
        setTenders(initialTenders || []);
        setApproval(initialApproval);
        setLoa(initialLoa);
        setWorkOrder(initialWorkOrder);
        setBills(initialBills);
        setExcessProposals(initialExcessProposals || []);
        setTimeLimitProposals(initialTimeLimitProposals || []);
        setDepositRefunds(initialDepositRefunds || []);
    }, [initialPkg, initialDtp, initialTender, initialTenders, initialApproval, initialLoa, initialWorkOrder, initialBills, initialExcessProposals, initialTimeLimitProposals, initialDepositRefunds]);

    // Sync selectedTrialId state when active tender or tenders change
    useEffect(() => {
        if (tender?._id) {
            setSelectedTrialId(tender._id);
        } else if (tenders && tenders.length > 0) {
            setSelectedTrialId(tenders[0]._id || null);
        } else {
            setSelectedTrialId(null);
        }
    }, [tender, tenders]);

    // Fetch banks & agencies & building types
    useEffect(() => {
        const fetchDeps = async () => {
            try {
                const [bankRes, agencyRes, buildingRes] = await Promise.all([
                    fetch('/api/banks'),
                    fetch('/api/agencies'),
                    fetch('/api/metadata/building-types')
                ]);
                const bankData = await bankRes.json();
                const agencyData = await agencyRes.json();
                if (bankData.success) setBanks(bankData.data);
                if (agencyData.success) setAgencies(agencyData.data);

                if (buildingRes.ok) {
                    const dbBuildingTypes = await buildingRes.json();
                    const DEFAULT_BUILDING_TYPES = [
                        "Residential",
                        "Non-Residential",
                        "Hospital",
                        "School",
                        "Office"
                    ];
                    const initialBuildingType = pkg.buildingType ? [pkg.buildingType] : [];
                    const combined = Array.from(new Set([...DEFAULT_BUILDING_TYPES, ...initialBuildingType, ...dbBuildingTypes])).sort();
                    setBuildingTypeOptions(combined);
                }

                const budgetRes = await fetch('/api/metadata/budget-heads');
                if (budgetRes.ok) {
                    const dbBudgetHeads = await budgetRes.json();
                    const initialBudgetHead = pkg.budgetHead ? [pkg.budgetHead] : [];
                    const combined = Array.from(new Set([...initialBudgetHead, ...dbBudgetHeads])).filter(Boolean).sort();
                    setBudgetHeadOptions(combined as string[]);
                }
            } catch (err) {
                console.error("Failed to load drop down details", err);
            }
        };
        fetchDeps();
    }, [pkg.buildingType, pkg.budgetHead]);

    // Get unassigned Technical Sanctions for Package Edit mode
    const fetchAvailableWorks = async () => {
        try {
            const [resTS, resPackages] = await Promise.all([
                fetch('/api/technical-sanctions'),
                fetch('/api/packages?limit=1000')
            ]);
            const dataTS = await resTS.json();
            const dataPackages = await resPackages.json();

            if (dataTS.success && dataPackages.success) {
                const assignedWorkIds = new Set<string>();
                dataPackages.data
                    .filter((p: PackageListEntry) => p._id !== packageId)
                    .forEach((p: PackageListEntry) => {
                        if (p.works && Array.isArray(p.works)) {
                            p.works.forEach((w: PkgWorkEntry) => {
                                if (w.workId) assignedWorkIds.add(String(w.workId));
                            });
                        }
                    });

                setAllPackagesData(dataPackages.data);
                const givenTS = dataTS.data.filter((ts: TechnicalSanctionRef) => 
                    ts.tsDate && 
                    ts.tsAmount && 
                    !assignedWorkIds.has(String(ts._id))
                );
                setAvailableWorks(givenTS);
            }
        } catch (error) {
            console.error("Failed to fetch available works", error);
        }
    };

    const handleBuildingTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        if (e.target.value === 'ADD_NEW') {
            setIsAddingNewBuildingType(true);
        } else {
            setPkgForm((prev) => ({ ...prev, buildingType: e.target.value }));
        }
    };

    const handleAddNewBuildingType = () => {
        if (newBuildingTypeValue.trim()) {
            const val = newBuildingTypeValue.trim();
            if (!buildingTypeOptions.includes(val)) {
                setBuildingTypeOptions(prev => [...prev, val].sort());
            }
            setPkgForm((prev) => ({ ...prev, buildingType: val }));
            setIsAddingNewBuildingType(false);
            setNewBuildingTypeValue('');
        }
    };

    const cancelAddNewBuildingType = () => {
        setIsAddingNewBuildingType(false);
        setNewBuildingTypeValue('');
    };

    const handleBudgetHeadChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        if (e.target.value === 'ADD_NEW') {
            setIsAddingNewBudgetHead(true);
        } else {
            setPkgForm((prev) => ({ ...prev, budgetHead: e.target.value }));
        }
    };

    const handleAddNewBudgetHead = () => {
        if (newBudgetHeadValue.trim()) {
            const val = newBudgetHeadValue.trim();
            if (!budgetHeadOptions.includes(val)) {
                setBudgetHeadOptions(prev => [...prev, val].sort());
            }
            setPkgForm((prev) => ({ ...prev, budgetHead: val }));
            setIsAddingNewBudgetHead(false);
            setNewBudgetHeadValue('');
        }
    };

    const cancelAddNewBudgetHead = () => {
        setIsAddingNewBudgetHead(false);
        setNewBudgetHeadValue('');
    };

    // Auto-inherit Budget Head from selected approved works if same
    useEffect(() => {
        if (!pkgForm.works || pkgForm.works.length === 0 || approvedWorks.length === 0 || editingSection !== 'package') return;

        const normalize = (name: string | undefined) => (name || '').toLowerCase().replace(/\s+/g, ' ').trim();
        
        const matchedBudgetHeads = (pkgForm.works ?? []).map((sw) => {
            const normalizedName = normalize(sw.workName);
            const aw = approvedWorks.find((aw) => normalize(aw.workName) === normalizedName);
            return aw?.budgetHead || null;
        }).filter(Boolean);

        if (matchedBudgetHeads.length > 0) {
            const first = matchedBudgetHeads[0];
            const allSame = matchedBudgetHeads.every((bh) => bh === first);
            if (allSame && first) {
                setPkgForm((prev) => ({ ...prev, budgetHead: first }));
            }
        }
    }, [pkgForm.works, approvedWorks, editingSection]);

    // Toggle Edit Modes
    const handleStartEdit = (section: SectionType, noticeIndex?: number | 'new', refundType?: string) => {
        setEditingSection(section);
        if (section === 'package') {
            fetchAvailableWorks();
            setPkgForm({
                packageName: pkg.packageName || '',
                subDivision: pkg.subDivision || '',
                workType: pkg.workType || '',
                buildingType: pkg.buildingType || '',
                dtpConsultant: pkg.dtpConsultant || '',
                works: pkg.works || [],
                budgetHead: pkg.budgetHead || '',
                committee: pkg.committee || '',
                committeeDate: pkg.committeeDate ? formatDateForInput(pkg.committeeDate) : '',
            });
        } else if (section === 'dtp') {
            setDtpForm({
                tsId: packageId,
                dtpSendingNo: dtp?.dtpSendingNo || '',
                dtpSendingDate: dtp?.dtpSendingDate ? formatDateForInput(dtp.dtpSendingDate) : '',
                dtpApprovingAuthority: dtp?.dtpApprovingAuthority || '',
                dtpApprovalNo: dtp?.dtpApprovalNo || '',
                dtpApprovalDate: dtp?.dtpApprovalDate ? formatDateForInput(dtp.dtpApprovalDate) : '',
                tenderAmount: dtp?.tenderAmount || '',
                remarks: dtp?.remarks || '',
            });
        } else if (section === 'tender') {
            const latestTender = tenders && tenders.length > 0 ? tenders[0] : null;
            const nextTrialNo = latestTender ? (Number(latestTender.trialNo || 1)) + 1 : 1;
            setTenderForm({
                packageId: packageId,
                packageName: pkg.packageName || '',
                tenderId: tender?.tenderId || latestTender?.tenderId || '',
                tenderNoticeYear: tender?.tenderNoticeYear || latestTender?.tenderNoticeYear || '2026-27',
                noticeNo: tender?.noticeNo || latestTender?.noticeNo || '',
                srNo: tender?.srNo || latestTender?.srNo || '',
                trialNo: tender?.trialNo || nextTrialNo,
                tenderCreationDate: tender?.tenderCreationDate ? formatDateForInput(tender.tenderCreationDate) : '',
                lastDateOfSubmission: tender?.lastDateOfSubmission ? formatDateForInput(tender.lastDateOfSubmission) : '',
                tenderOpeningDate: tender?.tenderOpeningDate ? formatDateForInput(tender.tenderOpeningDate) : '',
                tenderValidityDate: tender?.tenderValidityDate ? formatDateForInput(tender.tenderValidityDate) : '',
                reInvite: tender?.reInvite || (latestTender ? true : false),
                cancelled: tender?.cancelled || false,
                cancellationReason: tender?.cancellationReason || '',
                contractorName: tender?.contractorName || '',
                contractPrice: tender?.contractPrice || '',
                aboveBelowPercentage: tender?.aboveBelowPercentage || '',
                aboveBelowInWord: tender?.aboveBelowInWord === 'Equals' ? 'At Par' : (tender?.aboveBelowInWord || 'Below'),
                remarks: tender?.remarks || '',
            });
            const matchAgency = tender?.contractorId
                ? agencies.find(a => a._id === String(tender.contractorId))
                : agencies.find(a => a.name === (tender?.contractorName || ''));
            setSelectedAgencyId(matchAgency?._id || null);
        } else if (section === 'boq') {
            setBoqForm({
                items: boq?.items ? JSON.parse(JSON.stringify(boq.items)) : [],
                totalAmount: boq?.totalAmount || 0
            });
        } else if (section === 'approval') {
            setApprovalForm({
                tenderId: tender?._id || '',
                notRequired: isTenderApprovalNotRequired ? true : (approval?.notRequired || false),
                proposalDate: approval?.proposalDate ? formatDateForInput(approval.proposalDate) : '',
                tenderApprovalOffice: approval?.tenderApprovalOffice || '',
                tenderApprovalNo: approval?.tenderApprovalNo || '',
                tenderApprovalDate: approval?.tenderApprovalDate ? formatDateForInput(approval.tenderApprovalDate) : '',
            });
        } else if (section === 'loa') {
            setLoaForm({
                tenderId: tender?._id || '',
                stampDuty: loa?.stampDuty || '',
                defectLiabilityPeriod: loa?.defectLiabilityPeriod || '12 Months',
                workDurationMonths: loa?.workDurationMonths || tender?.workDurationMonths || '',
                acceptanceLetterWorksheetNo: loa?.acceptanceLetterWorksheetNo || '',
                acceptanceLetterDate: loa?.acceptanceLetterDate ? formatDateForInput(loa.acceptanceLetterDate) : '',
            });
        } else if (section === 'workOrder') {
            const isNotReq = workOrder?.notRequired || false;
            const hasExistingNo = !!workOrder?.agreementNo;
            const defaultYear = workOrder?.agreementYear || '2026-27';
            const defaultNo = isNotReq ? '' : (hasExistingNo
                ? workOrder.agreementNo
                : String((maxAgreementNos[defaultYear] || 0) + 1));

            setWoForm({
                loaId: loa?._id || '',
                notRequired: isNotReq,
                agreementYear: isNotReq ? '' : defaultYear,
                agreementNo: defaultNo,
                agreementDate: workOrder?.agreementDate ? formatDateForInput(workOrder.agreementDate) : '',
                securityDepositType: workOrder?.securityDepositType || 'FDR',
                securityDepositBankName: workOrder?.securityDepositBankName || '',
                securityDepositNumber: workOrder?.securityDepositNumber || '',
                securityDepositAmount: workOrder?.securityDepositAmount || '',
                securityDepositDate: workOrder?.securityDepositDate ? formatDateForInput(workOrder.securityDepositDate) : '',
                additionalSecurityDepositType: workOrder?.additionalSecurityDepositType || 'FDR',
                additionalSecurityDepositBankName: workOrder?.additionalSecurityDepositBankName || '',
                additionalSecurityDepositNumber: workOrder?.additionalSecurityDepositNumber || '',
                additionalSecurityDepositAmount: workOrder?.additionalSecurityDepositAmount || '',
                additionalSecurityDepositDate: workOrder?.additionalSecurityDepositDate ? formatDateForInput(workOrder.additionalSecurityDepositDate) : '',
                workOrderWorksheetNo: workOrder?.workOrderWorksheetNo || '',
                workOrderDate: workOrder?.workOrderDate ? formatDateForInput(workOrder.workOrderDate) : '',
                timeLimitStartsFrom: workOrder?.timeLimitStartsFrom ? formatDateForInput(workOrder.timeLimitStartsFrom) : '',
                workDurationMonths: workOrder?.workDurationMonths || loa?.workDurationMonths || '',
                stipulatedCompletionDate: workOrder?.stipulatedCompletionDate ? formatDateForInput(workOrder.stipulatedCompletionDate) : '',
                fileSentOnDate: workOrder?.fileSentOnDate ? formatDateForInput(workOrder.fileSentOnDate) : '',
                potakaNo: workOrder?.potakaNo || '',
            });
        } else if (section === 'depositRefund') {
            const selectedType = refundType || 'Additional SD';
            const refund = depositRefunds.find((dr) => dr.refundType === selectedType) || null;
            const finalBill = bills?.find((b) => b.billType === 'Final');
            if (selectedType !== 'Additional SD') {
                setAdditionalSdForm({
                    _id: refund?._id || undefined,
                    packageId: packageId,
                    workOrderId: workOrder?._id || undefined,
                    refundType: selectedType,
                    orderNo: refund?.orderNo || '',
                    orderDate: formatInputDateIST(new Date()),
                    releasableOn: selectedType === SD_BILL_DLP_REFUND
                        ? calculateDlpEndDateInput(finalBill?.actualCompletionDate, tender?.estimatedAmount ?? tender?.contractPrice, pkg?.workType)
                        : formatInputDateIST(finalBill?.actualCompletionDate),
                    releasedOn: formatInputDateIST(refund?.releasedOn),
                    amount: refund?.amount ?? '',
                    status: refund?.status || 'Pending',
                });
            } else {
                setAdditionalSdForm({
                    _id: additionalSdRefund?._id || undefined,
                    packageId: packageId,
                    workOrderId: workOrder?._id || undefined,
                    refundType: 'Additional SD',
                    orderNo: additionalSdRefund?.orderNo || '',
                    orderDate: formatInputDateIST(new Date()),
                    applicationRef: additionalSdRefund?.applicationRef || (tender?.contractorName ? `${tender.contractorName} ની અરજી` : ''),
                    applicationDate: formatInputDateIST(additionalSdRefund?.applicationDate),
                    actualCompletionDate: formatInputDateIST(finalBill?.actualCompletionDate),
                    releasableOn: formatInputDateIST(finalBill?.actualCompletionDate),
                    releasedOn: formatInputDateIST(additionalSdRefund?.releasedOn),
                    asdType: workOrder?.additionalSecurityDepositType || '',
                    bankName: workOrder?.additionalSecurityDepositBankName || '',
                    fdrNumber: workOrder?.additionalSecurityDepositNumber || '',
                    fdrDate: formatInputDateIST(workOrder?.additionalSecurityDepositDate),
                    amount: workOrder?.additionalSecurityDepositAmount !== undefined && workOrder?.additionalSecurityDepositAmount !== null ? workOrder.additionalSecurityDepositAmount : '',
                    status: additionalSdRefund?.status || 'Pending',
                });
            }
        } else if (section === 'loaNotice') {
            const existingNotices = Array.isArray(loa?.notices) ? loa.notices : [];
            if (noticeIndex === undefined || noticeIndex === 'new') {
                setEditingNoticeIndex('new');
                setNoticeForm({ wsNo: '', noticeDate: '' });
            } else {
                const n = existingNotices[noticeIndex];
                setEditingNoticeIndex(noticeIndex);
                setNoticeForm({
                    wsNo: n?.wsNo || '',
                    noticeDate: n?.noticeDate ? formatDateForInput(n.noticeDate) : '',
                });
            }
        }
    };

    const handleCancelEdit = () => {
        setEditingSection(null);
        setEditingNoticeIndex(null);
    };

    const handleSaveAdditionalSdRefund = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const payload = {
                ...additionalSdForm,
                packageId,
                workOrderId: workOrder?._id || undefined,
                refundType: additionalSdForm.refundType || 'Additional SD',
            };
            if (payload.orderDate) payload.orderDate = parseDateStr(payload.orderDate)?.toISOString() || payload.orderDate;
            if (payload.applicationDate) payload.applicationDate = parseDateStr(payload.applicationDate)?.toISOString() || payload.applicationDate;
            if (payload.actualCompletionDate) payload.actualCompletionDate = parseDateStr(payload.actualCompletionDate)?.toISOString() || payload.actualCompletionDate;
            if (payload.releasableOn) payload.releasableOn = parseDateStr(payload.releasableOn)?.toISOString() || payload.releasableOn;
            if (payload.releasedOn) payload.releasedOn = parseDateStr(payload.releasedOn)?.toISOString() || payload.releasedOn;
            if (payload.fdrDate) payload.fdrDate = parseDateStr(payload.fdrDate)?.toISOString() || payload.fdrDate;
            if (payload.amount !== undefined && payload.amount !== '') payload.amount = Number(payload.amount);

            const res = await fetch('/api/deposit-refunds', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const result = await res.json();
            if (!result.success) throw new Error(result.error || 'Failed to save Deposit Refund details.');

            showToast('success', `${payload.refundType} Refund details saved successfully!`);
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    // Generic form handlers
    const handleDtpFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setDtpForm((prev) => ({ ...prev, [name]: value }));
    };

    const handleTenderFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        const val = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;
        setTenderForm((prev) => ({ ...prev, [name]: val }));
    };

    const handleApprovalFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target as HTMLInputElement;
        const val = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;
        setApprovalForm((prev) => ({ ...prev, [name]: val }));
    };

    const handleLoaFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setLoaForm((prev) => ({ ...prev, [name]: value }));
    };

    const handleNoticeFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setNoticeForm((prev) => ({ ...prev, [name]: value }));
    };

    const handleWoFieldChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target as HTMLInputElement;
        const val = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;
        setWoForm((prev) => {
            const next = { ...prev, [name]: val } as WoFormState;
            if (name === 'notRequired') {
                if (val) {
                    next.agreementNo = '';
                    next.agreementYear = '';
                } else if (!next.agreementNo) {
                    const defaultYear = prev.agreementYear || workOrder?.agreementYear || '2026-27';
                    next.agreementYear = defaultYear;
                    next.agreementNo = workOrder?.agreementNo || String((maxAgreementNos[defaultYear] || 0) + 1);
                }
            }
            if (name === 'workOrderDate') {
                next.timeLimitStartsFrom = value;
            }
            if (name === 'agreementYear' && !next.notRequired && (!workOrder || !workOrder.agreementNo)) {
                next.agreementNo = String((maxAgreementNos[value] || 0) + 1);
            }
            return next;
        });
    };

    // Auto-calculating Tender validity date: submission date + 120 days
    useEffect(() => {
        if (!tenderForm.lastDateOfSubmission) return;
        const parsed = parseDateStr(tenderForm.lastDateOfSubmission);
        if (parsed) {
            const validDate = new Date(parsed);
            validDate.setDate(validDate.getDate() + 120);
            setTenderForm((prev) => ({ ...prev, tenderValidityDate: formatDate(validDate) }));
        }
    }, [tenderForm.lastDateOfSubmission]);

    // Tender contract price auto-calculation
    useEffect(() => {
        const base = Number(dtp?.tenderAmount || 0);
        if (!base) return;

        if (tenderForm.aboveBelowInWord === 'At Par') {
            setTenderForm((prev) => ({ ...prev, contractPrice: base.toFixed(2), aboveBelowPercentage: 0 }));
            return;
        }

        const pct = Number(tenderForm.aboveBelowPercentage);
        if (!isNaN(pct)) {
            if (tenderForm.aboveBelowInWord === 'Above') {
                setTenderForm((prev) => ({ ...prev, contractPrice: (base + (base * pct / 100)).toFixed(2) }));
            } else if (tenderForm.aboveBelowInWord === 'Below') {
                setTenderForm((prev) => ({ ...prev, contractPrice: (base - (base * pct / 100)).toFixed(2) }));
            }
        }
    }, [tenderForm.aboveBelowPercentage, tenderForm.aboveBelowInWord, dtp]);

    // Work Order: auto calculate Time Limit Starts From (Acceptance Letter Date + 1 month)
    useEffect(() => {
        if (!loa?.acceptanceLetterDate) return;
        const accDate = new Date(loa.acceptanceLetterDate);
        const nextMonth = new Date(accDate.getFullYear(), accDate.getMonth() + 1, 1);
        const calcDateStr = formatDate(nextMonth);
        const duration = woForm.workDurationMonths || loa.workDurationMonths || '';
        
        setWoForm((prev) => {
            if (prev.timeLimitStartsFrom) return prev;
            return { ...prev, timeLimitStartsFrom: calcDateStr, workDurationMonths: duration };
        });
    }, [loa, woForm.workDurationMonths]);

    // Work Order: calculate Stipulated Completion Date
    useEffect(() => {
        if (!woForm.timeLimitStartsFrom || !woForm.workDurationMonths) return;
        const tlsfDate = parseDateStr(String(woForm.timeLimitStartsFrom));
        if (!tlsfDate) return;
        
        const workMonths = Number(woForm.workDurationMonths) || 0;
        const stipulatedDate = new Date(tlsfDate);
        stipulatedDate.setMonth(stipulatedDate.getMonth() + workMonths);
        stipulatedDate.setDate(stipulatedDate.getDate() - 1);

        setWoForm((prev) => ({
            ...prev,
            stipulatedCompletionDate: formatDate(stipulatedDate),
        }));
    }, [woForm.timeLimitStartsFrom, woForm.workDurationMonths]);

    // Package add/remove works inline handlers
    const handleAddWorkToPkg = () => {
        if (!currentSelectionId) return;

        if (tsNotRequiredCheckbox) {
            const workToAdd = approvedWorks.find(w => w._id === currentSelectionId);
            if (workToAdd) {
                const isAlreadyAdded = pkgForm.works?.some((sw) => sw.workName === workToAdd.workName);
                if (isAlreadyAdded) {
                    alert("Work already added to this package.");
                    return;
                }
                setPkgForm((prev) => ({
                    ...prev,
                    works: [...(prev.works || []), {
                        workId: null,
                        workName: workToAdd.workName,
                        amount: Number(workToAdd.jobNumberAmount || 0) * 100000,
                        tsNotRequired: true
                    }]
                }));
                setCurrentSelectionId('');
            }
        } else {
            const workToAdd = availableWorks.find(w => w._id === currentSelectionId);
            if (workToAdd) {
                const isAlreadyAdded = pkgForm.works?.some((sw) => {
                    const swId = sw.workId && typeof sw.workId === 'object' ? sw.workId._id : sw.workId;
                    return String(swId) === String(workToAdd._id);
                });
                if (isAlreadyAdded) {
                    alert("Work already added to this package.");
                    return;
                }
                setPkgForm((prev) => ({
                    ...prev,
                    works: [...(prev.works || []), {
                        workId: workToAdd,
                        workName: workToAdd.workName,
                        amount: Number(workToAdd.tsAmount || 0) * 100000,
                        tsNotRequired: false
                    }]
                }));
                setCurrentSelectionId('');
            }
        }
    };

    const handleRemoveWorkFromPkg = (workName: string | undefined, workIdStr: string | { _id?: string } | null | undefined) => {
        setPkgForm((prev) => ({
            ...prev,
            works: (prev.works || []).filter((w) => {
                const id = w.workId && typeof w.workId === 'object' ? w.workId._id : w.workId;
                if (workIdStr && String(id) === String(workIdStr)) return false;
                if (w.workName === workName) return false;
                return true;
            })
        }));
    };

    // Save Handlers
    const handleSavePackage = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const sanitizedWorks = (pkgForm.works ?? []).map((w) => ({
                workId: w.workId && typeof w.workId === 'object' ? w.workId._id : w.workId,
                workName: w.workName,
                amount: w.amount,
                tsNotRequired: w.tsNotRequired || false
            }));
            const submissionData = {
                ...pkgForm,
                buildingType: pkgForm.workType === 'Building' ? pkgForm.buildingType : undefined,
                works: sanitizedWorks,
                committeeDate: pkgForm.committeeDate ? (parseDateStr(pkgForm.committeeDate)?.toISOString() || pkgForm.committeeDate) : null,
            };
            const res = await fetch(`/api/packages/${packageId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(submissionData),
            });
            if (!res.ok) throw new Error("Failed to save Package details.");
            const resJson = await res.json();
            if (resJson.data) {
                setPkg(resJson.data);
            }
            showToast('success', 'Package details updated successfully!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveDtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = { ...dtpForm, tsId: packageId };
            if (data.dtpSendingDate) {
                const parsed = parseDateStr(data.dtpSendingDate);
                if (parsed) data.dtpSendingDate = parsed.toISOString();
            }
            if (data.dtpApprovalDate) {
                const parsed = parseDateStr(data.dtpApprovalDate);
                if (parsed) data.dtpApprovalDate = parsed.toISOString();
            }
            const url = dtp ? `/api/dtps/${dtp._id}` : `/api/dtps`;
            const method = dtp ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save DTP details.");
            const resJson = await res.json();
            if (resJson.data) {
                setDtp(resJson.data);
            }
            showToast('success', 'DTP details saved!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleExecuteReTender = async (reason: string) => {
        if (!tender) return;
        setLoading(true);
        try {
            // 1. Cancel the current tender
            const cancelRes = await fetch(`/api/tenders/${tender._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    cancelled: true, 
                    cancellationReason: reason 
                }),
            });
            if (!cancelRes.ok) throw new Error("Failed to cancel current tender.");

            // 2. Create the new tender trial
            const newTenderData = {
                packageId: packageId,
                packageName: pkg.packageName,
                tenderNoticeYear: tender.tenderNoticeYear || '2026-27',
                trialNo: (Number(tender.trialNo) || 1) + 1,
                reInvite: true,
                cancelled: false,
                cancellationReason: '',
                contractorName: '',
                contractPrice: '',
                aboveBelowPercentage: '',
                aboveBelowInWord: 'Below',
                remarks: `Re-tender (Trial #${(Number(tender.trialNo) || 1) + 1}) after cancellation: ${reason}`
            };

            const createRes = await fetch('/api/tenders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newTenderData),
            });
            if (!createRes.ok) throw new Error("Failed to create new tender trial.");

            showToast('success', 'Re-tender trial created successfully!');
            setIsReTenderModalOpen(false);
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleBoqAddItem = () => {
        setBoqForm((prev) => ({
            ...prev,
            items: [...prev.items, { itemNo: '', description: '', quantity: 0, unit: '', rate: 0, amount: 0, itemType: 'Standard' }]
        }));
    };

    const handleBoqRemoveItem = (index: number) => {
        const newItems = [...boqForm.items];
        newItems.splice(index, 1);
        const total = newItems.reduce((acc, item) => acc + (parseFloat(String(item.amount ?? '')) || 0), 0);
        setBoqForm((prev) => ({ ...prev, items: newItems, totalAmount: total }));
    };

    const handleBoqItemChange = (index: number, field: string, value: string | number) => {
        const newItems = [...boqForm.items];
        const item = { ...newItems[index], [field]: value } as BoqItemEntry;
        
        // Auto calculate amount
        if (field === 'quantity' || field === 'rate') {
            item.amount = (parseFloat(String(item.quantity ?? '')) || 0) * (parseFloat(String(item.rate ?? '')) || 0);
        }

        newItems[index] = item;
        const total = newItems.reduce((acc, item) => acc + (parseFloat(String(item.amount ?? '')) || 0), 0);
        setBoqForm((prev) => ({ ...prev, items: newItems, totalAmount: total }));
    };

    const handleBoqPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setParsingBoq(true);
        const uploadData = new FormData();
        uploadData.append('file', file);

        try {
            const res = await fetch('/api/boqs/parse-pdf', {
                method: 'POST',
                body: uploadData
            });
            const data = await res.json();
            if (data.success && data.data.length > 0) {
                const parsedItems = data.data.map((item: BoqItemEntry) => ({
                    ...item,
                    itemType: item.itemType || 'Standard'
                }));
                const newItems = [...boqForm.items, ...parsedItems];
                const total = newItems.reduce((acc, item) => acc + (parseFloat(String(item.amount ?? '')) || 0), 0);
                setBoqForm((prev) => ({ ...prev, items: newItems, totalAmount: total }));
                showToast('success', `Parsed ${parsedItems.length} items from PDF successfully!`);
            } else {
                showToast('error', 'Could not extract any items from the PDF.');
            }
        } catch (error) {
            console.error(error);
            showToast('error', 'Error parsing PDF');
        } finally {
            setParsingBoq(false);
        }
    };

    const handleTenderPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setParsingTenderPdf(true);
        const uploadData = new FormData();
        uploadData.append('file', file);

        try {
            const res = await fetch('/api/tenders/parse-pdf', {
                method: 'POST',
                body: uploadData
            });
            const data = await res.json();
            if (data.success && data.bidders && data.bidders.length > 0) {
                const bidders = data.bidders;
                const info = data.tenderInfo;
                setParsedBidders(bidders);
                setParsedTenderInfo(info);

                // Auto-fill from L1 bidder
                const l1 = bidders.find((b: ParsedBidderEntry) => b.rank === 'L1') || bidders[0];
                setTenderForm((prev) => ({
                    ...prev,
                    tenderId: prev.tenderId || info?.tenderId || '',
                    tenderNoticeYear: prev.tenderNoticeYear || info?.noticeYear || '2026-27',
                    noticeNo: prev.noticeNo || info?.noticeNo || '',
                    srNo: prev.srNo || info?.srNo || '',
                    contractorName: l1.contractorName || '',
                    aboveBelowInWord: l1.aboveBelow === 'EQUALS' ? 'At Par' : (l1.aboveBelow === 'ABOVE' ? 'Above' : 'Below'),
                    aboveBelowPercentage: l1.percentage !== undefined ? l1.percentage : '',
                    contractPrice: l1.totalAmount !== undefined ? l1.totalAmount : '',
                    bidders: bidders.map((b: ParsedBidderEntry) => ({
                        rank: b.rank,
                        contractorName: b.contractorName,
                        aboveBelow: b.aboveBelow,
                        percentage: b.percentage,
                        totalAmount: b.totalAmount,
                    })),
                }));

                setIsBiddersModalOpen(true);
                showToast('success', `Parsed ${bidders.length} bidders — form auto-filled from ${l1.rank}.`);
            } else {
                showToast('error', data.error || 'Could not extract any comparative bidder details from the PDF.');
            }
        } catch (error) {
            console.error(error);
            showToast('error', 'Error parsing PDF');
        } finally {
            setParsingTenderPdf(false);
            e.target.value = '';
        }
    };

    const handleOpenTenderFeeModal = () => {
        if (!displayTender || !displayTender.bidders || displayTender.bidders.length === 0) {
            showToast('error', 'No bidders found for this tender trial. Please add or import bidders first.');
            return;
        }
        const todayStr = formatShortDate(new Date());
        setTenderFeeBidders(displayTender.bidders.map((b) => ({
            ...b,
            tenderFeeBankName: b.tenderFeeBankName || '',
            tenderFeeDdNo: b.tenderFeeDdNo || '',
            tenderFeeDdDate: b.tenderFeeDdDate ? formatShortDate(b.tenderFeeDdDate) : '',
            tenderFeeDdAmount: b.tenderFeeDdAmount !== undefined && b.tenderFeeDdAmount !== null ? b.tenderFeeDdAmount : '',
            tenderFeeChallanDate: b.tenderFeeChallanDate ? formatShortDate(b.tenderFeeChallanDate) : todayStr,
        })));
        setIsTenderFeeModalOpen(true);
    };

    const handleTenderFeeChange = (index: number, field: string, value: string) => {
        setTenderFeeBidders((prev: BidderEntry[]) => prev.map((item, idx) => {
            if (idx === index) {
                return { ...item, [field]: value };
            }
            return item;
        }));
    };

    const handleSaveTenderFees = async () => {
        if (!displayTender) return;
        setSavingTenderFee(true);
        try {
            const updatedBidders = tenderFeeBidders.map((b) => {
                const bidderObj: BidderEntry = {
                    rank: b.rank,
                    contractorName: b.contractorName,
                    aboveBelow: b.aboveBelow,
                    percentage: b.percentage,
                    totalAmount: b.totalAmount,
                    tenderFeeBankName: b.tenderFeeBankName || '',
                    tenderFeeDdNo: b.tenderFeeDdNo || '',
                    tenderFeeDdAmount: b.tenderFeeDdAmount !== '' ? Number(b.tenderFeeDdAmount) : undefined,
                };
                if (b.tenderFeeDdDate) {
                    const p = parseDateStr(b.tenderFeeDdDate);
                    if (p) bidderObj.tenderFeeDdDate = p.toISOString();
                }
                if (b.tenderFeeChallanDate) {
                    const p = parseDateStr(b.tenderFeeChallanDate);
                    if (p) bidderObj.tenderFeeChallanDate = p.toISOString();
                }
                return bidderObj;
            });

            const res = await fetch(`/api/tenders/${displayTender._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ bidders: updatedBidders }),
            });
            if (!res.ok) throw new Error('Failed to save Tender Fee details.');
            showToast('success', 'Tender Fee details saved successfully!');
            setIsTenderFeeModalOpen(false);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setSavingTenderFee(false);
        }
    };

    const handleSaveBoq = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tender) return;
        if (boqForm.items.length === 0) {
            showToast('error', 'Please add at least one item');
            return;
        }

        setLoading(true);
        try {
            const data = {
                tenderId: tender._id,
                items: boqForm.items,
                totalAmount: boqForm.totalAmount
            };
            const url = boq ? `/api/boqs/${boq._id}` : `/api/boqs`;
            const method = boq ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save BOQ details.");
            const resData = await res.json();
            showToast('success', 'BOQ details saved successfully!');
            setBoq(resData.data);
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveTender = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = { 
                ...tenderForm, 
                packageId: packageId, 
                packageName: pkg.packageName,
                estimatedAmount: tenderForm.estimatedAmount || dtp?.tenderAmount || undefined,
                contractorId: selectedAgencyId || undefined,
            };
            if (data.tenderCreationDate) {
                const parsed = parseDateStr(data.tenderCreationDate);
                if (parsed) data.tenderCreationDate = parsed.toISOString();
            }
            if (data.lastDateOfSubmission) {
                const parsed = parseDateStr(data.lastDateOfSubmission);
                if (parsed) data.lastDateOfSubmission = parsed.toISOString();
            }
            if (data.tenderOpeningDate) {
                const parsed = parseDateStr(data.tenderOpeningDate);
                if (parsed) data.tenderOpeningDate = parsed.toISOString();
            }
            if (data.tenderValidityDate) {
                const parsed = parseDateStr(data.tenderValidityDate);
                if (parsed) data.tenderValidityDate = parsed.toISOString();
            }
            const url = tender ? `/api/tenders/${tender._id}` : `/api/tenders`;
            const method = tender ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save Tender details.");
            const resJson = await res.json();
            if (resJson.data) {
                setTender(resJson.data);
            }
            showToast('success', 'Tender details saved!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveApproval = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = { 
                ...approvalForm, 
                tenderId: tender._id,
                notRequired: approvalForm.notRequired || isTenderApprovalNotRequired
            };
            if (data.proposalDate) {
                const parsed = parseDateStr(data.proposalDate);
                if (parsed) data.proposalDate = parsed.toISOString();
            }
            if (data.tenderApprovalDate) {
                const parsed = parseDateStr(data.tenderApprovalDate);
                if (parsed) data.tenderApprovalDate = parsed.toISOString();
            }
            const url = approval ? `/api/approvals/${approval._id}` : `/api/approvals`;
            const method = approval ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save Tender Approval details.");
            showToast('success', 'Tender Approval details saved!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveLoa = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = { ...loaForm, tenderId: tender._id };
            if (data.acceptanceLetterDate) {
                const parsed = parseDateStr(data.acceptanceLetterDate);
                if (parsed) data.acceptanceLetterDate = parsed.toISOString();
            }
            const url = loa ? `/api/loas/${loa._id}` : `/api/loas`;
            const method = loa ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save LOA details.");
            showToast('success', 'LOA details saved!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveNotice = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            let noticeDateIso: string | null = null;
            if (noticeForm.noticeDate) {
                const parsed = parseDateStr(noticeForm.noticeDate);
                if (parsed) noticeDateIso = parsed.toISOString();
            }
            const updated = (Array.isArray(loa?.notices) ? loa.notices : []).map((n) => ({
                ...(n?._id ? { _id: n._id } : {}),
                wsNo: n?.wsNo || '',
                noticeDate: n?.noticeDate ? new Date(n.noticeDate).toISOString() : null,
            }));
            const entry = { wsNo: noticeForm.wsNo || '', noticeDate: noticeDateIso };
            if (editingNoticeIndex === 'new') {
                updated.push(entry);
            } else if (typeof editingNoticeIndex === 'number') {
                updated[editingNoticeIndex] = { ...(updated[editingNoticeIndex] || {}), ...entry };
            }
            const res = await fetch(`/api/loas/${loa._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ notices: updated }),
            });
            if (!res.ok) throw new Error("Failed to save Notice details.");
            showToast('success', 'Notice details saved!');
            setEditingSection(null);
            setEditingNoticeIndex(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    const renderNoticeForm = () => (
        <form onSubmit={handleSaveNotice} className="space-y-4">
            <div className="overflow-x-auto">
                <table className="excel-table">
                    <tbody>
                        <tr>
                            <td className="excel-label">Ws No.</td>
                            <td className="excel-value w-[30%]">
                                <input type="text" name="wsNo" value={noticeForm.wsNo || ''} onChange={handleNoticeFieldChange} className="excel-cell-input" />
                            </td>
                            <td className="excel-label">Notice Date</td>
                            <td className="excel-value w-[30%]">
                                <input type="text" placeholder="DD/MM/YYYY" name="noticeDate" value={noticeForm.noticeDate || ''} onChange={handleNoticeFieldChange} className="excel-cell-input" />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save Notice</button>
            </div>
        </form>
    );

    const handleSaveWorkOrder = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const data = { ...woForm, loaId: loa._id };
            if (data.notRequired) {
                data.agreementNo = '';
                data.agreementYear = '';
                data.agreementDate = null;
            }
            if (data.agreementDate) {
                const parsed = parseDateStr(data.agreementDate);
                if (parsed) data.agreementDate = parsed.toISOString();
            }
            if (data.securityDepositDate) {
                const parsed = parseDateStr(data.securityDepositDate);
                if (parsed) data.securityDepositDate = parsed.toISOString();
            }
            if (data.additionalSecurityDepositDate) {
                const parsed = parseDateStr(data.additionalSecurityDepositDate);
                if (parsed) data.additionalSecurityDepositDate = parsed.toISOString();
            }
            if (data.workOrderDate) {
                const parsed = parseDateStr(data.workOrderDate);
                if (parsed) data.workOrderDate = parsed.toISOString();
            }
            if (data.timeLimitStartsFrom) {
                const parsed = parseDateStr(data.timeLimitStartsFrom);
                if (parsed) data.timeLimitStartsFrom = parsed.toISOString();
            }
            if (data.stipulatedCompletionDate) {
                const parsed = parseDateStr(data.stipulatedCompletionDate);
                if (parsed) data.stipulatedCompletionDate = parsed.toISOString();
            }
            if (data.fileSentOnDate) {
                const parsed = parseDateStr(data.fileSentOnDate);
                if (parsed) data.fileSentOnDate = parsed.toISOString();
            }
            const url = workOrder ? `/api/work-orders/${workOrder._id}` : `/api/work-orders`;
            const method = workOrder ? 'PUT' : 'POST';
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to save Work Order details.");
            showToast('success', 'Work Order details saved!');
            setEditingSection(null);
            router.refresh();
        } catch (err: unknown) {
            showToast('error', err instanceof Error ? err.message : 'Unknown error');
        } finally {
            setLoading(false);
        }
    };

    // Bank addition handler
    const handleCreateBank = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newBankName.trim()) return;
        setBankSaving(true);
        try {
            const res = await fetch('/api/banks', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newBankName }),
            });
            const data = await res.json();
            if (data.success) {
                setBanks(prev => [...prev, data.data].sort((a,b) => a.name.localeCompare(b.name)));
                if (activeBankField === 'security') {
                    setWoForm((prev) => ({ ...prev, securityDepositBankName: data.data.name }));
                } else {
                    setWoForm((prev) => ({ ...prev, additionalSecurityDepositBankName: data.data.name }));
                }
                setNewBankName('');
                setIsBankModalOpen(false);
                showToast('success', 'Bank added successfully.');
            }
        } catch (err) {
            showToast('error', 'Error adding bank.');
        } finally {
            setBankSaving(false);
        }
    };

    const handleOpenEditContractor = () => {
        const selected = selectedAgencyId ? agencies.find(a => a._id === selectedAgencyId) : null;
        if (!selected) return;
        setNewContractor({
            name: selected.name || '',
            proprietorName: selected.proprietorName || '',
            address: selected.address || '',
            mobileNo: selected.mobileNo || '',
            agencyType: selected.agencyType || '',
            gstNo: selected.gstNo || '',
        });
        setEditingContractorId(selected._id);
        setIsContractorModalOpen(true);
    };

    const handleCloseContractorModal = () => {
        setNewContractor({ name: '', proprietorName: '', address: '', mobileNo: '', agencyType: '', gstNo: '' });
        setEditingContractorId(null);
        setIsContractorModalOpen(false);
    };

    // Contractor addition/edit handler
    const handleCreateContractor = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newContractor.name.trim()) return;
        setContractorSaving(true);
        try {
            const isEditing = !!editingContractorId;
            const url = isEditing ? `/api/agencies/${editingContractorId}` : '/api/agencies';
            const method = isEditing ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(newContractor),
            });
            const data = await res.json();
            if (data.success) {
                if (isEditing) {
                    setAgencies(prev => prev.map(a => a._id === editingContractorId ? data.data : a).sort((a,b) => a.name.localeCompare(b.name)));
                    setTenderForm((prev) => ({ ...prev, contractorName: data.data.name }));
                    setSelectedAgencyId(data.data._id);
                    showToast('success', 'Contractor/Agency updated successfully.');
                } else {
                    setAgencies(prev => [...prev, data.data].sort((a,b) => a.name.localeCompare(b.name)));
                    setTenderForm((prev) => ({ ...prev, contractorName: data.data.name }));
                    setSelectedAgencyId(data.data._id);
                    showToast('success', 'Contractor/Agency added successfully.');
                }
                setNewContractor({ name: '', proprietorName: '', address: '', mobileNo: '', agencyType: '', gstNo: '' });
                setEditingContractorId(null);
                setIsContractorModalOpen(false);
            } else {
                showToast('error', data.error || `Error ${isEditing ? 'updating' : 'adding'} contractor.`);
            }
        } catch (err) {
            showToast('error', `Error ${editingContractorId ? 'updating' : 'adding'} contractor.`);
        } finally {
            setContractorSaving(false);
        }
    };

    // BILLS SECTION LOGIC
    // NOTE: the modal renders the shared BillForm component from editingBill,
    // so no local bill-field state is kept here.
    const handleOpenBillModal = (existingBill: BillRef | null = null) => {
        setEditingBill(existingBill);
        setIsBillModalOpen(true);
        setTimeout(() => {
            const el = document.getElementById('package-bill-form-section');
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }, 100);
    };

    const handleOpenAddExcessModal = () => {
        setEditingExcessProposal(null);
        setExcessForm({
            proposalNo: '',
            proposalDate: new Date().toISOString().split('T')[0],
            pdfUrl: '',
            fileName: '',
            fileSize: 0,
            remarks: '',
            status: 'Submitted',
        });
        setIsExcessModalOpen(true);
    };

    const handleOpenEditExcessModal = (p: ExcessProposalDoc) => {
        setEditingExcessProposal(p);
        setExcessForm({
            proposalNo: p.proposalNo || '',
            proposalDate: p.proposalDate ? new Date(p.proposalDate).toISOString().split('T')[0] : '',
            pdfUrl: p.pdfUrl || '',
            fileName: p.fileName || '',
            fileSize: Number(p.fileSize || 0),
            remarks: p.remarks || '',
            status: p.status || 'Submitted',
        });
        setIsExcessModalOpen(true);
    };

    const handleExcessPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setUploadingExcessPdf(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('folder', 'excess-proposals');

            const res = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to upload PDF');
            }

            setExcessForm(prev => ({
                ...prev,
                pdfUrl: data.fileUrl,
                fileName: data.fileName,
                fileSize: data.fileSize,
            }));
            showToast('success', 'PDF uploaded successfully.');
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error uploading file');
        } finally {
            setUploadingExcessPdf(false);
        }
    };

    const handleSaveExcessProposal = async (e: React.FormEvent) => {
        e.preventDefault();

        setSavingExcessProposal(true);
        try {
            const url = editingExcessProposal 
                ? `/api/excess-proposals/${editingExcessProposal._id}` 
                : '/api/excess-proposals';
            const method = editingExcessProposal ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...excessForm,
                    packageId,
                    workOrderId: workOrder?._id,
                }),
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to save proposal');
            }

            if (editingExcessProposal) {
                setExcessProposals(prev => prev.map(p => (p._id === editingExcessProposal._id ? data.data : p)));
                showToast('success', 'Excess Proposal updated successfully.');
            } else {
                setExcessProposals(prev => [data.data, ...prev]);
                showToast('success', 'Excess Proposal created successfully.');
            }

            setIsExcessModalOpen(false);
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error saving proposal');
        } finally {
            setSavingExcessProposal(false);
        }
    };

    const handleDeleteExcessProposal = async (id: string, proposalNo: string) => {
        if (!confirm(`Are you sure you want to delete Excess Proposal "${proposalNo}"?`)) return;

        setDeletingExcessId(id);
        try {
            const res = await fetch(`/api/excess-proposals/${id}`, {
                method: 'DELETE',
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to delete proposal');
            }

            setExcessProposals(prev => prev.filter(p => p._id !== id));
            showToast('success', 'Excess Proposal deleted successfully.');
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error deleting proposal');
        } finally {
            setDeletingExcessId(null);
        }
    };

    // TIME LIMIT PROPOSAL HANDLERS (mirror of Excess Proposal)
    const handleOpenAddTimeLimitModal = () => {
        setEditingTimeLimitProposal(null);
        setTimeLimitForm({
            proposalNo: '',
            proposalDate: new Date().toISOString().split('T')[0],
            pdfUrl: '',
            fileName: '',
            fileSize: 0,
            remarks: '',
            status: 'Submitted',
        });
        setIsTimeLimitModalOpen(true);
    };

    const handleOpenEditTimeLimitModal = (p: TimeLimitProposalDoc) => {
        setEditingTimeLimitProposal(p);
        setTimeLimitForm({
            proposalNo: p.proposalNo || '',
            proposalDate: p.proposalDate ? new Date(p.proposalDate).toISOString().split('T')[0] : '',
            pdfUrl: p.pdfUrl || '',
            fileName: p.fileName || '',
            fileSize: Number(p.fileSize || 0),
            remarks: p.remarks || '',
            status: p.status || 'Submitted',
        });
        setIsTimeLimitModalOpen(true);
    };

    const handleTimeLimitPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        setUploadingTimeLimitPdf(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('folder', 'time-limit-proposals');

            const res = await fetch('/api/upload', {
                method: 'POST',
                body: formData,
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to upload PDF');
            }

            setTimeLimitForm(prev => ({
                ...prev,
                pdfUrl: data.fileUrl,
                fileName: data.fileName,
                fileSize: data.fileSize,
            }));
            showToast('success', 'PDF uploaded successfully.');
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error uploading file');
        } finally {
            setUploadingTimeLimitPdf(false);
        }
    };

    const handleSaveTimeLimitProposal = async (e: React.FormEvent) => {
        e.preventDefault();

        setSavingTimeLimitProposal(true);
        try {
            const url = editingTimeLimitProposal
                ? `/api/time-limit-proposals/${editingTimeLimitProposal._id}`
                : '/api/time-limit-proposals';
            const method = editingTimeLimitProposal ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...timeLimitForm,
                    packageId,
                    workOrderId: workOrder?._id,
                }),
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to save proposal');
            }

            if (editingTimeLimitProposal) {
                setTimeLimitProposals(prev => prev.map(p => (p._id === editingTimeLimitProposal._id ? data.data : p)));
                showToast('success', 'Time Limit Proposal updated successfully.');
            } else {
                setTimeLimitProposals(prev => [data.data, ...prev]);
                showToast('success', 'Time Limit Proposal created successfully.');
            }

            setIsTimeLimitModalOpen(false);
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error saving proposal');
        } finally {
            setSavingTimeLimitProposal(false);
        }
    };

    const handleDeleteTimeLimitProposal = async (id: string, proposalNo: string) => {
        if (!confirm(`Are you sure you want to delete Time Limit Proposal "${proposalNo}"?`)) return;

        setDeletingTimeLimitId(id);
        try {
            const res = await fetch(`/api/time-limit-proposals/${id}`, {
                method: 'DELETE',
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to delete proposal');
            }

            setTimeLimitProposals(prev => prev.filter(p => p._id !== id));
            showToast('success', 'Time Limit Proposal deleted successfully.');
        } catch (err: unknown) {
            showToast('error', err instanceof Error && err.message ? err.message : 'Error deleting proposal');
        } finally {
            setDeletingTimeLimitId(null);
        }
    };



    const sortedBills = useMemo(() => {
        if (!bills || !Array.isArray(bills)) return [];
        return [...bills].sort((a, b) => {
            const timeA = a.billDate ? new Date(a.billDate).getTime() : 0;
            const timeB = b.billDate ? new Date(b.billDate).getTime() : 0;
            if (timeA !== timeB) {
                return timeA - timeB;
            }
            const numA = parseInt(String(a.runningBillNumber ?? '0'), 10) || 0;
            const numB = parseInt(String(b.runningBillNumber ?? '0'), 10) || 0;
            return numA - numB;
        });
    }, [bills]);

    const pkgOptions = useMemo(() => {
        if (tsNotRequiredCheckbox) {
            return approvedWorks
                .filter(aw => {
                    const inCurrent = pkgForm.works?.some((sw) => sw.workName === aw.workName);
                    if (inCurrent) return false;
                    const inOther = allPackagesData.some((p) => 
                        p._id !== packageId && p.works?.some((w) => w.workName === aw.workName)
                    );
                    return !inOther;
                })
                .map(aw => ({
                    _id: aw._id || '',
                    packageName: aw.workName,
                    'TS Amount': 'T.S. Not Required'
                }));
        } else {
            return availableWorks
                .filter(w => !pkgForm.works?.some((sw) => {
                    const swId = sw.workId && typeof sw.workId === 'object' ? sw.workId._id : sw.workId;
                    return String(swId) === String(w._id);
                }))
                .map(w => ({
                    _id: w._id || '',
                    packageName: w.workName,
                    'TS Amount': w.tsAmount ? `₹${w.tsAmount} Lacs` : 'N/A'
                }));
        }
    }, [availableWorks, pkgForm.works, tsNotRequiredCheckbox, approvedWorks, allPackagesData, packageId]);

    const displayTender = useMemo(() => {
        if (!selectedTrialId) return null;
        return tenders.find((t) => t._id === selectedTrialId) || null;
    }, [selectedTrialId, tenders]);

    return (
        <div className="pkg-detail space-y-5 pb-16">
            {/* Top Toolbar */}
            <div className="sticky top-0 z-20 max-md:static max-md:-mt-4 md:-mt-6 lg:-mt-8 -mx-4 sm:-mx-6 lg:-mx-8 bg-emerald-600 rounded-b-xl shadow-sm text-white">
                <div className="flex items-center gap-2.5 min-w-0 px-3 py-1.5 sm:px-4">
                    <Link href="/packages" className="p-1.5 hover:bg-emerald-700 bg-emerald-700/40 text-white rounded-lg transition-all border border-emerald-400/40 shadow-2xs flex-shrink-0 cursor-pointer" title="Back to Packages">
                        <ArrowLeft className="w-4 h-4" />
                    </Link>
                    <div className="flex items-center gap-2 min-w-0">
                        {pkg.packageId !== undefined && (
                            <span className="inline-block shrink-0 px-2 py-0.5 rounded-md bg-white text-emerald-700 text-xs font-extrabold shadow-xs">
                                Package ID: {pkg.packageId}
                            </span>
                        )}
                        <h1 className="text-sm md:text-base font-extrabold text-white break-words">
                            {pkg.packageName}
                        </h1>
                    </div>
                </div>
            </div>

            {/* Loader & Toast */}
            {loading && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-xs">
                    <div className="bg-white p-6 rounded-2xl shadow-xl flex flex-col items-center gap-3 border border-slate-100">
                        <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
                        <span className="text-sm font-semibold text-slate-700">Updating package details...</span>
                    </div>
                </div>
            )}

            {toast.visible && (
                <div className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-4 rounded-xl shadow-lg border transition-all duration-300 ${
                    toast.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}>
                    {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <XCircle className="w-5 h-5 text-rose-500" />}
                    <span className="text-sm font-semibold">{toast.message}</span>
                </div>
            )}

            {/* Section tabs */}
            <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 mb-4 screen-only" role="tablist">
                {PACKAGE_TABS.map((tab) => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab}
                        onClick={() => {
                            setActiveTab(tab);
                            const url = new URL(window.location.href);
                            url.searchParams.set('tab', tab);
                            window.history.replaceState({}, '', url.toString());
                        }}
                        className={`shrink-0 px-3.5 py-2 text-xs font-bold rounded-t-xl border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                            activeTab === tab
                                ? 'border-emerald-600 text-emerald-800 bg-emerald-50'
                                : 'border-transparent text-slate-500 hover:text-emerald-700 hover:bg-slate-50'
                        }`}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            {/* TAB CONTENT */}
            <div className="space-y-5">

                {/* 1. Package Identification & Works */}
                {activeTab === 'Package' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden hover:shadow-md transition-all">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-slate-800">Package Identification & Works</h3>
                        {editingSection !== 'package' && (
                            <button onClick={() => handleStartEdit('package')} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer">
                                <Edit2 className="w-3.5 h-3.5" /> Modify Package
                            </button>
                        )}
                    </div>
                    <div className="p-4 sm:p-6">
                        {editingSection === 'package' ? (
                            <form onSubmit={handleSavePackage} className="space-y-4">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Package Name *</label>
                                    <input
                                        type="text"
                                        value={pkgForm.packageName || ''}
                                        onChange={(e) => setPkgForm((prev) => ({ ...prev, packageName: e.target.value }))}
                                        required
                                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                                        placeholder="e.g. Resurfacing Of Ugalavan to Sarera Road (NPBT) KM.0/000 to 3/100, Ta.Jesar Dist.Bhavnagar"
                                    />
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="excel-table table-fixed">
                                        <tbody>
                                            <tr>
                                                <td className="excel-label">Package ID</td>
                                                <td className="excel-value">{pkg.packageId ?? '-'}</td>
                                                <td className="excel-label">Sub Division</td>
                                                <td className="excel-value">
                                                    <select value={pkgForm.subDivision} onChange={(e) => setPkgForm((prev) => ({ ...prev, subDivision: e.target.value }))} className="excel-cell-select">
                                                        <option value="">-- Select --</option>
                                                        <option value="Bhavnagar">Bhavnagar</option>
                                                        <option value="Mahuva">Mahuva</option>
                                                        <option value="Palitana">Palitana</option>
                                                        <option value="Talaja">Talaja</option>
                                                        <option value="Shihor">Shihor</option>
                                                        <option value="Vallabhipur">Vallabhipur</option>
                                                    </select>
                                                </td>
                                                <td className="excel-label">Work Type</td>
                                                <td className="excel-value">
                                                    <div className="flex items-center gap-1">
                                                        <select
                                                            value={pkgForm.workType || ''}
                                                            onChange={(e) => setPkgForm((prev) => ({
                                                                ...prev,
                                                                workType: e.target.value,
                                                                buildingType: e.target.value === 'Building' ? prev.buildingType : ''
                                                            }))}
                                                            className="excel-cell-select"
                                                        >
                                                            <option value="">-- Select Work Type --</option>
                                                            <option value="Road">Road</option>
                                                            <option value="Building">Building</option>
                                                            <option value="Structure">Structure</option>
                                                            <option value="Service">Service</option>
                                                        </select>
                                                        {pkgForm.workType === 'Building' && (
                                                            isAddingNewBuildingType ? (
                                                                <div className="flex gap-1 items-center px-1 py-0.5">
                                                                    <input
                                                                        type="text"
                                                                        className="excel-cell-input bg-emerald-100/60 w-full border border-emerald-200 rounded px-1.5 py-0.5 text-xs"
                                                                        value={newBuildingTypeValue}
                                                                        onChange={(e) => setNewBuildingTypeValue(e.target.value)}
                                                                        placeholder="New type..."
                                                                        onKeyDown={(e) => {
                                                                            if (e.key === 'Enter') {
                                                                                e.preventDefault();
                                                                                handleAddNewBuildingType();
                                                                            } else if (e.key === 'Escape') {
                                                                                e.preventDefault();
                                                                                cancelAddNewBuildingType();
                                                                            }
                                                                        }}
                                                                    />
                                                                    <button type="button" onClick={handleAddNewBuildingType} className="bg-emerald-600 hover:bg-emerald-700 text-white rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer">Add</button>
                                                                    <button type="button" onClick={cancelAddNewBuildingType} className="bg-slate-200 hover:bg-slate-300 text-slate-700 rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer">Cancel</button>
                                                                </div>
                                                            ) : (
                                                                <select value={pkgForm.buildingType || ''} onChange={handleBuildingTypeChange} className="excel-cell-select">
                                                                    <option value="">-- Select Building Type --</option>
                                                                    {buildingTypeOptions.map(option => (
                                                                        <option key={option} value={option}>{option}</option>
                                                                    ))}
                                                                    <option value="ADD_NEW" className="text-emerald-700 font-bold">+ Add New Building Type</option>
                                                                </select>
                                                            )
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Budget Head</td>
                                                <td className="excel-value">
                                                    {isAddingNewBudgetHead ? (
                                                        <div className="flex gap-1 items-center px-1 py-0.5">
                                                            <input
                                                                type="text"
                                                                className="excel-cell-input bg-emerald-100/60 w-full border border-emerald-200 rounded px-1.5 py-0.5 text-xs"
                                                                value={newBudgetHeadValue}
                                                                onChange={(e) => setNewBudgetHeadValue(e.target.value)}
                                                                placeholder="New budget head..."
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter') {
                                                                        e.preventDefault();
                                                                        handleAddNewBudgetHead();
                                                                    } else if (e.key === 'Escape') {
                                                                        e.preventDefault();
                                                                        cancelAddNewBudgetHead();
                                                                    }
                                                                }}
                                                            />
                                                            <button type="button" onClick={handleAddNewBudgetHead} className="bg-emerald-600 hover:bg-emerald-700 text-white rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer">Add</button>
                                                            <button type="button" onClick={cancelAddNewBudgetHead} className="bg-slate-200 hover:bg-slate-300 text-slate-700 rounded px-2 py-0.5 text-[10px] font-semibold cursor-pointer">Cancel</button>
                                                        </div>
                                                    ) : (
                                                        <select value={pkgForm.budgetHead || ''} onChange={handleBudgetHeadChange} className="excel-cell-select font-medium">
                                                            <option value="">-- Select Budget Head --</option>
                                                            {budgetHeadOptions.map(option => (
                                                                <option key={option} value={option}>{option}</option>
                                                            ))}
                                                            <option value="ADD_NEW" className="text-emerald-700 font-bold">+ Add New Budget Head</option>
                                                        </select>
                                                    )}
                                                </td>
                                                <td className="excel-label">DTP Consultant</td>
                                                <td className="excel-value">
                                                    <select value={pkgForm.dtpConsultant} onChange={(e) => setPkgForm((prev) => ({ ...prev, dtpConsultant: e.target.value }))} className="excel-cell-select">
                                                        <option value="">-- Select Consultant --</option>
                                                        <option value="Umiya Engineers and Project Management Consultancy">Umiya Engineers and Project Management Consultancy</option>
                                                        <option value="Trisha Engineers Consultancy">Trisha Engineers Consultancy</option>
                                                        <option value="Pramukham Engineers Consultancy">Pramukham Engineers Consultancy</option>
                                                        <option value="Kalyan Computers">Kalyan Computers</option>
                                                        <option value="Karansinh Janaksinh Rana">Karansinh Janaksinh Rana</option>
                                                        <option value="MCWAY MANAGEMENTS LIMITED">MCWAY MANAGEMENTS LIMITED</option>
                                                        <option value="Infinizy Civil Consultant">Infinizy Civil Consultant</option>
                                                    </select>
                                                </td>
                                                <td className="excel-label">Committee Required</td>
                                                {(() => {
                                                    const isBuilding = (pkgForm.workType || '').trim().toLowerCase() === 'building';
                                                    const bhRaw = (pkgForm.budgetHead || '').trim();
                                                    const bh = bhRaw.toLowerCase();
                                                    const cp = Number(tender?.contractPrice || 0);

                                                    let autoCommittee = '';
                                                    if (isBuilding) {
                                                        autoCommittee = cp >= 3000000 ? 'Karobari' : 'Bandhkam Committee';
                                                    } else if (!bhRaw) {
                                                        autoCommittee = '';
                                                    } else {
                                                        const bandhkamBudgets = ['15th finance commission', '2515 cdp-5', 'dp own fund', 'ddo shri pravas grant', 'icds', 'pending'];
                                                        const karobariBudgets = ['3054 s.r.', 'buj', 'pending'];
                                                        const isBandhkam = cp < 3000000 && bandhkamBudgets.some(b => bh.includes(b));
                                                        const isKarobari = cp >= 3000000 && karobariBudgets.some(b => bh.includes(b));
                                                        autoCommittee = isBandhkam ? 'Bandhkam Committee' : isKarobari ? 'Karobari' : 'Not Required';
                                                    }
                                                    if (autoCommittee && pkgForm.committee !== autoCommittee) {
                                                        setTimeout(() => setPkgForm((prev) => ({ ...prev, committee: autoCommittee })), 0);
                                                    }
                                                    const showDate = autoCommittee === 'Bandhkam Committee' || autoCommittee === 'Karobari';
                                                    return (
                                                        <td className="excel-value">
                                                            <div className="flex items-center gap-1">
                                                                {autoCommittee ? (
                                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${autoCommittee === 'Bandhkam Committee'
                                                                        ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                                                        : autoCommittee === 'Karobari'
                                                                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                                                            : 'bg-slate-100 text-slate-500 border border-slate-300'}`}>
                                                                        {autoCommittee}
                                                                    </span>
                                                                ) : (
                                                                    <select
                                                                        value={pkgForm.committee || ''}
                                                                        onChange={(e) => setPkgForm((prev) => ({ ...prev, committee: e.target.value }))}
                                                                        className="excel-cell-select"
                                                                    >
                                                                        <option value="">-- Select Committee --</option>
                                                                        <option value="Bandhkam Committee">Bandhkam Committee</option>
                                                                        <option value="Karobari">Karobari</option>
                                                                        <option value="Not Required">Not Required</option>
                                                                    </select>
                                                                )}
                                                                {showDate && (
                                                                    <input
                                                                        type="text"
                                                                        placeholder="DD/MM/YYYY"
                                                                        value={pkgForm.committeeDate || ''}
                                                                        onChange={(e) => setPkgForm((prev) => ({ ...prev, committeeDate: e.target.value }))}
                                                                        onPaste={(e) => {
                                                                            const pasted = e.clipboardData.getData('text');
                                                                            if (pasted) {
                                                                                const formatted = formatDateForInput(pasted.trim());
                                                                                if (formatted) {
                                                                                    e.preventDefault();
                                                                                    setPkgForm((prev) => ({ ...prev, committeeDate: formatted }));
                                                                                }
                                                                            }
                                                                        }}
                                                                        onBlur={() => {
                                                                            if (pkgForm.committeeDate) {
                                                                                const formatted = formatDateForInput(pkgForm.committeeDate.trim());
                                                                                if (formatted) {
                                                                                    setPkgForm((prev) => ({ ...prev, committeeDate: formatted }));
                                                                                }
                                                                            }
                                                                        }}
                                                                        className="excel-cell-input w-24"
                                                                    />
                                                                )}
                                                            </div>
                                                        </td>
                                                    );
                                                })()}
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                                <div className="border-t border-slate-100 pt-4">
                                    <h4 className="text-xs font-bold text-slate-500 uppercase mb-2">Assigned Works in Package</h4>
                                    
                                    <div className="flex items-end gap-3 mb-4">
                                        <div className="flex-grow">
                                            <SearchableSelect 
                                                label="Add Work to Package"
                                                options={pkgOptions}
                                                value={currentSelectionId}
                                                onChange={(id) => setCurrentSelectionId(id)}
                                                placeholder="Search works..."
                                                helperField="TS Amount"
                                                inputClassName="bg-transparent border-emerald-200"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2 mb-2">
                                            <input 
                                                type="checkbox" 
                                                id="detailTsNotRequiredCheckbox" 
                                                checked={tsNotRequiredCheckbox} 
                                                onChange={(e) => {
                                                    setTsNotRequiredCheckbox(e.target.checked);
                                                    setCurrentSelectionId('');
                                                }} 
                                                className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-gray-300 rounded"
                                            />
                                            <label htmlFor="detailTsNotRequiredCheckbox" className="text-xs font-bold text-slate-700 select-none">T.S. Not Required</label>
                                        </div>
                                        <button type="button" onClick={handleAddWorkToPkg} disabled={!currentSelectionId} className="px-4 py-2 bg-[#107c41] text-white rounded-xl text-sm font-semibold disabled:opacity-50 h-[38px] flex items-center cursor-pointer transition-all">Add</button>
                                    </div>

                                    {/* Table: Approved Work Details (Consolidated) */}
                                    <div className="mb-6">
                                        <h5 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Assigned Works Details (Administrative Sanction & T.S. details)</h5>
                                        <div className="overflow-x-auto">
                                            <table className="excel-table">
                                                <thead>
                                                    <tr className="bg-emerald-100 text-emerald-950">
                                                        <th className="border border-emerald-300 px-3 py-1.5 w-12 text-center bg-emerald-100 text-emerald-950 font-bold">Sr.</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-emerald-950 font-bold">Name of Work</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-24 text-emerald-950 font-bold">Year of Approval</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Budget Head</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-right w-28 text-emerald-950 font-bold">Job Number Amount (Lakh)</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Approval Date</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Work Type</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 w-16 text-center bg-emerald-100 text-emerald-950 font-bold">Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {pkgForm.works?.map((w, i: number) => {
                                                        const aw = findApprovedWork(w.workName);
                                                        const appYear = aw?.approvalYear || '-';
                                                        const bHead = aw?.budgetHead || '-';
                                                        const jobAmt = aw?.jobNumberAmount !== undefined ? `₹${Number(aw.jobNumberAmount).toFixed(2)}` : '-';
                                                        const appDate = aw?.jobNumberApprovalDate ? formatShortDate(aw.jobNumberApprovalDate) : '-';
                                                        const wType = aw?.workType || '-';
                                                        const keyId = w.workId && typeof w.workId === 'object' ? w.workId._id : w.workId;

                                                        return (
                                                            <tr key={keyId || w.workName} className="hover:bg-slate-50">
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-mono text-slate-600">{i + 1}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 font-medium text-slate-800">{w.workName}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-medium text-slate-600">{appYear}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center text-slate-600">{bHead}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-right font-mono text-slate-700 font-semibold">{jobAmt} Lacs</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-mono text-slate-600">{appDate}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center text-slate-600">{wType}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center">
                                                                    <div className="flex items-center justify-center gap-2">
                                                                        <button 
                                                                            type="button" 
                                                                            onClick={() => {
                                                                                setPkgForm((prev) => ({
                                                                                    ...prev,
                                                                                    works: (prev.works ?? []).map((item, idx: number) => {
                                                                                        if (idx === i) {
                                                                                            return { ...item, tsNotRequired: !item.tsNotRequired };
                                                                                        }
                                                                                        return item;
                                                                                    })
                                                                                }));
                                                                            }} 
                                                                            className={`px-2 py-1 text-[10px] font-bold rounded-lg border transition-all ${
                                                                                w.tsNotRequired 
                                                                                    ? 'bg-amber-100 border-amber-300 text-amber-800' 
                                                                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                                                                            }`}
                                                                        >
                                                                            {w.tsNotRequired ? 'TS Not Req' : 'TS Req'}
                                                                        </button>
                                                                        <button type="button" onClick={() => handleRemoveWorkFromPkg(w.workName, keyId)} className="text-rose-600 p-1 hover:bg-rose-50 rounded-lg cursor-pointer">
                                                                            <Trash2 className="w-4 h-4" />
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                    {(!pkgForm.works || pkgForm.works.length === 0) && (
                                                        <tr>
                                                            <td colSpan={8} className="border border-slate-200 px-4 py-6 text-center text-slate-400 italic">No works linked yet.</td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                                    <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                    <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save Package</button>
                                </div>
                            </form>
                        ) : (
                            <div className="space-y-4">
                                <div className="overflow-x-auto">
                                    <table className="excel-table table-fixed">
                                        <tbody>
                                            <tr>
                                                <td className="excel-label">Package ID</td>
                                                <td className="excel-value">{pkg.packageId ?? '-'}</td>
                                                <td className="excel-label">Sub-Division</td>
                                                <td className="excel-value">{displayedSubDivision || '-'}</td>
                                                <td className="excel-label">Work Type</td>
                                                <td className="excel-value">
                                                    {displayedWorkType || '-'}
                                                    {pkg.workType === 'Building' && pkg.buildingType ? ` · ${pkg.buildingType}` : ''}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Budget Head</td>
                                                <td className="excel-value">{pkg.budgetHead || '-'}</td>
                                                <td className="excel-label">DTP Consultant</td>
                                                <td className="excel-value">{pkg.dtpConsultant || '-'}</td>
                                                <td className="excel-label">Committee Required</td>
                                                <td className="excel-value">
                                                    {pkg.committee ? (
                                                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                                            pkg.committee === 'Bandhkam Committee'
                                                                ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                                                : pkg.committee === 'Karobari'
                                                                ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                                                : 'bg-slate-100 text-slate-500 border border-slate-300'
                                                        }`}>
                                                            {pkg.committee}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400 italic text-xs">Not determined</span>
                                                    )}
                                                    {(pkg.committee === 'Bandhkam Committee' || pkg.committee === 'Karobari') && pkg.committeeDate && (
                                                        <span className="ml-1.5 text-xs text-slate-500">({formatDate(pkg.committeeDate)})</span>
                                                    )}
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                                <div className="mt-4 space-y-6">
                                    <span className="text-slate-400 font-semibold uppercase text-[10px] block mb-2">Assigned Works ({pkg.works?.length || 0})</span>
                                    
                                    {/* Table: Approved Work Details (Consolidated) */}
                                    <div>
                                        <h5 className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Assigned Works Details (Administrative Sanction & T.S. details)</h5>
                                        <div className="overflow-x-auto">
                                            <table className="excel-table">
                                                <thead>
                                                    <tr className="bg-emerald-100 text-emerald-950">
                                                        <th className="border border-emerald-300 px-3 py-1.5 w-12 text-center bg-emerald-100 text-emerald-950 font-bold">Sr. No.</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-emerald-950 font-bold">Name of Work</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-24 text-emerald-950 font-bold">Year of Approval</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Budget Head</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-right w-28 text-emerald-950 font-bold">Job Number Amount (Lakh)</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Approval Date</th>
                                                        <th className="border border-emerald-300 px-3 py-1.5 bg-emerald-100 text-center w-28 text-emerald-950 font-bold">Work Type</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {pkg.works?.map((work, i: number) => {
                                                        const aw = findApprovedWork(work.workName);
                                                        const appYear = aw?.approvalYear || '-';
                                                        const bHead = aw?.budgetHead || '-';
                                                        const jobAmt = aw?.jobNumberAmount !== undefined ? `₹${Number(aw.jobNumberAmount).toFixed(2)}` : '-';
                                                        const appDate = aw?.jobNumberApprovalDate ? formatShortDate(work.jobNumberApprovalDate || aw?.jobNumberApprovalDate) : '-';
                                                        const wType = aw?.workType || '-';
                                                        const keyId = work.workId && typeof work.workId === 'object' ? work.workId._id : work.workId;

                                                        return (
                                                            <tr key={keyId || work.workName} className="hover:bg-slate-50">
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-mono text-slate-600">{i + 1}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 font-medium text-slate-800">{work.workName}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-medium text-slate-600">{appYear}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center text-slate-600">{bHead}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-right font-mono text-slate-700 font-semibold">{jobAmt} Lacs</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center font-mono text-slate-600">{appDate}</td>
                                                                <td className="border border-slate-200 px-3 py-1.5 text-center text-slate-600">{wType}</td>
                                                            </tr>
                                                        );
                                                    })}
                                                    {(!pkg.works || pkg.works.length === 0) && (
                                                        <tr>
                                                            <td colSpan={7} className="border border-slate-200 px-4 py-6 text-center text-slate-400 italic">No works linked yet.</td>
                                                        </tr>
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                )}

                {/* 2. DTP Approval Section */}
                {activeTab === 'DTP' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="font-bold text-slate-800">DTP Approval Details</h3>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    dtp ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                    {dtp ? '✅ Done' : '⏳ Pending'}
                                </span>
                            </div>
                            {editingSection !== 'dtp' && (
                                <button onClick={() => handleStartEdit('dtp')} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer">
                                    {dtp ? <><Edit2 className="w-3.5 h-3.5" /> Modify DTP</> : <><Plus className="w-3.5 h-3.5" /> Add DTP</>}
                                </button>
                            )}
                        </div>
                        <div className="p-6 flex-1 flex flex-col justify-between">
                            {editingSection === 'dtp' ? (
                                <form onSubmit={handleSaveDtp} className="space-y-4">
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">WS No. of Sending DTP for Approval</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="text" name="dtpSendingNo" value={dtpForm.dtpSendingNo} onChange={handleDtpFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">DTP Sending Date</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="dtpSendingDate" value={dtpForm.dtpSendingDate} onChange={handleDtpFieldChange} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Tender Amount (₹)</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="number" name="tenderAmount" value={dtpForm.tenderAmount} onChange={handleDtpFieldChange} step="0.01" className="excel-cell-input text-right font-mono" />
                                                    </td>
                                                    <td className="excel-label">DTP Approving Authority</td>
                                                    <td className="excel-value">
                                                        <select name="dtpApprovingAuthority" value={dtpForm.dtpApprovingAuthority} onChange={handleDtpFieldChange} className="excel-cell-select">
                                                            <option value="">-- Select --</option>
                                                            <option value="Executive Engineer (EE)">Executive Engineer (EE)</option>
                                                            <option value="The Superintending Engineer, Panchayat Road and Building Circle - 2, Rajkot.">The Superintending Engineer, Rajkot.</option>
                                                            <option value="Road and Building Department">Road and Building Department</option>
                                                        </select>
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">DTP Approval No.</td>
                                                    <td className="excel-value">
                                                        <input type="text" name="dtpApprovalNo" value={dtpForm.dtpApprovalNo} onChange={handleDtpFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">DTP Approval Date</td>
                                                    <td className="excel-value">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="dtpApprovalDate" value={dtpForm.dtpApprovalDate} onChange={handleDtpFieldChange} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Remarks</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <textarea name="remarks" value={dtpForm.remarks} onChange={handleDtpFieldChange} rows={2} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="flex justify-end gap-2 pt-2">
                                        <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                        <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save DTP</button>
                                    </div>
                                </form>
                            ) : dtp ? (
                                <div>
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">WS No. of Sending DTP for Approval</td>
                                                    <td className="excel-value w-[30%] font-mono">{dtp.dtpSendingNo || '-'}</td>
                                                    <td className="excel-label">DTP Sending Date</td>
                                                    <td className="excel-value w-[30%]">{dtp.dtpSendingDate ? new Date(dtp.dtpSendingDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Tender Amount</td>
                                                    <td className="excel-value w-[30%] text-emerald-800 font-bold font-mono">₹{dtp.tenderAmount ? dtp.tenderAmount.toLocaleString('en-IN') : '-'}</td>
                                                    <td className="excel-label">DTP Approving Authority</td>
                                                    <td className="excel-value">{dtp.dtpApprovingAuthority || '-'}</td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">DTP Approval No.</td>
                                                    <td className="excel-value font-mono">{dtp.dtpApprovalNo || '-'}</td>
                                                    <td className="excel-label">DTP Approval Date</td>
                                                    <td className="excel-value">{dtp.dtpApprovalDate ? new Date(dtp.dtpApprovalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Remarks</td>
                                                    <td className="excel-value" colSpan={3}>{dtp.remarks || '-'}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="mt-4 pt-4 border-t border-emerald-200/60 flex justify-end gap-3">
                                        <Link 
                                            href={`/packages/${packageId}/print-forwarding-letter`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-4 py-2 rounded-xl transition-all cursor-pointer"
                                        >
                                            <FileText className="w-4 h-4" /> Generate Forwarding Letter
                                        </Link>
                                        <Link 
                                            href={`/packages/${packageId}/print-dtp-order`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-4 py-2 rounded-xl transition-all cursor-pointer"
                                        >
                                            <Printer className="w-4 h-4" /> Generate DTP Order
                                        </Link>
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                    <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                    <p className="text-slate-500 font-semibold text-sm">DTP approval details are pending.</p>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 3. Tender Section */}
                {activeTab === 'Tender' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Tender Details</h3>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    tender ? (tender.cancelled ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800') : 'bg-amber-100 text-amber-800'
                                }`}>
                                    {tender ? (tender.cancelled ? '🚫 Cancelled' : '✅ Done') : '⏳ Pending'}
                                </span>
                                {tenders && tenders.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                        {tenders.length} {tenders.length === 1 ? 'attempt' : 'attempts'}
                                    </span>
                                )}
                            </div>
                            {editingSection !== 'tender' && (
                                <button onClick={() => handleStartEdit('tender')} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer">
                                    {tender ? <><Edit2 className="w-3.5 h-3.5" /> Modify Tender</> : <><Plus className="w-3.5 h-3.5" /> Add Tender</>}
                                </button>
                            )}
                        </div>
                        <div className="p-6 flex-1 flex flex-col justify-between">
                            {editingSection === 'tender' ? (
                                <form onSubmit={handleSaveTender} className="space-y-4">
                                    <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-slate-50 border border-slate-200 p-4 rounded-2xl mb-4">
                                        <div>
                                            <h4 className="text-xs font-bold text-slate-800">💡 Import from PDF</h4>
                                            <p className="text-[10px] text-slate-500 mt-0.5">Upload nProcure comparative statement PDF to auto-fill bidder details.</p>
                                        </div>
                                        <div>
                                            <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-4 py-2 rounded-xl cursor-pointer transition-all">
                                                {parsingTenderPdf ? (
                                                    <>
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        Parsing PDF...
                                                    </>
                                                ) : (
                                                    <>
                                                        <Upload className="w-3.5 h-3.5" />
                                                        Upload Tender PDF
                                                    </>
                                                )}
                                                <input
                                                    type="file"
                                                    accept=".pdf"
                                                    onChange={handleTenderPdfUpload}
                                                    disabled={parsingTenderPdf}
                                                    className="hidden"
                                                />
                                            </label>
                                        </div>
                                    </div>
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">Tender ID</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="text" name="tenderId" value={tenderForm.tenderId} onChange={handleTenderFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">Tender Notice Year</td>
                                                    <td className="excel-value w-[30%]">
                                                        <select name="tenderNoticeYear" value={tenderForm.tenderNoticeYear} onChange={handleTenderFieldChange} className="excel-cell-select">
                                                            <option value="2024-25">2024-25</option>
                                                            <option value="2025-26">2025-26</option>
                                                            <option value="2026-27">2026-27</option>
                                                        </select>
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Notice / Sr No.</td>
                                                    <td className="excel-value">
                                                        <div className="flex gap-1 items-center">
                                                            <input type="text" name="noticeNo" placeholder="Notice" value={tenderForm.noticeNo} onChange={handleTenderFieldChange} className="excel-cell-input w-2/3" />
                                                            <span className="text-slate-400">/</span>
                                                            <input type="text" name="srNo" placeholder="Sr" value={tenderForm.srNo} onChange={handleTenderFieldChange} className="excel-cell-input w-1/3" />
                                                        </div>
                                                    </td>
                                                    <td className="excel-label">Trial No.</td>
                                                    <td className="excel-value">
                                                        <input type="number" name="trialNo" value={tenderForm.trialNo} onChange={handleTenderFieldChange} className="excel-cell-input font-mono" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Creation Date</td>
                                                    <td className="excel-value">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="tenderCreationDate" value={tenderForm.tenderCreationDate} onChange={handleTenderFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">Last Submission Date</td>
                                                    <td className="excel-value">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="lastDateOfSubmission" value={tenderForm.lastDateOfSubmission} onChange={handleTenderFieldChange} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Tender Opening Date</td>
                                                    <td className="excel-value">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="tenderOpeningDate" value={tenderForm.tenderOpeningDate} onChange={handleTenderFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">Tender Validity Date</td>
                                                    <td className="excel-value bg-amber-100/40 font-mono text-slate-700 px-3 py-2 font-bold select-none">{tenderForm.tenderValidityDate || '-'}</td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Tender Cancelled</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <div className="flex items-center gap-4 px-2">
                                                            <input type="checkbox" name="cancelled" checked={tenderForm.cancelled} onChange={handleTenderFieldChange} className="w-4 h-4 text-emerald-600 border-slate-300 rounded cursor-pointer animate-none" />
                                                            {tenderForm.cancelled && (
                                                                <select name="cancellationReason" value={tenderForm.cancellationReason} onChange={handleTenderFieldChange} className="excel-cell-select py-0.5 border-amber-200">
                                                                    <option value="">-- Reason --</option>
                                                                    <option value="High Rate">High Rate</option>
                                                                    <option value="Single Bidder">Single Bidder</option>
                                                                    <option value="Technical Ground">Technical Ground</option>
                                                                    <option value="Administrative Ground">Administrative Ground</option>
                                                                </select>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Agency / Contractor</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <div className="flex gap-2 items-center p-1">
                                                            <div className="flex-grow">
                                                                <SearchableSelect
                                                                    placeholder="Search contractor..."
                                                                    options={agencies}
                                                                    value={selectedAgencyId || ''}
                                                                    onChange={(id) => {
                                                                        const selected = agencies.find(a => a._id === id);
                                                                        setSelectedAgencyId(id);
                                                                        setTenderForm((prev) => ({ ...prev, contractorName: selected ? selected.name : '' }));
                                                                    }}
                                                                    displayField="name"
                                                                    helperField="address"
                                                                    inputClassName="bg-transparent border-emerald-200"
                                                                />
                                                            </div>
                                                            <div className="flex flex-col gap-1 items-end">
                                                                <button type="button" onClick={() => { setEditingContractorId(null); setIsContractorModalOpen(true); }} className="text-[10px] font-bold text-emerald-700 hover:underline flex-shrink-0 cursor-pointer">+ New Contractor</button>
                                                                {tenderForm.contractorName && (
                                                                    <button type="button" onClick={handleOpenEditContractor} className="text-[10px] font-bold text-amber-600 hover:underline flex-shrink-0 cursor-pointer">Edit Contractor</button>
                                                                )}
                                                            </div>
                                                        </div>
                                                        {tenderForm.contractorName && (() => {
                                                            const sel = selectedAgencyId ? agencies.find(a => a._id === selectedAgencyId) : null;
                                                            if (!sel) return null;
                                                            return (
                                                                <div className="mt-1 px-2 py-1 bg-amber-100/50 border border-amber-200 rounded text-[11px] text-slate-700 flex flex-wrap gap-x-4 gap-y-0.5 font-normal">
                                                                    {sel.proprietorName && <span><strong>Proprietor:</strong> {sel.proprietorName}</span>}
                                                                    {sel.mobileNo && <span><strong>Mobile:</strong> {sel.mobileNo}</span>}
                                                                    {sel.gstNo && <span><strong>GST No:</strong> <code className="font-mono font-bold text-slate-700">{sel.gstNo}</code></span>}
                                                                </div>
                                                            );
                                                        })()}
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Tender Amount (₹)</td>
                                                    <td className="excel-value font-mono font-bold text-emerald-800" colSpan={3}>
                                                        {dtp?.tenderAmount ? `₹${Number(dtp.tenderAmount).toLocaleString('en-IN')}` : <span className="text-amber-600 font-normal italic">DTP Tender Amount not set</span>}
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Above / Below (Word)</td>
                                                    <td className="excel-value">
                                                        <select name="aboveBelowInWord" value={tenderForm.aboveBelowInWord} onChange={handleTenderFieldChange} className="excel-cell-select">
                                                            <option value="Above">Above</option>
                                                            <option value="Below">Below</option>
                                                            <option value="At Par">At Par</option>
                                                        </select>
                                                    </td>
                                                    <td className="excel-label">Above / Below (%)</td>
                                                    <td className="excel-value">
                                                        <input type="number" name="aboveBelowPercentage" value={tenderForm.aboveBelowPercentage} onChange={handleTenderFieldChange} step="0.01" className="excel-cell-input font-mono" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Final Contract Price</td>
                                                    <td className="excel-value font-bold font-mono text-emerald-800" colSpan={3}>
                                                        <input type="number" name="contractPrice" value={tenderForm.contractPrice} onChange={handleTenderFieldChange} step="0.01" className="excel-cell-input font-bold text-emerald-800 text-right font-mono" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Remarks</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <textarea name="remarks" value={tenderForm.remarks} onChange={handleTenderFieldChange} rows={2} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="flex justify-end gap-2 pt-2">
                                        {tender && (
                                            <button type="button" onClick={() => { setIsReTenderModalOpen(true); setReTenderReason(''); }} className="mr-auto px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold cursor-pointer">Re-Tender</button>
                                        )}
                                        <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                        <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save Tender</button>
                                    </div>
                                </form>
                            ) : displayTender ? (
                                <div className="overflow-x-auto space-y-4">
                                    {/* Trial/Attempt selection tabs */}
                                    {tenders && tenders.length > 1 && (
                                        <div className="flex flex-wrap gap-2 mb-4 border-b border-emerald-200/60 pb-3">
                                            {tenders.map((t) => {
                                                const isSel = t._id === selectedTrialId;
                                                return (
                                                    <button
                                                        key={t._id}
                                                        type="button"
                                                        onClick={() => setSelectedTrialId(t._id || null)}
                                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                                                            isSel
                                                                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                                                : t.cancelled
                                                                ? 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100'
                                                                : 'bg-emerald-100/60 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                                        }`}
                                                    >
                                                        Trial #{t.trialNo} {t.cancelled ? '🚫' : '✅'}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {displayTender.cancelled && (
                                        <div className="bg-rose-50 border border-rose-200 p-3 rounded-xl text-xs font-semibold text-rose-800 mb-2">
                                            🚫 <strong>Tender Cancelled (Trial #{displayTender.trialNo}):</strong> {displayTender.cancellationReason || 'No reason specified'}
                                        </div>
                                    )}

                                    {!tender && (
                                        <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-xs font-semibold text-amber-800 mb-2 animate-none">
                                            ⏳ <strong>No Active Tender:</strong> All previous trials have been cancelled. Click &quot;Add Tender&quot; to start a new trial.
                                        </div>
                                    )}

                                    <table className="excel-table">
                                        <tbody>
                                            <tr>
                                                <td className="excel-label">Tender ID</td>
                                                <td className="excel-value w-[30%]">{displayTender.tenderId || '-'}</td>
                                                <td className="excel-label">Tender Notice Year</td>
                                                <td className="excel-value w-[30%]">{displayTender.tenderNoticeYear || '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Notice / Sr No.</td>
                                                <td className="excel-value">
                                                    No: {displayTender.noticeNo || '-'} &nbsp;|&nbsp; Sr: {displayTender.srNo || '-'}
                                                </td>
                                                <td className="excel-label">Trial No.</td>
                                                <td className="excel-value font-mono">{displayTender.trialNo || '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Creation Date</td>
                                                <td className="excel-value">{displayTender.tenderCreationDate ? new Date(displayTender.tenderCreationDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                <td className="excel-label">Last Submission Date</td>
                                                <td className="excel-value">{displayTender.lastDateOfSubmission ? new Date(displayTender.lastDateOfSubmission).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Tender Opening Date</td>
                                                <td className="excel-value">{displayTender.tenderOpeningDate ? new Date(displayTender.tenderOpeningDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                <td className="excel-label">Tender Validity Date</td>
                                                <td className="excel-value font-mono">{displayTender.tenderValidityDate ? new Date(displayTender.tenderValidityDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Contractor Name</td>
                                                <td className="excel-value" colSpan={3}>{displayTender.contractorName || '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Tender Amount</td>
                                                <td className="excel-value font-mono font-bold text-emerald-800">
                                                    ₹{(dtp?.tenderAmount || displayTender.estimatedAmount) ? Number(dtp?.tenderAmount || displayTender.estimatedAmount).toLocaleString('en-IN') : '-'}
                                                </td>
                                                <td className="excel-label">Above / Below %</td>
                                                <td className="excel-value font-mono">
                                                    {displayTender.aboveBelowPercentage !== undefined && displayTender.aboveBelowPercentage !== null && displayTender.aboveBelowPercentage !== ''
                                                        ? `${displayTender.aboveBelowPercentage}% ${displayTender.aboveBelowInWord || ''}` 
                                                        : (displayTender.aboveBelowInWord || '-')}
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Final Contract Price</td>
                                                <td className="excel-value text-emerald-800 font-bold font-mono" colSpan={3}>₹{displayTender.contractPrice ? Number(displayTender.contractPrice).toLocaleString('en-IN') : '-'}</td>
                                            </tr>
                                            <tr>
                                                <td className="excel-label">Remarks</td>
                                                <td className="excel-value" colSpan={3}>{displayTender.remarks || '-'}</td>
                                            </tr>
                                        </tbody>
                                    </table>

                                    {/* Comparative Bidders Table */}
                                    {displayTender.bidders && displayTender.bidders.length > 0 && (
                                        <div className="mt-6">
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                                                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                                                    <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block"></span>
                                                    Comparative Statement — All Bidders
                                                </h4>
                                                <button 
                                                    type="button" 
                                                    onClick={handleOpenTenderFeeModal}
                                                    className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-3 py-1.5 rounded-lg transition-all cursor-pointer shadow-2xs"
                                                >
                                                    <CreditCard className="w-3.5 h-3.5" />
                                                    Manage Tender Fees
                                                </button>
                                            </div>
                                            <div className="border border-emerald-200 rounded-xl overflow-x-auto shadow-2xs">
                                                <table className="w-full text-left border-collapse text-xs">
                                                    <thead>
                                                        <tr className="bg-emerald-100/90 text-emerald-950 font-bold border-b border-emerald-200">
                                                            <th className="px-3 py-2 text-center w-[8%] text-emerald-950">Rank</th>
                                                            <th className="px-3 py-2 text-emerald-950">Name of Party</th>
                                                            <th className="px-3 py-2 text-right w-[15%] text-emerald-950">Above / Below</th>
                                                            <th className="px-3 py-2 text-right w-[15%] text-emerald-950">Percentage (%)</th>
                                                            <th className="px-3 py-2 text-right w-[20%] text-emerald-950">Total Amount (₹)</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-emerald-100">
                                                        {displayTender.bidders.map((b, idx: number) => {
                                                            const isWinner = b.contractorName === displayTender.contractorName;
                                                            return (
                                                                <tr key={idx} className={`transition-colors ${isWinner ? 'bg-emerald-100/60' : 'hover:bg-emerald-50/60'}`}>
                                                                    <td className="px-3 py-2 text-center">
                                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                                            isWinner ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-100 text-slate-600'
                                                                        }`}>
                                                                            {b.rank}
                                                                        </span>
                                                                    </td>
                                                                    <td className="px-3 py-2 text-slate-800 font-medium">
                                                                        {b.contractorName}
                                                                        {isWinner && <span className="ml-2 text-[9px] font-bold text-emerald-800 bg-emerald-200 px-1.5 py-0.5 rounded-full">✓ Contract Awarded</span>}
                                                                    </td>
                                                                    <td className="px-3 py-2 text-right text-slate-600">{b.aboveBelow}</td>
                                                                    <td className="px-3 py-2 text-right font-mono text-slate-700 font-semibold">{b.percentage}%</td>
                                                                    <td className="px-3 py-2 text-right font-mono text-emerald-800 font-semibold">{b.totalAmount ? `₹${b.totalAmount.toLocaleString('en-IN')}` : '-'}</td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                    <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                    <p className="text-slate-500 font-semibold text-sm">Tender details are pending.</p>
                                </div>
                            )}
                        </div>
                    </div>

                )}

                {/* 4. Tender Approval Section */}
                {activeTab === 'Approval' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="font-bold text-slate-800">Tender Approval</h3>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        (approval?.notRequired || isTenderApprovalNotRequired) 
                                            ? 'bg-slate-100 text-slate-800' 
                                            : approval ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                    }`}>
                                        {(approval?.notRequired || isTenderApprovalNotRequired) 
                                            ? '🚫 Not Required' 
                                            : approval ? '✅ Done' : '⏳ Pending'}
                                    </span>
                            </div>
                            {editingSection !== 'approval' && (
                                <button 
                                    onClick={() => handleStartEdit('approval')}
                                    disabled={!tender || tender.cancelled} 
                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {approval ? <><Edit2 className="w-3.5 h-3.5" /> Modify Approval</> : <><Plus className="w-3.5 h-3.5" /> Add Approval</>}
                                </button>
                            )}
                        </div>
                        <div className="p-6 flex-1 flex flex-col justify-between">
                            {editingSection === 'approval' ? (
                                <form onSubmit={handleSaveApproval} className="space-y-4">
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">Approval Requirement</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <label className="inline-flex items-center gap-2 cursor-pointer py-1">
                                                            <input 
                                                                type="checkbox" 
                                                                name="notRequired" 
                                                                checked={approvalForm.notRequired || isTenderApprovalNotRequired} 
                                                                disabled={isTenderApprovalNotRequired}
                                                                onChange={handleApprovalFieldChange} 
                                                                className="w-4 h-4 text-emerald-600 border-slate-200 rounded cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed" 
                                                            />
                                                            <span className="text-xs font-bold text-slate-700">Tender Approval Not Required {isTenderApprovalNotRequired && "(Auto - Price < 50L)"}</span>
                                                        </label>
                                                    </td>
                                                </tr>
                                                {!approvalForm.notRequired && (
                                                    <>
                                                        <tr>
                                                            <td className="excel-label">Proposal Date</td>
                                                            <td className="excel-value w-[30%]">
                                                                <input type="text" placeholder="DD/MM/YYYY" name="proposalDate" value={approvalForm.proposalDate} onChange={handleApprovalFieldChange} className="excel-cell-input" />
                                                            </td>
                                                            <td className="excel-label">Tender Approval Office</td>
                                                            <td className="excel-value w-[30%]">
                                                                <select name="tenderApprovalOffice" value={approvalForm.tenderApprovalOffice} onChange={handleApprovalFieldChange} className="excel-cell-select">
                                                                    <option value="">-- Select Office --</option>
                                                                    <option value="Executive Engineer (EE)">Executive Engineer (EE)</option>
                                                                    <option value="The Superintending Engineer, Panchayat Road and Building Circle - 2, Rajkot.">The Superintending Engineer, Rajkot.</option>
                                                                    <option value="Road and Building Department">Road and Building Department</option>
                                                                </select>
                                                            </td>
                                                        </tr>
                                                        <tr>
                                                            <td className="excel-label">Tender Approval No.</td>
                                                            <td className="excel-value">
                                                                <input type="text" name="tenderApprovalNo" value={approvalForm.tenderApprovalNo} onChange={handleApprovalFieldChange} className="excel-cell-input" />
                                                            </td>
                                                            <td className="excel-label">Tender Approval Date</td>
                                                            <td className="excel-value">
                                                                <input type="text" placeholder="DD/MM/YYYY" name="tenderApprovalDate" value={approvalForm.tenderApprovalDate} onChange={handleApprovalFieldChange} className="excel-cell-input" />
                                                            </td>
                                                        </tr>
                                                    </>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="flex justify-end gap-2 pt-2">
                                        <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                        <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save Approval</button>
                                    </div>
                                </form>
                            ) : approval ? (
                                <div>
                                    {(approval.notRequired || isTenderApprovalNotRequired) ? (
                                        <div className="bg-emerald-100/60 border border-emerald-200 p-3 rounded-xl text-xs font-semibold text-emerald-900 italic">
                                            🚫 Tender Approval is marked as <strong>Not Required</strong> for this package.
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto">
                                            <table className="excel-table">
                                                <tbody>
                                                    <tr>
                                                        <td className="excel-label">Proposal Date</td>
                                                        <td className="excel-value w-[30%]">{approval.proposalDate ? new Date(approval.proposalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                        <td className="excel-label">Approval Office</td>
                                                        <td className="excel-value w-[30%]">{approval.tenderApprovalOffice || '-'}</td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Approval Number</td>
                                                        <td className="excel-value">{approval.tenderApprovalNo || '-'}</td>
                                                        <td className="excel-label">Approval Date</td>
                                                        <td className="excel-value">{approval.tenderApprovalDate ? new Date(approval.tenderApprovalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                    <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                    <p className="text-slate-500 font-semibold text-sm">Approval details are pending.</p>
                                </div>
                            )}
                        </div>
                    </div>

                )}

                {/* 5. LOA Issued Section */}
                {activeTab === 'LOA' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                        <div className="px-3 py-2 sm:px-4 sm:py-2.5 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <h3 className="font-bold text-slate-800">Letter of Acceptance (LOA)</h3>
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    loa ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                    {loa ? '✅ Done' : '⏳ Pending'}
                                </span>
                            </div>
                            {editingSection !== 'loa' && (
                                <button 
                                    onClick={() => handleStartEdit('loa')}
                                    disabled={!tender || tender.cancelled} 
                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {loa ? <><Edit2 className="w-3.5 h-3.5" /> Modify LOA</> : <><Plus className="w-3.5 h-3.5" /> Add LOA</>}
                                </button>
                            )}
                        </div>
                        <div className="p-3 sm:p-4 flex-1">
                            {editingSection === 'loa' ? (
                                <form onSubmit={handleSaveLoa} className="space-y-2.5">
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">Acceptance Letter WS No.</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="text" name="acceptanceLetterWorksheetNo" value={loaForm.acceptanceLetterWorksheetNo} onChange={handleLoaFieldChange} className="excel-cell-input" />
                                                    </td>
                                                    <td className="excel-label">Acceptance Letter Date</td>
                                                    <td className="excel-value w-[30%]">
                                                        <input type="text" placeholder="DD/MM/YYYY" name="acceptanceLetterDate" value={loaForm.acceptanceLetterDate} onChange={handleLoaFieldChange} className="excel-cell-input" />
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Duration of Work (Months)</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <input type="number" name="workDurationMonths" value={loaForm.workDurationMonths} onChange={handleLoaFieldChange} className="excel-cell-input" />
                                                    </td>
                                                </tr>

                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="flex justify-end gap-2 pt-1">
                                        <button type="button" onClick={handleCancelEdit} className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-lg text-xs font-semibold cursor-pointer">Cancel</button>
                                        <button type="submit" className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 cursor-pointer">Save LOA</button>
                                    </div>
                                </form>
                            ) : loa ? (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="excel-table">
                                            <tbody>
                                                <tr>
                                                    <td className="excel-label">Acceptance Letter WS No.</td>
                                                    <td className="excel-value w-[30%] font-mono">{loa.acceptanceLetterWorksheetNo || '-'}</td>
                                                    <td className="excel-label">Acceptance Letter Date</td>
                                                    <td className="excel-value w-[30%]">{loa.acceptanceLetterDate ? new Date(loa.acceptanceLetterDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                </tr>
                                                <tr>
                                                    <td className="excel-label">Duration of Work</td>
                                                    <td className="excel-value" colSpan={3}>
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span>{loa.workDurationMonths ? `${loa.workDurationMonths} Months` : '-'}</span>
                                                            <Link
                                                                href={`/packages/${packageId}/print-loa`}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                                                            >
                                                                <Printer className="w-3.5 h-3.5" /> Print LOA
                                                            </Link>
                                                        </div>
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            ) : (
                                <div className="text-center py-4 border border-dashed border-emerald-200 rounded-xl bg-emerald-100/40">
                                    <AlertCircle className="w-7 h-7 text-emerald-600 mx-auto mb-1.5" />
                                    <p className="text-slate-500 font-semibold text-xs">LOA details are pending.</p>
                                </div>
                            )}
                            {loa && (
                                <div className="mt-3 pt-3 border-t border-emerald-200/60">
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                        <h4 className="font-bold text-slate-700 text-xs">Notice</h4>
                                        {editingSection !== 'loaNotice' && (
                                            <button
                                                onClick={() => handleStartEdit('loaNotice', 'new')}
                                                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer"
                                            >
                                                <Plus className="w-3.5 h-3.5" /> Add Notice
                                            </button>
                                        )}
                                    </div>
                                    {(Array.isArray(loa.notices) ? loa.notices : []).map((notice, idx: number) => (
                                        <div key={notice?._id || idx} className="mb-2 border border-emerald-100 rounded-lg p-2.5 bg-white/60">
                                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                                <span className="text-xs font-bold text-slate-600">{noticeOrdinal(idx)} Notice</span>
                                                {editingSection !== 'loaNotice' && (
                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            onClick={() => handleStartEdit('loaNotice', idx)}
                                                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition-all cursor-pointer"
                                                        >
                                                            <Edit2 className="w-3 h-3" /> Modify
                                                        </button>
                                                        <Link
                                                            href={`/packages/${packageId}/print-notice?n=${idx}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-all cursor-pointer"
                                                        >
                                                            <Printer className="w-3 h-3" /> Print Notice
                                                        </Link>
                                                    </div>
                                                )}
                                            </div>
                                            {editingSection === 'loaNotice' && editingNoticeIndex === idx ? (
                                                renderNoticeForm()
                                            ) : (
                                                <div className="overflow-x-auto">
                                                    <table className="excel-table">
                                                        <tbody>
                                                            <tr>
                                                                <td className="excel-label">Ws No.</td>
                                                                <td className="excel-value w-[30%] font-mono">{notice?.wsNo || '-'}</td>
                                                                <td className="excel-label">Notice Date</td>
                                                                <td className="excel-value w-[30%]">{notice?.noticeDate ? new Date(notice.noticeDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                            </tr>
                                                        </tbody>
                                                    </table>
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                    {editingSection === 'loaNotice' && editingNoticeIndex === 'new' && (
                                        <div className="mb-2 border border-dashed border-emerald-300 rounded-lg p-2.5 bg-emerald-50/50">
                                            <span className="text-xs font-bold text-slate-600 block mb-2">{noticeOrdinal(Array.isArray(loa.notices) ? loa.notices.length : 0)} Notice</span>
                                            {renderNoticeForm()}
                                        </div>
                                    )}
                                    {(!Array.isArray(loa.notices) || loa.notices.length === 0) && editingSection !== 'loaNotice' && (
                                        <p className="text-slate-400 font-semibold text-xs italic">Notice details are pending.</p>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* 6. Work Order Section */}
                {activeTab === 'Work Order' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                                <h3 className="font-bold text-slate-800">Work Order</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                workOrder?.notRequired 
                                    ? 'bg-slate-100 text-slate-800' 
                                    : workOrder ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                                {workOrder?.notRequired ? '🚫 Not Required' : workOrder ? '✅ Done' : '⏳ Pending'}
                            </span>
                        </div>
                        {editingSection !== 'workOrder' && (
                            <button 
                                onClick={() => handleStartEdit('workOrder')}
                                disabled={!loa} 
                                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                            >
                                {workOrder ? <><Edit2 className="w-3.5 h-3.5" /> Modify Work Order</> : <><Plus className="w-3.5 h-3.5" /> Add Work Order</>}
                            </button>
                        )}
                    </div>
                    <div className="p-4 sm:p-6">
                        {editingSection === 'workOrder' ? (
                            <form onSubmit={handleSaveWorkOrder} className="space-y-4">
                                <div className="overflow-x-auto">
                                    <table className="excel-table">
                                        <tbody>
                                            <tr>
                                                <td className="excel-label">Requirement</td>
                                                <td className="excel-value" colSpan={3}>
                                                    <label className="inline-flex items-center gap-2 cursor-pointer py-1">
                                                        <input 
                                                            type="checkbox" 
                                                            name="notRequired" 
                                                            checked={woForm.notRequired || false} 
                                                            onChange={handleWoFieldChange} 
                                                            className="w-4 h-4 text-emerald-600 border-slate-200 rounded cursor-pointer" 
                                                        />
                                                        <span className="text-xs font-bold text-slate-700">Work Order Not Required</span>
                                                    </label>
                                                </td>
                                            </tr>
                                            {!woForm.notRequired && (
                                                <>
                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Agreement Details</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Agreement Year</td>
                                                        <td className="excel-value w-[30%]">
                                                            <select name="agreementYear" value={woForm.agreementYear} onChange={handleWoFieldChange} className="excel-cell-select">
                                                                <option value="2024-25">2024-25</option>
                                                                <option value="2025-26">2025-26</option>
                                                                <option value="2026-27">2026-27</option>
                                                            </select>
                                                        </td>
                                                        <td className="excel-label">Agreement No.</td>
                                                        <td className="excel-value w-[30%]">
                                                            <input type="text" name="agreementNo" value={woForm.agreementNo} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Agreement Date</td>
                                                        <td className="excel-value" colSpan={3}>
                                                            <input type="text" placeholder="DD/MM/YYYY" name="agreementDate" value={woForm.agreementDate || ''} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>

                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Security Deposit Details</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">SD Type</td>
                                                        <td className="excel-value">
                                                            <select name="securityDepositType" value={woForm.securityDepositType} onChange={handleWoFieldChange} className="excel-cell-select">
                                                                <option value="FDR">FDR</option>
                                                                <option value="Bank Guarantee">Bank Guarantee</option>
                                                            </select>
                                                        </td>
                                                        <td className="excel-label">Bank Name</td>
                                                        <td className="excel-value">
                                                            <div className="flex gap-2 items-center">
                                                                <div className="flex-grow">
                                                                    <SearchableSelect
                                                                        placeholder="Search bank..."
                                                                        options={banks}
                                                                        value={banks.find(b => b.name === woForm.securityDepositBankName)?._id || ''}
                                                                        onChange={(id) => {
                                                                            const selected = banks.find(b => b._id === id);
                                                                            setWoForm((prev) => ({ ...prev, securityDepositBankName: selected ? selected.name : '' }));
                                                                        }}
                                                                        displayField="name"
                                                                        inputClassName="bg-transparent border-emerald-200"
                                                                    />
                                                                </div>
                                                                <button type="button" onClick={() => { setActiveBankField('security'); setIsBankModalOpen(true); }} className="px-2 py-1 text-[10px] font-bold text-white bg-emerald-600 rounded-md whitespace-nowrap cursor-pointer hover:bg-emerald-700">+ Add</button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">SD Number</td>
                                                        <td className="excel-value">
                                                            <input type="text" name="securityDepositNumber" value={woForm.securityDepositNumber} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                        <td className="excel-label">SD Amount (₹)</td>
                                                        <td className="excel-value">
                                                            <input type="number" name="securityDepositAmount" value={woForm.securityDepositAmount} onChange={handleWoFieldChange} className="excel-cell-input font-mono" />
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">SD Date</td>
                                                        <td className="excel-value" colSpan={3}>
                                                            <input type="text" placeholder="DD/MM/YYYY" name="securityDepositDate" value={woForm.securityDepositDate} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>

                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Additional Security Deposit (ASD)</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">ASD Type</td>
                                                        <td className="excel-value">
                                                            <select name="additionalSecurityDepositType" value={woForm.additionalSecurityDepositType} onChange={handleWoFieldChange} className="excel-cell-select">
                                                                <option value="FDR">FDR</option>
                                                                <option value="Bank Guarantee">Bank Guarantee</option>
                                                            </select>
                                                        </td>
                                                        <td className="excel-label">Bank Name</td>
                                                        <td className="excel-value">
                                                            <div className="flex gap-2 items-center">
                                                                <div className="flex-grow">
                                                                    <SearchableSelect
                                                                        placeholder="Search bank..."
                                                                        options={banks}
                                                                        value={banks.find(b => b.name === woForm.additionalSecurityDepositBankName)?._id || ''}
                                                                        onChange={(id) => {
                                                                            const selected = banks.find(b => b._id === id);
                                                                            setWoForm((prev) => ({ ...prev, additionalSecurityDepositBankName: selected ? selected.name : '' }));
                                                                        }}
                                                                        displayField="name"
                                                                        inputClassName="bg-transparent border-emerald-200"
                                                                    />
                                                                </div>
                                                                <button type="button" onClick={() => { setActiveBankField('additional'); setIsBankModalOpen(true); }} className="px-2 py-1 text-[10px] font-bold text-white bg-emerald-600 rounded-md whitespace-nowrap cursor-pointer hover:bg-emerald-700">+ Add</button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">ASD Number</td>
                                                        <td className="excel-value">
                                                            <input type="text" name="additionalSecurityDepositNumber" value={woForm.additionalSecurityDepositNumber} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                        <td className="excel-label">ASD Amount (₹)</td>
                                                        <td className="excel-value">
                                                            <input type="number" name="additionalSecurityDepositAmount" value={woForm.additionalSecurityDepositAmount} onChange={handleWoFieldChange} className="excel-cell-input font-mono" />
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">ASD Date</td>
                                                        <td className="excel-value" colSpan={3}>
                                                            <input type="text" placeholder="DD/MM/YYYY" name="additionalSecurityDepositDate" value={woForm.additionalSecurityDepositDate} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>

                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Work Order Issuance Timelines</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Work Order WS No.</td>
                                                        <td className="excel-value">
                                                            <input type="text" name="workOrderWorksheetNo" value={woForm.workOrderWorksheetNo} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                        <td className="excel-label">Work Order Date</td>
                                                        <td className="excel-value">
                                                            <input type="text" placeholder="DD/MM/YYYY" name="workOrderDate" value={woForm.workOrderDate} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Time Limit Starts From</td>
                                                        <td className="excel-value">
                                                            <input type="text" placeholder="DD/MM/YYYY" name="timeLimitStartsFrom" value={woForm.timeLimitStartsFrom} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                        <td className="excel-label">Stipulated Completion Date</td>
                                                        <td className="excel-value font-semibold text-slate-700 bg-transparent px-3 py-2">
                                                            {woForm.stipulatedCompletionDate || '-'}
                                                        </td>
                                                    </tr>

                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">File</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">File Sent On Date</td>
                                                        <td className="excel-value">
                                                            <input type="text" placeholder="DD/MM/YYYY" name="fileSentOnDate" value={woForm.fileSentOnDate} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                        <td className="excel-label">Potaka No.</td>
                                                        <td className="excel-value">
                                                            <input type="text" name="potakaNo" value={woForm.potakaNo} onChange={handleWoFieldChange} className="excel-cell-input" />
                                                        </td>
                                                    </tr>
                                                </>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                    <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save Work Order</button>
                                </div>
                            </form>
                        ) : workOrder ? (
                            <div>
                                {workOrder.notRequired ? (
                                    <div className="bg-emerald-100/60 border border-emerald-200 p-3 rounded-xl text-xs font-semibold text-emerald-900 italic">
                                        🚫 Work Order is marked as <strong>Not Required</strong> for this package.
                                    </div>
                                ) : (
                                    <>
                                        <div className="overflow-x-auto">
                                            <table className="excel-table">
                                                <tbody>
                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Agreement & Work Order</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Agreement Details</td>
                                                        <td className="excel-value w-[30%]" colSpan={3}>No: {workOrder.agreementNo || '-'} &nbsp;|&nbsp; Date: {workOrder.agreementDate ? new Date(workOrder.agreementDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Work Order Details</td>
                                                        <td className="excel-value font-mono" colSpan={3}>WS No: {workOrder.workOrderWorksheetNo || '-'} &nbsp;|&nbsp; Date: {workOrder.workOrderDate ? new Date(workOrder.workOrderDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Time Limit Starts From</td>
                                                        <td className="excel-value w-[30%]">{workOrder.timeLimitStartsFrom ? new Date(workOrder.timeLimitStartsFrom).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                        <td className="excel-label">Stipulated Completion Date</td>
                                                        <td className="excel-value w-[30%]">{workOrder.stipulatedCompletionDate ? new Date(workOrder.stipulatedCompletionDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                    </tr>
                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">Security Deposits</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">Security Deposit</td>
                                                        <td className="excel-value font-mono" colSpan={3}>
                                                            Type: {workOrder.securityDepositType || '-'} &nbsp;|&nbsp; Bank: {workOrder.securityDepositBankName || '-'} &nbsp;|&nbsp; No: {workOrder.securityDepositNumber || '-'} &nbsp;|&nbsp; Amount: <strong className="text-emerald-900">₹{workOrder.securityDepositAmount?.toLocaleString('en-IN') || 0}</strong>
                                                        </td>
                                                    </tr>
                                                    {Number(workOrder.additionalSecurityDepositAmount || 0) > 0 && (
                                                        <tr>
                                                            <td className="excel-label">Additional SD</td>
                                                            <td className="excel-value font-mono" colSpan={3}>
                                                                Type: {workOrder.additionalSecurityDepositType || '-'} &nbsp;|&nbsp; Bank: {workOrder.additionalSecurityDepositBankName || '-'} &nbsp;|&nbsp; No: {workOrder.additionalSecurityDepositNumber || '-'} &nbsp;|&nbsp; Amount: <strong className="text-emerald-900">₹{workOrder.additionalSecurityDepositAmount?.toLocaleString('en-IN') || 0}</strong>
                                                            </td>
                                                        </tr>
                                                    )}
                                                    <tr className="bg-emerald-100/90">
                                                        <th colSpan={4} className="px-4 py-1.5 text-xs font-bold text-emerald-950 bg-emerald-100/90 border-b border-emerald-200 text-left uppercase tracking-wider">File</th>
                                                    </tr>
                                                    <tr>
                                                        <td className="excel-label">File Sent On Date</td>
                                                        <td className="excel-value w-[30%]">{workOrder.fileSentOnDate ? new Date(workOrder.fileSentOnDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}</td>
                                                        <td className="excel-label">Potaka No.</td>
                                                        <td className="excel-value w-[30%] font-mono">{workOrder.potakaNo || '-'}</td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </div>
                                        <div className="mt-4 pt-4 border-t border-emerald-200/50 flex justify-end gap-3">
                                            <Link 
                                                href={`/packages/${packageId}/print-agreement`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-4 py-2 rounded-xl transition-all cursor-pointer"
                                            >
                                                <Printer className="w-4 h-4" /> Print Agreement
                                            </Link>
                                            <Link 
                                                href={`/packages/${packageId}/print-work-order`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200 border border-emerald-300 px-4 py-2 rounded-xl transition-all cursor-pointer"
                                            >
                                                <Printer className="w-4 h-4" /> Print Work Order
                                            </Link>
                                        </div>
                                    </>
                                )}
                            </div>
                        ) : (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">Work Order details are pending.</p>
                            </div>
                        )}
                    </div>
                </div>

                )}

                {/* 6B. Progress */}
                {activeTab === 'Progress' && (
                <div className="bg-white border-2 border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-bold text-slate-800">Progress</h3>
                        <span className="text-[11px] font-semibold text-slate-400">Status updates &amp; photo history</span>
                    </div>
                    <div className="p-4 sm:p-6">
                        <ProgressSection
                            packageId={packageId}
                            works={isBuildingWork && pkg.packageName
                                ? [pkg.packageName]
                                : (pkg.works || []).map((w) => w?.workName).filter((n): n is string => Boolean(n))}
                            stipulatedCompletionDate={workOrder?.stipulatedCompletionDate}
                            actualCompletionDate={bills?.find((b) => b.billType === 'Final' || b.actualCompletionDate)?.actualCompletionDate}
                        />
                    </div>
                </div>
                )}

                {/* Bill of Quantities (BOQ) Section */}
                {activeTab === 'BOQ' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Bill of Quantities (BOQ)</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                boq ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                                {boq ? '✅ Done' : '⏳ Pending'}
                            </span>
                            {boq?.items && boq.items.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    {boq.items.length} {boq.items.length === 1 ? 'item' : 'items'}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            {boq && boq.items && boq.items.length > 0 && editingSection !== 'boq' && (
                                <button
                                    type="button"
                                    onClick={() => setIsBoqExpanded(!isBoqExpanded)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer border border-slate-200 shadow-2xs"
                                >
                                    {isBoqExpanded ? (
                                        <>
                                            <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                                            Collapse Items
                                        </>
                                    ) : (
                                        <>
                                            <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                                            Expand Items ({boq.items.length})
                                        </>
                                    )}
                                </button>
                            )}

                            {editingSection !== 'boq' && (
                                <button 
                                    onClick={() => handleStartEdit('boq')}
                                    disabled={!tender || tender.cancelled} 
                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {boq ? <><Edit2 className="w-3.5 h-3.5" /> Modify BOQ</> : <><Plus className="w-3.5 h-3.5" /> Add BOQ</>}
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="p-4 sm:p-6">
                        {!tender ? (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">Please complete Tender Details before adding BOQ.</p>
                            </div>
                        ) : editingSection === 'boq' ? (
                            <form onSubmit={handleSaveBoq} className="space-y-4">
                                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-emerald-100/50 border border-emerald-200 p-3.5 rounded-xl">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-emerald-950 uppercase tracking-wider">BOQ Line Items Editor</span>
                                        <span className="text-xs bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full font-semibold">
                                            {boqForm.items?.length || 0} items
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 border border-emerald-300 shadow-2xs text-xs font-bold rounded-lg text-emerald-800 bg-emerald-100/80 hover:bg-emerald-200/80 transition-all">
                                            {parsingBoq ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                                            {parsingBoq ? 'Parsing PDF...' : 'Fetch from PDF'}
                                            <input type="file" className="hidden" accept=".pdf" onChange={handleBoqPdfUpload} disabled={parsingBoq} />
                                        </label>
                                        <button
                                            type="button"
                                            onClick={handleBoqAddItem}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-transparent text-xs font-bold rounded-lg text-white bg-emerald-600 hover:bg-emerald-700 shadow-2xs transition-colors cursor-pointer"
                                        >
                                            <Plus className="w-3.5 h-3.5" /> Add Item
                                        </button>
                                    </div>
                                </div>

                                <div className="overflow-x-auto border border-emerald-200 rounded-xl shadow-2xs">
                                    <table className="min-w-full divide-y divide-emerald-200">
                                        <thead className="bg-emerald-100/90 text-emerald-950">
                                            <tr>
                                                <th className="px-3 py-2 text-center text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-20">No.</th>
                                                <th className="px-3 py-2 text-left text-[11px] font-bold text-emerald-950 uppercase tracking-wider">Description of Item</th>
                                                <th className="px-3 py-2 text-right text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-28">Qty</th>
                                                <th className="px-3 py-2 text-left text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-24">Unit</th>
                                                <th className="px-3 py-2 text-right text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-28">Rate (₹)</th>
                                                <th className="px-3 py-2 text-right text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-32">Amount (₹)</th>
                                                <th className="px-3 py-2 text-center text-[11px] font-bold text-emerald-950 uppercase tracking-wider w-28">Type</th>
                                                <th className="px-3 py-2 w-12"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="bg-transparent divide-y divide-emerald-200/60">
                                            {boqForm.items?.map((item, idx: number) => (
                                                <tr key={idx} className="hover:bg-emerald-100/40 transition-colors">
                                                    <td className="px-2 py-1.5">
                                                        <input
                                                            type="text"
                                                            value={item.itemNo}
                                                            onChange={(e) => handleBoqItemChange(idx, 'itemNo', e.target.value)}
                                                            className="w-full text-center px-1.5 py-1 border border-emerald-200 rounded-md text-xs font-mono bg-emerald-100/60"
                                                            required
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1.5">
                                                        <textarea
                                                            value={item.description}
                                                            onChange={(e) => handleBoqItemChange(idx, 'description', e.target.value)}
                                                            className="w-full px-2 py-1 border border-emerald-200 rounded-md text-xs resize-y bg-emerald-100/60"
                                                            rows={1}
                                                            required
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1.5">
                                                        <input
                                                            type="number"
                                                            value={item.quantity}
                                                            onChange={(e) => handleBoqItemChange(idx, 'quantity', parseFloat(e.target.value) || 0)}
                                                            className="w-full text-right px-2 py-1 border border-emerald-200 rounded-md text-xs font-mono bg-emerald-100/60"
                                                            required
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1.5">
                                                        <input
                                                            type="text"
                                                            value={item.unit}
                                                            onChange={(e) => handleBoqItemChange(idx, 'unit', e.target.value)}
                                                            className="w-full px-2 py-1 border border-emerald-200 rounded-md text-xs text-center bg-emerald-100/60"
                                                            required
                                                        />
                                                    </td>
                                                    <td className="px-2 py-1.5">
                                                        <input
                                                            type="number"
                                                            value={item.rate}
                                                            onChange={(e) => handleBoqItemChange(idx, 'rate', parseFloat(e.target.value) || 0)}
                                                            className="w-full text-right px-2 py-1 border border-emerald-200 rounded-md text-xs font-mono bg-emerald-100/60"
                                                            required
                                                        />
                                                    </td>
                                                    <td className="px-3 py-1.5 text-right text-xs font-bold text-slate-800 font-mono">
                                                        ₹{item.amount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                                    </td>
                                                    <td className="px-2 py-1.5">
                                                        <select
                                                            value={item.itemType}
                                                            onChange={(e) => handleBoqItemChange(idx, 'itemType', e.target.value)}
                                                            className="w-full px-2 py-1 border border-emerald-200 rounded-md text-xs bg-emerald-100/60"
                                                        >
                                                            <option value="Standard">Standard</option>
                                                            <option value="Extra">Extra</option>
                                                        </select>
                                                    </td>
                                                    <td className="px-2 py-1.5 text-center">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleBoqRemoveItem(idx)}
                                                            className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50 cursor-pointer"
                                                            title="Delete Item"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="flex justify-between items-center bg-emerald-100/60 p-4 rounded-xl border border-emerald-200">
                                    <span className="text-sm font-bold text-emerald-950">Total BOQ Amount (Excl. GST):</span>
                                    <span className="text-lg font-black text-emerald-900 font-mono">
                                        ₹{boqForm.totalAmount?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                    </span>
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                    <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer">Save BOQ</button>
                                </div>
                            </form>
                        ) : boq ? (
                            <div className="space-y-4">
                                {/* Items Breakdown Table */}
                                {!isBoqExpanded ? (
                                    <div className="p-4 text-center text-xs text-slate-600 bg-emerald-100/50 border border-emerald-200 rounded-xl">
                                        <button
                                            type="button"
                                            onClick={() => setIsBoqExpanded(true)}
                                            className="inline-flex items-center gap-1.5 text-emerald-900 hover:text-emerald-950 font-bold hover:underline cursor-pointer"
                                        >
                                            <ChevronDown className="w-4 h-4" />
                                            {boq.items?.length || 0} BOQ line items collapsed. Click to expand full items breakdown.
                                        </button>
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto border border-emerald-200 rounded-xl max-h-[500px] overflow-y-auto shadow-2xs">
                                        <table className="min-w-full divide-y divide-emerald-200 text-xs">
                                            <thead className="bg-emerald-100/90 text-emerald-950 sticky top-0 z-10">
                                                <tr className="text-emerald-950 font-bold">
                                                    <th className="px-3 py-2.5 text-center w-16 uppercase">Item No.</th>
                                                    <th className="px-4 py-2.5 text-left uppercase">Description of Item</th>
                                                    <th className="px-3 py-2.5 text-right w-24 uppercase">Qty</th>
                                                    <th className="px-3 py-2.5 text-center w-20 uppercase">Unit</th>
                                                    <th className="px-3 py-2.5 text-right w-28 uppercase">Rate (₹)</th>
                                                    <th className="px-4 py-2.5 text-right w-36 uppercase">Amount (₹)</th>
                                                </tr>
                                            </thead>
                                            <tbody className="bg-transparent divide-y divide-emerald-200/60">
                                                {(!boq.items || boq.items.length === 0) ? (
                                                    <tr>
                                                        <td colSpan={6} className="px-6 py-8 text-center text-slate-400">No BOQ items recorded.</td>
                                                    </tr>
                                                ) : (
                                                    boq.items.map((item, index: number) => (
                                                        <tr key={index} className="hover:bg-emerald-100/50 transition-colors">
                                                            <td className="px-3 py-2.5 text-center font-medium">
                                                                <div className="flex flex-col items-center gap-0.5">
                                                                    <span className="font-mono font-semibold text-slate-800">{item.itemNo}</span>
                                                                    {item.itemType === 'Extra' && (
                                                                        <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[8px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200 uppercase">
                                                                            Extra
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-2.5 text-slate-700 leading-relaxed whitespace-pre-wrap">{item.description}</td>
                                                            <td className="px-3 py-2.5 text-right font-mono text-slate-900 font-medium">{item.quantity != null ? Number(item.quantity).toLocaleString('en-IN') : '-'}</td>
                                                            <td className="px-3 py-2.5 text-center text-slate-500 font-medium">
                                                                <span className="px-2 py-0.5 rounded bg-emerald-100/80 text-emerald-900 text-[11px]">{item.unit || '-'}</span>
                                                            </td>
                                                            <td className="px-3 py-2.5 text-right font-mono text-slate-800">{item.rate != null ? `₹${Number(item.rate).toLocaleString('en-IN')}` : '-'}</td>
                                                            <td className="px-4 py-2.5 text-right font-bold text-emerald-900 font-mono text-xs">
                                                                {item.amount != null ? `₹${Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : '-'}
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                            {boq.items && boq.items.length > 0 && (
                                                <tfoot className="bg-emerald-200/80 text-emerald-950 font-bold border-t border-emerald-300">
                                                    <tr>
                                                        <td colSpan={5} className="px-4 py-2.5 text-right text-emerald-950 uppercase tracking-wider text-[11px]">Total BOQ Amount:</td>
                                                        <td className="px-4 py-2.5 text-right font-mono text-emerald-950 text-sm font-black">₹{boq.totalAmount?.toLocaleString('en-IN')}</td>
                                                    </tr>
                                                </tfoot>
                                            )}
                                        </table>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">BOQ details are pending.</p>
                            </div>
                        )}
                    </div>
                </div>

                )}

                {/* 7. Billing & Financials Section */}
                {activeTab === 'Bills' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Billing & Audit Memo</h3>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-200">
                                {bills ? bills.length : 0} Bills Logged
                            </span>
                        </div>
                        <button 
                            onClick={() => handleOpenBillModal(null)}
                            disabled={!workOrder}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 hover:scale-105 active:scale-95 px-3.5 py-1.5 rounded-lg border border-emerald-300 shadow-xs transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> Log New Bill
                        </button>
                    </div>

                    <div className="p-4 sm:p-6">
                        {sortedBills && sortedBills.length > 0 ? (
                            <div className="overflow-x-auto">
                                <table className="excel-table">
                                    <thead>
                                        <tr className="bg-emerald-100/90 text-emerald-950">
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-center w-20 text-emerald-950 font-bold">Bill No.</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-center w-24 text-emerald-950 font-bold">Type</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-center w-32 text-emerald-950 font-bold">Bill Date</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-center w-28 text-emerald-950 font-bold">Delay</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-right text-emerald-950 font-bold">Gross (₹)</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-right text-emerald-950 font-bold">Deductions (₹)</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-right text-emerald-950 font-bold">Net Paid (₹)</th>
                                            <th className="border border-emerald-300 px-4 py-2 bg-emerald-100/90 text-center w-36 text-emerald-950 font-bold">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-emerald-200/60">
                                        {sortedBills.map((bill, idx: number) => (
                                            <tr key={bill._id} className="hover:bg-emerald-100/50">
                                                <td className="border border-slate-200 px-4 py-1.5 text-center font-mono font-semibold text-slate-800">{bill.runningBillNumber || idx + 1}</td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-center font-semibold">
                                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                                        bill.billType === 'Final' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-900'
                                                    }`}>
                                                        {bill.billType}
                                                    </span>
                                                </td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-center font-semibold">
                                                    {bill.billDate ? new Date(bill.billDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}
                                                </td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-center font-semibold">
                                                    {(() => {
                                                        const compTargetDate = workOrder?.stipulatedCompletionDate ? (parseDateStr(workOrder.stipulatedCompletionDate) || new Date(workOrder.stipulatedCompletionDate)) : null;
                                                        if (!compTargetDate || isNaN(compTargetDate.getTime())) return '-';
                                                        
                                                        const getDaysDiff = (date1: Date, date2: Date) => {
                                                             const d1 = new Date(date1.getFullYear(), date1.getMonth(), date1.getDate());
                                                             const d2 = new Date(date2.getFullYear(), date2.getMonth(), date2.getDate());
                                                             const diffTime = d1.getTime() - d2.getTime();
                                                             return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                                                        };
                                                        
                                                        let daysDelay = 0;
                                                        if (bill.billType === 'Running') {
                                                            if (bill.lastRecordEntryDate) {
                                                                const dt = parseDateStr(bill.lastRecordEntryDate) || new Date(bill.lastRecordEntryDate);
                                                                if (!isNaN(dt.getTime())) {
                                                                    daysDelay = Math.max(0, getDaysDiff(dt, compTargetDate));
                                                                }
                                                            }
                                                        } else {
                                                            if (bill.actualCompletionDate) {
                                                                const dt = parseDateStr(bill.actualCompletionDate) || new Date(bill.actualCompletionDate);
                                                                if (!isNaN(dt.getTime())) {
                                                                    daysDelay = Math.max(0, getDaysDiff(dt, compTargetDate));
                                                                }
                                                            }
                                                        }
                                                        
                                                        return daysDelay > 0 ? (
                                                            <span className="text-rose-600 font-bold text-xs">{daysDelay} days</span>
                                                        ) : (
                                                            <span className="text-slate-500 text-xs">0 days</span>
                                                        );
                                                    })()}
                                                </td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-right font-mono font-bold text-slate-800">₹{bill.grossAmount?.toLocaleString('en-IN')}</td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-right font-mono font-semibold text-rose-600">₹{bill.totalDeduction?.toLocaleString('en-IN') || 0}</td>
                                                <td className="border border-slate-200 px-4 py-1.5 text-right font-mono font-extrabold text-emerald-700">₹{bill.netPaidAmount?.toLocaleString('en-IN') || 0}</td>
                                                <td className="border border-slate-200 px-4 py-1.5">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <Link href={`/packages/${packageId}/bills/${bill._id}/deduction`} target="_blank" rel="noopener noreferrer" className="p-1.5 text-emerald-800 hover:bg-emerald-100 rounded-md cursor-pointer transition-colors" title="View Deduction Statement">
                                                            <FileSpreadsheet className="w-4 h-4" />
                                                        </Link>
                                                        <Link href={`/packages/${packageId}/bills/${bill._id}/checklist`} target="_blank" rel="noopener noreferrer" className="p-1.5 text-emerald-800 hover:bg-emerald-100 rounded-md cursor-pointer transition-colors" title="View Bill Checklist">
                                                            <ClipboardCheck className="w-4 h-4" />
                                                        </Link>
                                                        <button onClick={() => handleOpenBillModal(bill)} className="p-1.5 text-emerald-700 hover:bg-emerald-100 rounded-md cursor-pointer transition-colors" title="Edit Bill">
                                                            <Edit2 className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">No billing entries logged yet.</p>
                            </div>
                        )}
                        {/* INLINE FULL-WIDTH BILL FORM */}
                        {isBillModalOpen && (
                            <div id="package-bill-form-section" className="scroll-mt-6 mt-6 border-2 border-emerald-300 bg-white rounded-2xl p-6 shadow-xl shadow-emerald-950/5 ring-4 ring-emerald-500/10 transition-all duration-500 animate-in fade-in zoom-in-95 slide-in-from-top-6">
                                <div className="pb-4 mb-6 border-b border-emerald-100 flex justify-between items-center bg-gradient-to-r from-emerald-50/90 to-white p-4 -m-6 mb-6 rounded-t-2xl">
                                    <div className="flex items-center gap-3">
                                        <span className="p-2 bg-emerald-600 text-white rounded-xl shadow-sm animate-pulse">
                                            <Receipt className="w-5 h-5" />
                                        </span>
                                        <div>
                                            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                                                {editingBill ? 'Edit Bill Details' : 'Log New Bill & Abstract Entry'}
                                                {!editingBill && (
                                                    <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-full border border-emerald-200 animate-pulse">
                                                        ✨ New Bill
                                                    </span>
                                                )}
                                            </h3>
                                            <p className="text-xs text-slate-500 font-medium">Enter bill measurement parameters, deductions & audit memo</p>
                                        </div>
                                    </div>
                                    <button type="button" onClick={() => { setIsBillModalOpen(false); setEditingBill(null); }} className="text-slate-400 hover:text-rose-600 p-2 rounded-xl hover:bg-rose-50 transition-all cursor-pointer">
                                        <X className="w-5 h-5" />
                                    </button>
                                </div>
                                <BillForm 
                                    initialData={editingBill || {}} 
                                    isEditing={!!editingBill} 
                                    initialWorkOrderId={workOrder?._id} 
                                    initialTenderPercentage={tender?.aboveBelowPercentage}
                                    initialTenderDirection={tender?.aboveBelowInWord}
                                    initialWorks={pkg?.works}
                                    contractPrice={tender?.contractPrice || tender?.estimatedAmount}
                                    submittedSD={workOrder?.securityDepositAmount || tender?.securityDepositAmount}
                                    sanctionedWorksTotal={(pkg?.works || []).reduce((s: number, w) => {
                                        const live = findApprovedWork(w.workName)?.jobNumberAmount;
                                        return s + (live != null ? Number(live) * 100000 : (Number(w.amount) || 0));
                                    }, 0)}
                                    workType={pkg?.workType}
                                    budgetHead={pkg?.budgetHead}
                                    stipulatedCompletionDate={workOrder?.stipulatedCompletionDate}
                                    onCancel={() => { setIsBillModalOpen(false); setEditingBill(null); }}
                                    onSuccess={() => {
                                        setIsBillModalOpen(false);
                                        setEditingBill(null);
                                        showToast('success', editingBill ? 'Bill details updated successfully.' : 'Bill created successfully.');
                                        router.refresh();
                                    }}
                                />
                            </div>
                        )}
                    </div>
                </div>
                )}

                {activeTab === 'Proposals' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                {/* 8. Excess Proposal Section */}
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md flex flex-col h-full">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Excess Proposal</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                excessProposals.length > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                                {excessProposals.length > 0 ? '✅ Submitted' : '⏳ Pending'}
                            </span>
                            {excessProposals.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                    {excessProposals.length} {excessProposals.length === 1 ? 'proposal' : 'proposals'}
                                </span>
                            )}
                        </div>
                        <button
                            onClick={handleOpenAddExcessModal}
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Excess Proposal
                        </button>
                    </div>
                    <div className="p-4 sm:p-6">
                        {excessProposals.length > 0 ? (
                            <div className="overflow-x-auto border border-emerald-200 rounded-xl shadow-2xs">
                                <table className="min-w-full divide-y divide-emerald-200 text-xs">
                                    <thead className="bg-emerald-100/90 text-emerald-950">
                                        <tr>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider w-16">Sr.</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Proposal No.</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Proposal Date</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider">Status</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider">Attached PDF</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Remarks</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider w-24">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                        {excessProposals.map((p, idx) => (
                                            <tr key={p._id} className="hover:bg-emerald-50/40 transition-colors">
                                                <td className="px-4 py-2.5 text-slate-500 font-mono font-bold">{idx + 1}</td>
                                                <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{p.proposalNo || '-'}</td>
                                                <td className="px-4 py-2.5 text-slate-600">
                                                    {p.proposalDate ? new Date(p.proposalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}
                                                </td>
                                                <td className="px-4 py-2.5 text-center">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                                        p.status === 'Approved'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : p.status === 'Rejected'
                                                            ? 'bg-rose-100 text-rose-800'
                                                            : 'bg-amber-100 text-amber-800'
                                                    }`}>
                                                        {p.status || 'Submitted'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-center">
                                                    {p.pdfUrl ? (
                                                        <a
                                                            href={blobViewUrl(p.pdfUrl)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                            title="View attached PDF"
                                                        >
                                                            <FileText className="w-3.5 h-3.5 text-rose-600" />
                                                            <span>View PDF</span>
                                                        </a>
                                                    ) : (
                                                        <span className="text-slate-400 italic text-[11px]">No PDF</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-slate-600">{p.remarks || '-'}</td>
                                                <td className="px-4 py-2.5 text-center">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <button
                                                            onClick={() => handleOpenEditExcessModal(p)}
                                                            className="p-1 text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer transition-colors"
                                                            title="Edit Proposal"
                                                        >
                                                            <Edit2 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteExcessProposal(p._id || '', p.proposalNo || '')}
                                                            disabled={deletingExcessId === p._id}
                                                            className="p-1 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer transition-colors disabled:opacity-50"
                                                            title="Delete Proposal"
                                                        >
                                                            {deletingExcessId === p._id ? (
                                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                            ) : (
                                                                <Trash2 className="w-4 h-4" />
                                                            )}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">No excess proposal submitted for this package yet.</p>
                                <button
                                    onClick={handleOpenAddExcessModal}
                                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Submit Excess Proposal
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {/* 8A. Time Limit Proposal Section */}
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md flex flex-col h-full">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Time Limit Proposal</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                timeLimitProposals.length > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                                {timeLimitProposals.length > 0 ? '✅ Submitted' : '⏳ Pending'}
                            </span>
                            {timeLimitProposals.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                    {timeLimitProposals.length} {timeLimitProposals.length === 1 ? 'proposal' : 'proposals'}
                                </span>
                            )}
                        </div>
                        <button
                            onClick={handleOpenAddTimeLimitModal}
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-all cursor-pointer"
                        >
                            <Plus className="w-3.5 h-3.5" /> Add Time Limit Proposal
                        </button>
                    </div>
                    <div className="p-4 sm:p-6">
                        {timeLimitProposals.length > 0 ? (
                            <div className="overflow-x-auto border border-emerald-200 rounded-xl shadow-2xs">
                                <table className="min-w-full divide-y divide-emerald-200 text-xs">
                                    <thead className="bg-emerald-100/90 text-emerald-950">
                                        <tr>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider w-16">Sr.</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Proposal No.</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Proposal Date</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider">Status</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider">Attached PDF</th>
                                            <th className="px-4 py-2.5 text-left font-bold uppercase tracking-wider">Remarks</th>
                                            <th className="px-4 py-2.5 text-center font-bold uppercase tracking-wider w-24">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 bg-white">
                                        {timeLimitProposals.map((p, idx) => (
                                            <tr key={p._id} className="hover:bg-emerald-50/40 transition-colors">
                                                <td className="px-4 py-2.5 text-slate-500 font-mono font-bold">{idx + 1}</td>
                                                <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{p.proposalNo || '-'}</td>
                                                <td className="px-4 py-2.5 text-slate-600">
                                                    {p.proposalDate ? new Date(p.proposalDate).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }) : '-'}
                                                </td>
                                                <td className="px-4 py-2.5 text-center">
                                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                                                        p.status === 'Approved'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : p.status === 'Rejected'
                                                            ? 'bg-rose-100 text-rose-800'
                                                            : 'bg-amber-100 text-amber-800'
                                                    }`}>
                                                        {p.status || 'Submitted'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-center">
                                                    {p.pdfUrl ? (
                                                        <a
                                                            href={blobViewUrl(p.pdfUrl)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                            title="View attached PDF"
                                                        >
                                                            <FileText className="w-3.5 h-3.5 text-rose-600" />
                                                            <span>View PDF</span>
                                                        </a>
                                                    ) : (
                                                        <span className="text-slate-400 italic text-[11px]">No PDF</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5 text-slate-600">{p.remarks || '-'}</td>
                                                <td className="px-4 py-2.5 text-center">
                                                    <div className="flex items-center justify-center gap-2">
                                                        <button
                                                            onClick={() => handleOpenEditTimeLimitModal(p)}
                                                            className="p-1 text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer transition-colors"
                                                            title="Edit Proposal"
                                                        >
                                                            <Edit2 className="w-4 h-4" />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteTimeLimitProposal(p._id || '', p.proposalNo || '')}
                                                            disabled={deletingTimeLimitId === p._id}
                                                            className="p-1 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer transition-colors disabled:opacity-50"
                                                            title="Delete Proposal"
                                                        >
                                                            {deletingTimeLimitId === p._id ? (
                                                                <Loader2 className="w-4 h-4 animate-spin" />
                                                            ) : (
                                                                <Trash2 className="w-4 h-4" />
                                                            )}
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div className="text-center py-6 border border-dashed border-emerald-200 rounded-2xl bg-emerald-100/40">
                                <AlertCircle className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                                <p className="text-slate-500 font-semibold text-sm">No time limit proposal submitted for this package yet.</p>
                                <button
                                    onClick={handleOpenAddTimeLimitModal}
                                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Submit Time Limit Proposal
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                </div>
                )}

                {/* 9. Deposit Refund Section */}
                {activeTab === 'Refund' && (
                <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
                    <div className="px-4 py-3 sm:px-6 sm:py-4 bg-transparent border-b border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-800">Deposit Refund</h3>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200">
                                {DEPOSIT_REFUND_TYPES.length} Refund Types
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200">
                                DLP ends on: {dlpEndsOn}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-200">
                                FMG Period ends on: {dlpEndsOn}
                            </span>
                        </div>
                    </div>

                    <div className="p-4 sm:p-6">
                        {editingSection === 'depositRefund' ? (
                            <form onSubmit={handleSaveAdditionalSdRefund} className="space-y-4">
                                <div className="p-3 bg-emerald-100/60 border border-emerald-200 rounded-xl">
                                    <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider mb-3">{additionalSdForm.refundType || 'Additional SD'} Refund Parameters</h4>
                                    
                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Refund Order / WS No.</label>
                                            <input
                                                type="text"
                                                placeholder="Enter Refund Order / WS No."
                                                value={additionalSdForm.orderNo}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, orderNo: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Refund Order Date</label>
                                            <input
                                                type="date"
                                                value={additionalSdForm.orderDate}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, orderDate: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Releasable on</label>
                                            <input
                                                type="date"
                                                readOnly
                                                value={additionalSdForm.releasableOn}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Released on</label>
                                            <input
                                                type="date"
                                                value={additionalSdForm.releasedOn}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, releasedOn: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                        </div>

                                        {(additionalSdForm.refundType || 'Additional SD') === 'Additional SD' && (
                                            <>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Contractor's Application Date</label>
                                            <input
                                                type="date"
                                                value={additionalSdForm.applicationDate}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, applicationDate: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Actual Completion Date</label>
                                            <input
                                                type="date"
                                                readOnly
                                                value={additionalSdForm.actualCompletionDate}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">ASD Type</label>
                                            <input
                                                type="text"
                                                readOnly
                                                value={additionalSdForm.asdType}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Bank Name</label>
                                            <input
                                                type="text"
                                                readOnly
                                                value={additionalSdForm.bankName}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">FDR / BG Number</label>
                                            <input
                                                type="text"
                                                readOnly
                                                value={additionalSdForm.fdrNumber}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">FDR Issue Date</label>
                                            <input
                                                type="date"
                                                readOnly
                                                value={additionalSdForm.fdrDate}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 cursor-not-allowed focus:outline-none"
                                            />
                                        </div>

                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">FDR Amount (₹)</label>
                                            <input
                                                type="number"
                                                readOnly
                                                value={additionalSdForm.amount}
                                                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-600 text-right cursor-not-allowed focus:outline-none"
                                            />
                                        </div>
                                            </>
                                        )}
                                        {(additionalSdForm.refundType || 'Additional SD') !== 'Additional SD' && (
                                            <>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Amount (₹)</label>
                                            <input
                                                type="number"
                                                placeholder="e.g. 10000"
                                                value={additionalSdForm.amount}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, amount: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800 text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            />
                                        </div>
                                        <div>
                                            <label className="block font-bold text-slate-700 mb-1">Status</label>
                                            <select
                                                value={additionalSdForm.status}
                                                onChange={(e) => setAdditionalSdForm((prev) => ({ ...prev, status: e.target.value }))}
                                                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                            >
                                                <option value="Pending">Pending</option>
                                                <option value="Order Generated">Order Generated</option>
                                                <option value="Refunded">Refunded</option>
                                            </select>
                                        </div>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-2">
                                    <button type="button" onClick={handleCancelEdit} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer hover:bg-slate-50">Cancel</button>
                                    <button type="submit" disabled={loading} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-50 flex items-center gap-2">
                                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Deposit Refund
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="space-y-3">
                                <div className="bg-white border border-emerald-200 rounded-xl overflow-x-auto shadow-2xs">
                                    <table className="w-full text-xs border-collapse">
                                        <thead>
                                            <tr className="bg-emerald-100/70 text-emerald-950 uppercase tracking-wider text-[10px]">
                                                <th className="px-3 py-2 text-left font-bold border-b border-emerald-200 w-10">#</th>
                                                <th className="px-3 py-2 text-left font-bold border-b border-emerald-200 min-w-[190px]">Refund Type</th>
                                                <th className="px-3 py-2 text-left font-bold border-b border-emerald-200">Details</th>
                                                <th className="px-3 py-2 text-right font-bold border-b border-emerald-200 min-w-[110px]">Amount</th>
                                                <th className="px-3 py-2 text-center font-bold border-b border-emerald-200 min-w-[110px]">Releasable on</th>
                                                <th className="px-3 py-2 text-center font-bold border-b border-emerald-200 min-w-[110px]">Released on</th>
                                                <th className="px-3 py-2 text-center font-bold border-b border-emerald-200 min-w-[110px]">Status</th>
                                                <th className="px-3 py-2 text-right font-bold border-b border-emerald-200 min-w-[130px]">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {DEPOSIT_REFUND_TYPES.map((type, idx) => {
                                                const refund = depositRefunds.find((dr) => dr.refundType === type) || null;
                                                const isAdditionalSd = type === 'Additional SD';
                                                const workOrderKey = WORK_ORDER_REFUND_FIELD[type];
                                                const billKey = BILL_REFUND_FIELD[type];
                                                const amountFactor = type === SD_BILL_COMPLETION_REFUND || type === SD_BILL_DLP_REFUND ? 0.5 : 1;
                                                const derivedAmount = billKey
                                                    ? bills.reduce((sum, b) => sum + Number(b[billKey] || 0), 0) * amountFactor
                                                    : (workOrderKey ? Number(workOrder?.[workOrderKey] || 0) : 0);
                                                const amount = derivedAmount > 0 ? derivedAmount : refund?.amount;
                                                const status = refund?.status || 'Pending';
                                                const finalBill = bills?.find((b) => b.billType === 'Final');
                                                const finalCompletionDate = formatDisplayDateIST(finalBill?.actualCompletionDate);
                                                const issueDate = formatDisplayDateIST(workOrder?.additionalSecurityDepositDate);
                                                const orderDate = formatDisplayDateIST(refund?.orderDate);
                                                const applicationDate = formatDisplayDateIST(refund?.applicationDate);
                                                const releasedOn = formatDisplayDateIST(refund?.releasedOn);
                                                const contributingBills = billKey ? bills.filter((b) => Number(b[billKey] || 0) > 0) : [];
                                                const billDetails = contributingBills
                                                    .map((b) => `${b.billType === 'Final' ? 'Final' : `RB ${b.runningBillNumber ?? ''}`}: ₹${(Number(b[billKey as keyof BillRef] || 0) * amountFactor).toLocaleString('en-IN')}`)
                                                    .join(' | ');
                                                const customLabel = type === 'Other Deposit'
                                                    ? bills.find((b) => b.otherDepositLabel && b.otherDepositLabel !== 'Other Deposit')?.otherDepositLabel
                                                    : type === 'Other Deposit 2'
                                                    ? bills.find((b) => b.otherDeposit2Label && b.otherDeposit2Label !== 'Other Deposit 2')?.otherDeposit2Label
                                                    : undefined;
                                                const securityDepositIssueDate = formatDisplayDateIST(workOrder?.securityDepositDate);
                                                const details = isAdditionalSd
                                                    ? [
                                                        workOrder?.additionalSecurityDepositType && `Type: ${workOrder.additionalSecurityDepositType}`,
                                                        workOrder?.additionalSecurityDepositBankName && `Bank: ${workOrder.additionalSecurityDepositBankName}`,
                                                        workOrder?.additionalSecurityDepositNumber && `FDR/BG: ${workOrder.additionalSecurityDepositNumber}`,
                                                        issueDate !== '-' && `Issue: ${issueDate}`,
                                                        refund?.orderNo && `Order: ${refund.orderNo}`,
                                                        orderDate !== '-' && `Order Date: ${orderDate}`,
                                                        applicationDate !== '-' && `Application: ${applicationDate}`,
                                                        finalCompletionDate !== '-' && `Completion: ${finalCompletionDate}`,
                                                    ].filter(Boolean).join(' | ')
                                                    : type === 'Security Deposit'
                                                    ? [
                                                        workOrder?.securityDepositType && `Type: ${workOrder.securityDepositType}`,
                                                        workOrder?.securityDepositBankName && `Bank: ${workOrder.securityDepositBankName}`,
                                                        workOrder?.securityDepositNumber && `No: ${workOrder.securityDepositNumber}`,
                                                        securityDepositIssueDate !== '-' && `Issue: ${securityDepositIssueDate}`,
                                                        refund?.orderNo && `Order: ${refund.orderNo}`,
                                                        orderDate !== '-' && `Order Date: ${orderDate}`,
                                                    ].filter(Boolean).join(' | ')
                                                    : [customLabel, billDetails, refund?.orderNo && `Order: ${refund.orderNo}`, orderDate !== '-' && `Order Date: ${orderDate}`].filter(Boolean).join(' | ');
                                                return (
                                                    <tr key={type} className="border-b border-slate-100 last:border-b-0 hover:bg-emerald-50/40">
                                                        <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                                                        <td className="px-3 py-2 font-semibold text-slate-800">{type}</td>
                                                        <td className="px-3 py-2 text-slate-600">{details || '-'}</td>
                                                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-900">
                                                            {amount !== undefined && amount !== null && amount !== '' ? `₹${Number(amount).toLocaleString('en-IN')}` : '-'}
                                                        </td>
                                                        <td className="px-3 py-2 text-center">
                                                            {type === SD_BILL_DLP_REFUND
                                                                ? dlpEndsOn
                                                                : finalCompletionDate}
                                                        </td>
                                                        <td className="px-3 py-2 text-center">{releasedOn}</td>
                                                        <td className="px-3 py-2 text-center">
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                                status === 'Refunded'
                                                                    ? 'bg-emerald-100 text-emerald-800'
                                                                    : status === 'Order Generated'
                                                                    ? 'bg-blue-100 text-blue-800'
                                                                    : 'bg-amber-100 text-amber-800'
                                                            }`}>{status}</span>
                                                        </td>
                                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                                            <div className="inline-flex items-center gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleStartEdit('depositRefund', undefined, type)}
                                                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 px-2 py-1 rounded-lg border border-emerald-200 cursor-pointer"
                                                                >
                                                                    <Edit2 className="w-3 h-3" /> {refund ? 'Edit' : 'Add'}
                                                                </button>
                                                                {isAdditionalSd && (
                                                                    <Link
                                                                        href={`/packages/${packageId}/print-additional-sd`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-2 py-1 rounded-lg cursor-pointer"
                                                                    >
                                                                        <Printer className="w-3 h-3" /> Print
                                                                    </Link>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="bg-emerald-50/80 border border-emerald-200 p-3 rounded-xl text-xs text-slate-700 leading-relaxed">
                                    <strong>ℹ️ ITB Clause 34.1(B) Rule:</strong> ટેન્ડરના આઇ.ટી.બી. કલોઝ નં.૩૪.૧(બી) મુજબ કામ પૂર્ણ થયાનાં ૨૮ દિવસ પછી રજુ કરેલ એડીશનલ પર્ફોમન્સ સિકયોરીટી ડીપોઝીટ પેટે રજુ કરેલ એફ.ડી.આર. પરત કરવાની રહે છે.
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                )}

            </div>

            {/* CONTRACTOR ADD MODAL */}
            {isContractorModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                            <h3 className="text-sm font-bold text-slate-800">{editingContractorId ? 'Edit Contractor' : 'Add New Contractor'}</h3>
                            <button type="button" onClick={handleCloseContractorModal} className="text-slate-400 hover:text-slate-600 p-1 rounded-full"><X className="w-5 h-5" /></button>
                        </div>
                        <form onSubmit={handleCreateContractor} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Contractor / Agency Name *</label>
                                <input type="text" required value={newContractor.name} onChange={(e) => setNewContractor(prev => ({ ...prev, name: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Proprietor Name</label>
                                <input type="text" value={newContractor.proprietorName} onChange={(e) => setNewContractor(prev => ({ ...prev, proprietorName: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Address</label>
                                <textarea rows={2} value={newContractor.address} onChange={(e) => setNewContractor(prev => ({ ...prev, address: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm resize-none" />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Mobile No.</label>
                                    <input type="tel" value={newContractor.mobileNo} onChange={(e) => setNewContractor(prev => ({ ...prev, mobileNo: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Agency Type</label>
                                    <select value={newContractor.agencyType} onChange={(e) => setNewContractor(prev => ({ ...prev, agencyType: e.target.value }))} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white">
                                        <option value="">-- Select --</option>
                                        <option value="Proprietorship">Proprietorship</option>
                                        <option value="Partnership">Partnership</option>
                                        <option value="Private Limited">Private Limited</option>
                                        <option value="Public Limited">Public Limited</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">GST No.</label>
                                <input type="text" value={newContractor.gstNo} onChange={(e) => setNewContractor(prev => ({ ...prev, gstNo: e.target.value.toUpperCase() }))} placeholder="e.g. 24AAAAA0000A1Z5" className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm font-mono uppercase" />
                            </div>
                            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                                <button type="button" onClick={handleCloseContractorModal} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                <button type="submit" disabled={contractorSaving} className="inline-flex items-center justify-center px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                                    {contractorSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                    {contractorSaving ? 'Saving...' : editingContractorId ? 'Save Changes' : 'Save Contractor'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* BANK ADD MODAL */}
            {isBankModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm overflow-hidden border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                            <h3 className="text-sm font-bold text-slate-800">Add New Bank</h3>
                            <button type="button" onClick={() => setIsBankModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full"><X className="w-5 h-5" /></button>
                        </div>
                        <form onSubmit={handleCreateBank} className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bank Name *</label>
                                <input type="text" required value={newBankName} onChange={(e) => setNewBankName(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm" />
                            </div>
                            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                                <button type="button" onClick={() => setIsBankModalOpen(false)} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                <button type="submit" disabled={bankSaving} className="inline-flex items-center justify-center px-4 py-2 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">
                                    {bankSaving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                                    {bankSaving ? 'Saving Bank...' : 'Save Bank'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* RE-TENDER CANCELLATION MODAL */}
            {isReTenderModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                            <h3 className="text-sm font-bold text-slate-800">Confirm Re-Tender</h3>
                            <button type="button" onClick={() => setIsReTenderModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full"><X className="w-5 h-5" /></button>
                        </div>
                        <div className="p-6 space-y-4">
                            <p className="text-xs text-slate-500">
                                This will cancel the current Tender trial (Trial #{tender?.trialNo}) and create a new Tender trial (Trial #{(Number(tender?.trialNo) || 1) + 1}).
                            </p>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Reason for Cancelling Current Tender *</label>
                                <select 
                                    value={reTenderReason} 
                                    onChange={(e) => setReTenderReason(e.target.value)} 
                                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                                >
                                    <option value="">-- Select Reason --</option>
                                    <option value="High Rate">High Rate</option>
                                    <option value="Single Bidder">Single Bidder</option>
                                    <option value="Technical Ground">Technical Ground</option>
                                    <option value="Administrative Ground">Administrative Ground</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                            <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                                <button type="button" onClick={() => setIsReTenderModalOpen(false)} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold cursor-pointer">Cancel</button>
                                <button 
                                    type="button" 
                                    disabled={!reTenderReason || loading} 
                                    onClick={() => handleExecuteReTender(reTenderReason)} 
                                    className="px-4 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                                >
                                    Confirm & Create Re-Tender
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* BIDDERS LIST FROM PDF MODAL */}
            {isBiddersModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                            <div>
                                <h3 className="text-sm font-bold text-slate-800">Comparative Statement</h3>
                                <p className="text-[10px] text-slate-400 mt-0.5">Tender ID: {parsedTenderInfo?.tenderId} &nbsp;|&nbsp; Notice: {parsedTenderInfo?.noticeNo} ({parsedTenderInfo?.noticeYear}) &nbsp;|&nbsp; Sr No: {parsedTenderInfo?.srNo} &nbsp;|&nbsp; ECV: ₹{parsedTenderInfo?.estimatedAmount ? parsedTenderInfo.estimatedAmount.toLocaleString('en-IN') : '-'}</p>
                            </div>
                            <button type="button" onClick={() => setIsBiddersModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full"><X className="w-5 h-5" /></button>
                        </div>
                        <div className="p-6 max-h-[65vh] overflow-y-auto">
                            <div className="border border-slate-200 rounded-xl overflow-x-auto">
                                <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                        <tr className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                                            <th className="px-4 py-2 text-center w-[8%]">Rank</th>
                                            <th className="px-4 py-2">Name of Party</th>
                                            <th className="px-4 py-2 text-right">Above / Below</th>
                                            <th className="px-4 py-2 text-right">Percentage (%)</th>
                                            <th className="px-4 py-2 text-right">Total Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {parsedBidders.map((b, idx: number) => {
                                            const isL1 = b.rank === 'L1';
                                            return (
                                                <tr key={idx} className={`${isL1 ? 'bg-emerald-50/40' : ''}`}>
                                                    <td className="px-4 py-2 text-center">
                                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                            isL1 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                                                        }`}>
                                                            {b.rank}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-2 font-medium text-slate-800">{b.contractorName}</td>
                                                    <td className="px-4 py-2 text-right text-slate-500">{b.aboveBelow}</td>
                                                    <td className="px-4 py-2 text-right font-mono text-slate-700 font-bold">{b.percentage}%</td>
                                                    <td className="px-4 py-2 text-right font-mono text-emerald-700 font-bold">₹{b.totalAmount ? b.totalAmount.toLocaleString('en-IN') : '-'}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/70 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setIsBiddersModalOpen(false)}
                                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold cursor-pointer"
                            >
                                Save & Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* MANAGE TENDER FEES MODAL */}
            {isTenderFeeModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl overflow-hidden border border-slate-100 flex flex-col animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                            <div>
                                <h3 className="text-sm font-bold text-slate-800">Manage Tender Fee Details for Bidders</h3>
                                <p className="text-[10px] text-slate-400 mt-0.5">Tender ID: {displayTender?.tenderId} &nbsp;|&nbsp; Trial #{displayTender?.trialNo}</p>
                            </div>
                            <button type="button" onClick={() => setIsTenderFeeModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-full"><X className="w-5 h-5" /></button>
                        </div>
                        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                            <p className="text-xs text-slate-500">
                                Enter or update the Bank Name, DD Number, DD Date, DD Amount, and Date of Generating Challan for each bidder below.
                            </p>
                            
                            <div className="space-y-4">
                                {tenderFeeBidders.map((b, idx: number) => {
                                    const isL1 = b.rank === 'L1';
                                    return (
                                        <div key={idx} className={`p-4 rounded-xl border ${isL1 ? 'bg-emerald-50/30 border-emerald-200' : 'bg-slate-50/50 border-slate-200'}`}>
                                            <div className="flex flex-wrap items-center gap-2 mb-3">
                                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                                    isL1 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                                                }`}>
                                                    {b.rank}
                                                </span>
                                                <span className="font-bold text-sm text-slate-800">{b.contractorName}</span>
                                                <span className="text-xs text-slate-500 font-mono ml-auto">
                                                    Bid: {b.percentage}% {b.aboveBelow} ({b.totalAmount ? `₹${b.totalAmount.toLocaleString('en-IN')}` : '-'})
                                                </span>
                                            </div>

                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 text-xs">
                                                <div>
                                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                        <label className="block text-[10px] font-bold text-slate-500 uppercase">Name of Bank</label>
                                                        <button 
                                                            type="button" 
                                                            onClick={() => setIsBankModalOpen(true)}
                                                            className="text-[9px] text-emerald-700 hover:underline font-bold"
                                                        >
                                                            + Add
                                                        </button>
                                                    </div>
                                                    <select 
                                                        value={b.tenderFeeBankName || ''} 
                                                        onChange={(e) => handleTenderFeeChange(idx, 'tenderFeeBankName', e.target.value)} 
                                                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:ring-1 focus:ring-emerald-500 font-medium"
                                                    >
                                                        <option value="">-- Select Bank --</option>
                                                        {banks.map((bank) => (
                                                            <option key={bank._id || bank.name} value={bank.name}>
                                                                {bank.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tender Fee DD No.</label>
                                                    <input 
                                                        type="text" 
                                                        placeholder="e.g. 514820" 
                                                        value={b.tenderFeeDdNo || ''} 
                                                        onChange={(e) => handleTenderFeeChange(idx, 'tenderFeeDdNo', e.target.value)} 
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono focus:ring-1 focus:ring-emerald-500" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">DD Date</label>
                                                    <input 
                                                        type="text" 
                                                        placeholder="DD/MM/YYYY" 
                                                        value={b.tenderFeeDdDate || ''} 
                                                        onChange={(e) => handleTenderFeeChange(idx, 'tenderFeeDdDate', e.target.value)} 
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono focus:ring-1 focus:ring-emerald-500" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">DD Amount (₹)</label>
                                                    <input 
                                                        type="number" 
                                                        placeholder="e.g. 1500" 
                                                        value={b.tenderFeeDdAmount !== undefined ? b.tenderFeeDdAmount : ''} 
                                                        onChange={(e) => handleTenderFeeChange(idx, 'tenderFeeDdAmount', e.target.value)} 
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono text-right focus:ring-1 focus:ring-emerald-500" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Date of Generating Challan</label>
                                                    <input 
                                                        type="text" 
                                                        placeholder="DD/MM/YYYY" 
                                                        value={b.tenderFeeChallanDate || ''} 
                                                        onChange={(e) => handleTenderFeeChange(idx, 'tenderFeeChallanDate', e.target.value)} 
                                                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-mono focus:ring-1 focus:ring-emerald-500" 
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/70 flex justify-end gap-2">
                            <button 
                                type="button" 
                                onClick={() => setIsTenderFeeModalOpen(false)} 
                                className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-100 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button 
                                type="button" 
                                disabled={savingTenderFee} 
                                onClick={handleSaveTenderFees} 
                                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer flex items-center gap-2"
                            >
                                {savingTenderFee ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                                Save Tender Fees
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* EXCESS PROPOSAL MODAL */}
            {isExcessModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-emerald-200 shadow-xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg">
                                    <TrendingUp className="w-4 h-4" />
                                </span>
                                <h3 className="text-sm font-bold text-slate-800">
                                    {editingExcessProposal ? 'Edit Excess Proposal' : 'Add Excess Proposal'}
                                </h3>
                            </div>
                            <button
                                onClick={() => setIsExcessModalOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveExcessProposal} className="p-6 space-y-4 text-xs">
                            {/* Proposal No. & Date */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Proposal No.
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. EP/2026/01 (optional)"
                                        value={excessForm.proposalNo}
                                        onChange={(e) => setExcessForm((prev) => ({ ...prev, proposalNo: e.target.value }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>

                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Proposal Date
                                    </label>
                                    <input
                                        type="date"
                                        value={excessForm.proposalDate}
                                        onChange={(e) => setExcessForm((prev) => ({ ...prev, proposalDate: e.target.value }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                            </div>

                            {/* Status */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Status</label>
                                <select
                                    value={excessForm.status}
                                    onChange={(e) => setExcessForm((prev) => ({ ...prev, status: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                    <option value="Submitted">Submitted</option>
                                    <option value="Approved">Approved</option>
                                    <option value="Draft">Draft</option>
                                    <option value="Rejected">Rejected</option>
                                </select>
                            </div>

                            {/* PDF Upload */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Proposal PDF</label>
                                <div className="border border-dashed border-emerald-300 rounded-xl p-4 bg-emerald-50/40 text-center">
                                    {excessForm.pdfUrl ? (
                                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-emerald-200 p-2.5 rounded-lg">
                                            <div className="flex items-center gap-2 overflow-hidden">
                                                <FileText className="w-5 h-5 text-rose-600 flex-shrink-0" />
                                                <span className="font-semibold text-slate-800 truncate">{excessForm.fileName || 'Attached Proposal PDF'}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <a
                                                    href={blobViewUrl(excessForm.pdfUrl)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                                    title="Preview PDF"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => setExcessForm((prev) => ({ ...prev, pdfUrl: '', fileName: '', fileSize: 0 }))}
                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                                    title="Remove PDF"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <label className="cursor-pointer flex flex-col items-center justify-center py-2">
                                            {uploadingExcessPdf ? (
                                                <Loader2 className="w-6 h-6 text-emerald-600 animate-spin mb-1" />
                                            ) : (
                                                <Upload className="w-6 h-6 text-emerald-600 mb-1" />
                                            )}
                                            <span className="font-bold text-emerald-800">
                                                {uploadingExcessPdf ? 'Uploading PDF...' : 'Click to Upload Proposal PDF'}
                                            </span>
                                            <span className="text-[10px] text-slate-400 mt-0.5">Accepts .pdf files</span>
                                            <input
                                                type="file"
                                                accept=".pdf"
                                                onChange={handleExcessPdfUpload}
                                                disabled={uploadingExcessPdf}
                                                className="hidden"
                                            />
                                        </label>
                                    )}
                                </div>
                            </div>

                            {/* Remarks */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Remarks / Notes</label>
                                <textarea
                                    rows={2}
                                    placeholder="Optional notes or details about the excess items..."
                                    value={excessForm.remarks}
                                    onChange={(e) => setExcessForm((prev) => ({ ...prev, remarks: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsExcessModalOpen(false)}
                                    className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingExcessProposal || uploadingExcessPdf}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {savingExcessProposal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    {editingExcessProposal ? 'Update Proposal' : 'Save Proposal'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* TIME LIMIT PROPOSAL MODAL */}
            {isTimeLimitModalOpen && (
                <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-emerald-200 shadow-xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                                <span className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg">
                                    <Clock className="w-4 h-4" />
                                </span>
                                <h3 className="text-sm font-bold text-slate-800">
                                    {editingTimeLimitProposal ? 'Edit Time Limit Proposal' : 'Add Time Limit Proposal'}
                                </h3>
                            </div>
                            <button
                                onClick={() => setIsTimeLimitModalOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveTimeLimitProposal} className="p-6 space-y-4 text-xs">
                            {/* Proposal No. & Date */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Proposal No.
                                    </label>
                                    <input
                                        type="text"
                                        placeholder="e.g. TL/2026/01 (optional)"
                                        value={timeLimitForm.proposalNo}
                                        onChange={(e) => setTimeLimitForm((prev) => ({ ...prev, proposalNo: e.target.value }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>

                                <div>
                                    <label className="block font-bold text-slate-700 mb-1">
                                        Proposal Date
                                    </label>
                                    <input
                                        type="date"
                                        value={timeLimitForm.proposalDate}
                                        onChange={(e) => setTimeLimitForm((prev) => ({ ...prev, proposalDate: e.target.value }))}
                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                            </div>

                            {/* Status */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Status</label>
                                <select
                                    value={timeLimitForm.status}
                                    onChange={(e) => setTimeLimitForm((prev) => ({ ...prev, status: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                    <option value="Submitted">Submitted</option>
                                    <option value="Approved">Approved</option>
                                    <option value="Draft">Draft</option>
                                    <option value="Rejected">Rejected</option>
                                </select>
                            </div>

                            {/* PDF Upload */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Proposal PDF</label>
                                <div className="border border-dashed border-emerald-300 rounded-xl p-4 bg-emerald-50/40 text-center">
                                    {timeLimitForm.pdfUrl ? (
                                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-emerald-200 p-2.5 rounded-lg">
                                            <div className="flex items-center gap-2 overflow-hidden">
                                                <FileText className="w-5 h-5 text-rose-600 flex-shrink-0" />
                                                <span className="font-semibold text-slate-800 truncate">{timeLimitForm.fileName || 'Attached Proposal PDF'}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <a
                                                    href={blobViewUrl(timeLimitForm.pdfUrl)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                                    title="Preview PDF"
                                                >
                                                    <Eye className="w-4 h-4" />
                                                </a>
                                                <button
                                                    type="button"
                                                    onClick={() => setTimeLimitForm((prev) => ({ ...prev, pdfUrl: '', fileName: '', fileSize: 0 }))}
                                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                                    title="Remove PDF"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <label
                                            htmlFor="time-limit-proposal-pdf-input"
                                            className="cursor-pointer flex flex-col items-center justify-center py-2"
                                        >
                                            {uploadingTimeLimitPdf ? (
                                                <Loader2 className="w-6 h-6 text-emerald-600 animate-spin mb-1" />
                                            ) : (
                                                <Upload className="w-6 h-6 text-emerald-600 mb-1" />
                                            )}
                                            <span className="font-bold text-emerald-800">
                                                {uploadingTimeLimitPdf ? 'Uploading PDF...' : 'Click to Upload Proposal PDF'}
                                            </span>
                                            <span className="text-[10px] text-slate-400 mt-0.5">Accepts .pdf files</span>
                                            <input
                                                id="time-limit-proposal-pdf-input"
                                                type="file"
                                                accept=".pdf"
                                                onChange={handleTimeLimitPdfUpload}
                                                disabled={uploadingTimeLimitPdf}
                                                className="sr-only"
                                            />
                                        </label>
                                    )}
                                </div>
                            </div>

                            {/* Remarks */}
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Remarks / Notes</label>
                                <textarea
                                    rows={2}
                                    placeholder="Optional notes or details about the time extension..."
                                    value={timeLimitForm.remarks}
                                    onChange={(e) => setTimeLimitForm((prev) => ({ ...prev, remarks: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsTimeLimitModalOpen(false)}
                                    className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingTimeLimitProposal || uploadingTimeLimitPdf}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {savingTimeLimitProposal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    {editingTimeLimitProposal ? 'Update Proposal' : 'Save Proposal'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

        </div>
    );
}
