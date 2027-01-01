'use client';

import { useRouter } from 'next/navigation';
import { Calendar } from 'lucide-react';

interface Props {
    years: string[];
    selectedYear: string;
}

export default function PendingWorksYearFilter({ years, selectedYear }: Props) {
    const router = useRouter();

    return (
        <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <label htmlFor="pending-year-filter" className="text-xs font-semibold text-slate-600">
                Year of Approval
            </label>
            <select
                id="pending-year-filter"
                value={selectedYear}
                onChange={(e) => {
                    const year = e.target.value;
                    router.push(year ? `/?approvalYear=${encodeURIComponent(year)}` : '/');
                }}
                className="text-xs font-bold rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
                <option value="">All Years</option>
                {years.map((year) => (
                    <option key={year} value={year}>
                        {year}
                    </option>
                ))}
            </select>
        </div>
    );
}
