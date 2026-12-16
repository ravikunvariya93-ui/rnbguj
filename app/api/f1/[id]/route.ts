import mongoose from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canAccessModuleServer } from '@/lib/accessServer';
import { buildF1SearchText, F1_COLUMNS, normalizeF1Input } from '@/lib/f1Data';
import { ensureRegistryRoadForF1 } from '@/lib/roadRegistryLink';
import { sanitizeVillageNames } from '@/lib/villageOptions';
import F1 from '@/models/F1';

const F1_FORBIDDEN = 'Your role does not have access to F1.';

type Context = { params: Promise<{ id: string }> };

function fullUpdate(values: Record<string, string | number>, savedVillages: string[]): Record<string, string | number | string[]> {
    const update: Record<string, string | number | string[]> = {};
    for (const column of F1_COLUMNS) {
        update[column.key] = column.type === 'number' ? Number(values[column.key] ?? 0) : String(values[column.key] ?? '');
    }
    update.savedVillages = savedVillages;
    update.searchText = buildF1SearchText(update);
    return update;
}

export const GET = withApi(async ({ session }, _request: Request, context: Context) => {
    if (!(await canAccessModuleServer(session, 'f1'))) return forbidden(F1_FORBIDDEN);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) return badRequest('Invalid F1 record id.');
    const record = await F1.findById(id).lean();
    if (!record) return notFound('F1 record not found.');
    return ok(record);
});

export const PUT = withApi(async ({ session }, request: Request, context: Context) => {
    if (!(await canAccessModuleServer(session, 'f1'))) return forbidden(F1_FORBIDDEN);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) return badRequest('Invalid F1 record id.');

    const body = await request.json().catch(() => null);
    const values = normalizeF1Input(body);
    if (!values) return badRequest('Enter at least one F1 field.');

    const savedVillages = sanitizeVillageNames(
        body && typeof body === 'object' && !Array.isArray(body)
            ? (body as Record<string, unknown>).savedVillages
            : undefined
    );
    const record = await F1.findByIdAndUpdate(id, fullUpdate(values, savedVillages), { new: true, runValidators: true }).lean();
    if (!record) return notFound('F1 record not found.');
    await ensureRegistryRoadForF1(record as Parameters<typeof ensureRegistryRoadForF1>[0]);
    return ok(record);
});

export const DELETE = withApi(async ({ session }, _request: Request, context: Context) => {
    if (!(await canAccessModuleServer(session, 'f1'))) return forbidden(F1_FORBIDDEN);
    const { id } = await context.params;
    if (!mongoose.isValidObjectId(id)) return badRequest('Invalid F1 record id.');
    const record = await F1.findByIdAndDelete(id).lean();
    if (!record) return notFound('F1 record not found.');
    return ok(record);
});
