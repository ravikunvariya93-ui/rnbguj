import { Types } from 'mongoose';
import RuralRoad from '@/models/RuralRoad';
import { ROAD_CATEGORIES } from '@/lib/roadRegistry';

interface WorkLike {
    _id: Types.ObjectId | string;
    workName?: string;
    taluka?: string;
    subDivision?: string;
    roadCategory?: string;
    length?: number;
    savedVillages?: string[];
}

/**
 * Auto-create a registry stub road for an Approved Work when the work has at
 * least two saved villages and no road is linked yet. Idempotent: existing
 * links are never duplicated or overwritten. Never throws — a failure here
 * must not block saving the work itself.
 */
export async function ensureRegistryRoadForWork(work: WorkLike): Promise<void> {
    try {
        const villages = (work.savedVillages || []).filter((v) => typeof v === 'string' && v.trim().length > 0);
        if (villages.length < 2) return;

        const existing = await RuralRoad.findOne({ approvedWork: work._id }).select('_id').lean();
        if (existing) return;

        const category = typeof work.roadCategory === 'string' && (ROAD_CATEGORIES as readonly string[]).includes(work.roadCategory)
            ? work.roadCategory
            : '';

        const firstVillage = villages[0];
        const lastVillage = villages[villages.length - 1];

        await RuralRoad.create({
            name: work.workName || `${firstVillage} ${lastVillage} Road`,
            fromVillage: firstVillage,
            toVillage: lastVillage,
            routeVillages: villages,
            viaVillages: villages.slice(1, -1),
            startVillage: firstVillage,
            endVillage: lastVillage,
            taluka: work.taluka || '',
            subDivision: work.subDivision || '',
            roadCategory: category,
            ...(typeof work.length === 'number' && work.length > 0 ? { lengthKm: work.length } : {}),
            approvedWork: work._id,
        });
    } catch (error) {
        console.error('Failed to auto-create registry road for work:', error);
    }
}
