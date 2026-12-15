import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, created, forbidden, notFound } from '@/lib/api/response';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeMaintenanceEntry } from '@/lib/roadRegistry';
import RuralRoad from '@/models/RuralRoad';

export const POST = withApi(async ({ session }, request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);
    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const entry = normalizeMaintenanceEntry(await request.json().catch(() => null));
    if (!entry) return badRequest('Maintenance date, type and agency are required.');

    const road = await RuralRoad.findByIdAndUpdate(
        id,
        { $push: { maintenance: entry } },
        { new: true, runValidators: true }
    ).select('maintenance').lean();
    if (!road) return notFound('Road not found.');
    return created(road.maintenance);
});
