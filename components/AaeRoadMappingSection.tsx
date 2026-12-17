'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Download, FileArchive, MapPinned } from 'lucide-react';
import VillageOptionPicker from '@/components/VillageOptionPicker';
import { buildRegistryKml, buildRoadSurveyKml, downloadKml, downloadKmz } from '@/lib/kml';
import type { ViaWaypoint } from '@/lib/kml';
import type { NormalizedTrackRoadAsset } from '@/lib/roadRegistry';
import type { RoadSurvey } from '@/lib/roadSurvey';

const AaeRoadMap = dynamic(() => import('@/components/AaeRoadMap'), {
    ssr: false,
    loading: () => <p className="py-8 text-center text-sm italic text-slate-400">Loading road map…</p>,
});

interface AaeRoadMappingSectionProps {
    roadId: string;
    roadName: string;
    context: string;
    startVillage: string;
    endVillage: string;
    initialSurvey?: RoadSurvey;
    assets?: NormalizedTrackRoadAsset[];
    surfaceCondition?: string;
    canWrite: boolean;
    viaWaypoints?: ViaWaypoint[];
    children?: ReactNode;
}

export default function AaeRoadMappingSection({
    roadId,
    roadName,
    context,
    startVillage: initialStart,
    endVillage: initialEnd,
    initialSurvey,
    assets = [],
    surfaceCondition,
    canWrite,
    viaWaypoints,
    children,
}: AaeRoadMappingSectionProps) {
    const router = useRouter();
    const [survey, setSurvey] = useState<RoadSurvey | undefined>(initialSurvey);
    const [currentSurfaceCondition, setCurrentSurfaceCondition] = useState(surfaceCondition || '');
    const [startVillage, setStartVillage] = useState(initialStart || '');
    const [endVillage, setEndVillage] = useState(initialEnd || '');
    const [mapState, setMapState] = useState<{ mode: 'active' | 'view'; key: number } | null>(null);
    const [notice, setNotice] = useState('');

    useEffect(() => {
        setSurvey(initialSurvey);
    }, [initialSurvey]);

    useEffect(() => {
        setCurrentSurfaceCondition(surfaceCondition || '');
    }, [surfaceCondition]);

    useEffect(() => {
        setStartVillage(initialStart || '');
        setEndVillage(initialEnd || '');
    }, [initialStart, initialEnd]);

    const openMap = (mode: 'active' | 'view') => {
        setNotice('');
        setMapState({ mode, key: Date.now() });
    };

    const handleSaved = (saved: RoadSurvey, savedSurfaceCondition: string) => {
        setSurvey(saved);
        setCurrentSurfaceCondition(savedSurfaceCondition);
        setMapState({ mode: 'view', key: Date.now() });
        setNotice('Road survey saved.');
        router.refresh();
    };

    const fileBaseName = () => `${roadName || 'road'}-${startVillage || survey?.start.village || ''}-${endVillage || survey?.end.village || ''}`
        .trim().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 100) || 'road-survey';

    const buildKml = () => survey
        ? buildRoadSurveyKml(survey, roadName, viaWaypoints, assets)
        : buildRegistryKml([{ name: roadName, assets, viaWaypoints }]);

    const handleDownloadKml = () => {
        if (!survey && assets.length === 0) return;
        downloadKml(buildKml(), `${fileBaseName()}.kml`);
    };

    const handleDownloadKmz = async () => {
        if (!survey && assets.length === 0) return;
        await downloadKmz(buildKml(), `${fileBaseName()}.kmz`);
    };

    return (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden transition-all duration-300 hover:shadow-md">
            <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                        <MapPinned className="w-5 h-5" />
                    </div>
                    <div>
                        <h3 className="font-bold text-slate-800">AAE Condition Survey &amp; KML</h3>
                        <p className="text-xs text-slate-400 font-medium">Record road alignment, structures and condition for Google Earth</p>
                    </div>
                </div>
                {(survey || assets.length > 0) && (
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={handleDownloadKml}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                            <Download className="h-3.5 w-3.5" /> Download KML
                        </button>
                        <button
                            type="button"
                            onClick={handleDownloadKmz}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                            <FileArchive className="h-3.5 w-3.5" /> Download KMZ
                        </button>
                    </div>
                )}
            </div>

            <div className="p-6 space-y-4">
                {canWrite && (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                            Start village
                            <VillageOptionPicker mode="single" value={startVillage} onChange={setStartVillage} />
                        </label>
                        <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                            End village
                            <VillageOptionPicker mode="single" value={endVillage} onChange={setEndVillage} />
                        </label>
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    {canWrite && (
                        <button
                            type="button"
                            disabled={!startVillage || !endVillage || startVillage === endVillage}
                            onClick={() => {
                                if (survey && !window.confirm('Starting a new survey will replace the saved survey for this road. Continue?')) return;
                                openMap('active');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            <MapPinned className="h-3.5 w-3.5" /> {survey ? 'Start new survey' : 'Start road mapping'}
                        </button>
                    )}
                    {survey && (
                        <button
                            type="button"
                            onClick={() => openMap('view')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                            View on map
                        </button>
                    )}
                </div>

                {children && <div className="border-t border-slate-200 pt-5">{children}</div>}

                {notice && <p className="text-xs font-semibold text-emerald-700">{notice}</p>}

                {mapState && (
                    <AaeRoadMap
                        key={mapState.key}
                        roadId={roadId}
                        roadName={roadName}
                        context={context}
                        startVillage={survey && mapState.mode === 'view' ? survey.start.village : startVillage}
                        endVillage={survey && mapState.mode === 'view' ? survey.end.village : endVillage}
                        mode={mapState.mode}
                        initialSurvey={mapState.mode === 'view' ? survey : undefined}
                        surfaceCondition={currentSurfaceCondition}
                        onSaved={handleSaved}
                    />
                )}

                {!survey && !canWrite && (
                    <p className="text-xs text-slate-500">No road survey has been recorded for this road yet.</p>
                )}
                {survey && !mapState?.mode && (
                    <p className="text-xs text-slate-500">Surveyed by {survey.authorName || 'AAE'} · {survey.path.length} GPS points · {assets.length > 0 ? assets.length : survey.features.length} assets</p>
                )}
            </div>
        </div>
    );
}
