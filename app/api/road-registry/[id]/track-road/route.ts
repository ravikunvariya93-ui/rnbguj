import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeTrackRoad } from '@/lib/roadRegistry';
import RuralRoad from '@/models/RuralRoad';

export const PUT = withApi(async ({ session }, request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);

    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const body = await request.json().catch(() => null);
    const trackRoad = normalizeTrackRoad(body);
    if (!trackRoad) return badRequest('Invalid Track Road data.');

    const road = await RuralRoad.findByIdAndUpdate(
        id,
        { $set: { trackRoad } },
        { new: true, runValidators: true }
    ).select('trackRoad').lean();
    if (!road) return notFound('Road not found.');

    return ok(road.trackRoad);
});
