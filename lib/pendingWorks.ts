export type PendingStage =
    | 'pending'
    | 'pendingDTP'
    | 'pendingTender'
    | 'pendingProposal'
    | 'pendingApproval'
    | 'pendingLOA'
    | 'pendingWorkOrder';

export interface PendingWorksContext {
    pendingTSIds: Set<string>;
    dtpPkgIds: Set<string>;
    approvedDtpPkgIds: Set<string>;
    tenderPkgIds: Set<string>;
    tenderByPkgId: Map<string, {
        _id: { toString(): string } | string;
        proposalDate?: unknown;
        tenderApprovalDate?: unknown;
        estimatedAmount?: number | string | null;
        contractPrice?: number | string | null;
    }>;
    approvalByTenderId: Map<string, {
        proposalDate?: unknown;
        tenderApprovalDate?: unknown;
        notRequired?: boolean;
    }>;
    loaTenderIds: Set<string>;
    loaByTenderId: Map<string, { _id: { toString(): string } | string }>;
    woLoaIds: Set<string>;
    workNameToPkgId: Map<string, string>;
}

export function hasApprovalForPackage(pkgId: string, ctx: PendingWorksContext): boolean {
    if (!ctx.dtpPkgIds.has(pkgId)) return false;
    const tender = ctx.tenderByPkgId.get(pkgId);
    if (!tender) return false;
    const approval = ctx.approvalByTenderId.get(String(tender._id));
    const isApprovalNotRequired = approval?.notRequired === true || (
        tender.estimatedAmount !== undefined && tender.estimatedAmount !== null
            ? Number(tender.estimatedAmount) < 5000000
            : (tender.contractPrice !== undefined && Number(tender.contractPrice) < 5000000)
    );
    return isApprovalNotRequired || Boolean(tender.tenderApprovalDate) || Boolean(approval?.tenderApprovalDate);
}

/** Shared stage predicate used by both the dashboard summary and /approved-works. */
export function isWorkInPendingStage(
    workId: string,
    workName: string | undefined,
    stage: PendingStage,
    ctx: PendingWorksContext,
    normalizeString: (value: string | null | undefined) => string,
): boolean {
    const safeName = normalizeString(workName);
    const pkgId = ctx.workNameToPkgId.get(safeName);

    if (stage === 'pending') return ctx.pendingTSIds.has(workId);

    if (stage === 'pendingDTP') {
        if (ctx.pendingTSIds.has(workId)) return false;
        return !pkgId || !ctx.approvedDtpPkgIds.has(pkgId);
    }

    if (!pkgId) return false;
    if (!ctx.dtpPkgIds.has(pkgId)) return false;
    if (stage === 'pendingTender') return !ctx.tenderPkgIds.has(pkgId);

    const tender = ctx.tenderByPkgId.get(pkgId);
    if (!tender) return false;
    const tId = String(tender._id);
    const approval = ctx.approvalByTenderId.get(tId);
    const isApprovalNotRequired = approval?.notRequired === true || (
        tender.estimatedAmount !== undefined && tender.estimatedAmount !== null
            ? Number(tender.estimatedAmount) < 5000000
            : (tender.contractPrice !== undefined && Number(tender.contractPrice) < 5000000)
    );
    const hasProposalDate = isApprovalNotRequired || Boolean(tender.proposalDate) || Boolean(approval?.proposalDate);
    const hasApproval = isApprovalNotRequired || Boolean(tender.tenderApprovalDate) || Boolean(approval?.tenderApprovalDate);

    if (hasApproval) {
        if (stage === 'pendingProposal' || stage === 'pendingApproval') return false;
        const hasLOA = ctx.loaTenderIds.has(tId);
        if (stage === 'pendingLOA') return !hasLOA;
        if (!hasLOA) return false;
        if (stage === 'pendingWorkOrder') {
            const loa = ctx.loaByTenderId.get(tId);
            return loa ? !ctx.woLoaIds.has(String(loa._id)) : false;
        }
        return true;
    }

    if (stage === 'pendingProposal') return !hasProposalDate;
    if (stage === 'pendingApproval') return !hasProposalDate ? false : !hasApproval;
    return false;
}
