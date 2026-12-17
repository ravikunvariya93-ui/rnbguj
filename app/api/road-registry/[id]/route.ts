import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canReadRoadRegistry, canWriteRoadRegistry, ROAD_REGISTRY_FORBIDDEN, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeRuralRoad } from '@/lib/roadRegistry';
import { resolveRoadAgreement } from '@/lib/roadAgreement';
import RuralRoad from '@/models/RuralRoad';
import ApprovedWork from '@/models/ApprovedWork';
import F1 from '@/models/F1';

export const GET = withApi(async ({ session }, _request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canReadRoadRegistry(session))) return forbidden(ROAD_REGISTRY_FORBIDDEN);
    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const road = await RuralRoad.findById(id).lean();
    if (!road) return notFound('Road not found.');
    const agreement = await resolveRoadAgreement(road);

    let linkedRecord: { _id: string; title: string; kind: 'f1' | 'approved-works'; detail?: string } | null = null;
    const f1Id = road.f1?.toString();
    if (f1Id) {
        const record = await F1.findById(f1Id).select('roadName roadCategory').lean();
        if (record) linkedRecord = { _id: record._id.toString(), title: record.roadName || 'F1 record', kind: 'f1', detail: record.roadCategory };
    } else {
        const approvedId = road.approvedWork?.toString();
        if (approvedId) {
            const work = await ApprovedWork.findById(approvedId).select('workName budgetHead').lean();
            if (work) linkedRecord = { _id: work._id.toString(), title: work.workName || 'Approved Work', kind: 'approved-works', detail: work.budgetHead };
        }
    }

    const endpoints = [road.fromVillage, road.toVillage].filter((village): village is string => !!village);
    const related = endpoints.length === 2
        ? await F1.find({ savedVillages: { $all: endpoints } }).select('roadName roadCategory').limit(10).lean()
        : [];
    const relatedRecords = related.map((record) => ({
        _id: record._id.toString(),
        title: record.roadName || 'F1 record',
        kind: 'f1' as const,
        detail: record.roadCategory,
    }));

    return ok({ road, linkedRecord, relatedRecords, agreement });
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
