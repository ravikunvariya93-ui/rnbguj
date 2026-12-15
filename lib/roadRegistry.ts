import { sanitizeVillageNames } from './villageOptions';

// Client-safe module — do not import mongoose here (client components use
// the constants/normalizers below, and the driver would enter their bundle).
function isValidObjectId(value: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(value);
}
export const ROAD_CATEGORIES = ['VR', 'VR NP', 'ODR', 'MDR', 'SH'] as const;
export const ROAD_SURFACE_TYPES = ['WBM', 'Bituminous', 'Concrete', 'Earthen'] as const;
export const ROAD_SURFACE_CONDITIONS = ['Good', 'Fair', 'Poor'] as const;
export const MAINTENANCE_TYPES = ['Periodic Renewal', 'Patchwork', 'Resurfacing', 'Other'] as const;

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
    approvedWork?: string;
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
        ...(approvedWorkRaw && isValidObjectId(approvedWorkRaw) ? { approvedWork: approvedWorkRaw } : {}),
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
