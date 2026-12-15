'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { BHAVNAGAR_TALUKAS } from '@/lib/villageOptions';

interface VillageOptionItem {
    name: string;
    taluka: string;
}

interface RouteRow {
    taluka: string;
    village: string;
}

interface WorkRouteEndpointsFieldProps {
    value: string[];
    onChange: (villages: string[]) => void;
    fallbackTaluka?: string;
    disabled?: boolean;
}

const TALUKAS = [...BHAVNAGAR_TALUKAS];

export default function WorkRouteEndpointsField({
    value,
    onChange,
    fallbackTaluka = '',
    disabled = false,
}: WorkRouteEndpointsFieldProps) {
    const [options, setOptions] = useState<VillageOptionItem[]>([]);
    const [rows, setRows] = useState<RouteRow[]>(() =>
        value.length > 0
            ? value.map((v) => ({ taluka: fallbackTaluka, village: v }))
            : [{ taluka: fallbackTaluka, village: '' }]
    );
    const hydrated = useRef(false);
    const lastEmitted = useRef(value.filter(Boolean).join('|'));

    useEffect(() => {
        let active = true;
        fetch('/api/village-options')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => {
                if (!active || !Array.isArray(data?.data)) return;
                const items = data.data
                    .map((o: { name?: unknown; taluka?: unknown }) => ({
                        name: typeof o?.name === 'string' ? o.name.trim() : '',
                        taluka: typeof o?.taluka === 'string' ? o.taluka.trim() : '',
                    }))
                    .filter((o: VillageOptionItem) => o.name);
                setOptions(items);
            })
            .catch(() => {});
        return () => { active = false; };
    }, []);

    const talukaForVillage = useMemo(() => {
        const map = new Map<string, string>();
        for (const o of options) {
            const key = o.name.toLowerCase();
            if (!map.has(key) && o.taluka) map.set(key, o.taluka);
        }
        return (village: string) => map.get(village.trim().toLowerCase()) || '';
    }, [options]);

    const hydrateRows = (villages: string[], currentRows?: RouteRow[]): RouteRow[] => {
        const source = currentRows && currentRows.length === villages.length
            ? currentRows
            : villages.map(() => ({ taluka: fallbackTaluka, village: '' }));
        return source.map((row, i) => {
            const village = villages[i] || row.village || '';
            return {
                village,
                taluka: talukaForVillage(village) || row.taluka || fallbackTaluka,
            };
        });
    };

    // Fill talukas once the village directory arrives.
    useEffect(() => {
        if (options.length === 0 || hydrated.current) return;
        hydrated.current = true;
        setRows((prev) => hydrateRows(value, prev));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [options]);

    // External reset (form cancelled and re-opened with different data).
    useEffect(() => {
        const incoming = value.filter(Boolean).join('|');
        if (incoming === lastEmitted.current) return;
        lastEmitted.current = incoming;
        hydrated.current = options.length > 0;
        setRows(hydrateRows(value));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    const villagesFor = (taluka: string, current: string): string[] => {
        const names = options
            .filter((o) => !taluka || o.taluka === taluka)
            .map((o) => o.name);
        const unique = Array.from(new Set(names));
        if (current && !unique.some((n) => n.toLowerCase() === current.toLowerCase())) {
            unique.unshift(current);
        }
        return unique.sort((a, b) => a.localeCompare(b));
    };

    const emit = (nextRows: RouteRow[]) => {
        const villages = nextRows.map((r) => r.village).filter(Boolean);
        lastEmitted.current = villages.join('|');
        onChange(villages);
    };

    const updateRow = (index: number, patch: Partial<RouteRow>, clearVillage = false) => {
        const next = rows.map((r, i) => {
            if (i !== index) return r;
            const updated = { ...r, ...patch };
            if (clearVillage) updated.village = '';
            return updated;
        });
        setRows(next);
        emit(next);
    };

    const addRow = () => {
        setRows((prev) => [...prev, { taluka: fallbackTaluka, village: '' }]);
    };

    const removeRow = (index: number) => {
        const next = rows.filter((_, i) => i !== index);
        const finalRows = next.length > 0 ? next : [{ taluka: fallbackTaluka, village: '' }];
        setRows(finalRows);
        emit(finalRows);
    };

    const selectClass = 'block w-full rounded-md border border-gray-300 bg-white p-2 text-sm shadow-sm disabled:opacity-60';
    const labelClass = 'block text-xs font-bold text-slate-600';

    const rowLabel = (i: number): string => {
        if (rows.length === 1) return 'Village';
        if (i === 0) return 'Start';
        if (i === rows.length - 1) return 'End';
        return `Via ${i}`;
    };

    return (
        <div className="space-y-3">
            {rows.map((row, i) => {
                const villageOptions = villagesFor(row.taluka, row.village);
                return (
                    <div key={i} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                        <div className="flex items-center justify-between">
                            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">{rowLabel(i)}</p>
                            {rows.length > 1 && !disabled && (
                                <button
                                    type="button"
                                    onClick={() => removeRow(i)}
                                    className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                                    aria-label={`Remove ${rowLabel(i)} village`}
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <label className={labelClass}>
                                Taluka
                                <select
                                    value={row.taluka}
                                    disabled={disabled}
                                    onChange={(e) => updateRow(i, { taluka: e.target.value }, true)}
                                    className={`${selectClass} mt-1`}
                                    aria-label={`${rowLabel(i)} taluka`}
                                >
                                    <option value="">-- Select Taluka --</option>
                                    {TALUKAS.map((t) => <option key={t} value={t}>{t}</option>)}
                                </select>
                            </label>
                            <label className={labelClass}>
                                Village
                                <select
                                    value={row.village}
                                    disabled={disabled}
                                    onChange={(e) => updateRow(i, { village: e.target.value })}
                                    className={`${selectClass} mt-1`}
                                    aria-label={`${rowLabel(i)} village`}
                                >
                                    <option value="">{row.taluka ? `-- ${row.taluka} villages --` : '-- Select Village --'}</option>
                                    {villageOptions.map((name) => <option key={name} value={name}>{name}</option>)}
                                </select>
                            </label>
                        </div>
                        {row.taluka && villageOptions.length === 0 && (
                            <p className="text-[11px] text-amber-600">No saved villages for {row.taluka} yet.</p>
                        )}
                    </div>
                );
            })}
            {!disabled && (
                <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                    <Plus className="h-3.5 w-3.5" /> Add another village
                </button>
            )}
        </div>
    );
}
