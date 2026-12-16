'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { RoadSurveyPointLike } from '@/lib/roadSurvey';

interface MapFeature {
    lat: number;
    lng: number;
    label: string;
}

interface MobileRoadSurveyMapProps {
    path: RoadSurveyPointLike[];
    features: MapFeature[];
    lastPoint?: { lat: number; lng: number };
    onPick?: (point: { lat: number; lng: number }) => void;
}

export default function MobileRoadSurveyMap({ path, features, lastPoint, onPick }: MobileRoadSurveyMapProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layerRef = useRef<L.LayerGroup | null>(null);
    const onPickRef = useRef(onPick);
    onPickRef.current = onPick;

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return;
        const map = L.map(containerRef.current).setView([21.7, 72.15], 12);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        layerRef.current = L.layerGroup().addTo(map);
        map.on('click', (event: L.LeafletMouseEvent) => {
            onPickRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng });
        });
        mapRef.current = map;
        const timer = window.setTimeout(() => map.invalidateSize(), 100);
        return () => {
            window.clearTimeout(timer);
            map.remove();
            mapRef.current = null;
            layerRef.current = null;
        };
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        const layer = layerRef.current;
        if (!map || !layer) return;
        layer.clearLayers();
        const coords = path.map((point) => [point.lat, point.lng] as [number, number]);
        if (coords.length > 1) L.polyline(coords, { color: '#059669', weight: 4, opacity: 0.9 }).addTo(layer);
        if (coords.length > 0 && path[0].lat !== undefined) {
            L.circleMarker(coords[0], { radius: 7, color: '#047857', fillColor: '#34d399', fillOpacity: 1 })
                .bindTooltip('Start', { permanent: true }).addTo(layer);
        }
        features.forEach((feature, index) => {
            L.circleMarker([feature.lat, feature.lng], { radius: 6, color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 1 })
                .bindTooltip(`${index + 1}. ${feature.label}`).addTo(layer);
        });
        if (lastPoint) {
            L.circleMarker([lastPoint.lat, lastPoint.lng], { radius: 5, color: '#0f172a', fillColor: '#f59e0b', fillOpacity: 1 })
                .bindTooltip('My location').addTo(layer);
        }
        if (coords.length === 1) map.setView(coords[0], 16);
        if (lastPoint) map.panTo([lastPoint.lat, lastPoint.lng], { animate: false });
    }, [path, features, lastPoint]);

    return <div ref={containerRef} className="h-56 w-full rounded-xl border border-slate-200 bg-slate-100 sm:h-72" aria-label="Road survey map" />;
}
