'use client';

import Link from 'next/link';
import {
    ArrowLeft, BookOpen, Download, FileText, Film, Image as ImageIcon,
    Paperclip, Play, Youtube,
} from 'lucide-react';
import type { KnowledgeFile, KnowledgeItem } from '../KnowledgeClient';
import { youtubeEmbedUrl } from '@/lib/youtube';

const blobViewUrl = (url?: string) =>
    url && url.startsWith('http') ? `/api/blob?url=${encodeURIComponent(url)}` : url || '#';

function fileExtension(name?: string): string {
    return (name || '').split('.').pop()?.toLowerCase() || '';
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

function fileLabel(name?: string): string {
    const ext = fileExtension(name);
    if (ext === 'pdf') return 'PDF';
    if (VIDEO_EXTENSIONS.has(ext)) return 'VIDEO';
    return ext ? ext.toUpperCase() : 'FILE';
}

function formatBytes(bytes?: number): string {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value?: string): string {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
    });
}

function itemFiles(item: KnowledgeItem): KnowledgeFile[] {
    if (item.files?.length) return item.files;
    if (item.fileUrl) {
        return [{ url: item.fileUrl, name: item.fileName || 'Attachment', size: item.fileSize }];
    }
    return [];
}

export default function KnowledgeDetailClient({ item }: { item: KnowledgeItem }) {
    const files = itemFiles(item);
    const images = files.filter((file) => canPreviewImage(file.name));
    const videos = files.filter((file) => isVideoFile(file.name));
    const others = files.filter((file) => !canPreviewImage(file.name) && !isVideoFile(file.name));

    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Link
                    href="/knowledge"
                    className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800 hover:text-emerald-900 cursor-pointer"
                >
                    <ArrowLeft className="w-4 h-4" /> Back to Knowledge Center
                </Link>
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-[11px] font-extrabold text-emerald-800">
                    <BookOpen className="w-3.5 h-3.5" /> {item.category || 'Document'}
                </span>
            </div>

            <div className="bg-white rounded-2xl border-2 border-emerald-200 shadow-xs p-6">
                <h1 className="text-xl font-bold text-slate-800 break-words">{item.title}</h1>
                <p className="text-[11px] text-slate-400 mt-2">
                    Added by {item.createdByName || 'Unknown'} · {formatDate(item.createdAt)}
                    {files.length > 0 ? ` · ${files.length} file${files.length > 1 ? 's' : ''}` : ''}
                </p>

                {item.description && (
                    <p className="text-sm text-slate-600 mt-4 whitespace-pre-wrap">{item.description}</p>
                )}

                {(item.tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-4">
                        {item.tags!.map((tag) => (
                            <span key={tag} className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                #{tag}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {item.videoUrl && (
                <div className="bg-white rounded-2xl border-2 border-rose-200 shadow-xs p-6 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                            <Youtube className="w-4 h-4 text-rose-600" /> YouTube Video
                        </h2>
                        <a
                            href={item.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:underline"
                        >
                            Open on YouTube <Download className="w-3 h-3" />
                        </a>
                    </div>
                    <iframe
                        src={youtubeEmbedUrl(item.videoUrl) || undefined}
                        title={item.title}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full aspect-video rounded-xl bg-black"
                    />
                </div>
            )}

            {images.length > 0 && (
                <div className="bg-white rounded-2xl border-2 border-violet-200 shadow-xs p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-violet-600" /> Photos
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {images.map((file, index) => (
                            <div key={`${file.url}-${index}`} className="rounded-xl border border-violet-100 overflow-hidden bg-violet-50">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={blobViewUrl(file.url)}
                                    alt={file.name}
                                    className="w-full max-h-96 object-contain bg-slate-900"
                                />
                                <div className="flex items-center justify-between gap-2 px-3 py-2">
                                    <span className="text-[10px] font-semibold text-slate-600 truncate">{file.name}</span>
                                    <a
                                        href={blobViewUrl(file.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] font-bold text-emerald-700 hover:underline flex-shrink-0"
                                    >
                                        Open original
                                    </a>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {videos.length > 0 && (
                <div className="bg-white rounded-2xl border-2 border-rose-200 shadow-xs p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <Film className="w-4 h-4 text-rose-600" /> Videos
                    </h2>
                    <div className="space-y-4">
                        {videos.map((file, index) => (
                            <div key={`${file.url}-${index}`} className="rounded-xl border border-rose-100 overflow-hidden">
                                {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                                <video
                                    src={blobViewUrl(file.url)}
                                    controls
                                    playsInline
                                    className="w-full max-h-[32rem] bg-black"
                                />
                                <div className="flex items-center justify-between gap-2 px-3 py-2">
                                    <span className="text-[10px] font-semibold text-slate-600 truncate">{file.name}</span>
                                    <a
                                        href={blobViewUrl(file.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[10px] font-bold text-emerald-700 hover:underline flex-shrink-0"
                                    >
                                        Open original
                                    </a>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {others.length > 0 && (
                <div className="bg-white rounded-2xl border-2 border-emerald-200 shadow-xs p-6 space-y-3">
                    <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                        <Paperclip className="w-4 h-4 text-emerald-600" /> Files
                    </h2>
                    <div className="space-y-2">
                        {others.map((file, index) => (
                            <a
                                key={`${file.url}-${index}`}
                                href={blobViewUrl(file.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 hover:border-emerald-300 hover:bg-emerald-50/60 transition-colors"
                            >
                                <span className="inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                                    {fileLabel(file.name)}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-semibold text-slate-800">{file.name}</span>
                                    <span className="text-[10px] text-slate-400">{formatBytes(file.size)}</span>
                                </span>
                                <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                                <Download className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                            </a>
                        ))}
                    </div>
                </div>
            )}

            {files.length === 0 && !item.videoUrl && (
                <div className="bg-white border-2 border-dashed border-emerald-200 rounded-2xl py-12 text-center">
                    <p className="text-sm text-slate-500">No files attached to this resource.</p>
                </div>
            )}

            {videos.length > 0 && (
                <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Play className="w-3 h-3" /> Videos stream through the authenticated blob proxy.
                </p>
            )}
        </div>
    );
}
