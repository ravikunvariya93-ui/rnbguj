'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { VILLAGE_OPTION_SEEDS } from '@/lib/villageOptions';

type BaseProps = {
    disabled?: boolean;
    className?: string;
    placeholder?: string;
};

type VillageOptionPickerProps = BaseProps & (
    | { mode: 'multi'; value: string[]; onChange: (value: string[]) => void }
    | { mode: 'single'; value: string; onChange: (value: string) => void }
);

export default function VillageOptionPicker(props: VillageOptionPickerProps) {
    const { disabled = false, className = '', placeholder = '-- Select Village --' } = props;
    const [options, setOptions] = useState<string[]>([...VILLAGE_OPTION_SEEDS]);

    useEffect(() => {
        let active = true;
        fetch('/api/village-options')
            .then((res) => res.ok ? res.json() : null)
            .then((data) => {
                if (!active || !Array.isArray(data?.data)) return;
                const names = data.data
                    .map((option: { name?: unknown }) => typeof option?.name === 'string' ? option.name.trim() : '')
                    .filter(Boolean);
                setOptions(Array.from(new Set([...VILLAGE_OPTION_SEEDS, ...names])));
            })
            .catch(() => {});
        return () => { active = false; };
    }, []);

    const selected = props.mode === 'multi' ? props.value : (props.value ? [props.value] : []);
    const allOptions = Array.from(new Set([...options, ...selected]));

    const selectClass = `block w-full rounded-md border border-gray-300 bg-white p-2 text-sm shadow-sm disabled:opacity-60 ${className}`;

    if (props.mode === 'single') {
        return (
            <select
                value={props.value}
                disabled={disabled}
                onChange={(e) => props.onChange(e.target.value)}
                className={selectClass}
                aria-label="Village"
            >
                <option value="">{placeholder}</option>
                {allOptions.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
        );
    }

    return (
        <div className="space-y-2">
            <select
                value=""
                disabled={disabled}
                onChange={(e) => {
                    const name = e.target.value;
                    if (name && !props.value.includes(name)) props.onChange([...props.value, name]);
                }}
                className={selectClass}
                aria-label="Add village"
            >
                <option value="">{placeholder}</option>
                {allOptions.filter((name) => !props.value.includes(name)).map((name) => (
                    <option key={name} value={name}>{name}</option>
                ))}
            </select>
            {selected.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {selected.map((name) => (
                        <span key={name} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            {name}
                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => props.onChange(props.value.filter((entry) => entry !== name))}
                                className="rounded-full p-0.5 hover:bg-emerald-100 disabled:opacity-50"
                                aria-label={`Remove ${name}`}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}
