import { NextResponse } from 'next/server';
import { withApi } from '@/lib/api/handler';
import { forbidden } from '@/lib/api/response';
import { canReadRoadRegistry, ROAD_REGISTRY_FORBIDDEN } from '@/lib/roadRegistryAccess';
import { buildKmz, buildRegistryKml, type RegistryKmlRoad, type ViaWaypoint } from '@/lib/kml';
import { canonicalAssets } from '@/lib/roadAssets';
import { resolveVillageCoords } from '@/lib/villageCoords';
import RuralRoad from '@/models/RuralRoad';

export const GET = withApi(async ({ session }, request: Request) => {
    if (!(await canReadRoadRegistry(session))) return forbidden(ROAD_REGISTRY_FORBIDDEN);

    const url = new URL(request.url);
    const format = url.searchParams.get('format') === 'kmz' ? 'kmz' : 'kml';
    const query: Record<string, unknown> = {
        $or: [{ hasSurvey: true }, { 'trackRoad.assets.0': { $exists: true } }],
    };
    for (const field of ['taluka', 'subDivision', 'roadCategory'] as const) {
        const value = url.searchParams.get(field)?.trim();
        if (value) query[field] = value;
    }

    const roads = await RuralRoad.find(query)
        .select('name surfaceCondition survey trackRoad viaVillages routeVillages taluka subDivision')
        .lean();

    const registryRoads: RegistryKmlRoad[] = await Promise.all(
        roads.filter((r) => r.survey || (r.trackRoad?.assets ?? []).length > 0).map(async (r) => {
            const viaNames: string[] = Array.isArray(r.viaVillages) && r.viaVillages.length > 0
                ? r.viaVillages
                : (Array.isArray(r.routeVillages) ? r.routeVillages.slice(1, -1) : []);
            const coordMap = await resolveVillageCoords(viaNames, r.taluka || r.subDivision || '');
            const viaWaypoints: ViaWaypoint[] = viaNames
                .map((name) => ({ name, ...(coordMap.get(name) || {}) }))
                .filter((w) => typeof w.lat === 'number' && typeof w.lng === 'number');
            return {
                name: r.name,
                surfaceCondition: r.surfaceCondition || undefined,
                survey: r.survey || undefined,
                assets: canonicalAssets(r),
                viaWaypoints,
            };
        })
    );
    const kml = buildRegistryKml(registryRoads);

    if (format === 'kmz') {
        const bytes = await buildKmz(kml);
        return new NextResponse(Buffer.from(bytes), {
            headers: {
                'Content-Type': 'application/vnd.google-earth.kmz',
                'Content-Disposition': 'attachment; filename="rural-road-registry.kmz"',
            },
        });
    }
    return new NextResponse(kml, {
        headers: {
            'Content-Type': 'application/vnd.google-earth.kml+xml;charset=utf-8',
            'Content-Disposition': 'attachment; filename="rural-road-registry.kml"',
        },
    });
});
