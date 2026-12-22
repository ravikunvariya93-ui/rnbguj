import Link from 'next/link';
import { formatShortDate } from '@/lib/dateUtils';
import { loadProgressData } from '../loadProgress';
import { AccessDenied, EntryCard } from '../ProgressCards';

export const dynamic = 'force-dynamic';

export default async function ProgressRoadsPage() {
    const data = await loadProgressData(['progress-roads']);
    if (!data) return <AccessDenied moduleName="Progress Roads" />;
    const { roads } = data;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <Link href="/progress" className="text-xs font-semibold text-emerald-700 hover:underline">
                        ← Progress overview
                    </Link>
                    <h1 className="text-xl font-bold text-slate-800 mt-1">Roads</h1>
                    <p className="text-xs text-slate-500 mt-0.5">Road and Structure works · site progress &amp; inspection diary</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700">
                        {roads.length} entr{roads.length === 1 ? 'y' : 'ies'}
                    </span>
                    {roads.length > 0 && (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
                            Latest {formatShortDate(roads[0].entry.date)}
                        </span>
                    )}
                </div>
            </div>

            {roads.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                    No road or structure progress entries.
                </div>
            ) : (
                <div className="space-y-3">
                    {roads.map((item) => (
                        <EntryCard key={String(item.entry._id)} item={item} />
                    ))}
                </div>
            )}
        </div>
    );
}
