import Link from 'next/link';
import { formatShortDate } from '@/lib/dateUtils';
import { ROLE_LABELS } from '@/lib/roles';
import type { ClassifiedEntry } from './loadProgress';

const blobViewUrl = (url?: string) =>
    url && url.startsWith('http') ? `/api/blob?url=${encodeURIComponent(url)}` : url || '#';

export function AccessDenied({ moduleName }: { moduleName: string }) {
    return (
        <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
            <p className="text-sm font-semibold text-slate-600">
                Your role does not have access to {moduleName}. Please re-login; if the problem persists, contact your administrator.
            </p>
        </div>
    );
}

export function EntryCard({ item }: { item: ClassifiedEntry }) {
    const { entry: e, pkg, workType } = item;
    const percent = Math.max(0, Math.min(100, Number(e.physicalPercent) || 0));
    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-800">{formatShortDate(e.date)}</span>
                <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    {percent}%
                    <span className="inline-block w-14 h-1.5 rounded-full bg-emerald-200 overflow-hidden">
                        <span className="block h-full bg-emerald-600 rounded-full" style={{ width: `${percent}%` }} />
                    </span>
                </span>
                {workType && (
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">{workType}</span>
                )}
                {(e.chainageFrom || e.chainageTo) && (
                    <span className="font-mono text-slate-500">
                        Ch. {e.chainageFrom || '?'} → {e.chainageTo || '?'}
                    </span>
                )}
                <span className="ml-auto text-slate-500">
                    {e.authorName}
                    {e.authorRole ? ` (${ROLE_LABELS[e.authorRole] || e.authorRole})` : ''}
                </span>
            </div>
            <div className="break-words">
                <Link
                    href={`/packages/${String(e.packageId)}`}
                    className="font-bold text-slate-900 hover:text-emerald-700 hover:underline"
                >
                    {e.workName}
                </Link>
                {pkg && (
                    <span className="block text-xs text-slate-500 mt-0.5">
                        <Link href={`/packages/${String(pkg._id)}`} className="text-emerald-700 hover:underline">
                            {pkg.packageName}{pkg.packageId ? ` (#${pkg.packageId})` : ''}
                        </Link>
                        {pkg.subDivision ? ` · ${pkg.subDivision}` : ''}
                    </span>
                )}
            </div>
            {e.remarks && <p className="text-sm text-slate-600 whitespace-pre-wrap break-words">{e.remarks}</p>}
            {Array.isArray(e.photos) && e.photos.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                    {e.photos.map((photo, idx) => (
                        <a
                            key={idx}
                            href={blobViewUrl(photo.url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={photo.fileName || 'Site photo'}
                            className="block w-16 h-16 rounded-lg overflow-hidden border border-slate-200"
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={blobViewUrl(photo.url)} alt={photo.fileName || 'Site photo'} className="w-full h-full object-cover" />
                        </a>
                    ))}
                </div>
            )}
        </article>
    );
}

export function ProgressColumn({
    title,
    subtitle,
    accent,
    items,
}: {
    title: string;
    subtitle: string;
    accent: string;
    items: ClassifiedEntry[];
}) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:p-4 space-y-3 min-w-0">
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 ${accent}`}>
                <div className="min-w-0">
                    <h2 className="font-bold text-slate-800">{title}</h2>
                    <p className="text-[11px] font-medium text-slate-600">{subtitle}</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/80 text-xs font-bold text-slate-700">
                    {items.length} entr{items.length === 1 ? 'y' : 'ies'}
                </span>
            </div>
            {items.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                    No {title.toLowerCase()} progress entries.
                </p>
            ) : (
                <div className="space-y-3">
                    {items.map((item) => (
                        <EntryCard key={String(item.entry._id)} item={item} />
                    ))}
                </div>
            )}
        </section>
    );
}
