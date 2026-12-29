import { unstable_cache } from 'next/cache';
import dbConnect from '@/lib/db';
import type { F1SelectOption } from '@/lib/f1Data';
import F1 from '@/models/F1';

async function loadF1SelectOptions(): Promise<F1SelectOption[]> {
    await dbConnect();
    const records = await F1.find({})
        .select('roadName roadNumber taluka planNo')
        .sort({ sourceRow: 1 })
        .lean();

    return records.map((record) => ({
        _id: record._id.toString(),
        label: `${String(record.roadName || 'Unnamed F1 record')}${record.roadNumber ? ` (${record.roadNumber})` : ''}`,
        taluka: String(record.taluka || ''),
        tenderId: String(record.planNo || ''),
    }));
}

const getF1SelectOptionsCached = unstable_cache(loadF1SelectOptions, ['f1:select-options:v1'], { revalidate: 60 });

export function getF1SelectOptions(): Promise<F1SelectOption[]> {
    return getF1SelectOptionsCached();
}
