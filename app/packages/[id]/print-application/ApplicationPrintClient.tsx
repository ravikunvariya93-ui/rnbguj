'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

const GUJARATI_DIGITS = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];
const toGujaratiDigits = (s: string) => s.replace(/[0-9]/g, (d) => GUJARATI_DIGITS[Number(d)]);

function formatIST(value: string | null, sep: '-' | '/'): string {
    if (!value) return '-';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '-';
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')}${sep}${get('month')}${sep}${get('year')}`;
}

interface Props {
    packageName: string;
    bankName?: string;
    asdType?: string;
    fdrNumber?: string;
    fdrDate?: string | null;
    amount?: number | string | null;
    actualCompletionDate?: string | null;
}

export default function ApplicationPrintClient({
    packageName,
    bankName,
    asdType,
    fdrNumber,
    fdrDate,
    amount,
    actualCompletionDate,
}: Props) {
    const amountText = amount !== undefined && amount !== null && amount !== ''
        ? Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : '-';
    const completionText = toGujaratiDigits(formatIST(actualCompletionDate ?? null, '/'));
    const { id } = useParams<{ id: string }>();

    return (
        <>
            <style>{`
                @page { size: A4 portrait; margin: 14mm 18mm; }
                .application-letter {
                    font-family: 'Noto Sans Gujarati', 'Nirmala UI', Shruti, Arial, sans-serif;
                    font-size: 14px;
                    line-height: 1.75;
                    color: #000;
                    background: #fff;
                    max-width: 820px;
                    margin: 24px auto;
                    padding: 32px 40px;
                    box-shadow: 0 2px 12px rgba(0,0,0,0.08);
                }
                .application-letter table {
                    border-collapse: collapse;
                    width: 100%;
                    margin: 14px 0;
                }
                .application-letter th, .application-letter td {
                    border: 1px solid #000;
                    padding: 6px 8px;
                    font-size: 13px;
                    text-align: center;
                }
                @media print {
                    .application-toolbar { display: none !important; }
                    .application-letter {
                        box-shadow: none !important;
                        max-width: none !important;
                        margin: 0 !important;
                        padding: 0 !important;
                        font-size: 14px !important;
                        line-height: 1.75 !important;
                        color: #000 !important;
                    }
                    .application-letter th, .application-letter td {
                        border: 1px solid #000 !important;
                        padding: 6px 8px !important;
                        font-size: 13px !important;
                    }
                }
            `}</style>
            <div className="application-toolbar screen-only bg-slate-800 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Link href={`/packages/${id}?tab=Refund`} className="text-slate-300 hover:text-white" title="Back">
                        <ArrowLeft className="w-5 h-5" />
                    </Link>
                    <div>
                        <h1 className="text-sm font-bold">Contractor Application - Additional SD</h1>
                        <p className="text-xs text-slate-400">Choose &quot;Save as PDF&quot; in the print dialog</p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                    <Printer className="w-4 h-4" /> Print / Save as PDF
                </button>
            </div>

            <div className="application-letter print-only">
                <p>પ્રતિશ્રી,</p>
                <p>કાર્યપાલક ઇજનેરશ્રી,</p>
                <p>પંચાયત માર્ગ અને મકાન વિભાગ,</p>
                <p>ભાવનગર.</p>

                <p style={{ marginTop: 24 }}>
                    વિષયઃ-&nbsp;&nbsp;&nbsp;&nbsp;એડીશનલ પરફોર્મન્સ સિકયોરીટી ડીપોઝીટની રકમ પરત મળવા બાબત.
                </p>
                <p>
                    કામનું નામઃ-&nbsp;&nbsp;&nbsp;&nbsp;{packageName}
                </p>

                <p style={{ marginTop: 24, textAlign: 'justify' }}>
                    સવિનય ઉપરોકત વિષય અન્વયે જણાવવાનું કે, ઉપરોકત વિગતે દર્શાવેલ કામમાં અમોએ એડીશનલ
                    પરફોર્મન્સ સિકયોરીટી ડીપોઝીટની રકમ નીચેની ભરેલ હતી.
                </p>

                <table>
                    <thead>
                        <tr>
                            <th>Bank</th>
                            <th>FDR/BG</th>
                            <th>FDR/BG No.</th>
                            <th>Date</th>
                            <th>Rs.</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>{bankName || '-'}</td>
                            <td>{asdType || '-'}</td>
                            <td>{fdrNumber || '-'}</td>
                            <td>{formatIST(fdrDate ?? null, '-')}</td>
                            <td>{amountText}</td>
                        </tr>
                    </tbody>
                </table>

                <p style={{ marginTop: 20, textAlign: 'justify' }}>
                    ઉપરોકત કામ અમો એ તા.{completionText} નાં રોજ પૂર્ણ કરેલ હોય અમોએ ભરેલ એડીશનલ
                    પરફોર્મન્સ સિકયોરીટી ડીપોઝીટ ની એફ.ડી.આર. પરત મળવા વિનંતી છે.
                </p>
            </div>
        </>
    );
}
