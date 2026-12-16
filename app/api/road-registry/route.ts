import { withApi } from '@/lib/api/handler';
import { badRequest, created, forbidden, ok } from '@/lib/api/response';
import { parsePagination, parseSort } from '@/lib/queryHelpers';
import { canReadRoadRegistry, canWriteRoadRegistry, ROAD_REGISTRY_FORBIDDEN, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeRuralRoad } from '@/lib/roadRegistry';
import RuralRoad from '@/models/RuralRoad';

const FILTER_FIELDS = ['taluka', 'subDivision', 'roadCategory', 'surfaceType', 'fromVillage', 'toVillage'] as const;

export const GET = withApi(async ({ session }, request: Request) => {
    if (!(await canReadRoadRegistry(session))) return forbidden(ROAD_REGISTRY_FORBIDDEN);

    const url = new URL(request.url);
    const sp = url.searchParams;
    const query: Record<string, unknown> = {};

    const search = sp.get('search')?.trim();
    if (search) {
        query.$or = [
            { name: { $regex: search, $options: 'i' } },
            { fromVillage: { $regex: search, $options: 'i' } },
            { toVillage: { $regex: search, $options: 'i' } },
        ];
    }
    for (const field of FILTER_FIELDS) {
        const value = sp.get(field)?.trim();
        if (value) query[field] = value;
    }
    const hasSurvey = sp.get('hasSurvey');
    if (hasSurvey === 'true' || hasSurvey === 'false') query.hasSurvey = hasSurvey === 'true';

    const includePath = sp.get('includePath') === '1';
    const { page, limit, skip } = parsePagination({
        page: sp.get('page') || undefined,
        limit: sp.get('limit') || undefined,
    });
    const sortObj = parseSort(
        { sort: sp.get('sort') || undefined, order: sp.get('order') || undefined },
        { createdAt: -1 }
    );

    const [total, roads] = await Promise.all([
        RuralRoad.countDocuments(query),
        includePath
            ? RuralRoad.find(query).sort(sortObj).skip(skip).limit(limit).lean()
            : RuralRoad.find(query).select('-survey.path').sort(sortObj).skip(skip).limit(limit).lean(),
    ]);
    const totalPages = Math.ceil(total / limit);
    return ok({ roads, total, page, limit, totalPages });
});

export const POST = withApi(async ({ session }, request: Request) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);

    const normalized = normalizeRuralRoad(await request.json().catch(() => null));
    if (!normalized) return badRequest('Road name, from village and to village are required.');

    const draftId = normalized.mobileDraftId;
    if (draftId) {
        const existing = await RuralRoad.findOne({ mobileDraftId: draftId }).lean();
        if (existing) return created(existing);
    }

    try {
        const road = await RuralRoad.create({
            ...normalized,
            startVillage: normalized.fromVillage,
            endVillage: normalized.toVillage,
        });
        return created(road);
    } catch (error) {
        const isDuplicate = typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
        if (draftId && isDuplicate) {
            const existing = await RuralRoad.findOne({ mobileDraftId: draftId }).lean();
            if (existing) return created(existing);
        }
        throw error;
    }
});
