import dbConnect from '@/lib/db';
import type { F1SelectOption } from '@/lib/f1Data';
import F1 from '@/models/F1';

export async function getF1SelectOptions(): Promise<F1SelectOption[]> {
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
