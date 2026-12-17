'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { Loader2, MapPin, Navigation, Plus, Square, Trash2 } from 'lucide-react';
import WorkRouteEndpointsField from '@/components/WorkRouteEndpointsField';
import {
    ROAD_CATEGORIES,
    ROAD_SCHEMES,
    ROAD_SURFACE_TYPES,
    SUB_DIVISIONS,
    TALUKAS,
    TRACK_ROAD_ASSET_TYPES,
    TRACK_ROAD_LANE_TYPES,
    TRACK_ROAD_MAX_PHOTOS,
} from '@/lib/roadRegistry';
import {
    computeChainageM,
    ROAD_SURVEY_CONDITIONS,
    ROAD_SURVEY_MAX_PATH_POINTS,
    type RoadSurveyCondition,
    type RoadSurveyPoint,
} from '@/lib/roadSurvey';
import {
    buildRoadPayload,
    buildSurveyPayload,
    buildTrackRoadPayload,
    clearDraft,
    createEmptyDraft,
    distanceMeters,
    GPS_MAX_ACCURACY_M,
    GPS_OPTIONS,
    loadDraft,
    makeId,
    shouldAppendPoint,
    writeDraft,
    type MobileSurveyAsset,
    type MobileSurveyDraft,
    type MobileSurveyRoad,
} from '@/lib/mobileRoadSurvey';

const MobileRoadSurveyMap = dynamic(() => import('@/components/MobileRoadSurveyMap'), {
    ssr: false,
    loading: () => <div className="h-56 w-full animate-pulse rounded-xl bg-slate-100 sm:h-72" />,
});

const ASSET_MAX_PHOTOS = TRACK_ROAD_MAX_PHOTOS;

interface AssetFormState {
    assetType: string;
    chainageKm: string;
    lengthM: string;
    widthM: string;
    vents: string;
    condition: string;
    yearBuilt: string;
    photos: File[];
}

const emptyAssetForm = (chainageKm = ''): AssetFormState => ({
    assetType: TRACK_ROAD_ASSET_TYPES[0],
    chainageKm,
    lengthM: '',
    widthM: '',
    vents: '',
    condition: '',
    yearBuilt: '',
    photos: [],
});

export default function MobileRoadSurveyWizard() {
    const router = useRouter();
    const [draft, setDraft] = useState<MobileSurveyDraft>(() => createEmptyDraft());
    const [tracking, setTracking] = useState(false);
    const [gpsStatus, setGpsStatus] = useState('GPS is off');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [storageWarning, setStorageWarning] = useState(false);
    const [saving, setSaving] = useState(false);
    const [assetPoint, setAssetPoint] = useState<{ lat: number; lng: number } | null>(null);
    const [assetForm, setAssetForm] = useState<AssetFormState>(emptyAssetForm);
    const [assetSaving, setAssetSaving] = useState(false);
    const [conflict, setConflict] = useState(false);
    const [acknowledgeOverwrite, setAcknowledgeOverwrite] = useState(false);

    const draftRef = useRef(draft);
    const watchRef = useRef<number | null>(null);
    const lastPointRef = useRef<RoadSurveyPoint | undefined>(undefined);
    const lastWriteRef = useRef({ at: 0, points: 0 });
    const debounceRef = useRef<number | null>(null);

    const flushDraft = useCallback(() => {
        if (!draftRef.current.road.name.trim()) return;
        if (!writeDraft(draftRef.current)) setStorageWarning(true);
        lastWriteRef.current = { at: Date.now(), points: draftRef.current.survey.path.length };
    }, []);

    const schedulePersist = useCallback(() => {
        if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
            flushDraft();
            debounceRef.current = null;
        }, 750);
    }, [flushDraft]);

    const applyDraft = useCallback((updater: (current: MobileSurveyDraft) => MobileSurveyDraft, persistNow = true) => {
        const next = updater(draftRef.current);
        draftRef.current = next;
        setDraft(next);
        if (persistNow) flushDraft();
    }, [flushDraft]);

    useEffect(() => {
        const restored = loadDraft();
        if (restored) {
            draftRef.current = restored;
            setDraft(restored);
            lastPointRef.current = restored.survey.path[restored.survey.path.length - 1];
            setGpsStatus('GPS paused — draft restored');
            setNotice(`Draft restored: ${restored.survey.path.length} GPS points, ${restored.assets.length} assets. Enable GPS to continue walking.`);
        }
        return () => {
            if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
        };
    }, []);

    useEffect(() => {
        const onHide = () => flushDraft();
        const onVisibility = () => { if (document.visibilityState === 'hidden') flushDraft(); };
        window.addEventListener('pagehide', onHide);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('pagehide', onHide);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [flushDraft]);

    useEffect(() => {
        if (draft.step !== 4 || !draft.roadId) {
            setConflict(false);
            setAcknowledgeOverwrite(false);
            return;
        }
        let active = true;
        fetch(`/api/road-registry/${draft.roadId}`)
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (!active || !data?.data?.road?.survey?.completedAt) return;
                const remote = new Date(data.data.road.survey.completedAt).getTime();
                if (remote > new Date(draft.updatedAt).getTime()) setConflict(true);
            })
            .catch(() => {});
        return () => { active = false; };
    }, [draft.step, draft.roadId, draft.updatedAt]);

    const stopTracking = useCallback(() => {
        if (watchRef.current !== null) {
            navigator.geolocation.clearWatch(watchRef.current);
            watchRef.current = null;
        }
        setTracking(false);
        setGpsStatus('GPS stopped');
    }, []);

    const startTracking = useCallback(() => {
        if (!('geolocation' in navigator)) {
            setGpsStatus('GPS unavailable on this device. Tap the map to place assets manually.');
            return;
        }
        if (watchRef.current !== null) return;
        setTracking(true);
        setGpsStatus('Waiting for GPS…');
        watchRef.current = navigator.geolocation.watchPosition(
            (position) => {
                const { latitude, longitude, accuracy } = position.coords;
                if (accuracy > GPS_MAX_ACCURACY_M) {
                    setGpsStatus(`Accuracy ${Math.round(accuracy)} m — wait for a better fix`);
                    return;
                }
                const point: RoadSurveyPoint = {
                    lat: latitude,
                    lng: longitude,
                    accuracy: Math.round(accuracy),
                    at: new Date(position.timestamp).toISOString(),
                };
                if (!shouldAppendPoint(lastPointRef.current, point)) return;
                lastPointRef.current = point;
                applyDraft((current) => {
                    if (current.survey.path.length >= ROAD_SURVEY_MAX_PATH_POINTS) return current;
                    return {
                        ...current,
                        survey: { ...current.survey, path: [...current.survey.path, point] },
                        surveySaved: false,
                    };
                }, false);
                setGpsStatus(`Recording road alignment — ${draftRef.current.survey.path.length} points`);
                const points = draftRef.current.survey.path.length;
                if (Date.now() - lastWriteRef.current.at >= 3000 || points - lastWriteRef.current.points >= 10) flushDraft();
            },
            (positionError) => {
                if (watchRef.current !== null) {
                    navigator.geolocation.clearWatch(watchRef.current);
                    watchRef.current = null;
                }
                setTracking(false);
                setGpsStatus(positionError.code === 1
                    ? 'GPS permission denied. Tap the map to place assets manually.'
                    : 'GPS unavailable. Tap the map to place assets manually.');
            },
            GPS_OPTIONS
        );
    }, [applyDraft, flushDraft]);

    const setRoadField = (key: keyof MobileSurveyRoad, value: string) => {
        applyDraft((current) => ({ ...current, road: { ...current.road, [key]: value } }), false);
        schedulePersist();
    };

    const setVillages = (villages: string[]) => {
        applyDraft((current) => ({
            ...current,
            road: { ...current.road, villages },
            survey: {
                ...current.survey,
                start: { ...current.survey.start, village: villages[0] || '' },
                end: { ...current.survey.end, village: villages[villages.length - 1] || '' },
            },
        }), false);
        schedulePersist();
    };

    const openAssetSheet = (point?: { lat: number; lng: number }) => {
        const location = point || lastPointRef.current || null;
        setAssetPoint(location);
        const chainageKm = location
            ? (computeChainageM(draftRef.current.survey.path, location) / 1000).toFixed(3)
            : '';
        setAssetForm(emptyAssetForm(chainageKm));
    };

    const toOptionalNumber = (value: string): number | undefined => {
        if (!value.trim()) return undefined;
        const number = Number(value);
        return Number.isFinite(number) ? number : undefined;
    };

    const saveAsset = async () => {
        if (!assetPoint) {
            setError('No GPS position yet. Wait for a fix or tap the map to place the asset.');
            return;
        }
        if (draftRef.current.assets.length >= 100) {
            setError('Maximum 100 assets per road reached.');
            return;
        }
        setAssetSaving(true);
        setError('');
        try {
            const photos: Array<{ url: string; fileName?: string }> = [];
            for (const file of assetForm.photos.slice(0, ASSET_MAX_PHOTOS)) {
                const body = new FormData();
                body.append('file', file);
                body.append('folder', 'road-registry');
                const upload = await fetch('/api/upload', { method: 'POST', body });
                const uploaded = await upload.json().catch(() => ({}));
                if (!upload.ok || !uploaded.success) throw new Error(uploaded?.error || 'Photo upload failed');
                photos.push({ url: uploaded.fileUrl, fileName: uploaded.fileName || file.name });
            }
            const chainageKm = toOptionalNumber(assetForm.chainageKm);
            const lengthM = toOptionalNumber(assetForm.lengthM);
            const widthM = toOptionalNumber(assetForm.widthM);
            const vents = toOptionalNumber(assetForm.vents);
            const yearBuilt = toOptionalNumber(assetForm.yearBuilt);
            const condition = ROAD_SURVEY_CONDITIONS.includes(assetForm.condition as RoadSurveyCondition)
                ? assetForm.condition as RoadSurveyCondition
                : undefined;
            const asset: MobileSurveyAsset = {
                assetId: makeId(),
                assetType: assetForm.assetType,
                lat: assetPoint.lat,
                lng: assetPoint.lng,
                photos,
                ...(chainageKm !== undefined ? { chainageKm } : {}),
                ...(lengthM !== undefined ? { lengthM } : {}),
                ...(widthM !== undefined ? { widthM } : {}),
                ...(vents !== undefined ? { vents } : {}),
                ...(yearBuilt !== undefined ? { yearBuilt } : {}),
                ...(condition ? { condition } : {}),
            };
            applyDraft((current) => ({ ...current, assets: [...current.assets, asset], trackSaved: false }));
            setAssetPoint(null);
            setAssetForm(emptyAssetForm());
            setNotice('Asset saved to the road inventory.');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not add the asset.');
        } finally {
            setAssetSaving(false);
        }
    };

    const updateAsset = (id: string, patch: Partial<MobileSurveyAsset>) => {
        applyDraft((current) => ({
            ...current,
            assets: current.assets.map((asset) => asset.assetId === id ? { ...asset, ...patch } : asset),
            trackSaved: false,
        }));
    };

    const removeAsset = (id: string) => {
        applyDraft((current) => ({ ...current, assets: current.assets.filter((asset) => asset.assetId !== id), trackSaved: false }));
    };

    const finishSurvey = async () => {
        setSaving(true);
        setError('');
        try {
            const current = draftRef.current;
            const roadPayload = buildRoadPayload(current);
            const surveyPayload = buildSurveyPayload(current, 'completed');
            const trackPayload = buildTrackRoadPayload(current);
            if (!roadPayload || !surveyPayload || !trackPayload) throw new Error('Road name, villages and survey data are required.');

            let roadId = current.roadId;
            if (!roadId) {
                applyDraft((entry) => ({ ...entry, saveState: 'creating-road' }));
                const response = await fetch('/api/road-registry', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(roadPayload),
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok || !data.success) throw new Error(data?.error || 'Could not create the road.');
                roadId = String(data.data?._id || '');
                if (!roadId) throw new Error('Road created without an id. Retry to finish the survey.');
                applyDraft((entry) => ({ ...entry, roadId, saveState: 'survey-pending' }));
            }

            if (!draftRef.current.trackSaved) {
                const response = await fetch(`/api/road-registry/${roadId}/track-road`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(trackPayload),
                });
                const data = await response.json().catch(() => ({}));
                if (response.status === 404) {
                    applyDraft((entry) => ({ ...entry, roadId: undefined, saveState: 'idle', trackSaved: false, surveySaved: false }));
                    throw new Error('The saved road was not found. Retry to register it again.');
                }
                if (!response.ok || !data.success) throw new Error(data?.error || 'Could not save the road assets.');
                applyDraft((entry) => ({ ...entry, trackSaved: true }));
            }

            if (!draftRef.current.surveySaved) {
                const response = await fetch(`/api/road-registry/${roadId}/road-survey`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ...surveyPayload,
                        ...(current.surfaceCondition ? { surfaceCondition: current.surfaceCondition } : {}),
                    }),
                });
                const data = await response.json().catch(() => ({}));
                if (response.status === 404) {
                    applyDraft((entry) => ({ ...entry, roadId: undefined, saveState: 'idle', trackSaved: false, surveySaved: false }));
                    throw new Error('The saved road was not found. Retry to register it again.');
                }
                if (!response.ok || !data.success) throw new Error(data?.error || 'Could not save the survey.');
                applyDraft((entry) => ({ ...entry, surveySaved: true }));
            }

            stopTracking();
            clearDraft();
            router.push(`/road-registry/${roadId}`);
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not finish the survey. Retry.');
            setSaving(false);
        }
    };

    const discardDraft = () => {
        if (!window.confirm('Discard this field survey draft? Recorded points and assets will be lost.')) return;
        if (debounceRef.current !== null) {
            window.clearTimeout(debounceRef.current);
            debounceRef.current = null;
        }
        stopTracking();
        if (draftRef.current.roadId) {
            setNotice('Draft discarded. The road record already created remains in the registry.');
        }
        const fresh = createEmptyDraft();
        draftRef.current = fresh;
        setDraft(fresh);
        lastPointRef.current = undefined;
        setAssetPoint(null);
        setError('');
        clearDraft();
    };

    const detailsValid = draft.road.name.trim().length > 0
        && draft.road.villages.length >= 2
        && draft.road.villages[0] !== draft.road.villages[draft.road.villages.length - 1];

    const totalDistanceM = useMemo(() => {
        let total = 0;
        for (let i = 1; i < draft.survey.path.length; i++) total += distanceMeters(draft.survey.path[i - 1], draft.survey.path[i]);
        return Math.round(total);
    }, [draft.survey.path]);

    const lastPoint = draft.survey.path[draft.survey.path.length - 1];
    const inputClass = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-base shadow-sm min-h-11';
    const labelClass = 'block text-xs font-bold text-slate-600';
    const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold shadow-sm disabled:opacity-50';

    return (
        <div className="space-y-4">
            {notice && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{notice}</p>}
            {storageWarning && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">Local storage is full — the newest points may not survive a reload. Finish the survey when possible.</p>}
            {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}

            <div className="flex gap-1" aria-label="Survey progress">
                {[1, 2, 3, 4].map((step) => (
                    <div key={step} className={`h-1.5 flex-1 rounded-full ${draft.step >= step ? 'bg-emerald-500' : 'bg-slate-200'}`} />
                ))}
            </div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Step {draft.step} of 4: {draft.step === 1 ? 'Road details' : draft.step === 2 ? 'GPS walk & assets' : draft.step === 3 ? 'Finish survey' : 'Review & submit'}
            </p>

            {draft.step === 1 && (
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div>
                        <label className={labelClass} htmlFor="mobile-road-name">Road Name *</label>
                        <input id="mobile-road-name" className={inputClass} value={draft.road.name} onChange={(e) => setRoadField('name', e.target.value)} placeholder="e.g. Chada Ningala Road" />
                    </div>
                    <div>
                        <p className={labelClass}>Route Villages * (Start → Via → End)</p>
                        <div className="mt-2">
                            <WorkRouteEndpointsField
                                value={draft.road.villages}
                                onChange={setVillages}
                                fallbackTaluka={draft.road.taluka || ''}
                            />
                        </div>
                    </div>
                    <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <summary className="cursor-pointer text-xs font-bold text-slate-600">More road details</summary>
                        <div className="mt-3 space-y-3">
                            <label className={labelClass}>Taluka
                                <select className={inputClass} value={draft.road.taluka || ''} onChange={(e) => setRoadField('taluka', e.target.value)}>
                                    <option value="">-- Select --</option>
                                    {TALUKAS.map((taluka) => <option key={taluka} value={taluka}>{taluka}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Sub Division
                                <select className={inputClass} value={draft.road.subDivision || ''} onChange={(e) => setRoadField('subDivision', e.target.value)}>
                                    <option value="">-- Select --</option>
                                    {SUB_DIVISIONS.map((subDivision) => <option key={subDivision} value={subDivision}>{subDivision}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Road Category
                                <select className={inputClass} value={draft.road.roadCategory || ''} onChange={(e) => setRoadField('roadCategory', e.target.value)}>
                                    <option value="">-- Select --</option>
                                    {ROAD_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Surface Type
                                <select className={inputClass} value={draft.road.surfaceType || ''} onChange={(e) => setRoadField('surfaceType', e.target.value)}>
                                    <option value="">-- Select --</option>
                                    {ROAD_SURFACE_TYPES.map((surface) => <option key={surface} value={surface}>{surface}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Lane Type
                                <select className={inputClass} value={draft.road.laneType || ''} onChange={(e) => setRoadField('laneType', e.target.value)}>
                                    <option value="">-- Select --</option>
                                    {TRACK_ROAD_LANE_TYPES.map((lane) => <option key={lane} value={lane}>{lane}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Contractor
                                <input className={inputClass} value={draft.road.contractorName || ''} onChange={(e) => setRoadField('contractorName', e.target.value)} />
                            </label>
                        </div>
                    </details>
                </section>
            )}

            {draft.step === 2 && (
                <section className="space-y-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                        <p className={`text-xs font-bold ${tracking ? 'text-emerald-700' : 'text-slate-600'}`}>{gpsStatus}</p>
                        <p className="mt-1 text-[11px] text-slate-500">
                            {draft.survey.path.length} GPS points · {draft.assets.length} assets · {totalDistanceM} m walked
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                            {!tracking ? (
                                <button type="button" className={`${buttonClass} bg-emerald-600 text-white`} onClick={startTracking}>
                                    <Navigation className="h-4 w-4" /> {draft.survey.path.length > 0 ? 'Resume GPS' : 'Enable GPS'}
                                </button>
                            ) : (
                                <button type="button" className={`${buttonClass} bg-slate-700 text-white`} onClick={stopTracking}>
                                    <Square className="h-4 w-4" /> Pause GPS
                                </button>
                            )}
                        </div>
                    </div>
                    <MobileRoadSurveyMap
                        path={draft.survey.path}
                        features={draft.assets.map((asset) => ({ lat: asset.lat, lng: asset.lng, label: asset.assetType }))}
                        lastPoint={lastPoint}
                        onPick={(point) => openAssetSheet(point)}
                    />
                    <p className="text-[11px] text-slate-500">Tap the map to place an asset manually if GPS is unavailable.</p>

                    {assetPoint && (
                        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                            <div className="flex items-center justify-between">
                                <p className="text-xs font-bold text-emerald-800">New asset at {assetPoint.lat.toFixed(5)}, {assetPoint.lng.toFixed(5)}</p>
                                <button type="button" className="min-h-11 px-2 text-xs font-bold text-slate-500" onClick={() => setAssetPoint(null)}>Cancel</button>
                            </div>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Identification</p>
                            <label className={labelClass}>Asset type
                                <select className={inputClass} value={assetForm.assetType} onChange={(e) => setAssetForm((form) => ({ ...form, assetType: e.target.value }))}>
                                    {TRACK_ROAD_ASSET_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                                </select>
                            </label>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Measurements</p>
                            <label className={labelClass}>Location (chainage in km)
                                <input className={inputClass} type="number" step="0.001" min="0" value={assetForm.chainageKm} onChange={(e) => setAssetForm((form) => ({ ...form, chainageKm: e.target.value }))} />
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <label className={labelClass}>CD span / length (m)
                                    <input className={inputClass} type="number" step="0.01" min="0" value={assetForm.lengthM} onChange={(e) => setAssetForm((form) => ({ ...form, lengthM: e.target.value }))} />
                                </label>
                                <label className={labelClass}>CD width (m)
                                    <input className={inputClass} type="number" step="0.01" min="0" value={assetForm.widthM} onChange={(e) => setAssetForm((form) => ({ ...form, widthM: e.target.value }))} />
                                </label>
                            </div>
                            <label className={labelClass}>No. of vents
                                <input className={inputClass} type="number" step="1" min="0" value={assetForm.vents} onChange={(e) => setAssetForm((form) => ({ ...form, vents: e.target.value }))} />
                            </label>
                            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Condition & history</p>
                            <label className={labelClass}>Condition
                                <select className={inputClass} value={assetForm.condition} onChange={(e) => setAssetForm((form) => ({ ...form, condition: e.target.value }))}>
                                    <option value="">-- Select condition --</option>
                                    {ROAD_SURVEY_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>Construction completion year
                                <input className={inputClass} type="number" min="1900" max="2100" value={assetForm.yearBuilt} onChange={(e) => setAssetForm((form) => ({ ...form, yearBuilt: e.target.value }))} placeholder="e.g. 2016" />
                            </label>
                            <label className={labelClass}>Photos (max {ASSET_MAX_PHOTOS})
                                <input className="mt-1 block w-full text-sm" type="file" accept="image/*" capture="environment" multiple onChange={(e) => setAssetForm((form) => ({ ...form, photos: Array.from(e.target.files || []).slice(0, ASSET_MAX_PHOTOS) }))} />
                            </label>
                            {assetForm.photos.length > 0 && <p className="text-[11px] text-slate-600">{assetForm.photos.length} photo(s) selected</p>}
                            <button type="button" className={`${buttonClass} w-full bg-emerald-600 text-white`} disabled={assetSaving} onClick={saveAsset}>
                                {assetSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} Save asset
                            </button>
                        </div>
                    )}

                    {draft.assets.length > 0 && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <p className="text-xs font-bold text-slate-700">Assets &amp; structures</p>
                            {draft.assets.map((asset, index) => (
                                <div key={asset.assetId} className="rounded-lg border border-slate-100 bg-slate-50 p-2">
                                    <div className="flex items-start justify-between gap-2">
                                        <p className="text-xs font-bold text-slate-700">{index + 1}. {asset.assetType}</p>
                                        <button type="button" className="min-h-11 px-2 text-rose-600" onClick={() => removeAsset(asset.assetId)} aria-label={`Remove ${asset.assetType}`}>
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </div>
                                    <p className="text-[11px] text-slate-500">
                                        Chainage {asset.chainageKm ?? 0} km · span {asset.lengthM ?? '-'} m · width {asset.widthM ?? '-'} m · vents {asset.vents ?? '-'}{asset.yearBuilt ? ` · ${asset.yearBuilt}` : ''}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <select className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm" value={asset.condition || ''} onChange={(e) => updateAsset(asset.assetId, { condition: e.target.value as RoadSurveyCondition || undefined })}>
                                            <option value="">-- Condition --</option>
                                            {ROAD_SURVEY_CONDITIONS.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                                        </select>
                                        <button type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700" onClick={() => {
                                            const point = lastPointRef.current;
                                            if (!point) return;
                                            updateAsset(asset.assetId, {
                                                lat: point.lat,
                                                lng: point.lng,
                                                chainageKm: Number((computeChainageM(draftRef.current.survey.path, point) / 1000).toFixed(3)),
                                            });
                                        }}>Update GPS</button>
                                        {asset.photos.map((photo, photoIndex) => (
                                            <a key={photo.url} className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-emerald-700" href={`/api/blob?url=${encodeURIComponent(photo.url)}`} target="_blank" rel="noreferrer">Photo {photoIndex + 1}</a>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            )}

            {draft.step === 3 && (
                <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <h2 className="text-sm font-bold text-slate-800">Finish survey</h2>
                    <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                        <p className="font-bold text-slate-800">{draft.road.name}</p>
                        <p>{draft.road.villages.join(' → ')}</p>
                        <p className="mt-2">{draft.survey.path.length} GPS points · {draft.assets.length} assets · {totalDistanceM} m walked</p>
                    </div>
                    <label className={labelClass}>Scheme
                        <input className={inputClass} list="road-schemes" value={draft.road.scheme || ''} onChange={(e) => setRoadField('scheme', e.target.value)} placeholder="e.g. MMGSY" />
                    </label>
                    <datalist id="road-schemes">
                        {ROAD_SCHEMES.map((scheme) => <option key={scheme} value={scheme} />)}
                    </datalist>
                    <div className="grid grid-cols-2 gap-2">
                        <label className={labelClass}>Road average width (m)
                            <input className={inputClass} type="number" step="0.01" min="0" value={draft.road.widthM || ''} onChange={(e) => setRoadField('widthM', e.target.value)} />
                        </label>
                        <label className={labelClass}>Last treatment year
                            <input className={inputClass} type="number" min="1900" max="2100" value={draft.road.lastTreatmentYear || ''} onChange={(e) => setRoadField('lastTreatmentYear', e.target.value)} placeholder="e.g. 2020" />
                        </label>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        <label className={labelClass}>Surveyor name
                            <input className={inputClass} value={draft.road.surveyorName || ''} onChange={(e) => setRoadField('surveyorName', e.target.value)} placeholder="e.g. P K Makwana" />
                        </label>
                        <label className={labelClass}>Surveyor designation
                            <input className={inputClass} value={draft.road.surveyorDesignation || ''} onChange={(e) => setRoadField('surveyorDesignation', e.target.value)} placeholder="e.g. AAE" />
                        </label>
                    </div>
                    <label className={labelClass}>Remarks
                        <textarea className={`${inputClass} min-h-20`} rows={3} value={draft.road.remarks || ''} onChange={(e) => setRoadField('remarks', e.target.value)} placeholder="Any remark to highlight a situation on road" />
                    </label>
                    <label className={labelClass}>Road surface condition
                        <select className={inputClass} value={draft.surfaceCondition || ''} onChange={(e) => applyDraft((current) => ({ ...current, surfaceCondition: e.target.value }))}>
                            <option value="">-- Not rated --</option>
                            {['Good', 'Fair', 'Poor'].map((condition) => <option key={condition} value={condition}>{condition}</option>)}
                        </select>
                    </label>
                    <p className="text-[11px] text-slate-500">Review the details on the next step before submitting.</p>
                </section>
            )}

            {draft.step === 4 && (
                <section className="space-y-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                        <h2 className="text-sm font-bold text-slate-800">Review survey</h2>
                        <div className="mt-2 space-y-1 text-xs text-slate-600">
                            <p><span className="font-bold text-slate-700">Road:</span> {draft.road.name}</p>
                            <p><span className="font-bold text-slate-700">Route:</span> {draft.road.villages.join(' → ')}</p>
                            <p><span className="font-bold text-slate-700">Scheme:</span> {draft.road.scheme || '-'} · <span className="font-bold text-slate-700">Width:</span> {draft.road.widthM || '-'} m · <span className="font-bold text-slate-700">Last treatment:</span> {draft.road.lastTreatmentYear || '-'}</p>
                            <p><span className="font-bold text-slate-700">Surveyor:</span> {draft.road.surveyorName || '-'}{draft.road.surveyorDesignation ? ` (${draft.road.surveyorDesignation})` : ''}</p>
                            <p><span className="font-bold text-slate-700">Surface condition:</span> {draft.surfaceCondition || '-'}</p>
                            {draft.road.remarks ? <p><span className="font-bold text-slate-700">Remarks:</span> {draft.road.remarks}</p> : null}
                            <p className="pt-1">{draft.survey.path.length} GPS points · {draft.assets.length} assets · {totalDistanceM} m walked</p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" className={`${buttonClass} bg-slate-100 text-slate-700`} onClick={() => applyDraft((current) => ({ ...current, step: 1 }))}>Edit road details</button>
                            <button type="button" className={`${buttonClass} bg-slate-100 text-slate-700`} onClick={() => applyDraft((current) => ({ ...current, step: 2 }))}>Edit assets</button>
                        </div>
                    </div>
                    {draft.assets.length > 0 ? (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                            <p className="text-xs font-bold text-slate-700">Assets &amp; structures</p>
                            {draft.assets.map((asset, index) => (
                                <div key={asset.assetId} className="rounded-lg border border-slate-100 bg-slate-50 p-2">
                                    <p className="text-xs font-bold text-slate-700">{index + 1}. {asset.assetType} — {asset.condition || 'No condition'}</p>
                                    <p className="text-[11px] text-slate-500">Chainage {asset.chainageKm ?? 0} km · span {asset.lengthM ?? '-'} m · width {asset.widthM ?? '-'} m · vents {asset.vents ?? '-'}</p>
                                    {asset.photos.length > 0 && (
                                        <div className="mt-1 flex flex-wrap gap-2">
                                            {asset.photos.map((photo) => (
                                                <a key={photo.url} className="text-[11px] font-bold text-emerald-700" href={`/api/blob?url=${encodeURIComponent(photo.url)}`} target="_blank" rel="noreferrer">Photo</a>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-[11px] text-slate-500">No assets recorded.</p>
                    )}
                    {conflict && (
                        <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                            <input type="checkbox" className="mt-0.5" checked={acknowledgeOverwrite} onChange={(e) => setAcknowledgeOverwrite(e.target.checked)} />
                            A newer survey exists on this road. Checking this confirms this survey replaces it.
                        </label>
                    )}
                </section>
            )}

            <div className="sticky-actions sticky bottom-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-t border-slate-200 bg-white/95 px-3 py-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] backdrop-blur">
                {draft.step === 1 && (
                    <button type="button" className={`${buttonClass} w-full bg-emerald-600 text-white`} disabled={!detailsValid} onClick={() => applyDraft((current) => ({ ...current, step: 2 }))}>
                        Continue to GPS
                    </button>
                )}
                {draft.step === 2 && (
                    <>
                        <button type="button" className={`${buttonClass} flex-1 bg-emerald-600 text-white`} onClick={() => openAssetSheet()} disabled={!lastPoint && !assetPoint}>
                            <Plus className="h-4 w-4" /> Add asset here
                        </button>
                        <button type="button" className={`${buttonClass} bg-slate-100 text-slate-700`} onClick={() => { applyDraft((current) => ({ ...current, step: 3 })); stopTracking(); }}>
                            Finish
                        </button>
                    </>
                )}
                {draft.step === 3 && (
                    <>
                        <button type="button" className={`${buttonClass} bg-slate-100 text-slate-700`} onClick={() => applyDraft((current) => ({ ...current, step: 2 }))}>Back</button>
                        <button type="button" className={`${buttonClass} flex-1 bg-emerald-600 text-white`} onClick={() => applyDraft((current) => ({ ...current, step: 4 }))}>Continue to review</button>
                    </>
                )}
                {draft.step === 4 && (
                    <>
                        <button type="button" className={`${buttonClass} bg-slate-100 text-slate-700`} onClick={() => applyDraft((current) => ({ ...current, step: 3 }))}>Back</button>
                        <button type="button" className={`${buttonClass} flex-1 bg-emerald-600 text-white`} disabled={saving || (conflict && !acknowledgeOverwrite)} onClick={finishSurvey}>
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Submit survey
                        </button>
                    </>
                )}
                {(draft.step > 1 || draft.road.name) && (
                    <button type="button" className="min-h-11 w-full text-xs font-bold text-rose-600" onClick={discardDraft}>Discard draft</button>
                )}
            </div>
        </div>
    );
}
