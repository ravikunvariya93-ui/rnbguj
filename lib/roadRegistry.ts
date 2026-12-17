import { sanitizeVillageNames } from './villageOptions';
import { ROAD_SURVEY_CONDITIONS } from './roadSurvey';

// Client-safe module — do not import mongoose here (client components use
// the constants/normalizers below, and the driver would enter their bundle).
function isValidObjectId(value: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(value);
}
export const ROAD_CATEGORIES = ['VR', 'VR NP', 'ODR', 'MDR', 'SH'] as const;
export const ROAD_SURFACE_TYPES = ['WBM', 'Bituminous', 'Concrete', 'Earthen'] as const;
export const ROAD_SURFACE_CONDITIONS = ['Good', 'Fair', 'Poor'] as const;
export const ROAD_SCHEMES = ['PMGSY-I', 'DAJGUA', 'PM-AJAY', 'PM-JANMAN', 'RCPLWEA', 'MMGSY', 'VVP', 'Other'] as const;
export const SUB_DIVISIONS = ['Bhavnagar', 'Mahuva', 'Palitana', 'Talaja', 'Shihor', 'Vallabhipur'] as const;
export const TALUKAS = ['Bhavnagar', 'Shihor', 'Umrala', 'Gariyadhar', 'Palitana', 'Mahuva', 'Talaja', 'Ghogha', 'Jesar', 'Vallabhipur'] as const;
export const MAINTENANCE_TYPES = ['Periodic Renewal', 'Patchwork', 'Resurfacing', 'Other'] as const;
export const TRACK_ROAD_LANE_TYPES = ['Single Lane (3.75 Meter)', 'Double Lane (7.50 Meter)', 'Multi Lane'] as const;
export const TRACK_ROAD_ASSET_TYPES = ['Hume pipe', 'Slab Culvert', 'Vented Causeway', 'Flushed Causeway', 'Box Culvert', 'Culvert', 'Bridge', 'Slab', 'Drain', 'Other'] as const;
const TRACK_ROAD_MAX_ASSETS = 100;
export const TRACK_ROAD_MAX_PHOTOS = 6;

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown, max: number): string {
    return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function readNumber(value: unknown): number | null {
    if (typeof value !== 'number' && typeof value !== 'string') return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
}

function readEnum(value: unknown, allowed: readonly string[], max = 40): string {
    const text = readString(value, max);
    return (allowed as readonly string[]).includes(text) ? text : '';
}

export interface NormalizedRuralRoad {
    name: string;
    fromVillage: string;
    toVillage: string;
    routeVillages: string[];
    viaVillages: string[];
    district: string;
    taluka: string;
    subDivision: string;
    roadCategory: string;
    lengthKm?: number;
    widthM?: number;
    surfaceType: string;
    surfaceCondition?: string;
    constructedYear?: number;
    contractorName: string;
    scheme?: string;
    lastTreatmentYear?: number;
    surveyorName?: string;
    surveyorDesignation?: string;
    remarks?: string;
    approvedWork?: string;
    f1?: string;
    mobileDraftId?: string;
}

export function normalizeRuralRoad(input: unknown): NormalizedRuralRoad | null {
    if (!isRecord(input)) return null;
    const name = readString(input.name, 200);
    let fromVillage = readString(input.fromVillage, 80);
    let toVillage = readString(input.toVillage, 80);

    // Ordered route villages (Start → Via… → End) from the multi-row selector.
    const orderedVillages = sanitizeVillageNames((input as Record<string, unknown>).villages);
    let routeVillages: string[] = [];
    let viaVillages: string[] = [];
    if (orderedVillages.length >= 2) {
        routeVillages = orderedVillages;
        fromVillage = orderedVillages[0];
        toVillage = orderedVillages[orderedVillages.length - 1];
        viaVillages = orderedVillages.slice(1, -1);
    } else if (fromVillage && toVillage) {
        routeVillages = [fromVillage, toVillage];
    }

    if (!name || !fromVillage || !toVillage) return null;

    const lengthKm = readNumber(input.lengthKm);
    const widthM = readNumber(input.widthM);
    const constructedYear = readNumber(input.constructedYear);
    const surfaceCondition = readEnum(input.surfaceCondition, ROAD_SURFACE_CONDITIONS);
    const approvedWorkRaw = typeof input.approvedWork === 'string' ? input.approvedWork.trim() : '';
    const f1Raw = typeof input.f1 === 'string' ? input.f1.trim() : '';
    const mobileDraftIdRaw = typeof input.mobileDraftId === 'string' ? input.mobileDraftId.trim() : '';
    const scheme = readString(input.scheme, 120);
    const lastTreatmentYear = readNumber(input.lastTreatmentYear);
    const surveyorName = readString(input.surveyorName, 120);
    const surveyorDesignation = readString(input.surveyorDesignation, 120);
    const remarks = readString(input.remarks, 1000);

    return {
        name,
        fromVillage,
        toVillage,
        routeVillages,
        viaVillages,
        district: readString(input.district, 80) || 'Bhavnagar',
        taluka: readString(input.taluka, 80),
        subDivision: readString(input.subDivision, 80),
        roadCategory: readEnum(input.roadCategory, ROAD_CATEGORIES),
        ...(lengthKm !== null && lengthKm >= 0 && lengthKm <= 100000 ? { lengthKm } : {}),
        ...(widthM !== null && widthM >= 0 && widthM <= 1000 ? { widthM } : {}),
        surfaceType: readEnum(input.surfaceType, ROAD_SURFACE_TYPES),
        ...(surfaceCondition ? { surfaceCondition } : {}),
        ...(constructedYear !== null && constructedYear >= 1900 && constructedYear <= 2100 ? { constructedYear: Math.round(constructedYear) } : {}),
        contractorName: readString(input.contractorName, 120),
        ...(scheme ? { scheme } : {}),
        ...(lastTreatmentYear !== null && lastTreatmentYear >= 1900 && lastTreatmentYear <= 2100 ? { lastTreatmentYear: Math.round(lastTreatmentYear) } : {}),
        ...(surveyorName ? { surveyorName } : {}),
        ...(surveyorDesignation ? { surveyorDesignation } : {}),
        ...(remarks ? { remarks } : {}),
        ...(approvedWorkRaw && isValidObjectId(approvedWorkRaw) ? { approvedWork: approvedWorkRaw } : {}),
        ...(f1Raw && isValidObjectId(f1Raw) ? { f1: f1Raw } : {}),
        ...(/^[A-Za-z0-9_-]{1,80}$/.test(mobileDraftIdRaw) ? { mobileDraftId: mobileDraftIdRaw } : {}),
    };
}

export interface NormalizedMaintenanceEntry {
    date: string;
    type: string;
    agency: string;
    amount?: number;
    remarks?: string;
}

export function normalizeMaintenanceEntry(input: unknown): NormalizedMaintenanceEntry | null {
    if (!isRecord(input)) return null;
    const type = readEnum(input.type, MAINTENANCE_TYPES);
    const agency = readString(input.agency, 120);
    if (!type || !agency) return null;
    const dateValue = input.date;
    const date = (typeof dateValue === 'string' || typeof dateValue === 'number') ? new Date(dateValue) : new Date(NaN);
    if (Number.isNaN(date.getTime())) return null;
    const amount = readNumber(input.amount);
    const remarks = readString(input.remarks, 500);
    return {
        date: date.toISOString(),
        type,
        agency,
        ...(amount !== null && amount >= 0 ? { amount } : {}),
        ...(remarks ? { remarks } : {}),
    };
}

export interface NormalizedTrackRoadPhoto {
    url: string;
    fileName?: string;
}

export interface NormalizedTrackRoadAsset {
    assetId: string;
    assetType: string;
    chainageKm?: number;
    lengthM?: number;
    widthM?: number;
    vents?: number;
    condition?: string;
    yearBuilt?: number;
    lat?: number;
    lng?: number;
    photos: NormalizedTrackRoadPhoto[];
}

export interface NormalizedTrackRoad {
    surfaceType: string;
    laneType: string;
    roadCategory: string;
    assets: NormalizedTrackRoadAsset[];
}

export function normalizeTrackRoad(input: unknown): NormalizedTrackRoad | null {
    if (!isRecord(input)) return null;
    const surfaceType = readEnum(input.surfaceType, ROAD_SURFACE_TYPES);
    const laneType = readEnum(input.laneType, TRACK_ROAD_LANE_TYPES);
    const roadCategory = readEnum(input.roadCategory, ROAD_CATEGORIES);
    const rawAssets = Array.isArray(input.assets) ? input.assets : [];
    if (rawAssets.length > TRACK_ROAD_MAX_ASSETS) return null;

    const assets: NormalizedTrackRoadAsset[] = [];
    for (const entry of rawAssets) {
        if (!isRecord(entry)) continue;
        const assetId = readString(entry.assetId, 80) || `asset-${Date.now()}-${assets.length}`;
        const assetType = readEnum(entry.assetType, TRACK_ROAD_ASSET_TYPES) || 'Other';
        const chainageKm = readNumber(entry.chainageKm);
        const lengthM = readNumber(entry.lengthM);
        const widthM = readNumber(entry.widthM);
        const vents = readNumber(entry.vents);
        const yearBuilt = readNumber(entry.yearBuilt);
        const lat = readNumber(entry.lat);
        const lng = readNumber(entry.lng);
        const condition = readEnum(entry.condition, ROAD_SURVEY_CONDITIONS);
        const rawPhotos = Array.isArray(entry.photos) ? entry.photos.slice(0, TRACK_ROAD_MAX_PHOTOS) : [];
        const photos: NormalizedTrackRoadPhoto[] = [];
        for (const photo of rawPhotos) {
            if (!isRecord(photo)) continue;
            const url = readString(photo.url, 500);
            if (!url) continue;
            const fileName = readString(photo.fileName, 200);
            photos.push(fileName ? { url, fileName } : { url });
        }

        assets.push({
            assetId,
            assetType,
            ...(chainageKm !== null && chainageKm >= 0 && chainageKm <= 100000 ? { chainageKm } : {}),
            ...(lengthM !== null && lengthM >= 0 && lengthM <= 100000 ? { lengthM } : {}),
            ...(widthM !== null && widthM >= 0 && widthM <= 1000 ? { widthM } : {}),
            ...(vents !== null && vents >= 0 && vents <= 100 ? { vents: Math.round(vents) } : {}),
            ...(condition ? { condition } : {}),
            ...(yearBuilt !== null && yearBuilt >= 1900 && yearBuilt <= 2100 ? { yearBuilt: Math.round(yearBuilt) } : {}),
            ...(lat !== null && lat >= -90 && lat <= 90 ? { lat } : {}),
            ...(lng !== null && lng >= -180 && lng <= 180 ? { lng } : {}),
            photos,
        });
    }

    return { surfaceType, laneType, roadCategory, assets };
}
