import { withApi } from '@/lib/api/handler';
import { badRequest, created, forbidden, paginated } from '@/lib/api/response';
import { canAccessModuleServer } from '@/lib/accessServer';
import { buildF1SearchText, escapeF1Regex, F1_FILTER_FIELDS, normalizeF1Input } from '@/lib/f1Data';
import { ensureRegistryRoadForF1 } from '@/lib/roadRegistryLink';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import { sanitizeVillageNames } from '@/lib/villageOptions';
import F1 from '@/models/F1';

const F1_FORBIDDEN = 'Your role does not have access to F1.';

export const GET = withApi(async ({ session }, request: Request) => {
    if (!(await canAccessModuleServer(session, 'f1'))) return forbidden(F1_FORBIDDEN);

    const sp = new URL(request.url).searchParams;
    const query: Record<string, unknown> = {};
    const search = sp.get('search')?.trim();
    if (search) query.searchText = { $regex: escapeF1Regex(search), $options: 'i' };

    for (const field of F1_FILTER_FIELDS) {
        const value = sp.get(field.key)?.trim();
        if (value) query[field.key] = value;
    }

    const { page, limit, skip } = parsePagination({
        page: sp.get('page') || undefined,
        limit: sp.get('limit') || undefined,
    });
    const sort = parseSort(
        { sort: sp.get('sort') || undefined, order: sp.get('order') || undefined },
        { sourceRow: 1 }
    );

    const [records, total] = await Promise.all([
        F1.find(query).sort(sort).skip(skip).limit(limit).lean(),
        F1.countDocuments(query),
    ]);
    return paginated(records, total, page, limit);
});

export const POST = withApi(async ({ session }, request: Request) => {
    if (!(await canAccessModuleServer(session, 'f1'))) return forbidden(F1_FORBIDDEN);

    const body = await request.json().catch(() => null);
    const values = normalizeF1Input(body);
    if (!values) return badRequest('Enter at least one F1 field.');

    const savedVillages = sanitizeVillageNames(
        body && typeof body === 'object' && !Array.isArray(body)
            ? (body as Record<string, unknown>).savedVillages
            : undefined
    );
    const data = { ...values, savedVillages };
    const record = await F1.create({
        ...data,
        sourceRow: 0,
        sourceFile: 'Manual entry',
        importedAt: new Date(),
        searchText: buildF1SearchText(data),
    });
    await ensureRegistryRoadForF1(record);
    return created(record);
});
