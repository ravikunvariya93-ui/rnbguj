import { normalizeRoadSurvey, type RoadSurvey, type RoadSurveyPoint } from './roadSurvey';
import { normalizeRuralRoad, normalizeTrackRoad } from './roadRegistry';

const ACTIVE_DRAFT_KEY = 'rnbguj.mobileSurvey.active.v1';
const DRAFT_PREFIX = 'rnbguj.mobileSurvey.draft.v1.';

export const GPS_OPTIONS: PositionOptions = {
    enableHighAccuracy: true,
    maximumAge: 1000,
    timeout: 15000,
};
export const GPS_MAX_ACCURACY_M = 100;
export const GPS_MIN_INTERVAL_MS = 1000;
export const GPS_MIN_DISTANCE_M = 3;

export interface MobileSurveyRoad {
    name: string;
    villages: string[];
    taluka?: string;
    subDivision?: string;
    roadCategory?: string;
    surfaceType?: string;
    laneType?: string;
    surfaceCondition?: string;
    contractorName?: string;
    lengthKm?: string;
    widthM?: string;
    constructedYear?: string;
    scheme?: string;
    lastTreatmentYear?: string;
    surveyorName?: string;
    surveyorDesignation?: string;
    remarks?: string;
}

export interface MobileSurveyAsset {
    assetId: string;
    assetType: string;
    chainageKm?: number;
    lengthM?: number;
    widthM?: number;
    vents?: number;
    condition?: string;
    yearBuilt?: number;
    lat: number;
    lng: number;
    photos: Array<{ url: string; fileName?: string }>;
}

export interface MobileSurveyDraft {
    version: 1;
    id: string;
    createdAt: string;
    updatedAt: string;
    step: 1 | 2 | 3 | 4;
    road: MobileSurveyRoad;
    survey: RoadSurvey;
    assets: MobileSurveyAsset[];
    roadId?: string;
    surfaceCondition?: string;
    saveState: 'idle' | 'creating-road' | 'survey-pending';
    trackSaved?: boolean;
    surveySaved?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isCoordinate(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

export function makeId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createEmptyDraft(): MobileSurveyDraft {
    const now = new Date().toISOString();
    return {
        version: 1,
        id: makeId(),
        createdAt: now,
        updatedAt: now,
        step: 1,
        road: { name: '', villages: [] },
        survey: {
            start: { village: '' },
            end: { village: '' },
            status: 'in-progress',
            startedAt: now,
            path: [],
            features: [],
        },
        assets: [],
        saveState: 'idle',
    };
}

export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const latM = (b.lat - a.lat) * 111320;
    const lngM = (b.lng - a.lng) * 111320 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
    return Math.sqrt(latM * latM + lngM * lngM);
}

export function shouldAppendPoint(last: RoadSurveyPoint | undefined, next: RoadSurveyPoint): boolean {
    if (!last) return true;
    const elapsed = new Date(next.at).getTime() - new Date(last.at).getTime();
    return elapsed >= GPS_MIN_INTERVAL_MS && distanceMeters(last, next) >= GPS_MIN_DISTANCE_M;
}

export function isValidMobileDraft(value: unknown): value is MobileSurveyDraft {
    if (!isRecord(value) || value.version !== 1) return false;
    if (typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value.id)) return false;
    if (!isRecord(value.road) || typeof value.road.name !== 'string' || !Array.isArray(value.road.villages)) return false;
    if (value.road.villages.some((v) => typeof v !== 'string')) return false;
    if (!isRecord(value.survey)) return false;
    if (!isRecord(value.survey.start) || typeof value.survey.start.village !== 'string') return false;
    if (!isRecord(value.survey.end) || typeof value.survey.end.village !== 'string') return false;
    if (!Array.isArray(value.survey.path) || !Array.isArray(value.survey.features)) return false;
    for (const point of value.survey.path) {
        if (!isRecord(point) || !isCoordinate(point.lat) || !isCoordinate(point.lng) || typeof point.at !== 'string') return false;
    }
    for (const feature of value.survey.features) {
        if (!isRecord(feature) || !isCoordinate(feature.lat) || !isCoordinate(feature.lng)) return false;
    }
    if (value.assets !== undefined && !Array.isArray(value.assets)) return false;
    for (const asset of Array.isArray(value.assets) ? value.assets : []) {
        if (!isRecord(asset) || typeof asset.assetId !== 'string' || typeof asset.assetType !== 'string') return false;
        if (!isCoordinate(asset.lat) || !isCoordinate(asset.lng) || !Array.isArray(asset.photos)) return false;
    }
    return value.step === 1 || value.step === 2 || value.step === 3 || value.step === 4;
}

export function loadDraft(): MobileSurveyDraft | null {
    if (typeof window === 'undefined') return null;
    try {
        const active = window.localStorage.getItem(ACTIVE_DRAFT_KEY);
        if (!active) return null;
        const parsed: unknown = JSON.parse(active);
        if (!isRecord(parsed) || typeof parsed.id !== 'string') return null;
        const raw = window.localStorage.getItem(DRAFT_PREFIX + parsed.id);
        if (!raw) return null;
        const draft: unknown = JSON.parse(raw);
        if (!isValidMobileDraft(draft)) return null;
        return { ...draft, assets: Array.isArray(draft.assets) ? draft.assets : [] };
    } catch {
        return null;
    }
}

export function writeDraft(draft: MobileSurveyDraft): boolean {
    if (typeof window === 'undefined') return false;
    try {
        const json = JSON.stringify({ ...draft, updatedAt: new Date().toISOString() });
        window.localStorage.setItem(DRAFT_PREFIX + draft.id, json);
        window.localStorage.setItem(ACTIVE_DRAFT_KEY, JSON.stringify({ id: draft.id }));
        return true;
    } catch {
        return false;
    }
}

export function clearDraft(): void {
    if (typeof window === 'undefined') return;
    try {
        const active = window.localStorage.getItem(ACTIVE_DRAFT_KEY);
        if (active) {
            const parsed: unknown = JSON.parse(active);
            if (isRecord(parsed) && typeof parsed.id === 'string') {
                window.localStorage.removeItem(DRAFT_PREFIX + parsed.id);
            }
        }
        window.localStorage.removeItem(ACTIVE_DRAFT_KEY);
    } catch {
        // Nothing to clear if the stored pointer is unreadable.
    }
}

export function buildRoadPayload(draft: MobileSurveyDraft) {
    return normalizeRuralRoad({
        ...draft.road,
        villages: draft.road.villages,
        mobileDraftId: draft.id,
    });
}

export function buildSurveyPayload(draft: MobileSurveyDraft, status: 'in-progress' | 'completed') {
    return normalizeRoadSurvey({
        ...draft.survey,
        status,
        ...(status === 'completed' ? { completedAt: new Date().toISOString() } : {}),
    });
}

export function buildTrackRoadPayload(draft: MobileSurveyDraft) {
    return normalizeTrackRoad({
        surfaceType: draft.road.surfaceType || '',
        laneType: draft.road.laneType || '',
        roadCategory: draft.road.roadCategory || '',
        assets: draft.assets,
    });
}
