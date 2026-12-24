'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, Filter } from 'lucide-react';
import { csvValues, ddMmYyyyToIso, isoToDdMmYyyy } from '@/lib/filterParams';

export type FilterField =
    | { kind: 'select'; name: string; label: string; options: string[]; sentinel?: string[]; labels?: Record<string, string> }
    | { kind: 'multi'; name: string; label: string; options: string[]; sentinel?: string }
    | { kind: 'date'; name: string; label: string; urlFormat: 'DD/MM/YYYY' };

interface QueryFilterBarProps {
    title: string;
    fields: FilterField[];
}

const controlClass = 'w-full min-w-0 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500';

export default function QueryFilterBar({ title, fields }: QueryFilterBarProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const idPrefix = useId().replace(/:/g, '');
    const fieldsKey = fields.map((field) => `${field.name}:${field.kind}`).join('|');

    const valuesFromUrl = () => {
        const next: Record<string, string> = {};
        fields.forEach((field) => {
            const raw = searchParams.get(field.name) || '';
            next[field.name] = field.kind === 'date' && field.urlFormat === 'DD/MM/YYYY' ? ddMmYyyyToIso(raw) : raw;
        });
        return next;
    };

    const [values, setValues] = useState<Record<string, string>>(valuesFromUrl);
    const detailsRefs = useRef<Record<string, HTMLDetailsElement | null>>({});

    useEffect(() => {
        setValues(valuesFromUrl());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchParams, fieldsKey]);

    const setValue = (name: string, value: string) => setValues((prev) => ({ ...prev, [name]: value }));

    const apply = (overrides?: Record<string, string>) => {
        const params = new URLSearchParams(searchParams.toString());
        const currentValues = { ...values, ...overrides };
        fields.forEach((field) => {
            const raw = currentValues[field.name] || '';
            const emitted = field.kind === 'date' && field.urlFormat === 'DD/MM/YYYY' ? isoToDdMmYyyy(raw) : raw;
            if (emitted) params.set(field.name, emitted);
            else params.delete(field.name);
        });
        params.set('page', '1');
        router.push(`${pathname}?${params.toString()}`);
    };

    const clear = () => {
        const params = new URLSearchParams(searchParams.toString());
        fields.forEach((field) => params.delete(field.name));
        params.set('page', '1');
        setValues(Object.fromEntries(fields.map((field) => [field.name, ''])));
        router.push(`${pathname}?${params.toString()}`);
    };

    const renderSelect = (field: Extract<FilterField, { kind: 'select' }>) => {
        const current = values[field.name] || '';
        const options = field.sentinel ? [...field.sentinel, ...field.options] : field.options;
        const allOptions = Array.from(new Set(current && !options.includes(current) ? [current, ...options] : options));
        return (
            <div key={field.name} className="min-w-0">
                <label htmlFor={`${idPrefix}-${field.name}`} className="mb-1 block text-[11px] font-bold text-slate-700">
                    {field.label}
                </label>
                <select
                    id={`${idPrefix}-${field.name}`}
                    value={current}
                    onChange={(event) => setValue(field.name, event.target.value)}
                    className={controlClass}
                >
                    <option value="">All</option>
                    {allOptions.map((option) => <option key={option} value={option}>{field.labels?.[option] || option}</option>)}
                </select>
            </div>
        );
    };

    const selectMultiValue = (field: Extract<FilterField, { kind: 'multi' }>, nextValue: string) => {
        setValue(field.name, nextValue);
        apply({ [field.name]: nextValue });
        const details = detailsRefs.current[field.name];
        if (details) details.open = false;
    };

    const renderMulti = (field: Extract<FilterField, { kind: 'multi' }>) => {
        const current = values[field.name] || '';
        const selected = csvValues(current);
        const label = selected.length ? (selected.length > 1 ? `${selected.length} selected` : selected[0]) : 'All';
        const options = Array.from(new Set([
            ...(current && current !== field.sentinel ? [current] : []),
            ...field.options.filter((option) => option !== field.sentinel),
        ]));
        return (
            <div key={field.name} className="min-w-0">
                <span className="mb-1 block text-[11px] font-bold text-slate-700">{field.label}</span>
                <details
                    ref={(el) => { detailsRefs.current[field.name] = el; }}
                    className="relative"
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') (event.currentTarget as HTMLDetailsElement).open = false;
                    }}
                >
                <summary className={`${controlClass} flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden`}>
                    <span className="truncate text-slate-700">{label}</span>
                    <ChevronDown className="h-3.5 w-3.5 flex-shrink-0 text-emerald-700" />
                </summary>
                <div className="absolute left-0 right-0 z-20 mt-1 rounded-xl border border-emerald-200 bg-white p-2 shadow-lg">
                    <div className="max-h-60 overflow-y-auto">
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50">
                            <input type="checkbox" checked={selected.length === 0} onChange={() => selectMultiValue(field, '')} />
                            All
                        </label>
                        {field.sentinel && (
                            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50">
                                <input
                                    type="checkbox"
                                    checked={current === field.sentinel}
                                    onChange={() => selectMultiValue(field, current === field.sentinel ? '' : field.sentinel || '')}
                                />
                                {field.sentinel}
                            </label>
                        )}
                        {options.map((option) => (
                            <label key={option} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50">
                                <input
                                    type="checkbox"
                                    checked={selected.includes(option)}
                                    onChange={() => {
                                        const base = current === field.sentinel ? [] : selected;
                                        const next = base.includes(option) ? base.filter((item) => item !== option) : [...base, option];
                                        selectMultiValue(field, next.join(','));
                                    }}
                                />
                                <span className="break-words">{option}</span>
                            </label>
                        ))}
                    </div>
                </div>
                </details>
            </div>
        );
    };

    return (
        <form role="group" aria-label={title} onSubmit={(event) => { event.preventDefault(); apply(); }}>
            <section className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                        <Filter className="h-4 w-4 text-emerald-700" /> {title}
                    </h2>
                    <div className="flex items-center gap-2">
                        <button
                            type="submit"
                            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
                        >
                            Apply filters
                        </button>
                        <button
                            type="button"
                            onClick={clear}
                            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
                        >
                            Clear
                        </button>
                    </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {fields.map((field) => {
                        if (field.kind === 'multi') return renderMulti(field);
                        if (field.kind === 'date') {
                            return (
                                <div key={field.name} className="min-w-0">
                                    <label htmlFor={`${idPrefix}-${field.name}`} className="mb-1 block text-[11px] font-bold text-slate-700">
                                        {field.label}
                                    </label>
                                    <input
                                        id={`${idPrefix}-${field.name}`}
                                        type="date"
                                        value={values[field.name] || ''}
                                        onChange={(event) => setValue(field.name, event.target.value)}
                                        className={controlClass}
                                    />
                                </div>
                            );
                        }
                        return renderSelect(field);
                    })}
                </div>
            </section>
        </form>
    );
}
