import { revalidateTag } from 'next/cache';
import dbConnect from '@/lib/db';
import DTP from '@/models/DTP';
import Package from '@/models/Package';
import Tender from '@/models/Tender';
import { NextResponse } from 'next/server';

// Ensure Package model is registered for populate (DTP.tsId -> ref: 'Package')
void Package;

export async function POST(req: Request) {
    await dbConnect();
    try {
        const body = await req.json();
        const dtp = await DTP.create(body);
        if (dtp.tsId && dtp.tenderAmount) {
            await Tender.updateMany(
                { packageId: dtp.tsId },
                { $set: { estimatedAmount: Number(dtp.tenderAmount) } }
            );
            revalidateTag(`package-detail:${dtp.tsId}`);
        }
        return NextResponse.json({ success: true, data: dtp }, { status: 201 });
    } catch (error) {
        console.error(error);
        return NextResponse.json({ success: false, error: 'Failed to create DTP' }, { status: 400 });
    }
}

export async function GET() {
    await dbConnect();
    try {
        const dtps = await DTP.find({}).populate({ path: 'tsId', select: '_id packageName' }).sort({ createdAt: -1 }).lean();
        return NextResponse.json({ success: true, data: dtps });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to fetch DTPs' }, { status: 500 });
    }
}
