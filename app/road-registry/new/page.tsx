import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import RoadRegistryForm from '@/components/RoadRegistryForm';

export default function NewRoadPage() {
    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3">
                <Link href="/road-registry" className="rounded-xl bg-emerald-600/10 p-2 text-emerald-700 hover:bg-emerald-600/20" title="Back to Road Registry">
                    <ArrowLeft className="h-4 w-4" />
                </Link>
                <div>
                    <h1 className="text-lg font-bold text-slate-800">Add New Road</h1>
                    <p className="text-xs text-slate-400">Register a rural road in the division master list</p>
                </div>
            </div>
            <RoadRegistryForm />
        </div>
    );
}
