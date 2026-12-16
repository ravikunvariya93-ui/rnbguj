'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Camera, Crosshair, MapPin, Plus, Save, Square, Trash2 } from 'lucide-react';
import {
    computeChainageM,
    ROAD_SURVEY_CONDITIONS,
    ROAD_SURVEY_FEATURE_TYPES,
    ROAD_SURVEY_MAX_FEATURES,
    ROAD_SURVEY_MAX_PATH_POINTS,
    type RoadSurvey,
    type RoadSurveyEndpoint,
    type RoadSurveyFeature,
} from '@/lib/roadSurvey';

interface AaeRoadMapProps {
    roadId: string;
    roadName: string;
    context: string;
    startVillage: string;
    endVillage: string;
    mode: 'active' | 'view';
    initialSurvey?: RoadSurvey;
    surfaceCondition?: string;
    onSaved: (survey: RoadSurvey, surfaceCondition: string) => void;
}

function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const latDiff = (a.lat - b.lat) * 111320;
    const lngDiff = (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
    return Math.sqrt(latDiff * latDiff + lngDiff * lngDiff);
}

function makeId(): string {
    return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

export default function AaeRoadMap({
    roadId,
    roadName,
    context,
    startVillage,
    endVillage,
    mode,
    initialSurvey,
    surfaceCondition: initialSurfaceCondition,
    onSaved,
}: AaeRoadMapProps) {
    const mapRef = useRef<HTMLDivElement | null>(null);
    const mapObj = useRef<L.Map | null>(null);
    const lineRef = useRef<L.Polyline | null>(null);
    const endpointsRef = useRef<L.LayerGroup | null>(null);
    const featuresRef = useRef<L.LayerGroup | null>(null);
    const watchRef = useRef<number | null>(null);
    const lastPointRef = useRef<{ lat: number; lng: number; at: number } | null>(null);
    const centeredRef = useRef(false);

    const [survey, setSurvey] = useState<RoadSurvey>(() => mode === 'view' && initialSurvey
        ? initialSurvey
        : {
            start: { village: startVillage },
            end: { village: endVillage },
            status: 'in-progress',
            startedAt: new Date().toISOString(),
            path: [],
            features: [],
        });
    const [placing, setPlacing] = useState<'start' | 'end' | null>(null);
    const [featureType, setFeatureType] = useState<string>(ROAD_SURVEY_FEATURE_TYPES[0]);
    const [customLabel, setCustomLabel] = useState('');
    const [featureCondition, setFeatureCondition] = useState<string>('');
    const [featurePhotoFile, setFeaturePhotoFile] = useState<File | null>(null);
    const [surfaceCondition, setSurfaceCondition] = useState<string>(initialSurfaceCondition || '');
    const [tracking, setTracking] = useState(false);
    const [gpsStatus, setGpsStatus] = useState(mode === 'active' ? 'Starting GPS…' : 'Viewing saved survey');
    const [saving, setSaving] = useState(false);
    const surveyRef = useRef(survey);
    surveyRef.current = survey;
    const trackCapNotifiedRef = useRef(false);
    const endpointVersionRef = useRef(0);

    useEffect(() => {
        if (!mapRef.current || mapObj.current) return;
        const map = L.map(mapRef.current).setView([21.7, 72.15], 12);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        endpointsRef.current = L.layerGroup().addTo(map);
        featuresRef.current = L.layerGroup().addTo(map);
        mapObj.current = map;
        const timer = setTimeout(() => map.invalidateSize(), 200);
        return () => {
            clearTimeout(timer);
            if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current);
            map.remove();
            mapObj.current = null;
        };
    }, []);

    const resolveEndpoint = useCallback(async (village: string): Promise<Partial<RoadSurveyEndpoint>> => {
        if (!village) return {};
        const notFound = () => {
            setGpsStatus(`Could not locate ${village}. Set it on the map manually.`);
            return {};
        };
        try {
            const res = await fetch(`/api/geocode?village=${encodeURIComponent(village)}&context=${encodeURIComponent(context)}`);
            const data = await res.json();
            if (typeof data?.data?.lat === 'number' && typeof data?.data?.lng === 'number') {
                return { lat: data.data.lat, lng: data.data.lng };
            }
            if (Array.isArray(data?.candidates) && data.candidates.length > 0) {
                const candidate = data.candidates[0];
                if (typeof candidate?.lat === 'number' && typeof candidate?.lng === 'number') {
                    return { lat: candidate.lat, lng: candidate.lng };
                }
            }
        } catch {
            return notFound();
        }
        return notFound();
    }, [context]);

    useEffect(() => {
        if (mode !== 'active') return;
        let active = true;
        const version = endpointVersionRef.current;
        setSurvey((prev) => ({
            ...prev,
            start: { village: prev.start.village },
            end: { village: prev.end.village },
        }));
        Promise.all([resolveEndpoint(startVillage), resolveEndpoint(endVillage)]).then(([start, end]) => {
            if (!active || endpointVersionRef.current !== version) return;
            setSurvey((prev) => ({
                ...prev,
                start: { ...prev.start, ...start },
                end: { ...prev.end, ...end },
            }));
        });
        return () => { active = false; };
    }, [mode, startVillage, endVillage, resolveEndpoint]);

    const stopTracking = useCallback(() => {
        if (watchRef.current !== null) {
            navigator.geolocation.clearWatch(watchRef.current);
            watchRef.current = null;
        }
        setTracking(false);
        setSurvey((prev) => prev.status === 'in-progress'
            ? { ...prev, status: 'completed', completedAt: new Date().toISOString() }
            : prev);
        setGpsStatus('GPS stopped');
    }, []);

    const startTracking = useCallback(() => {
        if (!('geolocation' in navigator)) {
            setGpsStatus('GPS is not available in this browser. You can still place points on the map.');
            return;
        }
        if (watchRef.current !== null) return;
        setTracking(true);
        setGpsStatus('Waiting for GPS…');
        trackCapNotifiedRef.current = false;
        try {
            watchRef.current = navigator.geolocation.watchPosition(
                (position) => {
                    const { latitude: lat, longitude: lng, accuracy } = position.coords;
                    if (accuracy > 100) {
                        setGpsStatus(`GPS accuracy ${Math.round(accuracy)} m — waiting for a better fix`);
                        return;
                    }
                    const at = position.timestamp || Date.now();
                    const last = lastPointRef.current;
                    if (last && (at - last.at < 1000 || distanceMeters(last, { lat, lng }) < 3)) return;
                    lastPointRef.current = { lat, lng, at };
                    if (surveyRef.current.path.length >= ROAD_SURVEY_MAX_PATH_POINTS) {
                        if (!trackCapNotifiedRef.current) {
                            setGpsStatus('GPS track limit reached (5000 points). Save the survey.');
                            trackCapNotifiedRef.current = true;
                        }
                        return;
                    }
                    setSurvey((prev) => ({
                        ...prev,
                        path: [...prev.path, {
                            lat,
                            lng,
                            accuracy: Math.round(accuracy),
                            at: new Date(at).toISOString(),
                        }],
                    }));
                    if (!centeredRef.current && mapObj.current) {
                        mapObj.current.setView([lat, lng], 16);
                        centeredRef.current = true;
                    }
                    setGpsStatus('Recording road alignment');
                },
                (error) => {
                    setGpsStatus(error.code === error.PERMISSION_DENIED
                        ? 'GPS permission denied. You can still place points on the map.'
                        : 'GPS unavailable. You can still place points on the map.');
                    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
                    watchRef.current = null;
                    setTracking(false);
                },
                { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
            );
        } catch {
            setTracking(false);
            setGpsStatus('GPS could not start. You can still place points on the map.');
        }
    }, []);

    useEffect(() => {
        if (mode !== 'active') return;
        startTracking();
        return () => {
            if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
            watchRef.current = null;
        };
    }, [mode, startTracking]);

    useEffect(() => {
        const map = mapObj.current;
        if (!map) return;
        if (lineRef.current) lineRef.current.remove();
        lineRef.current = survey.path.length > 1
            ? L.polyline(survey.path.map((p) => [p.lat, p.lng] as L.LatLngTuple), {
                color: '#059669', weight: 5, opacity: 0.9,
            }).addTo(map)
            : null;
    }, [survey.path]);

    const { start, end } = survey;
    useEffect(() => {
        const group = endpointsRef.current;
        if (!group) return;
        group.clearLayers();
        ([['start', start], ['end', end]] as const).forEach(([key, endpoint]) => {
            if (typeof endpoint.lat !== 'number' || typeof endpoint.lng !== 'number') return;
            L.circleMarker([endpoint.lat, endpoint.lng], {
                radius: 8,
                color: key === 'start' ? '#059669' : '#dc2626',
                fillColor: key === 'start' ? '#059669' : '#dc2626',
                fillOpacity: 0.9,
            }).bindTooltip(`${key === 'start' ? 'Start' : 'End'}: ${endpoint.village}`, { permanent: true }).addTo(group);
        });
    }, [start, end]);

    useEffect(() => {
        const group = featuresRef.current;
        if (!group) return;
        group.clearLayers();
        survey.features.forEach((feature, index) => {
            L.circleMarker([feature.lat, feature.lng], {
                radius: 6,
                color: '#1d4ed8',
                fillColor: '#60a5fa',
                fillOpacity: 0.9,
            }).bindTooltip(`${index + 1}. ${feature.label}`, { permanent: true }).addTo(group);
        });
    }, [survey.features]);

    useEffect(() => {
        const map = mapObj.current;
        if (!map || mode !== 'view') return;
        const coords: L.LatLngTuple[] = [];
        ([survey.start, survey.end] as const).forEach((endpoint) => {
            if (typeof endpoint.lat === 'number' && typeof endpoint.lng === 'number') coords.push([endpoint.lat, endpoint.lng]);
        });
        survey.path.forEach((point) => coords.push([point.lat, point.lng]));
        survey.features.forEach((feature) => coords.push([feature.lat, feature.lng]));
        if (coords.length > 0) map.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 17 });
    }, [mode, survey]);

    const uploadFeaturePhoto = useCallback(async (): Promise<string | undefined> => {
        if (!featurePhotoFile) return undefined;
        const formData = new FormData();
        formData.append('file', featurePhotoFile);
        formData.append('folder', 'road-registry');
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Photo upload failed');
        return typeof data.fileUrl === 'string' ? data.fileUrl : undefined;
    }, [featurePhotoFile]);

    const appendFeature = useCallback((lat: number, lng: number): string | null => {
        const label = featureType === 'Custom' ? customLabel.trim() : featureType;
        if (!label) {
            setGpsStatus('Enter a custom label or choose a preset before placing a point.');
            return null;
        }
        if (surveyRef.current.features.length >= ROAD_SURVEY_MAX_FEATURES) {
            setGpsStatus('Asset limit reached (500). Save the survey.');
            return null;
        }
        const condition = (ROAD_SURVEY_CONDITIONS as readonly string[]).includes(featureCondition)
            ? (featureCondition as RoadSurveyFeature['condition'])
            : undefined;
        const id = makeId();
        setSurvey((prev) => {
            if (prev.features.length >= ROAD_SURVEY_MAX_FEATURES) return prev;
            const chainageM = prev.path.length > 0 ? computeChainageM(prev.path, { lat, lng }) : undefined;
            const feature: RoadSurveyFeature = {
                id,
                type: featureType,
                label,
                lat,
                lng,
                at: new Date().toISOString(),
                ...(condition ? { condition } : {}),
                ...(typeof chainageM === 'number' ? { chainageM } : {}),
            };
            return { ...prev, features: [...prev.features, feature] };
        });
        return id;
    }, [featureType, customLabel, featureCondition]);

    const placeFeature = useCallback(async (lat: number, lng: number) => {
        const id = appendFeature(lat, lng);
        if (!id) return;
        const hasPhoto = !!featurePhotoFile;
        setFeaturePhotoFile(null);
        if (!hasPhoto) return;
        try {
            const photoUrl = await uploadFeaturePhoto();
            if (!photoUrl) return;
            setSurvey((prev) => ({
                ...prev,
                features: prev.features.map((feature) => feature.id === id ? { ...feature, photoUrl } : feature),
            }));
        } catch (error) {
            setGpsStatus(`Asset saved, but photo upload failed: ${error instanceof Error ? error.message : 'unknown error'}`);
        }
    }, [appendFeature, featurePhotoFile, uploadFeaturePhoto]);

    useEffect(() => {
        const map = mapObj.current;
        if (!map) return;
        const onClick = (event: L.LeafletMouseEvent) => {
            const { lat, lng } = event.latlng;
            if (placing) {
                endpointVersionRef.current += 1;
                setSurvey((prev) => ({ ...prev, [placing]: { ...prev[placing], lat, lng } }));
                setPlacing(null);
                return;
            }
            if (mode !== 'active') return;
            void placeFeature(lat, lng);
        };
        map.on('click', onClick);
        return () => { map.off('click', onClick); };
    }, [placing, mode, placeFeature]);

    const addFeatureAtLastPosition = () => {
        const last = lastPointRef.current;
        if (!last) {
            setGpsStatus('No GPS position recorded yet.');
            return;
        }
        void placeFeature(last.lat, last.lng);
    };

    const saveSurvey = async () => {
        setSaving(true);
        try {
            const payload: RoadSurvey = {
                ...survey,
                status: 'completed',
                completedAt: new Date().toISOString(),
            };
            const res = await fetch(`/api/road-registry/${roadId}/road-survey`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...payload, surfaceCondition }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data?.error || 'Failed to save road survey');
            if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
            watchRef.current = null;
            setTracking(false);
            onSaved(data.data.roadSurvey || payload, surfaceCondition);
        } catch (error) {
            setGpsStatus(error instanceof Error ? error.message : 'Failed to save road survey');
        } finally {
            setSaving(false);
        }
    };

    const removeFeature = (id: string) => setSurvey((prev) => ({
        ...prev,
        features: prev.features.filter((feature) => feature.id !== id),
    }));

    const updateFeatureNote = (id: string, note: string) => setSurvey((prev) => ({
        ...prev,
        features: prev.features.map((feature) => feature.id === id ? { ...feature, note } : feature),
    }));

    const updateFeatureCondition = (id: string, condition: string) => setSurvey((prev) => ({
        ...prev,
        features: prev.features.map((feature) => feature.id === id
            ? { ...feature, condition: condition ? (condition as RoadSurveyFeature['condition']) : undefined }
            : feature),
    }));

    const updateFeatureChainage = (id: string, value: string) => {
        const num = Number(value);
        setSurvey((prev) => ({
            ...prev,
            features: prev.features.map((feature) => feature.id === id
                ? { ...feature, chainageM: value === '' || Number.isNaN(num) ? undefined : Math.round(num) }
                : feature),
        }));
    };

    return (
        <div className="space-y-3">
            <div ref={mapRef} className="h-[320px] w-full rounded-xl border border-slate-200 z-0 md:h-[420px]" />

            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">{gpsStatus}</p>

            {mode === 'active' && (
                <>
                    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3">
                        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-bold text-slate-600">
                            Feature type
                            <select
                                value={featureType}
                                onChange={(e) => setFeatureType(e.target.value)}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            >
                                {ROAD_SURVEY_FEATURE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                                <option value="Custom">Custom…</option>
                            </select>
                        </label>
                        {featureType === 'Custom' && (
                            <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-bold text-slate-600">
                                Custom label
                                <input
                                    value={customLabel}
                                    onChange={(e) => setCustomLabel(e.target.value)}
                                    placeholder="e.g. Slab damaged"
                                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                                />
                            </label>
                        )}
                        <label className="flex min-w-[140px] flex-col gap-1 text-xs font-bold text-slate-600">
                            Condition
                            <select
                                value={featureCondition}
                                onChange={(e) => setFeatureCondition(e.target.value)}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            >
                                <option value="">-- Not rated --</option>
                                {ROAD_SURVEY_CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </label>
                        <label className="flex min-w-[160px] flex-col gap-1 text-xs font-bold text-slate-600">
                            Feature photo (optional)
                            <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => setFeaturePhotoFile(e.target.files?.[0] || null)}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            />
                        </label>
                        <label className="flex min-w-[140px] flex-col gap-1 text-xs font-bold text-slate-600">
                            Surface condition
                            <select
                                value={surfaceCondition}
                                onChange={(e) => setSurfaceCondition(e.target.value)}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            >
                                <option value="">-- Not rated --</option>
                                <option value="Good">Good</option>
                                <option value="Fair">Fair</option>
                                <option value="Poor">Poor</option>
                            </select>
                        </label>
                        <button
                            type="button"
                            onClick={addFeatureAtLastPosition}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
                        >
                            <Plus className="h-3.5 w-3.5" /> Add at my GPS
                        </button>
                        <button
                            type="button"
                            onClick={() => setPlacing(placing ? null : 'start')}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${placing === 'start' ? 'border-emerald-400 bg-emerald-50 text-emerald-700' : 'border-slate-300 text-slate-600'}`}
                        >
                            <MapPin className="h-3.5 w-3.5" /> Set start on map
                        </button>
                        <button
                            type="button"
                            onClick={() => setPlacing(placing ? null : 'end')}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${placing === 'end' ? 'border-rose-400 bg-rose-50 text-rose-700' : 'border-slate-300 text-slate-600'}`}
                        >
                            <MapPin className="h-3.5 w-3.5" /> Set end on map
                        </button>
                        <button
                            type="button"
                            onClick={tracking ? stopTracking : startTracking}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600"
                        >
                            {tracking ? <Square className="h-3.5 w-3.5" /> : <Crosshair className="h-3.5 w-3.5" />}
                            {tracking ? 'Stop GPS' : 'Resume GPS'}
                        </button>
                        <button
                            type="button"
                            onClick={saveSurvey}
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save survey'}
                        </button>
                    </div>
                    <p className="text-xs text-slate-500">
                        Click the map to add a feature{placing ? ` or set the ${placing} point` : ''}. Track: {survey.path.length} points, {survey.features.length} features.
                    </p>
                    {survey.features.length > 0 && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                            {survey.features.map((feature, index) => (
                                <div key={feature.id} className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="w-6 font-bold text-blue-700">{index + 1}</span>
                                    <span className="font-semibold text-slate-700">{feature.label}</span>
                                    <select
                                        value={feature.condition || ''}
                                        onChange={(e) => updateFeatureCondition(feature.id, e.target.value)}
                                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                                        aria-label="Feature condition"
                                    >
                                        <option value="">Condition</option>
                                        {ROAD_SURVEY_CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                                    </select>
                                    <input
                                        type="number"
                                        min={0}
                                        value={typeof feature.chainageM === 'number' ? feature.chainageM : ''}
                                        onChange={(e) => updateFeatureChainage(feature.id, e.target.value)}
                                        placeholder="Chainage (m)"
                                        className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                                        aria-label="Chainage in meters"
                                    />
                                    <input
                                        value={feature.note || ''}
                                        onChange={(e) => updateFeatureNote(feature.id, e.target.value)}
                                        placeholder="Note (optional)"
                                        className="min-w-[160px] flex-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => removeFeature(feature.id)}
                                        className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                                        aria-label={`Remove ${feature.label}`}
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </>
            )}
            {mode === 'view' && (
                <div className="space-y-2">
                    <p className="text-xs text-slate-500">
                        {survey.path.length} GPS points · {survey.features.length} features · {roadName}
                    </p>
                    {survey.features.some((f) => f.photoUrl) && (
                        <div className="flex flex-wrap gap-2">
                            {survey.features.filter((f) => f.photoUrl).map((feature) => (
                                <a
                                    key={feature.id}
                                    href={`/api/blob?url=${encodeURIComponent(feature.photoUrl!)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                                    title={`${feature.label}${feature.condition ? ` — ${feature.condition}` : ''}${typeof feature.chainageM === 'number' ? ` — ${feature.chainageM} m` : ''}`}
                                >
                                    <Camera className="h-3.5 w-3.5" /> {feature.label}
                                </a>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
