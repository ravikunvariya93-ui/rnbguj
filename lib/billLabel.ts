/** Human readable bill description, e.g. "2nd and Running Bill". */
export function getBillLabel(row: Record<string, unknown>): string {
    const billNumber = typeof row.runningBillNumber === 'number' ? row.runningBillNumber : undefined;
    const billType = typeof row.billType === 'string' ? row.billType : '';
    const nth = billNumber === 1 ? 'st' : billNumber === 2 ? 'nd' : billNumber === 3 ? 'rd' : 'th';
    return `${billNumber}${nth} and ${billType} Bill`;
}
