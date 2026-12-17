export const ROAD_SURVEY_FEATURE_TYPES = ['Slab', 'Darin', 'Culvert', 'Bridge', 'Drain'] as const;
export const ROAD_SURVEY_MAX_PATH_POINTS = 5000;
export const ROAD_SURVEY_MAX_FEATURES = 500;
export const ROAD_SURVEY_CONDITIONS = ['Good', 'Fair', 'Poor', 'Damaged', 'Washed Out'] as const;
export type RoadSurveyCondition = (typeof ROAD_SURVEY_CONDITIONS)[number];

export interface RoadSurveyPointLike { lat: number; lng: number; }

export function computeChainageM(
    path: RoadSurveyPointLike[],
    point: RoadSurveyPointLike
): number {
    if (!path || path.length === 0) return 0;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const segLen = (
        a: RoadSurveyPointLike,
        b: RoadSurveyPointLike
    ) => {
        const R = 6371000;
        const dLat = toRad(b.lat - a.lat);
        const dLng = toRad(b.lng - a.lng);
        const s =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * R * Math.asin(Math.sqrt(s));
    };
    let best = { dist: Infinity, chainage: 0 };
    let acc = 0;
    for (let i = 0; i < path.length; i++) {
        const p = path[i];
        const d = segLen(p, point);
        if (d < best.dist) best = { dist: d, chainage: acc };
        if (i < path.length - 1) acc += segLen(p, path[i + 1]);
    }
    return Math.round(best.chainage);
}

export interface RoadSurveyEndpoint {
    village: string;
    lat?: number;
    lng?: number;
}

export interface RoadSurveyPoint {
    lat: number;
    lng: number;
    accuracy?: number;
    at: string;
}

export interface RoadSurveyFeature {
    id: string;
    type: string;
    label: string;
    lat: number;
    lng: number;
    note?: string;
    at: string;
    condition?: RoadSurveyCondition;
    chainageM?: number;
    photoUrl?: string;
}

export interface RoadSurvey {
    start: RoadSurveyEndpoint;
    end: RoadSurveyEndpoint;
    status: 'in-progress' | 'completed';
    startedAt: string;
    completedAt?: string;
    path: RoadSurveyPoint[];
    features: RoadSurveyFeature[];
    authorId?: string;
    authorName?: string;
    authorDesignation?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, max: number): string {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readCoordinate(value: unknown): number | null {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

function readDate(value: unknown, fallback: string): string {
    if (typeof value !== 'string' && typeof value !== 'number') return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function normalizeEndpoint(value: unknown): RoadSurveyEndpoint | null {
    if (!isRecord(value)) return null;
    const village = readString(value.village, 80);
    if (!village) return null;
    const lat = value.lat === undefined || value.lat === null ? null : readCoordinate(value.lat);
    const lng = value.lng === undefined || value.lng === null ? null : readCoordinate(value.lng);
    if ((lat !== null && (lat < -90 || lat > 90)) || (lng !== null && (lng < -180 || lng > 180))) return null;
    return {
        village,
        ...(lat !== null ? { lat } : {}),
        ...(lng !== null ? { lng } : {}),
    };
}

export function normalizeRoadSurvey(input: unknown): RoadSurvey | null {
    if (!isRecord(input)) return null;
    const now = new Date().toISOString();
    const startedAt = readDate(input.startedAt, now);
    const start = normalizeEndpoint(input.start);
    const end = normalizeEndpoint(input.end);
    if (!start || !end) return null;

    const rawPath = Array.isArray(input.path) ? input.path : [];
    const rawFeatures = Array.isArray(input.features) ? input.features : [];
    if (rawPath.length > ROAD_SURVEY_MAX_PATH_POINTS || rawFeatures.length > ROAD_SURVEY_MAX_FEATURES) return null;

    const path: RoadSurveyPoint[] = [];
    for (const entry of rawPath) {
        if (!isRecord(entry)) return null;
        const lat = readCoordinate(entry.lat);
        const lng = readCoordinate(entry.lng);
        if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
        const accuracy = entry.accuracy === undefined || entry.accuracy === null ? null : readCoordinate(entry.accuracy);
        path.push({
            lat,
            lng,
            ...(accuracy !== null && accuracy >= 0 ? { accuracy } : {}),
            at: readDate(entry.at, startedAt),
        });
    }

    const features: RoadSurveyFeature[] = [];
    for (const entry of rawFeatures) {
        if (!isRecord(entry)) return null;
        const lat = readCoordinate(entry.lat);
        const lng = readCoordinate(entry.lng);
        if (lat === null || lng === null || lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
        const type = readString(entry.type, 40) || 'Custom';
        const label = readString(entry.label, 120) || type;
        const note = readString(entry.note, 500);
        const rawCondition = readString(entry.condition, 20);
        const condition = (ROAD_SURVEY_CONDITIONS as readonly string[]).includes(rawCondition)
            ? (rawCondition as RoadSurveyCondition)
            : undefined;
        const chainageRaw = entry.chainageM === undefined || entry.chainageM === null ? null : readCoordinate(entry.chainageM);
        const chainageM = chainageRaw !== null && chainageRaw >= 0 && chainageRaw <= 1000000 ? Math.round(chainageRaw) : undefined;
        const photoUrl = readString(entry.photoUrl, 500);
        features.push({
            id: readString(entry.id, 80) || `${Date.now()}-${features.length}`,
            type,
            label,
            lat,
            lng,
            ...(note ? { note } : {}),
            at: readDate(entry.at, startedAt),
            ...(condition ? { condition } : {}),
            ...(chainageM !== undefined ? { chainageM } : {}),
            ...(photoUrl ? { photoUrl } : {}),
        });
    }

    const status = input.status === 'completed' ? 'completed' : 'in-progress';
    return {
        start,
        end,
        status,
        startedAt,
        ...(status === 'completed' ? { completedAt: readDate(input.completedAt, now) } : {}),
        path,
        features,
        ...(readString(input.authorId, 80) ? { authorId: readString(input.authorId, 80) } : {}),
        ...(readString(input.authorName, 120) ? { authorName: readString(input.authorName, 120) } : {}),
        ...(readString(input.authorDesignation, 120) ? { authorDesignation: readString(input.authorDesignation, 120) } : {}),
    };
}
