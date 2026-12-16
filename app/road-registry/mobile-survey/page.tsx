import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import { canWriteRoadRegistry, ROAD_REGISTRY_FORBIDDEN, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import MobileRoadSurveyWizard from '@/components/MobileRoadSurveyWizard';

export const dynamic = 'force-dynamic';

export default async function MobileRoadSurveyPage() {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'road-registry'))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">{ROAD_REGISTRY_FORBIDDEN}. Please re-login; if the problem persists, contact your administrator.</p>
            </div>
        );
    }
    if (!(await canWriteRoadRegistry(session))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">{ROAD_REGISTRY_WRITE_FORBIDDEN}</p>
            </div>
        );
    }

    return (
        <div className="mobile-survey mx-auto max-w-2xl space-y-4 px-3 pb-8">
            <div className="flex items-center gap-3">
                <Link href="/road-registry" className="rounded-xl bg-emerald-600/10 p-2 text-emerald-700 hover:bg-emerald-600/20" title="Back to Road Registry">
                    <ArrowLeft className="h-4 w-4" />
                </Link>
                <div>
                    <h1 className="text-lg font-bold text-slate-800">Field Road Survey</h1>
                    <p className="text-xs text-slate-400">Register a road, walk its alignment and record assets</p>
                </div>
            </div>
            <MobileRoadSurveyWizard />
        </div>
    );
}
