export const F1_COLUMNS = [
    { key: 'division', label: 'DIVISION', type: 'text' },
    { key: 'districtName', label: 'DISTRICT NAME', type: 'text' },
    { key: 'taluka', label: 'TALUKA', type: 'text' },
    { key: 'areaType', label: 'AREA (NORMAL/ TRIBAL)', type: 'text' },
    { key: 'planNo', label: 'NO AS PER 20 YEARS PLAN', type: 'text' },
    { key: 'roadName', label: 'NAME OF ROAD', type: 'text' },
    { key: 'roadCategory', label: 'CATEGORY OF ROAD (NH/ SH/ MDR/ ODR/VR/VRNP)', type: 'text' },
    { key: 'roadNumber', label: 'NO OF ROAD (EXAMPLE: NH-48, SH-5 etc)', type: 'text' },
    { key: 'schemeType', label: 'TYPE OF SCHEME (PMGSY/MMGSY/COASTAL HIGHWAY/PRAGATI PATH/ PRAVASI PATH/INDUSTICAL CORRIDOR etc.)', type: 'text' },
    { key: 'surfaceType', label: 'TYPE OF SURFACE (BT , CC ,WBM, EARTHEN MOTORABLE, EARTHEN NON MOTORABLE)', type: 'text' },
    { key: 'carriageWayType', label: 'TYPE OF CARRIAGE WAY (BSSL, SSL, IL, SDL, SDL+PS, 4L, 6L)', type: 'text' },
    { key: 'chainageFrom', label: 'CHAINAGE FROM (Km.)', type: 'text' },
    { key: 'chainageTo', label: 'CHAINAGE TO (Km.)', type: 'text' },
    { key: 'lengthKm', label: 'LENGTH (Km.)', type: 'number' },
] as const;

export interface F1SelectOption {
    _id: string;
    label: string;
    taluka: string;
    tenderId: string;
    [key: string]: string;
}

export type F1FieldKey = (typeof F1_COLUMNS)[number]['key'];

export const F1_FIELD_KEYS: F1FieldKey[] = F1_COLUMNS.map((column) => column.key);

export const F1_FILTER_FIELDS = [
    { key: 'districtName', label: 'District' },
    { key: 'taluka', label: 'Taluka' },
    { key: 'areaType', label: 'Area' },
    { key: 'roadCategory', label: 'Road Category' },
    { key: 'schemeType', label: 'Scheme' },
    { key: 'surfaceType', label: 'Surface' },
    { key: 'carriageWayType', label: 'Carriage Way' },
] as const;

export function escapeF1Regex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeF1Input(input: unknown): Record<string, string | number> | null {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const source = input as Record<string, unknown>;
    const result: Record<string, string | number> = {};

    for (const column of F1_COLUMNS) {
        const raw = source[column.key];
        if (raw === undefined || raw === null) continue;
        const text = String(raw).trim();
        if (!text) continue;
        if (column.type === 'number') {
            const parsed = Number(text);
            if (Number.isFinite(parsed)) result[column.key] = parsed;
        } else {
            result[column.key] = text.slice(0, 300);
        }
    }

    return Object.keys(result).length > 0 ? result : null;
}

export function buildF1SearchText(values: Record<string, unknown>): string {
    const fields = F1_COLUMNS.map((column) => String(values[column.key] ?? '').trim());
    const villages = Array.isArray(values.savedVillages)
        ? values.savedVillages.map((village) => String(village ?? '').trim())
        : [];
    return [...fields, ...villages]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
}

export function displayF1Value(value: unknown): string {
    if (value === undefined || value === null || value === '') return '';
    return String(value);
}
