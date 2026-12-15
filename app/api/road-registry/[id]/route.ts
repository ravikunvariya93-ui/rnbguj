import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canReadRoadRegistry, canWriteRoadRegistry, ROAD_REGISTRY_FORBIDDEN, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeRuralRoad } from '@/lib/roadRegistry';
import RuralRoad from '@/models/RuralRoad';
import ApprovedWork from '@/models/ApprovedWork';

export const GET = withApi(async ({ session }, _request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canReadRoadRegistry(session))) return forbidden(ROAD_REGISTRY_FORBIDDEN);
    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const road = await RuralRoad.findById(id).lean();
    if (!road) return notFound('Road not found.');

    let linkedWork: { _id: string; workName?: string; budgetHead?: string } | null = null;
    const linkedId = road.approvedWork?.toString();
    if (linkedId) {
        const w = await ApprovedWork.findById(linkedId).select('workName budgetHead').lean();
        if (w) linkedWork = { _id: w._id.toString(), workName: w.workName, budgetHead: w.budgetHead };
    }

    const related = await ApprovedWork.find({
        _id: { $ne: road._id },
        savedVillages: { $all: [road.fromVillage, road.toVillage] },
    }).select('workName budgetHead').limit(10).lean();
    const relatedWorks = related.map((w) => ({ _id: w._id.toString(), workName: w.workName, budgetHead: w.budgetHead }));

    return ok({ road, linkedWork, relatedWorks });
});

export const PUT = withApi(async ({ session }, request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);
    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const normalized = normalizeRuralRoad(await request.json().catch(() => null));
    if (!normalized) return badRequest('Road name, from village and to village are required.');

    const road = await RuralRoad.findByIdAndUpdate(
        id,
        {
            $set: {
                ...normalized,
                startVillage: normalized.fromVillage,
                endVillage: normalized.toVillage,
            },
        },
        { new: true, runValidators: true }
    ).lean();
    if (!road) return notFound('Road not found.');
    return ok(road);
});

export const DELETE = withApi(async ({ session }, _request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);
    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');
    const road = await RuralRoad.findByIdAndDelete(id).lean();
    if (!road) return notFound('Road not found.');
    return ok({ deleted: true });
});
