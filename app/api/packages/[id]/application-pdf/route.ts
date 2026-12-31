import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import JSZip from 'jszip';
import mongoose from 'mongoose';
import dbConnect from '@/lib/db';
import Package from '@/models/Package';
import Tender from '@/models/Tender';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import Bill from '@/models/Bill';

const execFileAsync = promisify(execFile);

void Package;
void Tender;
void LOA;
void WorkOrder;
void Bill;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GUJARATI_DIGITS = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];
const toGujaratiDigits = (s: string) => s.replace(/[0-9]/g, (d) => GUJARATI_DIGITS[Number(d)]);
const escapeXml = (s: unknown) =>
    String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function formatIST(value: Date | string | null | undefined, sep: '-' | '/'): string {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('day')}${sep}${get('month')}${sep}${get('year')}`;
}

function replaceTagText(xml: string, sample: string, replacement: string): string {
    const re = new RegExp(`(<w:t(?: [^>]*)?>)${escapeRegExp(sample)}(</w:t>)`);
    if (!re.test(xml)) throw Error(`Template text not found: ${sample}`);
    return xml.replace(re, (_m, open: string, close: string) => open + escapeXml(replacement) + close);
}

function replacePackageName(xml: string, name: string): string {
    const paras = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
    const p = paras.find((x) => x.includes('કામનું નામઃ-'));
    if (!p) throw Error('Package name paragraph not found in template');
    const tabIdx = p.indexOf('<w:tab/>');
    const prefixEnd = p.indexOf('</w:r>', tabIdx) + '</w:r>'.length;
    const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(p.slice(prefixEnd))?.[0] || '';
    const newP = p.slice(0, prefixEnd) + `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(name)}</w:t></w:r></w:p>`;
    return xml.replace(p, () => newP);
}

function replaceCompletionDate(xml: string, gujaratiDate: string): string {
    const anchor = 'ઉપરોકત કામ અમો એ તા.';
    const paras = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
    const p = paras.find((x) => x.includes(anchor));
    if (!p) throw Error('Completion date paragraph not found in template');
    const allText = p.replace(/<[^>]+>/g, '');
    const tail = allText.slice(allText.indexOf('નાં'));
    const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(p.slice(p.indexOf(anchor)))?.[0] || '';
    const openTagEnd = p.indexOf('>') + 1;
    const pPr = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(p)?.[0] || '';
    const newP = p.slice(0, openTagEnd)
        + pPr
        + '<w:r><w:rPr><w:rFonts w:cstheme="minorBidi"/><w:cs/></w:rPr><w:tab/></w:r>'
        + `<w:r>${rPr}<w:t xml:space="preserve">${anchor}${gujaratiDate} ${escapeXml(tail)}</w:t></w:r>`
        + '</w:p>';
    return xml.replace(p, () => newP);
}

async function convertDocxToPdf(docxBuffer: Buffer): Promise<Buffer> {
    const base = `additional-sd-application-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const inPath = path.join(os.tmpdir(), `${base}.docx`);
    const outPath = path.join(os.tmpdir(), `${base}.pdf`);
    const script = `$ErrorActionPreference='Stop'; $word=New-Object -ComObject Word.Application; $word.Visible=$false; $word.DisplayAlerts=0; try { $doc=$word.Documents.Open($env:IN_FILE,$false,$true); try { $doc.SaveAs([ref]$env:OUT_FILE,[ref]17) } finally { $doc.Close($false) } } finally { $word.Quit(); [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null }`;
    try {
        await fs.writeFile(inPath, docxBuffer);
        await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
            env: { ...process.env, IN_FILE: inPath, OUT_FILE: outPath },
            timeout: 60000,
        });
        return await fs.readFile(outPath);
    } finally {
        await Promise.allSettled([fs.unlink(inPath), fs.unlink(outPath)]);
    }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        await dbConnect();
        const { id } = await params;
        if (!mongoose.isValidObjectId(id)) {
            return NextResponse.json({ success: false, error: 'Invalid package ID' }, { status: 400 });
        }
        const oid = new mongoose.Types.ObjectId(id);

        const pkg = await Package.findById(oid).lean();
        if (!pkg) {
            return NextResponse.json({ success: false, error: 'Package not found' }, { status: 404 });
        }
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

        const templatePath = path.join(process.cwd(), "Contractor's Application Date - Additional SD.docx");
        const zip = await JSZip.loadAsync(await fs.readFile(templatePath));
        const docEntry = zip.file('word/document.xml');
        if (!docEntry) throw Error('Template document.xml missing');
        let xml = await docEntry.async('string');

        xml = replacePackageName(xml, pkg.packageName || '-');
        xml = replaceTagText(xml, 'Bank Of Baroda', workOrder?.additionalSecurityDepositBankName || '-');
        xml = replaceTagText(xml, 'FDR', workOrder?.additionalSecurityDepositType || '-');
        xml = replaceTagText(xml, '14610300016595', workOrder?.additionalSecurityDepositNumber || '-');
        xml = replaceTagText(xml, '19-04-2025', formatIST(workOrder?.additionalSecurityDepositDate, '-') || '-');
        const amount = workOrder?.additionalSecurityDepositAmount;
        const amountText = amount !== undefined && amount !== null
            ? Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
            : '-';
        xml = replaceTagText(xml, '      1,58,000.00 ', `      ${amountText} `);
        xml = replaceCompletionDate(xml, toGujaratiDigits(formatIST(finalBill?.actualCompletionDate, '/')));

        zip.file('word/document.xml', xml);
        const docxBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        const pdfBuffer = await convertDocxToPdf(docxBuffer);
        const filename = `Application - Additional SD - ${pkg.packageId ?? id}.pdf`;

        return new NextResponse(new Uint8Array(pdfBuffer), {
            status: 200,
            headers: {
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="${filename}"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (error: unknown) {
        console.error('Failed to generate Additional SD application:', error);
        return NextResponse.json(
            { success: false, error: error instanceof Error ? error.message : 'Failed to generate application' },
            { status: 500 }
        );
    }
}
