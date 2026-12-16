'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Plus, Trash2, Map, Save } from 'lucide-react';
import {
    ROAD_CATEGORIES,
    ROAD_SURFACE_TYPES,
    TRACK_ROAD_ASSET_TYPES,
    TRACK_ROAD_LANE_TYPES,
} from '@/lib/roadRegistry';
import { ROAD_SURVEY_CONDITIONS } from '@/lib/roadSurvey';

interface TrackRoadPhoto {
    url: string;
    fileName?: string;
}

interface TrackRoadAsset {
    assetId: string;
    assetType: string;
    chainageKm: string;
    lengthM: string;
    widthM: string;
    vents: string;
    condition: string;
    yearBuilt: string;
    lat: string;
    lng: string;
    photos: TrackRoadPhoto[];
}

interface TrackRoadFormData {
    surfaceType: string;
    laneType: string;
    roadCategory: string;
    assets: TrackRoadAsset[];
}

interface TrackRoadInitialAsset {
    assetId?: string;
    assetType?: string;
    chainageKm?: number | string;
    lengthM?: number | string;
    widthM?: number | string;
    vents?: number | string;
    condition?: string;
    yearBuilt?: number | string;
    lat?: number | string;
    lng?: number | string;
    photos?: TrackRoadPhoto[];
}

interface TrackRoadInitial {
    surfaceType?: string;
    laneType?: string;
    roadCategory?: string;
    assets?: TrackRoadInitialAsset[];
}

interface TrackRoadFormProps {
    roadId: string;
    roadName: string;
    initialTrackRoad?: TrackRoadInitial;
    initialSurfaceType?: string;
    initialRoadCategory?: string;
    canWrite: boolean;
}

const inputClass = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const labelClass = 'mb-1 block text-[11px] font-bold text-slate-600';

function emptyAsset(): TrackRoadAsset {
    return {
        assetId: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        assetType: TRACK_ROAD_ASSET_TYPES[0],
        chainageKm: '',
        lengthM: '',
        widthM: '',
        vents: '',
        condition: '',
        yearBuilt: '',
        lat: '',
        lng: '',
        photos: [],
    };
}

function toFormData(value: TrackRoadFormProps['initialTrackRoad'], surfaceType?: string, roadCategory?: string): TrackRoadFormData {
    return {
        surfaceType: value?.surfaceType || surfaceType || ROAD_SURFACE_TYPES[0],
        laneType: value?.laneType || TRACK_ROAD_LANE_TYPES[0],
        roadCategory: value?.roadCategory || roadCategory || ROAD_CATEGORIES[0],
        assets: (value?.assets || []).map((asset) => {
            const fallback = emptyAsset();
            return {
                ...fallback,
                assetId: asset.assetId || fallback.assetId,
                assetType: asset.assetType || fallback.assetType,
                condition: asset.condition || '',
                chainageKm: asset.chainageKm === undefined || asset.chainageKm === null ? '' : String(asset.chainageKm),
                lengthM: asset.lengthM === undefined || asset.lengthM === null ? '' : String(asset.lengthM),
                widthM: asset.widthM === undefined || asset.widthM === null ? '' : String(asset.widthM),
                vents: asset.vents === undefined || asset.vents === null ? '' : String(asset.vents),
                yearBuilt: asset.yearBuilt === undefined || asset.yearBuilt === null ? '' : String(asset.yearBuilt),
                lat: asset.lat === undefined || asset.lat === null ? '' : String(asset.lat),
                lng: asset.lng === undefined || asset.lng === null ? '' : String(asset.lng),
                photos: Array.isArray(asset.photos) ? asset.photos : [],
            };
        }),
    };
}

export default function TrackRoadForm({ roadId, roadName, initialTrackRoad, initialSurfaceType, initialRoadCategory, canWrite }: TrackRoadFormProps) {
    const router = useRouter();
    const [form, setForm] = useState<TrackRoadFormData>(() => toFormData(initialTrackRoad, initialSurfaceType, initialRoadCategory));
    const [saving, setSaving] = useState(false);
    const [uploadingFor, setUploadingFor] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    const lastInitialRef = useRef(JSON.stringify({ initialTrackRoad, initialSurfaceType, initialRoadCategory }));
    useEffect(() => {
        const signature = JSON.stringify({ initialTrackRoad, initialSurfaceType, initialRoadCategory });
        if (signature === lastInitialRef.current) return;
        lastInitialRef.current = signature;
        setForm(toFormData(initialTrackRoad, initialSurfaceType, initialRoadCategory));
    }, [initialTrackRoad, initialSurfaceType, initialRoadCategory]);

    const setField = (key: 'surfaceType' | 'laneType' | 'roadCategory', value: string) =>
        setForm((previous) => ({ ...previous, [key]: value }));

    const setAsset = (assetId: string, key: keyof TrackRoadAsset, value: string | TrackRoadPhoto[]) =>
        setForm((previous) => ({
            ...previous,
            assets: previous.assets.map((asset) => asset.assetId === assetId ? { ...asset, [key]: value } : asset),
        }));

    const uploadPhotos = async (assetId: string, files: FileList | null) => {
        if (!files || files.length === 0) return;
        setUploadingFor(assetId);
        setError('');
        try {
            const uploaded: TrackRoadPhoto[] = [];
            for (const file of Array.from(files).slice(0, 6)) {
                const formData = new FormData();
                formData.append('file', file);
                formData.append('folder', 'road-registry');
                const response = await fetch('/api/upload', { method: 'POST', body: formData });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.success) throw new Error(result.error || 'Photo upload failed.');
                uploaded.push({ url: result.fileUrl, fileName: result.fileName || file.name });
            }
            setForm((previous) => ({
                ...previous,
                assets: previous.assets.map((asset) =>
                    asset.assetId === assetId ? { ...asset, photos: [...asset.photos, ...uploaded].slice(0, 6) } : asset
                ),
            }));
        } catch (uploadError) {
            setError(uploadError instanceof Error ? uploadError.message : 'Photo upload failed.');
        } finally {
            setUploadingFor('');
        }
    };

    const handleSave = async () => {
        setSaving(true);
        setError('');
        setMessage('');
        try {
            const payload = {
                ...form,
                assets: form.assets.map((asset) => {
                    const cleaned: Record<string, unknown> = { assetId: asset.assetId, assetType: asset.assetType, photos: asset.photos };
                    for (const key of ['chainageKm', 'lengthM', 'widthM', 'vents', 'yearBuilt', 'lat', 'lng', 'condition'] as const) {
                        if (asset[key] !== '') cleaned[key] = asset[key];
                    }
                    return cleaned;
                }),
            };
            const response = await fetch(`/api/road-registry/${roadId}/track-road`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.success) throw new Error(result.error || 'Failed to save Track Road details.');
            setMessage('Track Road details saved.');
            router.refresh();
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : 'Failed to save Track Road details.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Map className="w-5 h-5" /></div>
                    <div>
                        <h3 className="font-bold text-slate-800">Track Road</h3>
                        <p className="text-xs text-slate-400 font-medium">Surface, lane, category and assets in route order</p>
                    </div>
                </div>
                <Link
                    href={`/road-registry?search=${encodeURIComponent(roadName)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                >
                    <Map className="h-3.5 w-3.5" /> View on Map
                </Link>
            </div>

            <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <label>
                        <span className={labelClass}>Surface Type</span>
                        <select className={inputClass} value={form.surfaceType} onChange={(event) => setField('surfaceType', event.target.value)}>
                            {ROAD_SURFACE_TYPES.map((type) => (
                                <option key={type} value={type}>{type === 'Bituminous' ? 'Bituminous (BT)' : type}</option>
                            ))}
                        </select>
                    </label>
                    <label>
                        <span className={labelClass}>Lane Type</span>
                        <select className={inputClass} value={form.laneType} onChange={(event) => setField('laneType', event.target.value)}>
                            {TRACK_ROAD_LANE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                        </select>
                    </label>
                    <label>
                        <span className={labelClass}>Road Category</span>
                        <select className={inputClass} value={form.roadCategory} onChange={(event) => setField('roadCategory', event.target.value)}>
                            {ROAD_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                        </select>
                    </label>
                </div>

                <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                        <h4 className="text-sm font-bold text-slate-800">Assets / Structures</h4>
                        {canWrite && (
                            <button
                                type="button"
                                onClick={() => setForm((previous) => ({ ...previous, assets: [...previous.assets, emptyAsset()] }))}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                            >
                                <Plus className="h-3.5 w-3.5" /> Add Asset
                            </button>
                        )}
                    </div>

                    {form.assets.length === 0 && <p className="text-sm text-slate-400">No assets recorded.</p>}

                    {form.assets.map((asset, index) => (
                        <div key={asset.assetId} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <div className="mb-3 flex items-center justify-between">
                                <h5 className="text-xs font-bold text-slate-700">Asset #{index + 1}</h5>
                                {canWrite && (
                                    <button
                                        type="button"
                                        onClick={() => setForm((previous) => ({ ...previous, assets: previous.assets.filter((item) => item.assetId !== asset.assetId) }))}
                                        className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" /> Remove
                                    </button>
                                )}
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <label><span className={labelClass}>Asset Type</span>
                                    <select className={inputClass} value={asset.assetType} onChange={(event) => setAsset(asset.assetId, 'assetType', event.target.value)}>
                                        {TRACK_ROAD_ASSET_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                                    </select>
                                </label>
                                <label><span className={labelClass}>Location (chainage) km</span>
                                    <input type="number" step="0.001" min="0" className={inputClass} value={asset.chainageKm} onChange={(event) => setAsset(asset.assetId, 'chainageKm', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Length (m)</span>
                                    <input type="number" step="0.01" min="0" className={inputClass} value={asset.lengthM} onChange={(event) => setAsset(asset.assetId, 'lengthM', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Width (m)</span>
                                    <input type="number" step="0.01" min="0" className={inputClass} value={asset.widthM} onChange={(event) => setAsset(asset.assetId, 'widthM', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Vents</span>
                                    <input type="number" min="0" className={inputClass} value={asset.vents} onChange={(event) => setAsset(asset.assetId, 'vents', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Condition</span>
                                    <select className={inputClass} value={asset.condition} onChange={(event) => setAsset(asset.assetId, 'condition', event.target.value)}>
                                        <option value="">-- Select --</option>
                                        {ROAD_SURVEY_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                                    </select>
                                </label>
                                <label><span className={labelClass}>Year Built</span>
                                    <input type="number" min="1900" max="2100" className={inputClass} value={asset.yearBuilt} onChange={(event) => setAsset(asset.assetId, 'yearBuilt', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Latitude</span>
                                    <input type="number" step="any" className={inputClass} value={asset.lat} onChange={(event) => setAsset(asset.assetId, 'lat', event.target.value)} />
                                </label>
                                <label><span className={labelClass}>Longitude</span>
                                    <input type="number" step="any" className={inputClass} value={asset.lng} onChange={(event) => setAsset(asset.assetId, 'lng', event.target.value)} />
                                </label>
                            </div>
                            <div className="mt-3">
                                <span className={labelClass}>Photos</span>
                                {asset.photos.length > 0 && (
                                    <div className="mb-2 flex flex-wrap gap-2">
                                        {asset.photos.map((photo, photoIndex) => (
                                            <div key={`${photo.url}-${photoIndex}`} className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate-200">
                                                <img src={`/api/blob?url=${encodeURIComponent(photo.url)}`} alt={photo.fileName || 'Asset photo'} className="h-full w-full object-cover" />
                                                <button
                                                    type="button"
                                                    onClick={() => setAsset(asset.assetId, 'photos', asset.photos.filter((_, i) => i !== photoIndex))}
                                                    className="absolute right-0 top-0 rounded-bl bg-white/90 p-0.5 text-rose-600"
                                                >
                                                    <Trash2 className="h-3 w-3" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {canWrite && (
                                    <input
                                        type="file"
                                        accept="image/*"
                                        multiple
                                        disabled={uploadingFor === asset.assetId}
                                        onChange={(event) => uploadPhotos(asset.assetId, event.target.files)}
                                        className="w-full text-xs text-slate-600"
                                    />
                                )}
                                {uploadingFor === asset.assetId && <p className="mt-1 text-xs text-slate-500">Uploading photos...</p>}
                            </div>
                        </div>
                    ))}
                </div>

                {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
                {message && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">{message}</p>}

                {canWrite && (
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={saving}
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save Track Road
                        </button>
                    </div>
                )}
            </div>
        </section>
    );
}
