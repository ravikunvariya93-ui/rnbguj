import { Suspense } from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import dbConnect from '@/lib/db';
import RuralRoad from '@/models/RuralRoad';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import { canWriteRoadRegistry, ROAD_REGISTRY_WRITE_FORBIDDEN } from '@/lib/roadRegistryAccess';
import RoadRegistryForm, { type RoadFormInitial } from '@/components/RoadRegistryForm';

export const dynamic = 'force-dynamic';

export default async function EditRoadPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'road-registry'))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">Your role does not have access to Road Registry.</p>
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

    await dbConnect();
    const { id } = await params;
    const road = await RuralRoad.findById(id).lean();
    if (!road) notFound();

    const initialData: RoadFormInitial = {
        _id: road._id.toString(),
        name: road.name,
        fromVillage: road.fromVillage,
        toVillage: road.toVillage,
        routeVillages: road.routeVillages,
        viaVillages: road.viaVillages,
        district: road.district,
        taluka: road.taluka,
        subDivision: road.subDivision,
        roadCategory: road.roadCategory,
        lengthKm: road.lengthKm,
        widthM: road.widthM,
        surfaceType: road.surfaceType,
        surfaceCondition: road.surfaceCondition,
        constructedYear: road.constructedYear,
        contractorName: road.contractorName,
        scheme: road.scheme,
        lastTreatmentYear: road.lastTreatmentYear,
        surveyorName: road.surveyorName,
        surveyorDesignation: road.surveyorDesignation,
        remarks: road.remarks,
        approvedWork: road.approvedWork?.toString(),
    };

    return (
        <div className="space-y-4">
            <div className="flex items-center gap-3">
                <Link href={`/road-registry/${id}`} className="rounded-xl bg-emerald-600/10 p-2 text-emerald-700 hover:bg-emerald-600/20" title="Back to road">
                    <ArrowLeft className="h-4 w-4" />
                </Link>
                <div>
                    <h1 className="text-lg font-bold text-slate-800">Edit Road</h1>
                    <p className="text-xs text-slate-400">{road.name}</p>
                </div>
            </div>
            <Suspense fallback={<p className="text-sm text-slate-400">Loading…</p>}>
                <RoadRegistryForm initialData={initialData} isEditing />
            </Suspense>
        </div>
    );
}
