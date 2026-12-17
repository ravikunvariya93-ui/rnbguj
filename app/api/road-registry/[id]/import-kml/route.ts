import { isValidObjectId } from 'mongoose';
import path from 'path';
import { withApi } from '@/lib/api/handler';
import { badRequest, forbidden, notFound, ok } from '@/lib/api/response';
import { parseKmlSurvey } from '@/lib/kmlImport';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { normalizeRoadSurvey } from '@/lib/roadSurvey';
import { normalizeTrackRoad } from '@/lib/roadRegistry';
import { featureToAsset, mergeAssets } from '@/lib/roadAssets';
import RuralRoad from '@/models/RuralRoad';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const POST = withApi(async ({ session }, request: Request, context: { params: Promise<{ id: string }> }) => {
    if (!(await canWriteRoadRegistry(session))) return forbidden(ROAD_REGISTRY_WRITE_FORBIDDEN);

    const { id } = await context.params;
    if (!isValidObjectId(id)) return badRequest('Invalid road id.');

    const formData = await request.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) return badRequest('No KML file provided.');
    if (file.size > MAX_FILE_BYTES) return badRequest('File too large. Max 10MB.');

    const extension = path.extname(file.name).toLowerCase();
    if (extension !== '.kml' && extension !== '.kmz') return badRequest('Only .kml and .kmz files are supported.');

    const road = await RuralRoad.findById(id).lean();
    if (!road) return notFound('Road not found.');

    const parsed = await parseKmlSurvey(
        new Uint8Array(await file.arrayBuffer()),
        file.name,
        { fromVillage: road.fromVillage || '', toVillage: road.toVillage || '' }
    );
    if (!parsed) return badRequest('Could not read a valid KML file.');

    const now = new Date().toISOString();
    const survey = normalizeRoadSurvey({
        start: parsed.start,
        end: parsed.end,
        status: 'completed',
        startedAt: now,
        completedAt: now,
        path: parsed.path,
        features: parsed.features,
        authorId: String(session.user.id || ''),
        authorName: String(session.user.name || session.user.username || ''),
    });
    if (!survey) return badRequest('KML survey data is invalid.');

    const routeVillages = [survey.start.village, ...parsed.viaVillages, survey.end.village].filter(Boolean);
    const existingAssets = road.trackRoad?.assets ?? [];
    const mergedAssets = mergeAssets(existingAssets, survey.features.map(featureToAsset)).slice(0, 100);
    const trackRoad = normalizeTrackRoad({
        surfaceType: road.trackRoad?.surfaceType || '',
        laneType: road.trackRoad?.laneType || '',
        roadCategory: road.trackRoad?.roadCategory || '',
        assets: mergedAssets,
    });
    const set = {
        survey,
        ...(trackRoad && (mergedAssets.length > 0 || road.trackRoad) ? { trackRoad } : {}),
        fromVillage: survey.start.village,
        toVillage: survey.end.village,
        startVillage: survey.start.village,
        endVillage: survey.end.village,
        routeVillages,
        viaVillages: parsed.viaVillages,
        hasSurvey: true,
        featureCount: mergedAssets.length,
        surveyedBy: survey.authorName || '',
        surveyedAt: new Date(survey.completedAt || survey.startedAt),
        importedKmlFileName: file.name.slice(0, 200),
        importedKmlAt: new Date(),
    };

    const updated = await RuralRoad.findByIdAndUpdate(
        id,
        { $set: set },
        { new: true, runValidators: true }
    ).select('name fromVillage toVillage hasSurvey featureCount importedKmlFileName importedKmlAt f1 approvedWork').lean();
    if (!updated) return notFound('Road not found.');

    return ok({
        road: updated,
        summary: {
            villages: routeVillages,
            pathPoints: survey.path.length,
            features: survey.features.length,
            warnings: parsed.warnings,
        },
    });
});
