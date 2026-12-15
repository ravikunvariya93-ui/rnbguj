export const VILLAGE_OPTION_SEEDS = ['Chada', 'Ningala'] as const;

// Bhavnagar district talukas (matches the work form Taluka dropdown).
export const BHAVNAGAR_TALUKAS = [
    'Bhavnagar', 'Shihor', 'Umrala', 'Gariyadhar', 'Palitana',
    'Mahuva', 'Talaja', 'Ghogha', 'Jesar', 'Vallabhipur',
] as const;

export function normalizeVillageKey(value: string): string {
    return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sanitizeVillageNames(value: unknown, max = 20): string[] {
    if (!Array.isArray(value)) return [];
    const result: string[] = [];
    const seen = new Set<string>();
    for (const entry of value) {
        if (typeof entry !== 'string') continue;
        const name = entry.trim().slice(0, 80);
        if (!name) continue;
        const key = normalizeVillageKey(name);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(name);
        if (result.length >= max) break;
    }
    return result;
}
