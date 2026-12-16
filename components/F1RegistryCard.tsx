'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Route } from 'lucide-react';
import { ROAD_CATEGORIES } from '@/lib/roadRegistry';

interface LinkedRoadRef {
    _id: string;
    name: string;
    fromVillage: string;
    toVillage: string;
    hasSurvey: boolean;
    featureCount: number;
}

interface F1RoadRegistryCardProps {
    f1Id: string;
    linkedRoad: LinkedRoadRef | null;
    villages: string[];
    roadName: string;
    taluka: string;
    district: string;
    roadCategory: string;
    lengthKm: number;
    canWrite: boolean;
}

export default function F1RoadRegistryCard({
    f1Id,
    linkedRoad,
    villages,
    roadName,
    taluka,
    district,
    roadCategory,
    lengthKm,
    canWrite,
}: F1RoadRegistryCardProps) {
    const router = useRouter();
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState('');

    const handleCreate = async () => {
        setCreating(true);
        setError('');
        try {
            const category = (ROAD_CATEGORIES as readonly string[]).includes(roadCategory) ? roadCategory : '';
            const response = await fetch('/api/road-registry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: roadName || `${villages[0]} ${villages[villages.length - 1]} Road`,
                    villages,
                    f1: f1Id,
                    taluka,
                    district: district || 'Bhavnagar',
                    ...(category ? { roadCategory: category } : {}),
                    ...(lengthKm > 0 ? { lengthKm } : {}),
                }),
            });
            if (!response.ok) {
                const result = await response.json().catch(() => ({}));
                throw new Error(result.error || 'Failed to create registry road');
            }
            router.refresh();
        } catch (creationError) {
            setError(creationError instanceof Error ? creationError.message : 'Failed to create registry road');
        } finally {
            setCreating(false);
        }
    };

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
                        <Route className="w-5 h-5" />
                    </div>
                    <div>
                        <h3 className="font-bold text-slate-800">Rural Road Registry</h3>
                        <p className="text-xs text-slate-400 font-medium">GPS condition survey, structures and KML/KMZ for this road</p>
                    </div>
                </div>
                {canWrite && !linkedRoad && villages.length >= 2 && (
                    <button
                        type="button"
                        onClick={handleCreate}
                        disabled={creating}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                        <Plus className="h-3.5 w-3.5" /> {creating ? 'Creating...' : 'Create registry road'}
                    </button>
                )}
            </div>
            <div className="p-6 text-sm">
                {linkedRoad ? (
                    <div className="flex flex-wrap items-center gap-3">
                        <Link href={`/road-registry/${linkedRoad._id}`} className="font-bold text-emerald-600 hover:underline">
                            {linkedRoad.name}
                        </Link>
                        <span className="text-slate-400">{linkedRoad.fromVillage} to {linkedRoad.toVillage}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${linkedRoad.hasSurvey ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {linkedRoad.hasSurvey ? `Surveyed · ${linkedRoad.featureCount} features` : 'Survey pending'}
                        </span>
                        <Link href={`/road-registry/${linkedRoad._id}`} className="text-xs font-bold text-slate-500 hover:text-emerald-700">
                            Open in Road Registry →
                        </Link>
                    </div>
                ) : (
                    <p className="text-slate-500">
                        {villages.length >= 2
                            ? 'No registry road is linked to this F1 record yet. Create it here.'
                            : 'Select at least two route villages on this F1 record to link it to the Road Registry.'}
                    </p>
                )}
                {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}
            </div>
        </section>
    );
}
