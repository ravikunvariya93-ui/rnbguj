'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { RoadSurvey } from '@/lib/roadSurvey';
import { canonicalAssets, type RoadAssetSource } from '@/lib/roadAssets';

interface MapRoad extends RoadAssetSource {
    _id: string;
    name: string;
    roadCategory?: string;
    fromVillage: string;
    toVillage: string;
    survey?: RoadSurvey;
}

const CATEGORY_COLORS: Record<string, string> = {
    'MDR': '#059669',
    'ODR': '#2563eb',
    'VR': '#d97706',
    'VR NP': '#7c3aed',
    'SH': '#dc2626',
};

export default function RoadRegistryMap() {
    const mapRef = useRef<HTMLDivElement | null>(null);
    const mapObj = useRef<L.Map | null>(null);
    const searchParams = useSearchParams();
    const [unsurveyed, setUnsurveyed] = useState(0);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!mapRef.current || mapObj.current) return;
        const map = L.map(mapRef.current).setView([21.7, 72.15], 9);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        mapObj.current = map;
        const timer = setTimeout(() => map.invalidateSize(), 200);

        const params = new URLSearchParams(searchParams.toString());
        params.set('includePath', '1');
        params.set('limit', '1000');
        params.set('page', '1');
        params.delete('sort');
        params.delete('order');

        let cancelled = false;
        fetch(`/api/road-registry?${params.toString()}`)
            .then((res) => res.json())
            .then((data) => {
                if (cancelled) return;
                if (!data?.success) throw new Error(data?.error || 'Failed to load roads');
                const roads: MapRoad[] = data.data.roads || [];
                setUnsurveyed(roads.filter((r) => !r.survey).length);

                const bounds: L.LatLngTuple[] = [];
                for (const road of roads) {
                    const survey = road.survey;
                    if (!survey) continue;
                    const color = CATEGORY_COLORS[road.roadCategory || ''] || '#334155';

                    if (survey.path.length > 1) {
                        const line = survey.path.map((p) => [p.lat, p.lng] as L.LatLngTuple);
                        const polyline = L.polyline(line, { color, weight: 4, opacity: 0.85 }).addTo(map);
                        polyline.bindPopup(
                            `<strong>${road.name}</strong><br>${road.fromVillage} to ${road.toVillage}<br><a href="/road-registry/${road._id}">Open in Road Registry</a>`
                        );
                        line.forEach((c) => bounds.push(c));
                    }

                    ([['Start', survey.start], ['End', survey.end]] as const).forEach(([label, endpoint]) => {
                        if (typeof endpoint.lat !== 'number' || typeof endpoint.lng !== 'number') return;
                        const marker = L.circleMarker([endpoint.lat, endpoint.lng], {
                            radius: 6,
                            color,
                            fillColor: color,
                            fillOpacity: 0.9,
                        }).addTo(map);
                        marker.bindTooltip(`${label}: ${endpoint.village}`);
                        bounds.push([endpoint.lat, endpoint.lng]);
                    });

                    canonicalAssets(road).forEach((asset) => {
                        if (typeof asset.lat !== 'number' || typeof asset.lng !== 'number') return;
                        const desc = [asset.condition ? `Condition: ${asset.condition}` : '', typeof asset.chainageKm === 'number' ? `Chainage: ${asset.chainageKm.toFixed(3)} km` : '']
                            .filter(Boolean).join('<br>');
                        L.circleMarker([asset.lat, asset.lng], {
                            radius: 4,
                            color: '#1d4ed8',
                            fillColor: '#60a5fa',
                            fillOpacity: 0.9,
                        }).bindTooltip(`${asset.assetType}${desc ? `<br>${desc}` : ''}`).addTo(map);
                    });
                }

                if (bounds.length > 0) {
                    map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40] });
                }
            })
            .catch((err) => {
                if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load division map');
            });

        return () => {
            cancelled = true;
            clearTimeout(timer);
            map.remove();
            mapObj.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="space-y-2">
            <div ref={mapRef} className="h-[380px] w-full rounded-xl border border-slate-200 z-0" />
            {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
            <p className="text-xs text-slate-500">
                Showing surveyed roads with GPS alignment. {unsurveyed > 0 ? `${unsurveyed} road(s) in the registry have no survey yet.` : ''}
            </p>
            <div className="flex flex-wrap gap-3 text-xs text-slate-600">
                {Object.entries(CATEGORY_COLORS).map(([category, color]) => (
                    <span key={category} className="inline-flex items-center gap-1.5">
                        <span className="inline-block h-1.5 w-6 rounded" style={{ backgroundColor: color }} /> {category}
                    </span>
                ))}
            </div>
            <p className="sr-only">Division map of surveyed registry roads. Open a road from the table below for details.</p>
            <noscript><Link href="/road-registry">Road Registry list</Link></noscript>
        </div>
    );
}
