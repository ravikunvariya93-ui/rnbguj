'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

const OWN_BACK_ROUTE = /\/print-[^/]+(\/|$)|\/(deduction|checklist)(\/|$)/;

export default function BackButton() {
    const router = useRouter();
    const pathname = usePathname();
    const [hasHistory, setHasHistory] = useState(false);

    useEffect(() => {
        const idx = window.history.state?.idx;
        setHasHistory(typeof idx === 'number' ? idx > 0 : window.history.length > 1);
    }, [pathname]);

    if (pathname === '/' || pathname === '/login' || OWN_BACK_ROUTE.test(pathname)) return null;

    return (
        <button
            type="button"
            onClick={() => (hasHistory ? router.back() : router.push('/'))}
            className="screen-only print:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            aria-label="Go back"
        >
            <ArrowLeft className="h-5 w-5" />
        </button>
    );
}
