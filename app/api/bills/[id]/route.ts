import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import dbConnect from '@/lib/db';
import Bill from '@/models/Bill';
import { auth } from '@/auth';
import { getScopedSubDivision } from '@/lib/access';
import { canAccessModuleServer } from '@/lib/accessServer';
import { auditorCanAccessBill } from '@/lib/services/billAccess';
import { isObjectId, sanitizeUpdate } from '@/lib/api/validation';
import { BILL_DELETE_PASSWORD } from '@/lib/deletePassword';
import { revalidatePackageForWorkOrder } from '@/lib/revalidate-package';

async function requireSession() {
    const session = await auth();
    if (!session?.user) return null;
    return session;
}

/** Constant-time comparison so the delete password cannot be guessed by timing. */
function isValidDeletePassword(value: unknown): boolean {
    if (typeof value !== 'string' || value.length === 0) return false;
    const provided = Buffer.from(value);
    const expected = Buffer.from(BILL_DELETE_PASSWORD);
    if (provided.length !== expected.length) return false;
    return timingSafeEqual(provided, expected);
}

export async function GET(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const session = await requireSession();
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        const auditorSubDivision = getScopedSubDivision(session?.user);

        const { id } = await params;
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return NextResponse.json({ success: false, error: 'Invalid bill id' }, { status: 400 });
        }

        // Scoped access check
        if (auditorSubDivision) {
            const allowed = await auditorCanAccessBill(id, auditorSubDivision);
            if (!allowed) {
                return NextResponse.json({ success: false, error: 'Access denied' }, { status: 403 });
            }
        }

        const bill = await Bill.findById(id).populate({
            path: 'workOrderId',
            populate: {
                path: 'loaId',
                populate: { path: 'tenderId' }
            }
        });
        if (!bill) {
            return NextResponse.json({ success: false, error: 'Bill not found' }, { status: 404 });
        }
        return NextResponse.json({ success: true, data: bill });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to fetch bill' }, { status: 400 });
    }
}

export async function PUT(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const session = await requireSession();
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        // Roles without bill access cannot modify bills
        if (!(await canAccessModuleServer(session, 'bills'))) {
            return NextResponse.json({ success: false, error: 'Your role does not have permission to modify bills' }, { status: 403 });
        }

        const { id } = await params;
        if (!isObjectId(id)) {
            return NextResponse.json({ success: false, error: 'Invalid bill id' }, { status: 400 });
        }
        const auditorSubDivision = getScopedSubDivision(session?.user);
        if (auditorSubDivision) {
            const allowed = await auditorCanAccessBill(id, auditorSubDivision);
            if (!allowed) {
                return NextResponse.json({ success: false, error: 'Cannot modify bill for another sub-division' }, { status: 403 });
            }
        }

        const body = await request.json();
        const clean = sanitizeUpdate(body, ['workOrderId']);
        const bill = await Bill.findByIdAndUpdate(id, clean, {
            new: true,
            runValidators: true,
        });
        if (!bill) {
            return NextResponse.json({ success: false, error: 'Bill not found' }, { status: 404 });
        }
        await revalidatePackageForWorkOrder(bill.workOrderId);
        return NextResponse.json({ success: true, data: bill });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to update bill' }, { status: 400 });
    }
}

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        await dbConnect();
        const session = await requireSession();
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        // Roles without bill access cannot delete bills
        if (!(await canAccessModuleServer(session, 'bills'))) {
            return NextResponse.json({ success: false, error: 'Your role does not have permission to delete bills' }, { status: 403 });
        }

        const { id } = await params;
        if (!/^[0-9a-fA-F]{24}$/.test(id)) {
            return NextResponse.json({ success: false, error: 'Invalid bill id' }, { status: 400 });
        }

        // Deletion is guarded by a separate delete password (see lib/deletePassword.ts).
        const body = await request.json().catch(() => null) as { deletePassword?: unknown } | null;
        if (!isValidDeletePassword(body?.deletePassword)) {
            return NextResponse.json({ success: false, error: 'Invalid delete password' }, { status: 403 });
        }

        const auditorSubDivision = getScopedSubDivision(session?.user);
        if (auditorSubDivision) {
            const allowed = await auditorCanAccessBill(id, auditorSubDivision);
            if (!allowed) {
                return NextResponse.json({ success: false, error: 'Cannot delete bill for another sub-division' }, { status: 403 });
            }
        }

        const bill = await Bill.findByIdAndDelete(id);
        if (!bill) {
            return NextResponse.json({ success: false, error: 'Bill not found' }, { status: 404 });
        }
        await revalidatePackageForWorkOrder(bill.workOrderId);
        return NextResponse.json({ success: true, data: bill });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to delete bill' }, { status: 400 });
    }
}
