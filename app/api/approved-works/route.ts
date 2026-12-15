import { NextResponse } from 'next/server';
import dbConnect from '@/lib/db';
import ApprovedWork from '@/models/ApprovedWork';
import { sanitizeVillageNames } from '@/lib/villageOptions';
import { ensureRegistryRoadForWork } from '@/lib/roadRegistryLink';

export async function POST(request: Request) {
    try {
        await dbConnect();
        const body = await request.json();

        // Basic validation could go here
        delete body?.workNameGujarati;
        delete body?.roadSurvey;
        body.savedVillages = sanitizeVillageNames(body?.savedVillages);
        const work = await ApprovedWork.create(body);
        await ensureRegistryRoadForWork(work.toObject());

        return NextResponse.json({ success: true, data: work }, { status: 201 });
    } catch (error: unknown) {
        return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 400 });
    }
}

export async function GET() {
    try {
        await dbConnect();
        const works = await ApprovedWork.find({}).sort({ createdAt: -1 });
        return NextResponse.json({ success: true, data: works });
    } catch (error: unknown) {
        return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 });
    }
}
