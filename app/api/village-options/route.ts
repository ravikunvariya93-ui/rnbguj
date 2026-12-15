import { withApi } from '@/lib/api/handler';
import { badRequest, created, forbidden, ok } from '@/lib/api/response';
import { isAdminSession } from '@/lib/accessServer';
import { ensureVillageOptionsSeeded } from '@/lib/villageOptionSeed';
import { BHAVNAGAR_TALUKAS, normalizeVillageKey } from '@/lib/villageOptions';
import VillageOption from '@/models/VillageOption';
import Village from '@/models/Village';

interface MergedOption {
    key: string;
    name: string;
    taluka: string;
    active: boolean;
    source: 'master' | 'geocode';
}

export const GET = withApi(async () => {
    await ensureVillageOptionsSeeded();

    const [master, cached] = await Promise.all([
        VillageOption.find({ active: true }).select('key name taluka active').lean(),
        Village.find({}).select('name context').lean(),
    ]);

    const talukaNames = new Set<string>(BHAVNAGAR_TALUKAS);
    const merged = new Map<string, MergedOption>();

    for (const option of master) {
        const name = String(option.name || '').trim();
        if (!name) continue;
        const taluka = String(option.taluka || '').trim();
        const dedupeKey = `${name.toLowerCase()}|${taluka.toLowerCase()}`;
        if (!merged.has(dedupeKey)) {
            merged.set(dedupeKey, {
                key: option.key,
                name,
                taluka,
                active: option.active !== false,
                source: 'master',
            });
        }
    }

    for (const village of cached) {
        const name = String(village.name || '').trim();
        if (!name) continue;
        let taluka = String(village.context || '').trim();
        // Taluka-center geocode docs were saved with empty context, e.g. { name: 'Mahuva', context: '' }.
        if (!taluka && talukaNames.has(name)) taluka = name;
        const dedupeKey = `${name.toLowerCase()}|${taluka.toLowerCase()}`;
        if (merged.has(dedupeKey)) continue;
        merged.set(dedupeKey, {
            key: normalizeVillageKey(name),
            name,
            taluka,
            active: true,
            source: 'geocode',
        });
    }

    const options = Array.from(merged.values()).sort((a, b) =>
        (a.taluka || 'zz').localeCompare(b.taluka || 'zz') || a.name.localeCompare(b.name)
    );
    return ok(options);
});

export const POST = withApi(async ({ session }, request: Request) => {
    if (!(await isAdminSession(session))) return forbidden('Only an administrator can add villages.');
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) return badRequest('Village name is required.');
    const taluka = typeof body?.taluka === 'string' ? body.taluka.trim().slice(0, 80) : '';
    const key = `${normalizeVillageKey(name)}|${taluka.toLowerCase()}`;
    const option = await VillageOption.findOneAndUpdate(
        { key },
        { $set: { key, name, taluka, active: true } },
        { upsert: true, new: true, runValidators: true }
    );
    return created({ key: option.key, name: option.name, taluka: option.taluka, active: option.active });
});
