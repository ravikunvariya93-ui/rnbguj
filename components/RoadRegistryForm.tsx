'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import WorkRouteEndpointsField from '@/components/WorkRouteEndpointsField';
import { ROAD_CATEGORIES, ROAD_SCHEMES, ROAD_SURFACE_TYPES, SUB_DIVISIONS, TALUKAS } from '@/lib/roadRegistry';

export interface RoadFormInitial {
    _id?: string;
    name?: string;
    villages?: string[];
    routeVillages?: string[];
    viaVillages?: string[];
    fromVillage?: string;
    toVillage?: string;
    district?: string;
    taluka?: string;
    subDivision?: string;
    roadCategory?: string;
    lengthKm?: number | string;
    widthM?: number | string;
    surfaceType?: string;
    surfaceCondition?: string;
    constructedYear?: number | string;
    contractorName?: string;
    scheme?: string;
    lastTreatmentYear?: number | string;
    surveyorName?: string;
    surveyorDesignation?: string;
    remarks?: string;
    approvedWork?: string;
}

function deriveRouteVillages(initial: RoadFormInitial): string[] {
    if (Array.isArray(initial.villages) && initial.villages.length > 0) return initial.villages;
    if (Array.isArray(initial.routeVillages) && initial.routeVillages.length > 0) return initial.routeVillages;
    return [initial.fromVillage, ...(initial.viaVillages || []), initial.toVillage].filter((v): v is string => !!v);
}

interface RoadRegistryFormProps {
    initialData?: RoadFormInitial;
    isEditing?: boolean;
}

export default function RoadRegistryForm({ initialData = {}, isEditing = false }: RoadRegistryFormProps) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [form, setForm] = useState({
        name: initialData.name || '',
        villages: deriveRouteVillages(initialData),
        fromVillage: initialData.fromVillage || '',
        toVillage: initialData.toVillage || '',
        district: initialData.district || 'Bhavnagar',
        taluka: initialData.taluka || '',
        subDivision: initialData.subDivision || '',
        roadCategory: initialData.roadCategory || '',
        lengthKm: initialData.lengthKm?.toString() || '',
        widthM: initialData.widthM?.toString() || '',
        surfaceType: initialData.surfaceType || '',
        surfaceCondition: initialData.surfaceCondition || '',
        constructedYear: initialData.constructedYear?.toString() || '',
        contractorName: initialData.contractorName || '',
        scheme: initialData.scheme || '',
        lastTreatmentYear: initialData.lastTreatmentYear?.toString() || '',
        surveyorName: initialData.surveyorName || '',
        surveyorDesignation: initialData.surveyorDesignation || '',
        remarks: initialData.remarks || '',
        approvedWork: typeof initialData.approvedWork === 'string' ? initialData.approvedWork : '',
    });

    const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
        setForm((prev) => ({ ...prev, [key]: e.target.value }));

    const setVillages = (villages: string[]) => setForm((prev) => ({
        ...prev,
        villages,
        fromVillage: villages[0] || '',
        toVillage: villages[villages.length - 1] || '',
    }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.name.trim() || form.villages.length < 2) {
            setError('Road name, start village and end village are required.');
            return;
        }
        if (form.villages[0] === form.villages[form.villages.length - 1]) {
            setError('Start village and end village must be different.');
            return;
        }
        setLoading(true);
        setError('');
        try {
            const payload = {
                ...form,
                name: form.name.trim(),
                lengthKm: form.lengthKm === '' ? undefined : Number(form.lengthKm),
                widthM: form.widthM === '' ? undefined : Number(form.widthM),
                constructedYear: form.constructedYear === '' ? undefined : Number(form.constructedYear),
                lastTreatmentYear: form.lastTreatmentYear === '' ? undefined : Number(form.lastTreatmentYear),
                approvedWork: form.approvedWork || undefined,
            };
            const url = isEditing ? `/api/road-registry/${initialData._id}` : '/api/road-registry';
            const res = await fetch(url, {
                method: isEditing ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data?.error || 'Failed to save road');
            const roadId = data.data?._id || initialData._id;
            router.push(roadId ? `/road-registry/${roadId}` : '/road-registry');
            router.refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error saving road. Please try again.');
            setLoading(false);
        }
    };

    const inputClass = 'mt-1 block w-full rounded-md border border-gray-300 p-2 text-sm shadow-sm';
    const labelClass = 'block text-sm font-medium text-gray-700';

    return (
        <form onSubmit={handleSubmit} className="space-y-6 rounded-lg bg-white p-8 shadow">
            {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-6">
                <div className="sm:col-span-6">
                    <label htmlFor="name" className={labelClass}>Road Name *</label>
                    <input id="name" value={form.name} onChange={set('name')} placeholder="e.g. Chada Ningala Road" className={inputClass} required />
                </div>
                <div className="sm:col-span-6">
                    <label className={labelClass}>Route Villages *</label>
                    <p className="mt-1 text-xs text-slate-400">Add villages in route order — Start, Via, End.</p>
                    <div className="mt-2">
                        <WorkRouteEndpointsField
                            value={form.villages}
                            onChange={setVillages}
                            fallbackTaluka={form.taluka}
                        />
                    </div>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="district" className={labelClass}>District</label>
                    <input id="district" value={form.district} onChange={set('district')} className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="taluka" className={labelClass}>Taluka</label>
                    <select id="taluka" value={form.taluka} onChange={set('taluka')} className={inputClass}>
                        <option value="">-- Select Taluka --</option>
                        {TALUKAS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="subDivision" className={labelClass}>Sub Division</label>
                    <select id="subDivision" value={form.subDivision} onChange={set('subDivision')} className={inputClass}>
                        <option value="">-- Select Sub Division --</option>
                        {SUB_DIVISIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="roadCategory" className={labelClass}>Road Category</label>
                    <select id="roadCategory" value={form.roadCategory} onChange={set('roadCategory')} className={inputClass}>
                        <option value="">-- Select --</option>
                        {ROAD_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="lengthKm" className={labelClass}>Length (Km)</label>
                    <input id="lengthKm" type="number" step="0.001" min={0} value={form.lengthKm} onChange={set('lengthKm')} placeholder="e.g. 2.500" className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="widthM" className={labelClass}>Width (m)</label>
                    <input id="widthM" type="number" step="0.1" min={0} value={form.widthM} onChange={set('widthM')} placeholder="e.g. 3.0" className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="surfaceType" className={labelClass}>Surface Type</label>
                    <select id="surfaceType" value={form.surfaceType} onChange={set('surfaceType')} className={inputClass}>
                        <option value="">-- Select --</option>
                        {ROAD_SURFACE_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="surfaceCondition" className={labelClass}>Surface Condition</label>
                    <select id="surfaceCondition" value={form.surfaceCondition} onChange={set('surfaceCondition')} className={inputClass}>
                        <option value="">-- Not rated --</option>
                        <option value="Good">Good</option>
                        <option value="Fair">Fair</option>
                        <option value="Poor">Poor</option>
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="constructedYear" className={labelClass}>Year Built</label>
                    <input id="constructedYear" type="number" min={1900} max={2100} value={form.constructedYear} onChange={set('constructedYear')} placeholder="e.g. 2021" className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="contractorName" className={labelClass}>Contractor</label>
                    <input id="contractorName" value={form.contractorName} onChange={set('contractorName')} className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="scheme" className={labelClass}>Scheme</label>
                    <select id="scheme" value={form.scheme} onChange={set('scheme')} className={inputClass}>
                        <option value="">-- Select --</option>
                        {ROAD_SCHEMES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                </div>
                <div className="sm:col-span-2">
                    <label htmlFor="lastTreatmentYear" className={labelClass}>Last Treatment Year</label>
                    <input id="lastTreatmentYear" type="number" min={1900} max={2100} value={form.lastTreatmentYear} onChange={set('lastTreatmentYear')} className={inputClass} />
                </div>
                <div className="sm:col-span-3">
                    <label htmlFor="surveyorName" className={labelClass}>Surveyor Name</label>
                    <input id="surveyorName" value={form.surveyorName} onChange={set('surveyorName')} className={inputClass} />
                </div>
                <div className="sm:col-span-3">
                    <label htmlFor="surveyorDesignation" className={labelClass}>Surveyor Designation</label>
                    <input id="surveyorDesignation" value={form.surveyorDesignation} onChange={set('surveyorDesignation')} className={inputClass} />
                </div>
                <div className="sm:col-span-6">
                    <label htmlFor="remarks" className={labelClass}>Remarks</label>
                    <textarea id="remarks" rows={3} value={form.remarks} onChange={set('remarks')} className={inputClass} />
                </div>
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-5">
                <Link href="/road-registry" className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50">
                    Cancel
                </Link>
                <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {loading ? 'Saving…' : isEditing ? 'Save Road' : 'Add Road'}
                </button>
            </div>
        </form>
    );
}
