import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import { canAccessModuleServer } from '@/lib/accessServer';
import { formatShortDate } from '@/lib/dateUtils';
import Package from '@/models/Package';
import ApprovedWork from '@/models/ApprovedWork';
import ProgressEntry from '@/models/ProgressEntry';
import Tender from '@/models/Tender';
import LOA from '@/models/LOA';
import WorkOrder from '@/models/WorkOrder';
import ProgressUpdateButton from '@/components/ProgressUpdateButton';
import { AccessDenied } from '../ProgressCards';

export const dynamic = 'force-dynamic';

interface Props {
    searchParams: Promise<{ q?: string; buildingType?: string; status?: string }>;
}

interface PkgRow {
    _id: unknown;
    packageId?: number;
    packageName: string;
    subDivision?: string;
}

interface EntryRow {
    packageId: unknown;
    date: string | Date;
    physicalPercent: number;
    remarks?: string;
    authorName?: string;
    authorRole?: string;
    photos?: { url: string; fileName?: string }[];
}

interface PackageProgressItem {
    id: string;
    packageNo?: number;
    packageName: string;
    subDivision?: string;
    status: 'Work in progress' | 'Completed';
    latest?: EntryRow;
}

export default async function ProgressBuildingsPage({ searchParams }: Props) {
    const { q = '', buildingType = 'Nandghar', status = 'Pending' } = await searchParams;
    const session = await auth();
    const uid = (session?.user as { id?: string } | undefined)?.id;
    if (!uid) redirect('/login');
    const allowed = await canAccessModuleServer(session, 'progress-buildings');
    if (!allowed) return <AccessDenied moduleName="Progress Buildings" />;

    await dbConnect();
    const [rawPackages, approvedTypes, packageTypes] = await Promise.all([
        Package.find(buildingType ? { buildingType } : { buildingType: { $exists: true, $ne: '' } })
            .select('packageId packageName subDivision buildingType')
            .sort({ packageId: -1 })
            .lean(),
        ApprovedWork.distinct('buildingType'),
        Package.distinct('buildingType'),
    ]);
    const buildingTypes = Array.from(
        new Set([...approvedTypes, ...packageTypes].map(String).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    const pkgs = JSON.parse(JSON.stringify(rawPackages)) as PkgRow[];
    const rawEntries = await ProgressEntry.find({
        packageId: { $in: pkgs.map((p) => p._id) },
    } as unknown as Parameters<typeof ProgressEntry.find>[0])
        .sort({ date: -1, createdAt: -1 })
        .lean();
    const entries = JSON.parse(JSON.stringify(rawEntries)) as EntryRow[];

    // Only packages whose Work Order has been issued (active tender → LOA → WorkOrder,
    // excluding notRequired work orders).
    const rawTenders = await Tender.find({
        packageId: { $in: pkgs.map((p) => p._id) },
        cancelled: { $ne: true },
    } as unknown as Parameters<typeof Tender.find>[0]).select('_id packageId').lean();
    const rawLoas = await LOA.find({ tenderId: { $in: rawTenders.map((t) => t._id) } })
        .select('_id tenderId').lean();
    const rawWorkOrders = await WorkOrder.find({
        loaId: { $in: rawLoas.map((l) => l._id) },
        notRequired: { $ne: true },
    }).select('loaId').lean();
    const loaByTender = new Map(rawLoas.map((l) => [String(l.tenderId), String(l._id)]));
    const issuedWorkOrderLoaIds = new Set(rawWorkOrders.map((w) => String(w.loaId)));
    const workOrderPackageIds = new Set(
        rawTenders
            .filter((t) => issuedWorkOrderLoaIds.has(loaByTender.get(String(t._id)) || ''))
            .map((t) => String(t.packageId))
    );

    const allItems: PackageProgressItem[] = pkgs
        .filter((p) => workOrderPackageIds.has(String(p._id)))
        .map((p) => {
        const pe = entries.filter((e) => String(e.packageId) === String(p._id));
        const completed = pe.some((e) => Number(e.physicalPercent) >= 100);
        return {
            id: String(p._id),
            packageNo: p.packageId,
            packageName: p.packageName,
            subDivision: p.subDivision,
            status: completed ? 'Completed' : 'Work in progress',
            latest: pe[0],
        };
    });

    const needle = q.trim().toLowerCase();
    const items = allItems.filter((item) => {
        if (status.toLowerCase() === 'pending' && item.status === 'Completed') return false;
        if (status.toLowerCase() === 'completed' && item.status !== 'Completed') return false;
        if (needle) {
            const haystack = [item.packageName, item.subDivision, item.latest?.remarks, item.latest?.authorName]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            if (!haystack.includes(needle)) return false;
        }
        return true;
    });
    const hasFilters = !!(q.trim() || buildingType || status);
    const latestDate = items.reduce<string | Date | undefined>(
        (acc, item) => (!acc || (item.latest?.date && new Date(item.latest.date) > new Date(acc)) ? item.latest?.date : acc),
        undefined
    );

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
                        {items.length} pack{items.length === 1 ? 'age' : 'ages'}
                    </span>
                    {latestDate && (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700">
                            Latest {formatShortDate(latestDate)}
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
                        href="/progress/buildings?buildingType=&status="
                        className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                    >
                        Clear
                    </Link>
                )}
            </form>

            {items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                    {hasFilters ? 'No building packages match these filters.' : 'No building packages.'}
                </div>
            ) : (
                <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                                    <th className="px-3 py-2.5 whitespace-nowrap">Pkg No.</th>
                                    <th className="px-3 py-2.5">Package Name</th>
                                    <th className="px-3 py-2.5 whitespace-nowrap">Sub-Division</th>
                                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                                    <th className="px-3 py-2.5 whitespace-nowrap">Latest Update</th>
                                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {items.map((item) => (
                                    <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-emerald-50/40">
                                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                                            {item.packageNo != null ? `#${item.packageNo}` : '-'}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-900 min-w-[260px]">
                                            <Link href={`/packages/${item.id}`} className="hover:text-emerald-700 hover:underline break-words">
                                                {item.packageName}
                                            </Link>
                                            {item.latest?.remarks && (
                                                <span className="block font-normal text-slate-500 mt-0.5 break-words">{item.latest.remarks}</span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{item.subDivision || '-'}</td>
                                        <td className="px-3 py-2 whitespace-nowrap">
                                            <span
                                                className={`px-2.5 py-1 rounded-full font-bold ${
                                                    item.status === 'Completed'
                                                        ? 'bg-emerald-100 text-emerald-800'
                                                        : 'bg-amber-100 text-amber-800'
                                                }`}
                                            >
                                                {item.status}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2 whitespace-nowrap">
                                            {item.latest?.date ? (
                                                <span className="text-slate-700">{formatShortDate(item.latest.date)}</span>
                                            ) : (
                                                <span className="text-slate-400">—</span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                            <ProgressUpdateButton packageId={item.id} packageName={item.packageName} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
