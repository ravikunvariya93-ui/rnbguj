import Link from 'next/link';
import { formatShortDate } from '@/lib/dateUtils';
import { loadProgressData } from '../loadProgress';
import { AccessDenied, EntryCard } from '../ProgressCards';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<{ q?: string; buildingType?: string; status?: string }>;
}

export default async function ProgressBuildingsPage({ searchParams }: Props) {
    const { q = '', buildingType = '', status = '' } = await searchParams;
    const data = await loadProgressData(['progress-buildings'], { q, buildingType, status });
    if (!data) return <AccessDenied moduleName="Progress Buildings" />;
    const { buildings, buildingTypes } = data;
    const hasFilters = !!(q.trim() || buildingType || status);

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <Link href="/progress" className="text-xs font-semibold text-emerald-700 hover:underline">
                        ← Progress overview
                    </Link>
                    <h1 className="text-xl font-bold text-slate-800 mt-1">Buildings</h1>
                    <p className="text-xs text-slate-500 mt-0.5">Building works · site progress &amp; inspection diary</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700">
                        {buildings.length} entr{buildings.length === 1 ? 'y' : 'ies'}
                    </span>
                    {buildings.length > 0 && (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
                            Latest {formatShortDate(buildings[0].entry.date)}
                        </span>
                    )}
                </div>
            </div>

            <form method="get" className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex-1 min-w-[180px]">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Search</label>
                    <input
                        type="text"
                        name="q"
                        defaultValue={q}
                        placeholder="Work, remarks or officer…"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                </div>
                <div className="flex-1 min-w-[160px]">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Building Type</label>
                    <select
                        name="buildingType"
                        defaultValue={buildingType}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                        <option value="">All building types</option>
                        {buildingTypes.map((type) => (
                            <option key={type} value={type}>{type}</option>
                        ))}
                    </select>
                </div>
                <div className="flex-1 min-w-[140px]">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Status</label>
                    <select
                        name="status"
                        defaultValue={status}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                        <option value="">All statuses</option>
                        <option value="Pending">Work in Progress</option>
                        <option value="Completed">Completed</option>
                    </select>
                </div>
                <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-bold text-white cursor-pointer"
                >
                    Apply
                </button>
                {hasFilters && (
                    <Link
                        href="/progress/buildings"
                        className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                    >
                        Clear
                    </Link>
                )}
            </form>

            {buildings.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                    {hasFilters ? 'No building progress entries match these filters.' : 'No building progress entries.'}
                </div>
            ) : (
                <div className="space-y-3">
                    {buildings.map((item) => (
                        <EntryCard key={String(item.entry._id)} item={item} />
                    ))}
                </div>
            )}
        </div>
    );
}
