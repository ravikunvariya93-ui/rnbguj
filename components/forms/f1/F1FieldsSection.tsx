import { F1_COLUMNS } from '@/lib/f1Data';

interface F1FieldsSectionProps {
    values: Record<string, string>;
    onChange: (key: string, value: string) => void;
}

export default function F1FieldsSection({ values, onChange }: F1FieldsSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">F1 Road Details</h2>
            <p className="mt-1 text-xs text-slate-500">Column labels follow the source F1 statement.</p>
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {F1_COLUMNS.map((column) => (
                    <label key={column.key} className="min-w-0">
                        <span className="mb-1 block text-[11px] font-bold text-slate-700">{column.label}</span>
                        {column.key === 'roadName' ? (
                            <textarea
                                value={values[column.key] ?? ''}
                                onChange={(event) => onChange(column.key, event.target.value)}
                                rows={2}
                                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        ) : (
                            <input
                                type={column.type === 'number' ? 'number' : 'text'}
                                step={column.type === 'number' ? 'any' : undefined}
                                value={values[column.key] ?? ''}
                                onChange={(event) => onChange(column.key, event.target.value)}
                                className="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                        )}
                    </label>
                ))}
            </div>
        </section>
    );
}
