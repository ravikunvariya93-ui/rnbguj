import JSZip from 'jszip';
import type { RoadSurvey } from '@/lib/roadSurvey';
import type { NormalizedTrackRoadAsset } from '@/lib/roadRegistry';
import { featureToAsset } from '@/lib/roadAssets';

function assetPlacemarks(assets: NormalizedTrackRoadAsset[]): string {
    return assets
        .filter((asset) => typeof asset.lat === 'number' && typeof asset.lng === 'number')
        .map((asset, index) => {
            const parts = [asset.assetType];
            if (asset.condition) parts.push(`Condition: ${asset.condition}`);
            if (typeof asset.chainageKm === 'number') parts.push(`Chainage: ${asset.chainageKm.toFixed(3)} km`);
            if (typeof asset.lengthM === 'number') parts.push(`Span/length: ${asset.lengthM} m`);
            if (typeof asset.widthM === 'number') parts.push(`Width: ${asset.widthM} m`);
            if (typeof asset.vents === 'number') parts.push(`Vents: ${asset.vents}`);
            if (typeof asset.yearBuilt === 'number') parts.push(`Year built: ${asset.yearBuilt}`);
            const firstPhoto = asset.photos?.[0];
            if (firstPhoto?.url) parts.push(`Photo: ${firstPhoto.url}`);
            return pointPlacemark(`${index + 1}. ${asset.assetType}`, parts.join(' — '), asset.lat!, asset.lng!);
        })
        .join('');
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function pointPlacemark(name: string, description: string, lat: number, lng: number, at?: string): string {
    // Note: intentionally no <TimeStamp> element — some KML viewers/validators
    // reject it as unsupported. Preserve the time as description text instead.
    const fullDescription = at ? `${description} | ${at}` : description;
    return `<Placemark><name>${escapeXml(name)}</name><description>${escapeXml(fullDescription)}</description><Point><coordinates>${lng},${lat},0</coordinates></Point></Placemark>`;
}

export interface ViaWaypoint {
    name: string;
    lat?: number;
    lng?: number;
}

function viaWaypointPlacemarks(waypoints?: ViaWaypoint[]): string {
    return (waypoints || [])
        .filter((w): w is ViaWaypoint & { lat: number; lng: number } =>
            typeof w.lat === 'number' && typeof w.lng === 'number')
        .map((w) => pointPlacemark(w.name, 'Intermediate village on route', w.lat, w.lng))
        .join('');
}

export function buildRoadSurveyKml(survey: RoadSurvey, workName: string, viaWaypoints?: ViaWaypoint[], assets?: NormalizedTrackRoadAsset[]): string {
    const placemarks: string[] = [];
    const { start, end, path } = survey;

    if (typeof start.lat === 'number' && typeof start.lng === 'number') {
        placemarks.push(pointPlacemark(`Start: ${start.village}`, 'Road survey start', start.lat, start.lng, survey.startedAt));
    }
    if (typeof end.lat === 'number' && typeof end.lng === 'number') {
        placemarks.push(pointPlacemark(`End: ${end.village}`, 'Road survey end', end.lat, end.lng, survey.completedAt));
    }

    const viaMarks = viaWaypointPlacemarks(viaWaypoints);
    if (viaMarks) placemarks.push(viaMarks);

    if (path.length > 0) {
        const coords = path.map((p) => `${p.lng},${p.lat},0`).join(' ');
        placemarks.push(`<Placemark><name>Road alignment</name><description>${escapeXml(`${start.village} to ${end.village}`)}</description><LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coords}</coordinates></LineString></Placemark>`);
    }

    const assetMarks = assetPlacemarks(assets && assets.length > 0 ? assets : survey.features.map(featureToAsset));
    if (assetMarks) placemarks.push(assetMarks);

    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${escapeXml(`${workName || 'Road'} — ${start.village} to ${end.village}`)}</name>${placemarks.join('')}</Document></kml>`;
}

export interface RegistryKmlRoad {
    name: string;
    surfaceCondition?: string;
    survey?: RoadSurvey;
    assets?: NormalizedTrackRoadAsset[];
    viaWaypoints?: ViaWaypoint[];
}

function surveyPlacemarks(survey: RoadSurvey, assets: NormalizedTrackRoadAsset[] = []): string {
    const { start, end, path } = survey;
    const placemarks: string[] = [];
    if (typeof start.lat === 'number' && typeof start.lng === 'number') {
        placemarks.push(pointPlacemark(`Start: ${start.village}`, 'Road survey start', start.lat, start.lng, survey.startedAt));
    }
    if (typeof end.lat === 'number' && typeof end.lng === 'number') {
        placemarks.push(pointPlacemark(`End: ${end.village}`, 'Road survey end', end.lat, end.lng, survey.completedAt));
    }
    if (path.length > 0) {
        const coords = path.map((p) => `${p.lng},${p.lat},0`).join(' ');
        placemarks.push(`<Placemark><name>Road alignment</name><description>${escapeXml(`${start.village} to ${end.village}`)}</description><LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>${coords}</coordinates></LineString></Placemark>`);
    }
    const resolved = assets.length > 0 ? assets : survey.features.map(featureToAsset);
    const marks = assetPlacemarks(resolved);
    if (marks) placemarks.push(marks);
    return placemarks.join('');
}

export function buildRegistryKml(roads: RegistryKmlRoad[]): string {
    const folders = roads.map((road) => {
        const desc = road.surfaceCondition ? `Surface condition: ${road.surfaceCondition}` : '';
        const marks = road.survey
            ? surveyPlacemarks(road.survey, road.assets)
            : assetPlacemarks(road.assets ?? []);
        return `<Folder><name>${escapeXml(road.name)}</name>${desc ? `<description>${escapeXml(desc)}</description>` : ''}${marks}${viaWaypointPlacemarks(road.viaWaypoints)}</Folder>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Rural Road Registry</name>${folders}</Document></kml>`;
}

export async function buildKmz(kml: string): Promise<Uint8Array> {
    const zip = new JSZip();
    zip.file('doc.kml', kml);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export function downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function downloadKmz(kml: string, filename: string): Promise<void> {
    const bytes = await buildKmz(kml);
    downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.google-earth.kmz' }), filename);
}

export function downloadKml(kml: string, filename: string): void {
    const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}
