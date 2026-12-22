import { formatShortDate } from '@/lib/dateUtils';
import { loadProgressData } from './loadProgress';
import { AccessDenied, ProgressColumn } from './ProgressCards';

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
    const data = await loadProgressData(['progress-roads', 'progress-buildings']);
    if (!data) return <AccessDenied moduleName="Progress" />;
    const { roads, buildings, entries } = data;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-xl font-bold text-slate-800">Progress</h1>
                    <p className="text-xs text-slate-500 mt-0.5">Site progress &amp; inspection diary across packages</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
                        {roads.length} road / structure
                    </span>
                    <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
                        {buildings.length} building
                    </span>
                    {entries.length > 0 && (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700">
                            Latest {formatShortDate(entries[0].date)}
                        </span>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <ProgressColumn
                    title="Roads"
                    subtitle="Road and Structure works"
                    accent="bg-emerald-50 border border-emerald-200"
                    items={roads}
                />
                <ProgressColumn
                    title="Buildings"
                    subtitle="Building works"
                    accent="bg-sky-50 border border-sky-200"
                    items={buildings}
                />
            </div>
        </div>
    );
}
