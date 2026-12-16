'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, FileUp } from 'lucide-react';

interface KmlImportPanelProps {
    roadId: string;
    importedFileName?: string;
    importedAt?: string;
}

interface ImportSummary {
    villages: string[];
    pathPoints: number;
    features: number;
    warnings: string[];
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export default function KmlImportPanel({ roadId, importedFileName, importedAt }: KmlImportPanelProps) {
    const router = useRouter();
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    const [summary, setSummary] = useState<ImportSummary | null>(null);

    const handleUpload = async () => {
        if (!file) return;
        if (file.size > MAX_FILE_BYTES) {
            setError('File too large. Max 10MB.');
            return;
        }
        setUploading(true);
        setError('');
        setSummary(null);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const response = await fetch(`/api/road-registry/${roadId}/import-kml`, {
                method: 'POST',
                body: formData,
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || 'Failed to import KML.');
            setSummary(result.data?.summary || null);
            router.refresh();
        } catch (uploadError) {
            setError(uploadError instanceof Error ? uploadError.message : 'Failed to import KML.');
        } finally {
            setUploading(false);
        }
    };

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center gap-3">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><FileUp className="w-5 h-5" /></div>
                <div>
                    <h3 className="font-bold text-slate-800">Import KML / KMZ</h3>
                    <p className="text-xs text-slate-400 font-medium">Load survey alignment and feature points from a KML file</p>
                </div>
            </div>
            <div className="p-6 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        type="file"
                        accept=".kml,.kmz"
                        onChange={(event) => setFile(event.target.files?.[0] || null)}
                        className="min-w-0 flex-1 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-xs file:font-bold file:text-emerald-700"
                    />
                    <button
                        type="button"
                        onClick={handleUpload}
                        disabled={!file || uploading}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                        <Upload className="h-3.5 w-3.5" /> {uploading ? 'Importing...' : 'Import'}
                    </button>
                </div>
                {importedFileName && (
                    <p className="text-xs text-slate-500">
                        Last import: <span className="font-semibold text-slate-700">{importedFileName}</span>
                        {importedAt ? ` · ${new Date(importedAt).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })}` : ''}
                    </p>
                )}
                {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
                {summary && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                        <p className="font-bold">
                            Imported {summary.pathPoints} path points · {summary.features} features · {summary.villages.length} route villages
                        </p>
                        {summary.warnings.length > 0 && <p className="mt-1">{summary.warnings.join(' ')}</p>}
                    </div>
                )}
            </div>
        </section>
    );
}
