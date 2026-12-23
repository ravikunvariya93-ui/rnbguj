'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { ProgressStatusForm } from './ProgressSection';

export default function ProgressUpdateButton({
    packageId,
    packageName,
}: {
    packageId: string;
    packageName: string;
}) {
    const [open, setOpen] = useState(false);
    const router = useRouter();

    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-bold hover:bg-emerald-100 cursor-pointer"
            >
                Update
            </button>
            {open && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
                    onClick={() => setOpen(false)}
                >
                    <div
                        className="bg-white rounded-2xl border border-emerald-200 shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                                <h2 className="text-sm font-bold text-slate-800">Update Progress Status</h2>
                                <p className="text-[11px] text-slate-500 truncate" title={packageName}>
                                    {packageName}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                                aria-label="Close"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="p-4">
                            <ProgressStatusForm
                                packageId={packageId}
                                works={[packageName]}
                                inModal
                                onSaved={() => {
                                    setOpen(false);
                                    router.refresh();
                                }}
                                onCancel={() => setOpen(false)}
                            />
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
