'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    GraduationCap, Plus, Search, Upload, Loader2, X, Check, FileText, Eye,
    Edit2, Trash2, Play, Youtube, AlertCircle, BookOpen, Download, Link2, Camera, Image as ImageIcon,
    Film, Paperclip
} from 'lucide-react';
import { youtubeEmbedUrl, youtubeThumbnailUrl, youtubeVideoId } from '@/lib/youtube';

export interface KnowledgeFile {
    url: string;
    name: string;
    size?: number;
    contentType?: string;
}

export interface KnowledgeItem {
    _id: string;
    title: string;
    description?: string;
    kind: 'document' | 'video';
    category?: string;
    files?: KnowledgeFile[];
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
    videoUrl?: string;
    tags?: string[];
    createdBy: string;
    createdByName?: string;
    createdAt: string;
}

interface Props {
    initialItems: KnowledgeItem[];
    currentUserId: string;
    isAdmin: boolean;
}

const DOC_CATEGORIES = ['Drawing', 'GR', 'Circular', 'Document', 'Other'] as const;

const CATEGORY_STYLES: Record<string, string> = {
    Drawing: 'bg-blue-100 text-blue-800 border-blue-200',
    GR: 'bg-purple-100 text-purple-800 border-purple-200',
    Circular: 'bg-amber-100 text-amber-800 border-amber-200',
    Document: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    Other: 'bg-slate-100 text-slate-700 border-slate-200',
    Video: 'bg-rose-100 text-rose-800 border-rose-200',
};

const blobViewUrl = (url?: string) =>
    url && url.startsWith('http') ? `/api/blob?url=${encodeURIComponent(url)}` : url || '#';

function formatBytes(bytes?: number): string {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value?: string): string {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
}

function fileExtension(name?: string): string {
    const ext = (name || '').split('.').pop() || '';
    return ext.toLowerCase();
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'gif', 'bmp']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogg', 'ogv']);

function isImageFile(name?: string): boolean {
    return IMAGE_EXTENSIONS.has(fileExtension(name));
}

function isVideoFile(name?: string): boolean {
    return VIDEO_EXTENSIONS.has(fileExtension(name));
}

function canPreviewImage(name?: string): boolean {
    const ext = fileExtension(name);
    return isImageFile(name) && ext !== 'heic' && ext !== 'heif';
}

function fileIconStyle(name?: string): { bg: string; text: string; label: string } {
    const ext = fileExtension(name);
    if (ext === 'pdf') return { bg: 'bg-rose-100', text: 'text-rose-700', label: 'PDF' };
    if (ext === 'doc' || ext === 'docx') return { bg: 'bg-blue-100', text: 'text-blue-700', label: ext.toUpperCase() };
    if (ext === 'xls' || ext === 'xlsx' || ext === 'csv') return { bg: 'bg-emerald-100', text: 'text-emerald-700', label: ext.toUpperCase() };
    if (ext === 'ppt' || ext === 'pptx') return { bg: 'bg-orange-100', text: 'text-orange-700', label: ext.toUpperCase() };
    if (ext === 'kml' || ext === 'kmz') return { bg: 'bg-teal-100', text: 'text-teal-700', label: ext.toUpperCase() };
    if (ext === 'zip' || ext === 'rar' || ext === '7z') return { bg: 'bg-amber-100', text: 'text-amber-700', label: ext.toUpperCase() };
    if (VIDEO_EXTENSIONS.has(ext)) return { bg: 'bg-rose-100', text: 'text-rose-700', label: 'VIDEO' };
    if (IMAGE_EXTENSIONS.has(ext)) return { bg: 'bg-violet-100', text: 'text-violet-700', label: ext.toUpperCase() };
    return { bg: 'bg-slate-100', text: 'text-slate-600', label: ext ? ext.toUpperCase() : 'FILE' };
}

/** Multiple attachments for new records; legacy records keep single-file fields. */
function itemFiles(item: KnowledgeItem): KnowledgeFile[] {
    if (item.files && item.files.length > 0) return item.files;
    if (item.fileUrl) {
        return [{ url: item.fileUrl, name: item.fileName || 'Attachment', size: item.fileSize }];
    }
    return [];
}

function itemHasImage(item: KnowledgeItem): boolean {
    return itemFiles(item).some((file) => isImageFile(file.name));
}

function itemHasVideo(item: KnowledgeItem): boolean {
    return Boolean(item.videoUrl) || itemFiles(item).some((file) => isVideoFile(file.name));
}

function itemHasDocument(item: KnowledgeItem): boolean {
    return itemFiles(item).some((file) => !isImageFile(file.name) && !isVideoFile(file.name));
}

const UPLOAD_ACCEPT = [
    'image/*', 'video/*',
    '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.txt', '.rtf',
    '.kml', '.kmz', '.zip', '.rar', '.7z', '.dwg', '.dxf',
].join(',');

interface FormState {
    title: string;
    description: string;
    category: string;
    tags: string;
    files: KnowledgeFile[];
    videoUrl: string;
}

const emptyForm = (): FormState => ({
    title: '',
    description: '',
    category: 'Document',
    tags: '',
    files: [],
    videoUrl: '',
});

export default function KnowledgeClient({ initialItems, currentUserId, isAdmin }: Props) {
    const [items, setItems] = useState<KnowledgeItem[]>(initialItems);
    const [search, setSearch] = useState('');
    const [kindFilter, setKindFilter] = useState<'all' | 'document' | 'photo' | 'video'>('all');
    const [categoryFilter, setCategoryFilter] = useState('ALL');

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editing, setEditing] = useState<KnowledgeItem | null>(null);
    const [form, setForm] = useState<FormState>(emptyForm);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [formError, setFormError] = useState('');
    const [playing, setPlaying] = useState<KnowledgeItem | null>(null);
    const [playingFile, setPlayingFile] = useState<{ item: KnowledgeItem; file: KnowledgeFile } | null>(null);
    const [viewingFile, setViewingFile] = useState<{ item: KnowledgeItem; file: KnowledgeFile } | null>(null);

    useEffect(() => {
        if (!playing && !playingFile && !viewingFile) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setPlaying(null);
                setPlayingFile(null);
                setViewingFile(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [playing, playingFile, viewingFile]);

    const canManage = (item: KnowledgeItem) => isAdmin || item.createdBy === currentUserId;

    const counts = useMemo(() => ({
        all: items.length,
        document: items.filter(itemHasDocument).length,
        photo: items.filter(itemHasImage).length,
        video: items.filter(itemHasVideo).length,
    }), [items]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter((item) => {
            if (kindFilter === 'document' && !itemHasDocument(item)) return false;
            if (kindFilter === 'photo' && !itemHasImage(item)) return false;
            if (kindFilter === 'video' && !itemHasVideo(item)) return false;
            if (categoryFilter !== 'ALL' && (item.kind === 'video' && !itemFiles(item).length ? 'Video' : item.category) !== categoryFilter) return false;
            if (!q) return true;
            const haystack = [
                item.title,
                item.description,
                item.createdByName,
                ...(item.tags || []),
            ].join(' ').toLowerCase();
            return haystack.includes(q);
        });
    }, [items, search, kindFilter, categoryFilter]);

    const openAdd = () => {
        setEditing(null);
        setForm(emptyForm());
        setFormError('');
        setIsModalOpen(true);
    };

    const openEdit = (item: KnowledgeItem) => {
        setEditing(item);
        setForm({
            title: item.title || '',
            description: item.description || '',
            category: item.category || 'Document',
            tags: (item.tags || []).join(', '),
            files: itemFiles(item).map((file) => ({ ...file })),
            videoUrl: item.videoUrl || '',
        });
        setFormError('');
        setIsModalOpen(true);
    };

    const handleFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const selected = Array.from(e.target.files || []);
        e.target.value = '';
        if (selected.length === 0) return;

        setUploading(true);
        setFormError('');
        const failures: string[] = [];

        for (const file of selected) {
            try {
                const formData = new FormData();
                formData.append('file', file);
                formData.append('folder', 'knowledge');

                const res = await fetch('/api/upload', {
                    method: 'POST',
                    body: formData,
                    credentials: 'same-origin',
                    cache: 'no-store',
                });
                if (!res.ok) {
                    const text = await res.text();
                    throw new Error(text || `Upload failed (${res.status})`);
                }
                const data = await res.json();
                if (!data.success) {
                    throw new Error(data.error || 'Failed to upload file');
                }
                const saved: KnowledgeFile = {
                    url: data.fileUrl,
                    name: data.fileName,
                    size: data.fileSize,
                    contentType: file.type || undefined,
                };
                // Commit each success immediately so one bad file never drops
                // the others from the Add form.
                setForm((prev) => ({
                    ...prev,
                    files: [...prev.files, saved],
                    title: prev.title || String(saved.name || '').replace(/\.[^.]+$/, ''),
                }));
            } catch (err: unknown) {
                failures.push(`${file.name}: ${err instanceof Error && err.message ? err.message : 'upload failed'}`);
            }
        }

        if (failures.length > 0) {
            setFormError(failures.join(' | '));
        }
        setUploading(false);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError('');

        if (!form.title.trim()) {
            setFormError('Please enter a title.');
            return;
        }
        const hasFiles = form.files.length > 0;
        const videoUrl = form.videoUrl.trim();
        if (!hasFiles && !videoUrl) {
            setFormError('Please upload at least one file or add a YouTube link.');
            return;
        }
        if (videoUrl && !youtubeVideoId(videoUrl)) {
            setFormError('Please enter a valid YouTube video link.');
            return;
        }

        setSaving(true);
        try {
            const url = editing ? `/api/knowledge/${editing._id}` : '/api/knowledge';
            const res = await fetch(url, {
                method: editing ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: form.title,
                    description: form.description,
                    category: form.category,
                    tags: form.tags,
                    videoUrl,
                    files: form.files,
                }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to save');
            }

            const saved = data.data as KnowledgeItem;
            setItems((prev) => editing
                ? prev.map((i) => (i._id === saved._id ? saved : i))
                : [saved, ...prev]);
            setIsModalOpen(false);
        } catch (err: unknown) {
            setFormError(err instanceof Error && err.message ? err.message : 'Error saving');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (item: KnowledgeItem) => {
        if (!confirm(`Delete "${item.title}" from the Knowledge Center?`)) return;
        setDeletingId(item._id);
        try {
            const res = await fetch(`/api/knowledge/${item._id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to delete');
            }
            setItems((prev) => prev.filter((i) => i._id !== item._id));
        } catch (err: unknown) {
            alert(err instanceof Error && err.message ? err.message : 'Error deleting');
        } finally {
            setDeletingId(null);
        }
    };

    const embedUrl = playing ? youtubeEmbedUrl(playing.videoUrl) : null;
    const previewThumb = form.videoUrl ? youtubeThumbnailUrl(form.videoUrl) : null;

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Header */}
            <div className="bg-white rounded-2xl border border-emerald-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="p-2 bg-emerald-100 text-emerald-800 rounded-xl">
                            <GraduationCap className="w-5 h-5" />
                        </span>
                        <h1 className="text-xl font-bold text-slate-800">Knowledge Center</h1>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                        Drawings, GRs, circulars, photos, useful documents and training videos related to road &amp; building works.
                    </p>
                </div>
                <button
                    onClick={openAdd}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                    <Plus className="w-4 h-4" /> Add Resource
                </button>
            </div>

            {/* Tabs + Filters */}
            <div className="bg-emerald-50/70 border-2 border-emerald-200 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                    {([
                        { key: 'all', label: 'All Resources', count: counts.all, icon: BookOpen },
                        { key: 'document', label: 'Documents', count: counts.document, icon: FileText },
                        { key: 'photo', label: 'Photos', count: counts.photo, icon: ImageIcon },
                        { key: 'video', label: 'Videos', count: counts.video, icon: Youtube },
                    ] as const).map((tab) => (
                        <button
                            key={tab.key}
                            onClick={() => setKindFilter(tab.key)}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-all cursor-pointer ${
                                kindFilter === tab.key
                                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                    : 'bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-100/60'
                            }`}
                        >
                            <tab.icon className="w-3.5 h-3.5" />
                            {tab.label}
                            <span className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                                kindFilter === tab.key ? 'bg-emerald-800 text-white' : 'bg-emerald-100 text-emerald-800'
                            }`}>
                                {tab.count}
                            </span>
                        </button>
                    ))}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
                    <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 text-emerald-700 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            placeholder="Search title, tags, uploader..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full pl-9.5 pr-4 py-2 text-xs bg-white border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent font-medium"
                        />
                    </div>
                    <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="px-3 py-2 text-xs bg-white border border-emerald-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                        <option value="ALL">All Categories</option>
                        {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                        <option value="Video">Video</option>
                    </select>
                </div>
            </div>

            {/* Resource Grid */}
            {filtered.length === 0 ? (
                <div className="bg-white border-2 border-dashed border-emerald-200 rounded-2xl py-16 text-center">
                    <AlertCircle className="w-9 h-9 text-emerald-500 mx-auto mb-3" />
                    <p className="text-slate-600 font-semibold text-sm">
                        {items.length === 0 ? 'No resources added yet.' : 'No resources match your filters.'}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                        {items.length === 0 ? 'Click "Add Resource" to upload a drawing, GR, document, photo or YouTube link.' : 'Try a different search or category.'}
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                    {filtered.map((item) => {
                        const files = itemFiles(item);
                        const primary = files[0];
                        const youtubeVideo = Boolean(item.videoUrl);
                        const youtubeOnly = youtubeVideo && files.length === 0;
                        const isPhoto = Boolean(primary && isImageFile(primary.name));
                        const showPhotoThumb = Boolean(primary && canPreviewImage(primary.name));
                        const primaryIsVideo = Boolean(primary && isVideoFile(primary.name));
                        const thumb = youtubeVideo ? youtubeThumbnailUrl(item.videoUrl) : null;
                        const icon = fileIconStyle(primary?.name);
                        const badgeLabel = youtubeOnly ? 'Video' : (item.category || 'Document');

                        return (
                            <div key={item._id} className="group bg-white border-2 border-emerald-200 rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col">
                                {youtubeOnly ? (
                                    <button
                                        onClick={() => setPlaying(item)}
                                        className="relative h-40 w-full bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer"
                                        title="Play video"
                                    >
                                        {thumb ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={thumb} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80 group-hover:opacity-60 transition-opacity" />
                                        ) : (
                                            <Youtube className="w-10 h-10 text-rose-500" />
                                        )}
                                        <span className="relative z-10 inline-flex items-center justify-center w-12 h-12 rounded-full bg-white/95 shadow-lg">
                                            <Play className="w-5 h-5 text-rose-600 ml-0.5" fill="currentColor" />
                                        </span>
                                    </button>
                                ) : primaryIsVideo && primary ? (
                                    <button
                                        type="button"
                                        onClick={() => setPlayingFile({ item, file: primary })}
                                        className="relative h-40 w-full bg-slate-900 flex items-center justify-center overflow-hidden cursor-pointer"
                                        title="Play video"
                                    >
                                        <Film className="w-10 h-10 text-rose-400 opacity-50" />
                                        <span className="absolute z-10 inline-flex items-center justify-center w-12 h-12 rounded-full bg-white/95 shadow-lg">
                                            <Play className="w-5 h-5 text-rose-600 ml-0.5" fill="currentColor" />
                                        </span>
                                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-bold text-emerald-800 shadow-xs">
                                            <Play className="w-3 h-3" /> Video
                                        </span>
                                    </button>
                                ) : isPhoto && primary ? (
                                    <button
                                        type="button"
                                        onClick={() => setViewingFile({ item, file: primary })}
                                        className="relative block h-40 w-full overflow-hidden border-b border-emerald-100 bg-violet-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
                                        title="View photo"
                                    >
                                        {showPhotoThumb ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={blobViewUrl(primary.url)}
                                                alt={item.title}
                                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                            />
                                        ) : (
                                            <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-violet-700">
                                                <ImageIcon className="w-9 h-9" />
                                                <span className="text-[10px] font-extrabold">{icon.label} photo</span>
                                            </span>
                                        )}
                                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-bold text-emerald-800 shadow-xs">
                                            <Eye className="w-3 h-3" /> View photo
                                        </span>
                                    </button>
                                ) : (
                                    <div className="h-24 bg-gradient-to-br from-emerald-50 to-emerald-100 flex items-center justify-between px-5 border-b border-emerald-100">
                                        <div className={`inline-flex items-center justify-center w-12 h-12 rounded-xl ${icon.bg} ${icon.text} font-extrabold text-[10px]`}>
                                            {icon.label}
                                        </div>
                                        <FileText className={`w-8 h-8 ${icon.text} opacity-40`} />
                                    </div>
                                )}

                                <div className="p-4 flex-1 flex flex-col gap-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${CATEGORY_STYLES[badgeLabel] || CATEGORY_STYLES.Other}`}>
                                                {badgeLabel}
                                            </span>
                                            {isPhoto && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-violet-200 bg-violet-100 text-violet-800 text-[10px] font-extrabold">
                                                    <ImageIcon className="w-3 h-3" /> Photo
                                                </span>
                                            )}
                                            {primaryIsVideo && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-rose-200 bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                                                    <Film className="w-3 h-3" /> Video
                                                </span>
                                            )}
                                            {files.length > 1 && (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-200 bg-slate-100 text-slate-700 text-[10px] font-extrabold">
                                                    <Paperclip className="w-3 h-3" /> {files.length} files
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">{formatDate(item.createdAt)}</span>
                                    </div>

                                    <div>
                                        <h3 className="text-sm font-bold text-slate-800 leading-snug break-words">{item.title}</h3>
                                        {item.description && (
                                            <p className="text-xs text-slate-500 mt-1 line-clamp-2">{item.description}</p>
                                        )}
                                    </div>

                                    {(item.tags || []).length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            {(item.tags || []).map((tag) => (
                                                <span key={tag} className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                                    #{tag}
                                                </span>
                                            ))}
                                        </div>
                                    )}

                                    {files.length > 1 && (
                                        <div className="space-y-1">
                                            {files.slice(0, 3).map((file, index) => {
                                                const fileIcon = fileIconStyle(file.name);
                                                return (
                                                    <a
                                                        key={`${file.url}-${index}`}
                                                        href={blobViewUrl(file.url)}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-2 py-1.5 hover:border-emerald-200 hover:bg-emerald-50/60 transition-colors"
                                                    >
                                                        <span className={`inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md ${fileIcon.bg} ${fileIcon.text} text-[8px] font-extrabold`}>
                                                            {fileIcon.label}
                                                        </span>
                                                        <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-slate-600">{file.name}</span>
                                                        <Download className="h-3 w-3 flex-shrink-0 text-slate-400" />
                                                    </a>
                                                );
                                            })}
                                            {files.length > 3 && (
                                                <p className="text-[10px] font-semibold text-slate-400">+{files.length - 3} more file(s)</p>
                                            )}
                                        </div>
                                    )}

                                    <div className="mt-auto pt-3 flex items-center justify-between gap-2 border-t border-slate-100">
                                        <div className="min-w-0">
                                            <p className="text-[10px] text-slate-400 font-semibold truncate">
                                                Added by {item.createdByName || 'Unknown'}
                                            </p>
                                            {primary && (
                                                <p className="text-[10px] text-slate-400 truncate">
                                                    {primary.name}{primary.size ? ` · ${formatBytes(primary.size)}` : ''}{files.length > 1 ? ` · +${files.length - 1} more` : ''}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex items-center gap-1 flex-shrink-0">
                                            {youtubeVideo && (
                                                <button
                                                    onClick={() => setPlaying(item)}
                                                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-800 bg-rose-100 hover:bg-rose-200 border border-rose-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                    title="Play YouTube video"
                                                >
                                                    <Youtube className="w-3.5 h-3.5" /> YouTube
                                                </button>
                                            )}
                                            {primaryIsVideo && primary ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setPlayingFile({ item, file: primary })}
                                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                    title="Play video"
                                                >
                                                    <Play className="w-3.5 h-3.5" /> Play
                                                </button>
                                            ) : isPhoto && primary ? (
                                                <button
                                                    type="button"
                                                    onClick={() => setViewingFile({ item, file: primary })}
                                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                    title="View photo"
                                                >
                                                    <ImageIcon className="w-3.5 h-3.5" /> Photo
                                                </button>
                                            ) : primary ? (
                                                <a
                                                    href={blobViewUrl(primary.url)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                                    title="Open file"
                                                >
                                                    <Eye className="w-3.5 h-3.5" /> View
                                                </a>
                                            ) : null}
                                            {canManage(item) && (
                                                <>
                                                    <button
                                                        onClick={() => openEdit(item)}
                                                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer transition-colors"
                                                        title="Edit"
                                                    >
                                                        <Edit2 className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleDelete(item)}
                                                        disabled={deletingId === item._id}
                                                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer transition-colors disabled:opacity-50"
                                                        title="Delete"
                                                    >
                                                        {deletingId === item._id
                                                            ? <Loader2 className="w-4 h-4 animate-spin" />
                                                            : <Trash2 className="w-4 h-4" />}
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ADD / EDIT MODAL */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-emerald-200 shadow-xl max-w-lg w-full overflow-hidden max-h-[92vh] flex flex-col">
                        <div className="px-6 py-4 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between flex-shrink-0">
                            <div className="flex items-center gap-2">
                                <span className="p-1.5 bg-emerald-100 text-emerald-800 rounded-lg">
                                    <GraduationCap className="w-4 h-4" />
                                </span>
                                <h3 className="text-sm font-bold text-slate-800">
                                    {editing ? 'Edit Resource' : 'Add Resource'}
                                </h3>
                            </div>
                            <button
                                onClick={() => setIsModalOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <form onSubmit={handleSave} className="p-6 space-y-4 text-xs overflow-y-auto">
                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Title <span className="text-rose-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Standard Drawing for RCC Culvert, GR dated 12/03/2025..."
                                    value={form.title}
                                    onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                                    required
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    Files <span className="text-rose-500">*</span>
                                </label>
                                <div className="border border-dashed border-emerald-300 rounded-xl p-3 bg-emerald-50/40 space-y-2">
                                    <div>
                                        <label className="block font-bold text-slate-700 mb-1">Category</label>
                                        <select
                                            value={form.category}
                                            onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                        >
                                            {DOC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                                        </select>
                                    </div>

                                    {form.files.length > 0 && (
                                        <div className="space-y-2">
                                            {form.files.map((file, index) => {
                                                const fileIcon = fileIconStyle(file.name);
                                                return (
                                                    <div key={`${file.url}-${index}`} className="flex items-center justify-between bg-white border border-emerald-200 p-2 rounded-lg gap-2">
                                                        <div className="flex items-center gap-2 overflow-hidden">
                                                            {canPreviewImage(file.name) ? (
                                                                // eslint-disable-next-line @next/next/no-img-element
                                                                <img src={blobViewUrl(file.url)} alt="" className="h-10 w-10 rounded-lg border border-emerald-200 object-cover flex-shrink-0" />
                                                            ) : (
                                                                <span className={`inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${fileIcon.bg} ${fileIcon.text} text-[9px] font-extrabold`}>
                                                                    {fileIcon.label}
                                                                </span>
                                                            )}
                                                            <div className="min-w-0 text-left">
                                                                <span className="block font-semibold text-slate-800 truncate">{file.name}</span>
                                                                {file.size ? <span className="text-[10px] text-slate-400">{formatBytes(file.size)}</span> : null}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 flex-shrink-0">
                                                            <a
                                                                href={blobViewUrl(file.url)}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                                                title="Preview"
                                                            >
                                                                <Eye className="w-4 h-4" />
                                                            </a>
                                                            <button
                                                                type="button"
                                                                onClick={() => setForm((prev) => ({ ...prev, files: prev.files.filter((_, i) => i !== index) }))}
                                                                className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                                                title="Remove file"
                                                            >
                                                                <X className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    <label className={`cursor-pointer flex flex-col items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-4 transition-colors hover:bg-emerald-50 focus-within:ring-2 focus-within:ring-emerald-500 ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                                        {uploading ? <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" /> : <Upload className="w-6 h-6 text-emerald-600" />}
                                        <span className="font-bold text-emerald-800">{uploading ? 'Uploading...' : form.files.length > 0 ? 'Add more files' : 'Upload files'}</span>
                                        <span className="text-[10px] text-slate-400 text-center">Photos, videos, PDF, Word, Excel, KML, ZIP, DWG · max 10 MB each</span>
                                        <input
                                            type="file"
                                            multiple
                                            accept={UPLOAD_ACCEPT}
                                            onChange={handleFilesUpload}
                                            disabled={uploading}
                                            className="sr-only"
                                        />
                                    </label>

                                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-50 focus-within:ring-2 focus-within:ring-violet-500">
                                        <Camera className="w-4 h-4" /> Take photo with camera
                                        <input
                                            type="file"
                                            accept="image/*"
                                            capture="environment"
                                            onChange={handleFilesUpload}
                                            disabled={uploading}
                                            className="sr-only"
                                        />
                                    </label>
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">
                                    YouTube Video Link <span className="font-medium text-slate-400">(optional)</span>
                                </label>
                                <div className="relative">
                                    <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                                    <input
                                        type="url"
                                        placeholder="https://www.youtube.com/watch?v=..."
                                        value={form.videoUrl}
                                        onChange={(e) => setForm((prev) => ({ ...prev, videoUrl: e.target.value }))}
                                        className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                    />
                                </div>
                                {form.videoUrl && (
                                    previewThumb ? (
                                        <div className="mt-2 flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={previewThumb} alt="" className="w-20 h-12 object-cover rounded-md" />
                                            <span className="text-[10px] font-semibold text-emerald-700">Valid YouTube link</span>
                                        </div>
                                    ) : (
                                        <p className="mt-1 text-[10px] font-semibold text-rose-600">Unrecognised YouTube link.</p>
                                    )
                                )}
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Description / Notes</label>
                                <textarea
                                    rows={2}
                                    placeholder="Short description, reference number, applicability..."
                                    value={form.description}
                                    onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            <div>
                                <label className="block font-bold text-slate-700 mb-1">Tags</label>
                                <input
                                    type="text"
                                    placeholder="comma separated, e.g. culvert, 2025, RCC"
                                    value={form.tags}
                                    onChange={(e) => setForm((prev) => ({ ...prev, tags: e.target.value }))}
                                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                            </div>

                            {formError && (
                                <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-2">
                                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                    <span className="font-semibold">{formError}</span>
                                </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsModalOpen(false)}
                                    className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving || uploading}
                                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                                    {editing ? 'Update Resource' : 'Save Resource'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* VIDEO PLAYER LIGHTBOX */}
            {playing && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setPlaying(null)}
                >
                    <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-2 gap-3">
                            <h3 className="text-sm font-bold text-white truncate">{playing.title}</h3>
                            <div className="flex items-center gap-2 flex-shrink-0">
                                <a
                                    href={playing.videoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-bold transition-colors"
                                >
                                    <Download className="w-3.5 h-3.5 inline mr-1" /> Open on YouTube
                                </a>
                                <button
                                    onClick={() => setPlaying(null)}
                                    className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
                                    aria-label="Close video"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        {embedUrl ? (
                            <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black shadow-2xl">
                                <iframe
                                    src={embedUrl}
                                    title={playing.title}
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                    className="w-full h-full"
                                />
                            </div>
                        ) : (
                            <p className="text-white text-sm">Invalid video link.</p>
                        )}
                        {playing.description && (
                            <p className="text-xs text-slate-200 mt-3">{playing.description}</p>
                        )}
                    </div>
                </div>
            )}

            {/* UPLOADED VIDEO LIGHTBOX */}
            {playingFile && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setPlayingFile(null)}
                >
                    <div className="w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-2 gap-3">
                            <h3 className="text-sm font-bold text-white truncate">{playingFile.item.title}</h3>
                            <div className="flex items-center gap-2 flex-shrink-0">
                                <a
                                    href={blobViewUrl(playingFile.file.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-bold transition-colors"
                                >
                                    <Download className="w-3.5 h-3.5 inline mr-1" /> Open original
                                </a>
                                <button
                                    onClick={() => setPlayingFile(null)}
                                    className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
                                    aria-label="Close video"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="w-full overflow-hidden rounded-2xl bg-black shadow-2xl">
                            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                            <video
                                src={blobViewUrl(playingFile.file.url)}
                                controls
                                autoPlay
                                playsInline
                                className="max-h-[75vh] w-full"
                            />
                        </div>
                        {playingFile.item.description && (
                            <p className="text-xs text-slate-200 mt-3">{playingFile.item.description}</p>
                        )}
                    </div>
                </div>
            )}

            {/* PHOTO LIGHTBOX */}
            {viewingFile && (
                <div
                    className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4"
                    onClick={() => setViewingFile(null)}
                >
                    <div className="w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-3 gap-3">
                            <h3 className="text-sm font-bold text-white truncate">{viewingFile.item.title}</h3>
                            <div className="flex items-center gap-2 flex-shrink-0">
                                <a
                                    href={blobViewUrl(viewingFile.file.url)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-bold transition-colors focus-visible:ring-2 focus-visible:ring-white"
                                >
                                    <Download className="w-3.5 h-3.5 inline mr-1" /> Open original
                                </a>
                                <button
                                    type="button"
                                    onClick={() => setViewingFile(null)}
                                    className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer focus-visible:ring-2 focus-visible:ring-white"
                                    aria-label="Close photo"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        <div className="flex min-h-[40vh] items-center justify-center rounded-2xl bg-black/30 p-3">
                            {canPreviewImage(viewingFile.file.name) ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={blobViewUrl(viewingFile.file.url)}
                                    alt={viewingFile.item.title}
                                    className="max-h-[75vh] max-w-full rounded-xl object-contain shadow-2xl"
                                />
                            ) : (
                                <div className="text-center text-sm text-slate-100">
                                    <ImageIcon className="mx-auto mb-2 w-10 h-10" />
                                    <p>This photo format cannot be previewed in this browser.</p>
                                    <a
                                        href={blobViewUrl(viewingFile.file.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-2 inline-block font-bold text-emerald-300 underline"
                                    >
                                        Open original photo
                                    </a>
                                </div>
                            )}
                        </div>
                        {viewingFile.item.description && (
                            <p className="text-xs text-slate-200 mt-3">{viewingFile.item.description}</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
