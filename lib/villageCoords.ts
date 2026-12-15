import Village from '@/models/Village';

// Server-only: resolves cached geocoded coordinates for village names.
// Matches the geocode route's preference: exact taluka/sub-division context,
// then a Bhavnagar-biased same-name hit, then any cached match.

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface VillageCoords {
    lat: number;
    lng: number;
}

export async function resolveVillageCoords(
    names: string[],
    context = ''
): Promise<Map<string, VillageCoords>> {
    const result = new Map<string, VillageCoords>();
    const cleanNames = [...new Set(names.map((n) => (n || '').trim()).filter(Boolean))];
    if (cleanNames.length === 0) return result;

    const docs = await Village.find({
        name: { $in: cleanNames.map((n) => new RegExp(`^${escapeRegex(n)}$`, 'i')) },
    })
        .select('name context lat lng address')
        .lean();

    const wantedContext = context.trim().toLowerCase();

    for (const name of cleanNames) {
        const matches = docs.filter((d) => String(d.name || '').toLowerCase() === name.toLowerCase());
        if (matches.length === 0) continue;

        const preferred =
            (wantedContext && matches.find((d) => String(d.context || '').toLowerCase() === wantedContext)) ||
            matches.find((d) => String(d.address || '').toLowerCase().includes('bhavnagar')) ||
            matches[0];

        if (typeof preferred.lat === 'number' && typeof preferred.lng === 'number') {
            result.set(name, { lat: preferred.lat, lng: preferred.lng });
        }
    }

    return result;
}
