import JSZip from 'jszip';
import {
    ROAD_SURVEY_CONDITIONS,
    ROAD_SURVEY_MAX_FEATURES,
    ROAD_SURVEY_MAX_PATH_POINTS,
    type RoadSurveyCondition,
    type RoadSurveyEndpoint,
    type RoadSurveyFeature,
    type RoadSurveyPoint,
} from '@/lib/roadSurvey';

const MAX_KML_BYTES = 10 * 1024 * 1024;

interface Coordinate {
    lat: number;
    lng: number;
}

export interface ParsedKmlSurvey {
    start: RoadSurveyEndpoint;
    end: RoadSurveyEndpoint;
    path: RoadSurveyPoint[];
    features: RoadSurveyFeature[];
    viaVillages: string[];
    warnings: string[];
}

function decodeXml(value: string): string {
    return value
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .trim();
}

function readTag(block: string, tag: string): string {
    const match = block.match(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tag}>`, 'i'));
    return match ? decodeXml(match[1]) : '';
}

function readCoordinates(text: string): Coordinate[] {
    const coordinates: Coordinate[] = [];
    const pair = /(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(?:-?\d+(?:\.\d+)?))?/g;
    let match: RegExpExecArray | null;
    while ((match = pair.exec(text)) !== null) {
        const lng = Number(match[1]);
        const lat = Number(match[2]);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            coordinates.push({ lat, lng });
        }
    }
    return coordinates;
}

function readDate(value: string, fallback: string): string {
    if (!value) return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function parseDescription(description: string): { text: string; time: string } {
    const separator = description.lastIndexOf('|');
    if (separator === -1) return { text: description, time: '' };
    return {
        text: description.slice(0, separator).trim(),
        time: description.slice(separator + 1).trim(),
    };
}

export async function parseKmlSurvey(
    input: Uint8Array | string,
    fileName: string,
    fallback: { fromVillage: string; toVillage: string }
): Promise<ParsedKmlSurvey | null> {
    const bytes = typeof input === 'string' ? null : input;
    if (bytes && bytes.byteLength > MAX_KML_BYTES) return null;

    let kml = typeof input === 'string' ? input : '';
    if (bytes) {
        if (/\.kmz$/i.test(fileName)) {
            const zip = await JSZip.loadAsync(bytes);
            const entry = zip.file('doc.kml')
                || Object.values(zip.files).find((file) => !file.dir && /\.kml$/i.test(file.name));
            if (!entry) return null;
            kml = await entry.async('string');
        } else {
            kml = new TextDecoder().decode(bytes);
        }
    }

    if (kml.length > MAX_KML_BYTES || !/<(?:[\w-]+:)?kml[\s>]/i.test(kml)) return null;

    const warnings: string[] = [];
    let start: RoadSurveyEndpoint | null = null;
    let end: RoadSurveyEndpoint | null = null;
    const viaVillages: string[] = [];
    const path: RoadSurveyPoint[] = [];
    const features: RoadSurveyFeature[] = [];
    const placemarkPattern = /<(?:[\w-]+:)?Placemark\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Placemark>/gi;
    let placemark: RegExpExecArray | null;

    while ((placemark = placemarkPattern.exec(kml)) !== null) {
        const block = placemark[1];
        const name = readTag(block, 'name');
        const description = readTag(block, 'description');
        const { text: descriptionText, time } = parseDescription(description);
        const now = new Date().toISOString();
        const at = readDate(time, now);

        const pointCoordinates = readCoordinates(readTag(block, 'coordinates'));
        const lineBlock = block.match(/<(?:[\w-]+:)?LineString\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?LineString>/i);
        const lineCoordinates = lineBlock ? readCoordinates(readTag(lineBlock[1], 'coordinates')) : [];

        if (lineCoordinates.length > 0) {
            for (const coordinate of lineCoordinates.slice(0, ROAD_SURVEY_MAX_PATH_POINTS)) {
                path.push({ ...coordinate, at });
            }
            continue;
        }

        const coordinate = pointCoordinates[0];
        if (!coordinate) continue;

        if (/^start:/i.test(name) || /survey start/i.test(descriptionText)) {
            const village = name.replace(/^start:\s*/i, '').trim() || fallback.fromVillage || 'Start';
            start = { village, ...coordinate };
        } else if (/^end:/i.test(name) || /survey end/i.test(descriptionText)) {
            const village = name.replace(/^end:\s*/i, '').trim() || fallback.toVillage || 'End';
            end = { village, ...coordinate };
        } else if (/intermediate village/i.test(descriptionText)) {
            if (name && !viaVillages.includes(name)) viaVillages.push(name);
        } else if (/^\d+\./.test(name) || /condition:|chainage:/i.test(descriptionText)) {
            if (features.length >= ROAD_SURVEY_MAX_FEATURES) {
                warnings.push(`Feature limit reached (${ROAD_SURVEY_MAX_FEATURES}); extra features ignored.`);
                continue;
            }
            const label = name.replace(/^\d+\.\s*/, '').trim() || 'Feature';
            const parts = descriptionText.split(/\s+—\s+/).map((part) => part.trim()).filter(Boolean);
            const conditionMatch = parts.find((part) => /^condition:/i.test(part));
            const chainageMatch = parts.find((part) => /^chainage:/i.test(part));
            const condition = conditionMatch?.replace(/^condition:\s*/i, '') || '';
            const chainageM = chainageMatch ? Number(chainageMatch.replace(/^chainage:\s*/i, '').replace(/m$/i, '').trim()) : NaN;
            const noteParts = parts.filter((part) => part !== conditionMatch && part !== chainageMatch && part !== parts[0]);
            features.push({
                id: `kml-${features.length + 1}`,
                type: parts[0] || 'Custom',
                label,
                ...coordinate,
                ...(noteParts.length > 0 ? { note: noteParts.join(' — ') } : {}),
                ...((ROAD_SURVEY_CONDITIONS as readonly string[]).includes(condition) ? { condition: condition as RoadSurveyCondition } : {}),
                ...(Number.isFinite(chainageM) && chainageM >= 0 ? { chainageM: Math.round(chainageM) } : {}),
                at,
            });
        } else if (name) {
            warnings.push(`Ignored point placemark: ${name}`);
        }
    }

    if (path.length === 0) warnings.push('No road alignment LineString found in KML.');
    if (!start) warnings.push('No Start placemark found; using existing from-village.');
    if (!end) warnings.push('No End placemark found; using existing to-village.');

    return {
        start: start || { village: fallback.fromVillage || 'Start' },
        end: end || { village: fallback.toVillage || 'End' },
        path,
        features,
        viaVillages,
        warnings,
    };
}
