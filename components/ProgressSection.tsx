'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Camera, ChevronDown, Loader2, Plus, X } from 'lucide-react';
import { formatDateForInput, formatShortDate, parseDateStr } from '@/lib/dateUtils';
import { PROGRESS_WRITE_ROLES, ROLE_LABELS } from '@/lib/roles';

interface ProgressPhoto {
    url: string;
    fileName: string;
    lat?: number;
    lng?: number;
    takenAt?: string;
}

interface ProgressEntry {
    _id: string;
    workName: string;
    date: string;
    physicalPercent: number;
    remarks?: string;
    authorName: string;
    authorRole?: string;
    photos: ProgressPhoto[];
}

interface StagedPhoto {
    file: File;
    preview: string;
}

interface ProgressSectionProps {
    packageId: string;
    works: string[];
    stipulatedCompletionDate?: string | Date | null;
    actualCompletionDate?: string | Date | null;
}

export interface ProgressStatusFormProps {
    packageId: string;
    works: string[];
    onSaved: () => void;
    onCancel?: () => void;
    inModal?: boolean;
}

type WorkStatus = 'Work in progress' | 'Completed';

const statusOf = (percent: number): WorkStatus =>
    Number(percent) >= 100 ? 'Completed' : 'Work in progress';

const viewUrl = (url?: string) =>
    url && url.startsWith('http') ? `/api/blob?url=${encodeURIComponent(url)}` : url || '#';

function WorkDropdown({
    value,
    options,
    onChange,
    labelForAll,
    field = false,
    className = '',
}: {
    value: string;
    options: string[];
    onChange: (value: string) => void;
    labelForAll?: string;
    field?: boolean;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const items = labelForAll
        ? [{ value: '__all', label: labelForAll }, ...options.map((w) => ({ value: w, label: w }))]
        : options.map((w) => ({ value: w, label: w }));
    const current = items.find((i) => i.value === value) || items[0];

    if (options.length === 1 && !labelForAll) {
        return (
            <div
                title={options[0]}
                className={`flex w-full min-w-0 items-center truncate bg-slate-50 text-slate-700 ${
                    field
                        ? 'rounded-lg border border-slate-300 px-2 py-2 text-sm'
                        : 'rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold'
                }`}
            >
                <span className="truncate">{options[0]}</span>
            </div>
        );
    }

    return (
        <div ref={ref} className={`relative min-w-0 ${className}`}>
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={open}
                title={current?.label}
                className={`flex w-full min-w-0 items-center justify-between gap-2 bg-white text-left ${
                    field
                        ? 'rounded-lg border border-slate-300 px-2 py-2 text-sm'
                        : 'rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold'
                } text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer`}
            >
                <span className="truncate">{current?.label || 'Select'}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
            {open && (
                <div
                    role="listbox"
                    className="absolute left-0 top-full z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
                >
                    {items.map((item) => (
                        <button
                            key={item.value}
                            type="button"
                            role="option"
                            aria-selected={item.value === value}
                            onClick={() => {
                                onChange(item.value);
                                setOpen(false);
                            }}
                            title={item.label}
                            className={`block w-full truncate px-3 py-2 text-left text-xs cursor-pointer ${
                                item.value === value
                                    ? 'bg-emerald-50 font-bold text-emerald-800'
                                    : 'text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

export function ProgressStatusForm({ packageId, works, onSaved, onCancel, inModal = false }: ProgressStatusFormProps) {
    const { data: session } = useSession();
    const sessionUser = session?.user as { role?: string; name?: string } | undefined;
    const role = sessionUser?.role;
    const userName = sessionUser?.name;

    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [formError, setFormError] = useState('');
    const [fWork, setFWork] = useState(works[0] || '');
    const [fDate, setFDate] = useState(() => formatDateForInput(new Date()) || '');
    const [fStatus, setFStatus] = useState<WorkStatus>('Work in progress');
    const [fRemarks, setFRemarks] = useState('');
    const [fAuthor, setFAuthor] = useState('');
    const [staged, setStaged] = useState<StagedPhoto[]>([]);
    const fileRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!fAuthor && userName) setFAuthor(userName);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (works.length > 0 && !works.includes(fWork)) setFWork(works[0]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [works]);

    const handleFiles = (files: FileList | null) => {
        if (!files) return;
        const imgs = Array.from(files).filter((f) => f.type.startsWith('image/'));
        if (imgs.length === 0) return;
        setStaged((prev) => [...prev, ...imgs.map((file) => ({ file, preview: URL.createObjectURL(file) }))].slice(0, 20));
    };

    const uploadStaged = async (): Promise<ProgressPhoto[]> => {
        const out: ProgressPhoto[] = [];
        for (const s of staged) {
            const fd = new FormData();
            fd.append('file', s.file);
            fd.append('folder', 'progress');
            const res = await fetch('/api/upload', { method: 'POST', body: fd });
            const body = await res.json().catch(() => null);
            if (!res.ok || !body?.success) throw new Error(body?.error || 'Photo upload failed');
            out.push({
                url: body.fileUrl,
                fileName: body.fileName || s.file.name,
                takenAt: new Date().toISOString(),
            });
        }
        return out;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');
        const parsed = parseDateStr(fDate);
        if (!fWork) return setFormError('Select a work');
        if (!parsed) return setFormError('Enter a valid date (DD/MM/YYYY)');
        if (!fAuthor.trim()) return setFormError('Officer name is required');
        setSaving(true);
        try {
            setUploading(staged.length > 0);
            const photos = await uploadStaged();
            setUploading(false);
            const res = await fetch('/api/progress', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    packageId,
                    workName: fWork,
                    date: parsed.toISOString(),
                    physicalPercent: fStatus === 'Completed' ? 100 : 0,
                    remarks: fRemarks,
                    authorName: fAuthor.trim(),
                    authorRole: role || '',
                    photos,
                }),
            });
            const body = await res.json().catch(() => null);
            if (!res.ok || !body?.success) throw new Error(body?.error || 'Failed to save status update');
            setStaged([]);
            setFRemarks('');
            setFStatus('Work in progress');
            onSaved();
        } catch (err: unknown) {
            setFormError(err instanceof Error && err.message ? err.message : 'Failed to save status update');
        } finally {
            setSaving(false);
            setUploading(false);
        }
    };

    return (
        <form
            onSubmit={handleSubmit}
            className={`space-y-3 ${inModal ? '' : 'rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4'}`}
        >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 min-w-0">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Approved Work *</label>
                    <WorkDropdown value={fWork} options={works} onChange={setFWork} field className="w-full" />
                </div>
                <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Status *</label>
                    <select
                        value={fStatus}
                        onChange={(e) => setFStatus(e.target.value as WorkStatus)}
                        className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm bg-white"
                    >
                        <option value="Work in progress">Work in progress</option>
                        <option value="Completed">Completed</option>
                    </select>
                </div>
                <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Update date *</label>
                    <input
                        type="text"
                        value={fDate}
                        onChange={(e) => setFDate(e.target.value)}
                        onBlur={() => {
                            if (fDate) {
                                const f = formatDateForInput(fDate.trim());
                                if (f) setFDate(f);
                            }
                        }}
                        placeholder="DD/MM/YYYY"
                        className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm font-mono"
                    />
                </div>
                <div className="sm:col-span-2 min-w-0">
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Officer name *</label>
                    <input
                        type="text"
                        value={fAuthor}
                        onChange={(e) => setFAuthor(e.target.value)}
                        placeholder="Officer name"
                        className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm"
                    />
                </div>
            </div>
            <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Remarks (optional)</label>
                <textarea
                    value={fRemarks}
                    onChange={(e) => setFRemarks(e.target.value)}
                    rows={2}
                    placeholder="Site condition, instructions, issues…"
                    className="w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
            </div>
            <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Photos (optional)</label>
                <div className="flex flex-wrap gap-2">
                    {staged.map((s, i) => (
                        <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-slate-300">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={s.preview} alt="" className="w-full h-full object-cover" />
                            <button
                                type="button"
                                onClick={() => setStaged((prev) => prev.filter((_, j) => j !== i))}
                                className="absolute top-0.5 right-0.5 bg-slate-900/70 text-white rounded-full p-0.5 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    ))}
                    <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:border-emerald-400 hover:text-emerald-600 cursor-pointer"
                    >
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-bold mt-0.5">Add</span>
                    </button>
                </div>
                <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                        handleFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
            </div>
            {formError && <p className="text-xs font-bold text-rose-600">{formError}</p>}
            <div className="flex justify-end gap-2">
                {onCancel && (
                    <button
                        type="button"
                        onClick={onCancel}
                        className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                        Cancel
                    </button>
                )}
                <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-sm font-bold cursor-pointer"
                >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    {uploading ? 'Uploading photos…' : saving ? 'Saving…' : 'Save status update'}
                </button>
            </div>
        </form>
    );
}

export default function ProgressSection({ packageId, works }: ProgressSectionProps) {
    const { data: session } = useSession();
    const sessionUser = session?.user as { role?: string } | undefined;
    const canWrite = !!sessionUser?.role && PROGRESS_WRITE_ROLES.includes(sessionUser.role);

    const [entries, setEntries] = useState<ProgressEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [showForm, setShowForm] = useState(false);
    const [selectedWork, setSelectedWork] = useState<string>(() => (works.length === 1 ? works[0] : '__all'));
    const [lightbox, setLightbox] = useState<string | null>(null);

    const fetchEntries = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/progress?packageId=${packageId}&limit=1000`, {
                headers: { Accept: 'application/json' },
            });
            const body = await res.json().catch(() => null);
            if (res.ok && body?.success) setEntries(body.data || []);
        } catch {
            // keep previous entries
        } finally {
            setLoading(false);
        }
    }, [packageId]);

    useEffect(() => {
        fetchEntries();
    }, [fetchEntries]);

    useEffect(() => {
        if (works.length === 1) setSelectedWork(works[0]);
        else if (selectedWork !== '__all' && !works.includes(selectedWork)) setSelectedWork('__all');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [works]);

    const visibleEntries = useMemo(
        () => (selectedWork === '__all' ? entries : entries.filter((e) => e.workName === selectedWork)),
        [entries, selectedWork]
    );

    return (
        <div className="space-y-3">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
                <WorkDropdown
                    value={selectedWork}
                    options={works}
                    onChange={setSelectedWork}
                    labelForAll={`All works (${entries.length})`}
                    className="w-full sm:w-[220px]"
                />
                {canWrite && (
                    <button
                        type="button"
                        onClick={() => setShowForm((v) => !v)}
                        className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5" /> {showForm ? 'Close form' : 'Update status'}
                    </button>
                )}
            </div>

            {/* Status update form */}
            {canWrite && showForm && (
                <ProgressStatusForm
                    packageId={packageId}
                    works={works}
                    onSaved={() => {
                        setShowForm(false);
                        fetchEntries();
                    }}
                />
            )}

            {/* Full history of status updates */}
            {loading ? (
                <p className="text-sm text-slate-400 italic text-center py-6">Loading progress…</p>
            ) : visibleEntries.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                    No status updates yet{canWrite ? ' — add the first status update above.' : '.'}
                </p>
            ) : (
                <div className="space-y-3">
                    {visibleEntries.map((e) => {
                        const status = statusOf(e.physicalPercent);
                        return (
                            <article
                                key={e._id}
                                className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs space-y-2"
                            >
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-bold text-slate-800">{formatShortDate(e.date)}</span>
                                    <span
                                        className={`px-2.5 py-1 rounded-full font-bold ${
                                            status === 'Completed'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : 'bg-amber-100 text-amber-800'
                                        }`}
                                    >
                                        {status}
                                    </span>
                                    <span className="ml-auto text-slate-500">
                                        {e.authorName}
                                        {e.authorRole ? ` (${ROLE_LABELS[e.authorRole] || e.authorRole})` : ''}
                                    </span>
                                </div>
                                <p className="font-bold text-slate-900 break-words">{e.workName}</p>
                                {e.remarks && (
                                    <p className="text-sm text-slate-600 whitespace-pre-wrap break-words">{e.remarks}</p>
                                )}
                                {e.photos.length > 0 && (
                                    <div className="flex flex-wrap gap-2 pt-1">
                                        {e.photos.map((p, i) => (
                                            <button
                                                key={i}
                                                type="button"
                                                onClick={() => setLightbox(viewUrl(p.url))}
                                                className="block w-16 h-16 rounded-lg overflow-hidden border border-slate-200 cursor-pointer"
                                                title={p.fileName || 'Site photo'}
                                            >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                    src={viewUrl(p.url)}
                                                    alt={p.fileName || 'Site photo'}
                                                    className="w-full h-full object-cover"
                                                    loading="lazy"
                                                />
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}

            {/* Lightbox */}
            {lightbox && (
                <div
                    className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/80 p-4"
                    onClick={() => setLightbox(null)}
                >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={lightbox} alt="" className="max-h-full max-w-full rounded-xl shadow-2xl" />
                </div>
            )}
        </div>
    );
}
