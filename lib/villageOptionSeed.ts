import dbConnect from '@/lib/db';
import VillageOption from '@/models/VillageOption';
import { normalizeVillageKey, VILLAGE_OPTION_SEEDS } from '@/lib/villageOptions';

export async function ensureVillageOptionsSeeded(): Promise<void> {
    await dbConnect();
    await Promise.all(VILLAGE_OPTION_SEEDS.map((name) => {
        const key = normalizeVillageKey(name);
        return VillageOption.updateOne(
            { key },
            { $setOnInsert: { key, name, active: true } },
            { upsert: true }
        ).catch(() => null);
    }));
}
