import { Types } from 'mongoose';
import RuralRoad from '@/models/RuralRoad';
import { ROAD_CATEGORIES } from '@/lib/roadRegistry';

interface F1Like {
    _id: Types.ObjectId | string;
    roadName?: string;
    taluka?: string;
    roadCategory?: string;
    lengthKm?: number;
    savedVillages?: string[];
}

export async function ensureRegistryRoadForF1(record: F1Like): Promise<void> {
    try {
        const villages = (record.savedVillages || []).filter((village) => typeof village === 'string' && village.trim().length > 0);
        if (villages.length < 2) return;

        const existing = await RuralRoad.findOne({ f1: record._id }).select('_id').lean();
        if (existing) return;

        const category = typeof record.roadCategory === 'string' && (ROAD_CATEGORIES as readonly string[]).includes(record.roadCategory)
            ? record.roadCategory
            : '';

        const firstVillage = villages[0];
        const lastVillage = villages[villages.length - 1];

        await RuralRoad.create({
            name: record.roadName || `${firstVillage} ${lastVillage} Road`,
            fromVillage: firstVillage,
            toVillage: lastVillage,
            routeVillages: villages,
            viaVillages: villages.slice(1, -1),
            startVillage: firstVillage,
            endVillage: lastVillage,
            taluka: record.taluka || '',
            roadCategory: category,
            ...(typeof record.lengthKm === 'number' && record.lengthKm > 0 ? { lengthKm: record.lengthKm } : {}),
            f1: record._id,
        });
    } catch (error) {
        console.error('Failed to auto-create registry road for F1 record:', error);
    }
}
