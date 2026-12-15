'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { MapPinned } from 'lucide-react';

const RoadRegistryMap = dynamic(() => import('@/components/RoadRegistryMap'), {
    ssr: false,
    loading: () => <p className="py-8 text-center text-sm italic text-slate-400">Loading division map…</p>,
});

export default function RoadRegistryMapToggle() {
    const [show, setShow] = useState(false);
    return (
        <div className="mb-6">
            <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
            >
                <MapPinned className="h-3.5 w-3.5" /> {show ? 'Hide Division Map' : 'Show on Division Map'}
            </button>
            {show && (
                <div className="mt-4">
                    <RoadRegistryMap />
                </div>
            )}
        </div>
    );
}
