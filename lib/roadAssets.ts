import { TRACK_ROAD_ASSET_TYPES, type NormalizedTrackRoadAsset } from './roadRegistry';
import type { RoadSurveyFeature } from './roadSurvey';

export interface RoadAssetSource {
    trackRoad?: { assets?: NormalizedTrackRoadAsset[] };
    survey?: { features?: RoadSurveyFeature[] };
}

export function featureToAsset(feature: RoadSurveyFeature): NormalizedTrackRoadAsset {
    const assetType = (TRACK_ROAD_ASSET_TYPES as readonly string[]).includes(feature.type) ? feature.type : 'Other';
    return {
        assetId: feature.id,
        assetType,
        ...(typeof feature.chainageM === 'number' ? { chainageKm: feature.chainageM / 1000 } : {}),
        ...(feature.condition ? { condition: feature.condition } : {}),
        ...(typeof feature.lat === 'number' ? { lat: feature.lat } : {}),
        ...(typeof feature.lng === 'number' ? { lng: feature.lng } : {}),
        photos: feature.photoUrl ? [{ url: feature.photoUrl }] : [],
    };
}

export function canonicalAssets(road: RoadAssetSource): NormalizedTrackRoadAsset[] {
    if (Array.isArray(road.trackRoad?.assets)) return road.trackRoad.assets;
    return (road.survey?.features ?? []).map(featureToAsset);
}

export function mergeAssets(existing: NormalizedTrackRoadAsset[], projected: NormalizedTrackRoadAsset[]): NormalizedTrackRoadAsset[] {
    const merged = [...existing];
    const seen = new Set(existing.map((asset) => asset.assetId));
    for (const asset of projected) {
        if (seen.has(asset.assetId)) continue;
        seen.add(asset.assetId);
        merged.push(asset);
    }
    return merged;
}
