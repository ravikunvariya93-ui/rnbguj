'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    ArrowLeft, Briefcase, CalendarClock, CheckCircle2, Edit2, Loader2, Plus, Route, Save, Trash2, Wrench, XCircle,
} from 'lucide-react';
import WorkRouteEndpointsField from '@/components/WorkRouteEndpointsField';
import AaeRoadMappingSection from '@/components/AaeRoadMappingSection';
import KmlImportPanel from '@/components/KmlImportPanel';
import TrackRoadForm from '@/components/TrackRoadForm';
import { MAINTENANCE_TYPES, ROAD_CATEGORIES, ROAD_SCHEMES, ROAD_SURFACE_TYPES, SUB_DIVISIONS, TALUKAS } from '@/lib/roadRegistry';
import type { RoadAgreement } from '@/lib/roadAgreement';
import { canonicalAssets, type RoadAssetSource } from '@/lib/roadAssets';
import type { RoadSurvey } from '@/lib/roadSurvey';
import type { ViaWaypoint } from '@/lib/kml';

interface MaintenanceEntry {
    _id: string;
    date: string;
    type: string;
    agency: string;
    amount?: number;
    remarks?: string;
}

interface RoadDoc {
    _id: string;
    name: string;
    fromVillage: string;
    toVillage: string;
    routeVillages?: string[];
    viaVillages?: string[];
    district?: string;
    taluka?: string;
    subDivision?: string;
    roadCategory?: string;
    lengthKm?: number;
    widthM?: number;
    surfaceType?: string;
    surfaceCondition?: string;
    constructedYear?: number;
    contractorName?: string;
    scheme?: string;
    lastTreatmentYear?: number;
    surveyorName?: string;
    surveyorDesignation?: string;
    remarks?: string;
    approvedWork?: string;
    f1?: string;
    survey?: RoadSurvey;
    surveyedBy?: string;
    surveyedAt?: string;
    importedKmlFileName?: string;
    importedKmlAt?: string;
    trackRoad?: Parameters<typeof TrackRoadForm>[0]['initialTrackRoad'];
    hasSurvey?: boolean;
    featureCount?: number;
    maintenance?: MaintenanceEntry[];
}

interface LinkedRecordRef {
    _id: string;
    title: string;
    kind: 'f1' | 'approved-works';
    detail?: string;
}

interface RoadRegistryDetailClientProps {
    roadId: string;
    road: RoadDoc;
    linkedRecord: LinkedRecordRef | null;
    relatedRecords: LinkedRecordRef[];
    canWrite: boolean;
    viaWaypoints?: ViaWaypoint[];
    agreement: RoadAgreement | null;
}

function deriveRouteVillages(r: { routeVillages?: string[]; fromVillage?: string; toVillage?: string; viaVillages?: string[] }): string[] {
    if (Array.isArray(r.routeVillages) && r.routeVillages.length > 0) return r.routeVillages;
    return [r.fromVillage, ...(r.viaVillages || []), r.toVillage].filter((v): v is string => !!v);
}

export default function RoadRegistryDetailClient({ roadId, road: initialRoad, linkedRecord, relatedRecords, canWrite, viaWaypoints, agreement }: RoadRegistryDetailClientProps) {
    const router = useRouter();
    const road = initialRoad;
    const [editing, setEditing] = useState(false);
    const [loading, setLoading] = useState(false);
    const [toast, setToast] = useState<{ visible: boolean; type: 'success' | 'error'; message: string }>({ visible: false, type: 'success', message: '' });
    const [form, setForm] = useState(() => ({ ...initialRoad, villages: deriveRouteVillages(initialRoad) }));
    const [maintForm, setMaintForm] = useState<{ date: string; type: string; agency: string; amount: string; remarks: string }>({ date: '', type: MAINTENANCE_TYPES[0], agency: '', amount: '', remarks: '' });
    const [maintSaving, setMaintSaving] = useState(false);

    const showToast = (type: 'success' | 'error', message: string) => {
        setToast({ visible: true, type, message });
        setTimeout(() => setToast({ visible: false, type, message: '' }), 3000);
    };

    const set = (key: string, value: string | number) => setForm((prev) => ({ ...prev, [key]: value }));

    const setVillages = (villages: string[]) => setForm((prev) => ({
        ...prev,
        villages,
        fromVillage: villages[0] || '',
        toVillage: villages[villages.length - 1] || '',
    }));

    const startEdit = () => {
        setForm({ ...road, villages: deriveRouteVillages(road) });
        setEditing(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const numericOrUndefined = (v: number | string | undefined | null) =>
                v === undefined || v === null || v === '' ? undefined : Number(v);
            const payload = {
                name: form.name,
                villages: form.villages,
                fromVillage: form.fromVillage,
                toVillage: form.toVillage,
                district: form.district || 'Bhavnagar',
                taluka: form.taluka || '',
                subDivision: form.subDivision || '',
                roadCategory: form.roadCategory || '',
                lengthKm: numericOrUndefined(form.lengthKm),
                widthM: numericOrUndefined(form.widthM),
                surfaceType: form.surfaceType || '',
                surfaceCondition: form.surfaceCondition || '',
                constructedYear: numericOrUndefined(form.constructedYear),
                contractorName: form.contractorName || '',
                scheme: form.scheme || '',
                lastTreatmentYear: numericOrUndefined(form.lastTreatmentYear),
                surveyorName: form.surveyorName || '',
                surveyorDesignation: form.surveyorDesignation || '',
                remarks: form.remarks || '',
                approvedWork: form.approvedWork || undefined,
                f1: form.f1 || undefined,
            };
            const res = await fetch(`/api/road-registry/${roadId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data?.error || 'Failed to save road');
            showToast('success', 'Road details saved!');
            setEditing(false);
            router.refresh();
        } catch (err) {
            showToast('error', err instanceof Error ? err.message : 'Failed to save road');
        } finally {
            setLoading(false);
        }
    };

    const saveMaintenance = async (e: React.FormEvent) => {
        e.preventDefault();
        setMaintSaving(true);
        try {
            const date = maintForm.date ? new Date(`${maintForm.date}T00:00:00`).toISOString() : new Date().toISOString();
            const res = await fetch(`/api/road-registry/${roadId}/maintenance`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    date,
                    type: maintForm.type,
                    agency: maintForm.agency.trim(),
                    amount: maintForm.amount === '' ? undefined : Number(maintForm.amount),
                    remarks: maintForm.remarks || undefined,
                }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.success) throw new Error(data?.error || 'Failed to add maintenance entry');
            showToast('success', 'Maintenance entry added!');
            setMaintForm({ date: '', type: MAINTENANCE_TYPES[0], agency: '', amount: '', remarks: '' });
            router.refresh();
        } catch (err) {
            showToast('error', err instanceof Error ? err.message : 'Failed to add maintenance entry');
        } finally {
            setMaintSaving(false);
        }
    };

    const deleteMaintenance = async (entryId: string) => {
        if (!confirm('Delete this maintenance entry?')) return;
        try {
            const res = await fetch(`/api/road-registry/${roadId}/maintenance/${entryId}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete entry');
            showToast('success', 'Maintenance entry deleted!');
            router.refresh();
        } catch {
            showToast('error', 'Failed to delete entry');
        }
    };

    const deleteRoad = async () => {
        if (!confirm('Delete this road from the registry? This cannot be undone.')) return;
        try {
            const res = await fetch(`/api/road-registry/${roadId}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete road');
            router.push('/road-registry');
            router.refresh();
        } catch {
            showToast('error', 'Failed to delete road');
        }
    };

    const inputClass = 'excel-cell-input';
    const selectClass = 'excel-cell-select bg-white';
    const formatAgreementDate = (value: string) => value
        ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })
        : '-';

    return (
        <div className="space-y-6">
            {toast.visible && (
                <div className={`fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-4 rounded-xl shadow-lg border ${
                    toast.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'
                }`}>
                    {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-500" /> : <XCircle className="w-5 h-5 text-red-500" />}
                    <span className="text-sm font-medium">{toast.message}</span>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Link href="/road-registry" className="p-2 hover:bg-emerald-700 bg-emerald-700/40 text-white rounded-xl transition-all border border-emerald-400/40 bg-emerald-600" title="Back to Road Registry">
                        <ArrowLeft className="w-4 h-4" />
                    </Link>
                    <div>
                        <h1 className="text-lg font-bold text-slate-800">{road.name}</h1>
                        <p className="text-xs text-slate-400">
                            {road.fromVillage} to {road.toVillage} · {road.taluka || '-'} · {road.roadCategory || 'Rural Road'}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${road.hasSurvey ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                        {road.hasSurvey ? 'Surveyed' : 'Survey pending'}
                    </span>
                    {canWrite && !editing && (
                        <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50">
                            <Edit2 className="h-3.5 w-3.5" /> Edit Road
                        </button>
                    )}
                </div>
            </div>

            {canWrite && (
                <KmlImportPanel
                    roadId={roadId}
                    importedFileName={road.importedKmlFileName}
                    importedAt={road.importedKmlAt}
                />
            )}

            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Route className="w-5 h-5" /></div>
                    <div>
                        <h3 className="font-bold text-slate-800">Road Identity</h3>
                        <p className="text-xs text-slate-400 font-medium">Master register details for this road</p>
                    </div>
                </div>
                <div className="p-6">
                    {editing ? (
                        <form onSubmit={handleSave} className="space-y-4">
                            <div className="overflow-x-auto">
                                <table className="excel-table">
                                    <tbody>
                                        <tr>
                                            <td className="excel-label">Road Name *</td>
                                            <td className="excel-value" colSpan={3}>
                                                <input value={form.name} onChange={(e) => set('name', e.target.value)} required className={inputClass} />
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Route Villages *</td>
                                            <td className="excel-value" colSpan={3}>
                                                <WorkRouteEndpointsField
                                                    value={form.villages || []}
                                                    onChange={setVillages}
                                                    fallbackTaluka={form.taluka || form.subDivision}
                                                />
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">District</td>
                                            <td className="excel-value"><input value={form.district || ''} onChange={(e) => set('district', e.target.value)} className={inputClass} /></td>
                                            <td className="excel-label">Taluka</td>
                                            <td className="excel-value">
                                                <select value={form.taluka || ''} onChange={(e) => set('taluka', e.target.value)} className={selectClass}>
                                                    <option value="">-- Select --</option>
                                                    {TALUKAS.map((t) => <option key={t} value={t}>{t}</option>)}
                                                </select>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Sub Division</td>
                                            <td className="excel-value">
                                                <select value={form.subDivision || ''} onChange={(e) => set('subDivision', e.target.value)} className={selectClass}>
                                                    <option value="">-- Select --</option>
                                                    {SUB_DIVISIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                                                </select>
                                            </td>
                                            <td className="excel-label">Category</td>
                                            <td className="excel-value">
                                                <select value={form.roadCategory || ''} onChange={(e) => set('roadCategory', e.target.value)} className={selectClass}>
                                                    <option value="">-- Select --</option>
                                                    {ROAD_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                                                </select>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Length / Width</td>
                                            <td className="excel-value">
                                                <div className="flex gap-2">
                                                    <input type="number" step="0.001" min={0} value={form.lengthKm ?? ''} onChange={(e) => set('lengthKm', e.target.value)} placeholder="Km" className={inputClass} />
                                                    <input type="number" step="0.1" min={0} value={form.widthM ?? ''} onChange={(e) => set('widthM', e.target.value)} placeholder="m" className={inputClass} />
                                                </div>
                                            </td>
                                            <td className="excel-label">Surface</td>
                                            <td className="excel-value">
                                                <select value={form.surfaceType || ''} onChange={(e) => set('surfaceType', e.target.value)} className={selectClass}>
                                                    <option value="">-- Select --</option>
                                                    {ROAD_SURFACE_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
                                                </select>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Surface Condition</td>
                                            <td className="excel-value">
                                                <select value={form.surfaceCondition || ''} onChange={(e) => set('surfaceCondition', e.target.value)} className={selectClass}>
                                                    <option value="">-- Not rated --</option>
                                                    <option value="Good">Good</option>
                                                    <option value="Fair">Fair</option>
                                                    <option value="Poor">Poor</option>
                                                </select>
                                            </td>
                                            <td className="excel-label">Year Built</td>
                                            <td className="excel-value"><input type="number" min={1900} max={2100} value={form.constructedYear ?? ''} onChange={(e) => set('constructedYear', e.target.value)} className={inputClass} /></td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Contractor</td>
                                            <td className="excel-value" colSpan={3}><input value={form.contractorName || ''} onChange={(e) => set('contractorName', e.target.value)} className={inputClass} /></td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Scheme</td>
                                            <td className="excel-value">
                                                <select value={form.scheme || ''} onChange={(e) => set('scheme', e.target.value)} className={selectClass}>
                                                    <option value="">-- Select --</option>
                                                    {ROAD_SCHEMES.map((s) => <option key={s} value={s}>{s}</option>)}
                                                </select>
                                            </td>
                                            <td className="excel-label">Last Treatment Year</td>
                                            <td className="excel-value"><input type="number" min={1900} max={2100} value={form.lastTreatmentYear ?? ''} onChange={(e) => set('lastTreatmentYear', e.target.value)} className={inputClass} /></td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Surveyor Name</td>
                                            <td className="excel-value"><input value={form.surveyorName || ''} onChange={(e) => set('surveyorName', e.target.value)} className={inputClass} /></td>
                                            <td className="excel-label">Designation</td>
                                            <td className="excel-value"><input value={form.surveyorDesignation || ''} onChange={(e) => set('surveyorDesignation', e.target.value)} className={inputClass} /></td>
                                        </tr>
                                        <tr>
                                            <td className="excel-label">Remarks</td>
                                            <td className="excel-value" colSpan={3}><textarea rows={2} value={form.remarks || ''} onChange={(e) => set('remarks', e.target.value)} className={inputClass} /></td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <div className="flex flex-wrap justify-between gap-2 pt-2">
                                <button type="button" onClick={deleteRoad} className="inline-flex items-center gap-1 px-4 py-2 border border-rose-200 text-rose-600 rounded-xl text-sm font-semibold hover:bg-rose-50">
                                    <Trash2 className="w-4 h-4" /> Delete Road
                                </button>
                                <div className="flex gap-2">
                                    <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold">Cancel</button>
                                    <button type="submit" disabled={loading} className="px-5 py-2 bg-[#107c41] text-white rounded-xl text-sm font-semibold hover:bg-[#0f5b30] flex items-center gap-2 disabled:opacity-60">
                                        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Changes
                                    </button>
                                </div>
                            </div>
                        </form>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="excel-table">
                                <tbody>
                                    <tr>
                                        <td className="excel-label">Route Villages</td>
                                        <td className="excel-value">{deriveRouteVillages(road).join(' → ') || '-'}</td>
                                        <td className="excel-label">District / Taluka</td>
                                        <td className="excel-value">{road.district || '-'} / {road.taluka || '-'}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Sub Division</td>
                                        <td className="excel-value">{road.subDivision || '-'}</td>
                                        <td className="excel-label">Category</td>
                                        <td className="excel-value">{road.roadCategory || '-'}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Length / Width</td>
                                        <td className="excel-value">{typeof road.lengthKm === 'number' ? `${road.lengthKm} km` : '-'} / {typeof road.widthM === 'number' ? `${road.widthM} m` : '-'}</td>
                                        <td className="excel-label">Surface</td>
                                        <td className="excel-value">{road.surfaceType || '-'} {road.surfaceCondition ? `(${road.surfaceCondition})` : ''}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Year Built</td>
                                        <td className="excel-value">{road.constructedYear || '-'}</td>
                                        <td className="excel-label">Contractor</td>
                                        <td className="excel-value">{road.contractorName || '-'}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Scheme</td>
                                        <td className="excel-value">{road.scheme || '-'}</td>
                                        <td className="excel-label">Last Treatment Year</td>
                                        <td className="excel-value">{road.lastTreatmentYear || '-'}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Remarks</td>
                                        <td className="excel-value" colSpan={3}>{road.remarks || '-'}</td>
                                    </tr>
                                    <tr>
                                        <td className="excel-label">Surveyed By</td>
                                        <td className="excel-value" colSpan={3}>
                                            {road.surveyorName || road.surveyedBy || road.survey?.authorName || '-'}
                                            {road.surveyorDesignation || road.survey?.authorDesignation ? ` (${road.surveyorDesignation || road.survey?.authorDesignation})` : ''}
                                            {road.surveyedAt ? ` · ${new Date(road.surveyedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}` : ''}
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {(linkedRecord || relatedRecords.length > 0) && (
                <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                    <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center gap-3">
                        <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Briefcase className="w-5 h-5" /></div>
                        <div>
                            <h3 className="font-bold text-slate-800">Linked Records</h3>
                            <p className="text-xs text-slate-400 font-medium">F1 and approved records for this road</p>
                        </div>
                    </div>
                    <div className="p-6 space-y-2 text-sm">
                        {linkedRecord && (
                            <div>
                                <span className="text-slate-400 font-medium">Linked: </span>
                                <Link
                                    href={linkedRecord.kind === 'f1' ? `/f1/${linkedRecord._id}` : `/approved-works/${linkedRecord._id}`}
                                    className="font-semibold text-emerald-600 hover:underline"
                                >
                                    {linkedRecord.title}
                                </Link>
                                {linkedRecord.detail && <span className="text-slate-400"> · {linkedRecord.detail}</span>}
                            </div>
                        )}
                        {relatedRecords.filter((record) => record._id !== linkedRecord?._id).map((record) => (
                            <div key={record._id}>
                                <span className="text-slate-400 font-medium">Related: </span>
                                <Link
                                    href={record.kind === 'f1' ? `/f1/${record._id}` : `/approved-works/${record._id}`}
                                    className="font-semibold text-emerald-600 hover:underline"
                                >
                                    {record.title}
                                </Link>
                                {record.detail && <span className="text-slate-400"> · {record.detail}</span>}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><CalendarClock className="w-5 h-5" /></div>
                    <div>
                        <h3 className="font-bold text-slate-800">Agreement &amp; Construction</h3>
                        <p className="text-xs text-slate-400 font-medium">Linked work order and construction details</p>
                    </div>
                </div>
                <div className="p-6">
                    {agreement ? (
                        <div className="space-y-3 text-sm">
                            <div className="grid gap-2 sm:grid-cols-2">
                                <p><span className="text-slate-400 font-medium">Agreement No.: </span><span className="font-semibold text-slate-700">{agreement.agreementNo || '-'}</span></p>
                                <p><span className="text-slate-400 font-medium">Agreement Year: </span><span className="font-semibold text-slate-700">{agreement.agreementYear || '-'}</span></p>
                                <p><span className="text-slate-400 font-medium">Agreement Date: </span><span className="font-semibold text-slate-700">{formatAgreementDate(agreement.agreementDate)}</span></p>
                                <p><span className="text-slate-400 font-medium">Work Order Date: </span><span className="font-semibold text-slate-700">{formatAgreementDate(agreement.workOrderDate)}</span></p>
                                <p><span className="text-slate-400 font-medium">Construction Start: </span><span className="font-semibold text-slate-700">{formatAgreementDate(agreement.timeLimitStartsFrom)}</span></p>
                                <p><span className="text-slate-400 font-medium">Construction End: </span><span className="font-semibold text-slate-700">{formatAgreementDate(agreement.stipulatedCompletionDate)}</span></p>
                                <p><span className="text-slate-400 font-medium">Contractor: </span><span className="font-semibold text-slate-700">{agreement.contractorName || '-'}</span></p>
                                <p><span className="text-slate-400 font-medium">Scheme: </span><span className="font-semibold text-slate-700">{agreement.schemeName || '-'}</span></p>
                            </div>
                            <div className="flex flex-wrap gap-3 text-xs font-bold text-emerald-700">
                                {agreement.approvedWorkId && <Link href={`/approved-works/${agreement.approvedWorkId}`} className="hover:underline">Approved work</Link>}
                                {agreement.packageId && <Link href={`/packages/${agreement.packageId}/print-agreement`} className="hover:underline">Print agreement</Link>}
                                <Link href="/agreements" className="hover:underline">Agreement register</Link>
                            </div>
                        </div>
                    ) : (
                        <p className="text-sm text-slate-400">No linked agreement or work order found for this road.</p>
                    )}
                </div>
            </div>

            <AaeRoadMappingSection
                roadId={roadId}
                roadName={road.name}
                context={road.taluka || road.subDivision || 'Bhavnagar'}
                startVillage={road.fromVillage}
                endVillage={road.toVillage}
                initialSurvey={road.survey}
                assets={canonicalAssets(road as unknown as RoadAssetSource)}
                surfaceCondition={road.surfaceCondition}
                canWrite={canWrite}
                viaWaypoints={viaWaypoints}
            >
                {canWrite && (
                    <TrackRoadForm
                        roadId={roadId}
                        roadName={road.name}
                        initialTrackRoad={road.trackRoad}
                        initialSurfaceType={road.surfaceType}
                        initialRoadCategory={road.roadCategory}
                        canWrite={canWrite}
                    />
                )}
            </AaeRoadMappingSection>

            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center gap-3">
                    <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><Wrench className="w-5 h-5" /></div>
                    <div>
                        <h3 className="font-bold text-slate-800">Maintenance History</h3>
                        <p className="text-xs text-slate-400 font-medium">Renewals, patchwork and resurfacing done on this road</p>
                    </div>
                </div>
                <div className="p-6 space-y-4">
                    {(road.maintenance || []).length === 0 ? (
                        <p className="text-sm text-slate-400">No maintenance entries recorded yet.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="excel-table">
                                <thead>
                                    <tr>
                                        <th className="excel-label">Date</th>
                                        <th className="excel-label">Type</th>
                                        <th className="excel-label">Agency</th>
                                        <th className="excel-label">Amount</th>
                                        <th className="excel-label">Remarks</th>
                                        {canWrite && <th className="excel-label" />}
                                    </tr>
                                </thead>
                                <tbody>
                                    {[...(road.maintenance || [])].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((entry) => (
                                        <tr key={entry._id}>
                                            <td className="excel-value">{new Date(entry.date).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })}</td>
                                            <td className="excel-value">{entry.type}</td>
                                            <td className="excel-value">{entry.agency}</td>
                                            <td className="excel-value">{typeof entry.amount === 'number' ? entry.amount.toLocaleString('en-IN') : '-'}</td>
                                            <td className="excel-value">{entry.remarks || '-'}</td>
                                            {canWrite && (
                                                <td className="excel-value">
                                                    <button type="button" onClick={() => deleteMaintenance(entry._id)} className="text-rose-600 hover:text-rose-700" title="Delete entry">
                                                        <Trash2 className="h-4 w-4" />
                                                    </button>
                                                </td>
                                            )}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {canWrite && (
                        <form onSubmit={saveMaintenance} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-slate-600">
                                <Plus className="h-3.5 w-3.5" /> Add maintenance entry
                            </div>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                                    Date
                                    <input type="date" value={maintForm.date} onChange={(e) => setMaintForm((p) => ({ ...p, date: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                                    Type *
                                    <select value={maintForm.type} onChange={(e) => setMaintForm((p) => ({ ...p, type: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                                        {MAINTENANCE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                                    Agency *
                                    <input value={maintForm.agency} onChange={(e) => setMaintForm((p) => ({ ...p, agency: e.target.value }))} required placeholder="Contractor / agency name" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-slate-600">
                                    Amount (₹)
                                    <input type="number" min={0} value={maintForm.amount} onChange={(e) => setMaintForm((p) => ({ ...p, amount: e.target.value }))} placeholder="Optional" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-slate-600 md:col-span-2">
                                    Remarks
                                    <input value={maintForm.remarks} onChange={(e) => setMaintForm((p) => ({ ...p, remarks: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                                </label>
                            </div>
                            <div className="mt-3 flex justify-end">
                                <button type="submit" disabled={maintSaving} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
                                    {maintSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
                                    {maintSaving ? 'Saving…' : 'Add Entry'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}
