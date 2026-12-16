import { isValidObjectId } from 'mongoose';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeRoadSurvey } from '@/lib/roadSurvey';
import RuralRoad from '@/models/RuralRoad';

export const PUT = withApi(async ({ session }, request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);

    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const normalized = normalizeRoadSurvey(body);
    if (!normalized) return badRequest('Invalid road survey data.');

    const hasSurfaceField = !!body && Object.prototype.hasOwnProperty.call(body, 'surfaceCondition');
    const surfaceConditionRaw = typeof body?.surfaceCondition === 'string' ? body.surfaceCondition.trim() : '';
    const surfaceCondition = ['Good', 'Fair', 'Poor'].includes(surfaceConditionRaw) ? surfaceConditionRaw : '';

    const survey = {
        ...normalized,
        authorId: String(session.user.id || ''),
        authorName: String(session.user.name || session.user.username || session.user.email || 'AAE'),
    };

    const set: Record<string, unknown> = {
        survey,
        startVillage: survey.start.village,
        endVillage: survey.end.village,
        hasSurvey: true,
        featureCount: survey.features.length,
        surveyedBy: survey.authorName,
        surveyedAt: new Date(survey.completedAt || survey.startedAt),
    };
    if (surfaceCondition) set.surfaceCondition = surfaceCondition;
    else if (hasSurfaceField) set.surfaceCondition = '';

    const road = await RuralRoad.findByIdAndUpdate(
        id,
        { $set: set },
        { new: true, runValidators: true }
    ).select('survey').lean();

    if (!road) return notFound('Road not found.');
    return ok({ roadSurvey: road.survey });
});
