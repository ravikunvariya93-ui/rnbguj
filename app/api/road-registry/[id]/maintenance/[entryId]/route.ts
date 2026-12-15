import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import RuralRoad from '@/models/RuralRoad';

export const DELETE = withApi(async ({ session }, _request: Request, context: { params: Promise<{ id: string; entryId: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);
    const { id, entryId } = await context.params;
    if (!isValidObjectId(id) || !isValidObjectId(entryId)) return badRequest('Invalid id.');

    const road = await RuralRoad.findByIdAndUpdate(
        id,
        { $pull: { maintenance: { _id: entryId } } },
        { new: true, runValidators: true }
    ).select('maintenance').lean();
    if (!road) return notFound('Road not found.');
    return ok(road.maintenance);
});
