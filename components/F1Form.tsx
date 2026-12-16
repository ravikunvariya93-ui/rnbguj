'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { F1_COLUMNS } from '@/lib/f1Data';
import F1FieldsSection from './forms/f1/F1FieldsSection';
import F1RouteVillagesSection from './forms/f1/F1RouteVillagesSection';

interface F1FormProps {
    initialData?: Record<string, unknown> & { _id?: string };
    isEditing?: boolean;
}

export default function F1Form({ initialData, isEditing = false }: F1FormProps) {
    const router = useRouter();
    const [values, setValues] = useState<Record<string, string>>(() =>
        Object.fromEntries(
            F1_COLUMNS.map((column) => [
                column.key,
                initialData?.[column.key] === undefined || initialData?.[column.key] === null
                    ? ''
                    : String(initialData[column.key]),
            ])
        )
    );
    const [savedVillages, setSavedVillages] = useState<string[]>(
        Array.isArray(initialData?.savedVillages) ? initialData.savedVillages.map(String) : []
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (key: string, value: string) => {
        setValues((previous) => ({ ...previous, [key]: value }));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const response = await fetch(isEditing ? `/api/f1/${initialData?._id}` : '/api/f1', {
                method: isEditing ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...values, savedVillages }),
            });
            const result = await response.json();
            if (!response.ok) {
                setError(result.error || 'Unable to save F1 record.');
                return;
            }
            router.push('/f1');
            router.refresh();
        } catch {
            setError('Unable to save F1 record.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="mx-auto max-w-[100%] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-black text-slate-900">{isEditing ? 'Edit F1 Record' : 'New F1 Record'}</h1>
                    <p className="mt-1 text-sm text-slate-600">Road length information from the F1 statement.</p>
                </div>
                <Link href="/f1" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
                    Back to F1
                </Link>
            </div>

            <F1FieldsSection values={values} onChange={handleChange} />
            <F1RouteVillagesSection
                savedVillages={savedVillages}
                taluka={values.taluka || ''}
                onChange={setSavedVillages}
            />

            {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}

            <div className="flex flex-wrap gap-3">
                <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                    {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create F1 Record'}
                </button>
                <Link href="/f1" className="rounded-xl border border-slate-300 bg-white px-6 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
                    Cancel
                </Link>
            </div>
        </form>
    );
}
