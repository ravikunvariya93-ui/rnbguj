import { notFound, redirect } from 'next/navigation';
import dbConnect from '@/lib/db';
import RuralRoad from '@/models/RuralRoad';
import ApprovedWork from '@/models/ApprovedWork';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import { canWriteRoadRegistry } from '@/lib/roadRegistryAccess';
import { resolveVillageCoords } from '@/lib/villageCoords';
import RoadRegistryDetailClient from './RoadRegistryDetailClient';

export const dynamic = 'force-dynamic';

function serialize<T>(obj: T): T {
    if (obj === null || obj === undefined) return obj;
    return JSON.parse(
        JSON.stringify(obj, (_key, value) => {
            if (value && typeof value === 'object') {
                if (value._bsontype || (value.constructor && (value.constructor.name === 'ObjectId' || value.constructor.name === 'ObjectID'))) {
                    return value.toString();
                }
                if (value.type === 'Buffer' || (value.buffer && (value.buffer instanceof ArrayBuffer || ArrayBuffer.isView(value.buffer)))) {
                    return typeof value.toString === 'function' ? value.toString() : String(value);
                }
            }
            return value;
        })
    );
}

export default async function RoadRegistryDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'road-registry'))) {
        return (
            <div className="bg-white p-8 shadow-sm rounded-xl border border-slate-100 text-center">
                <p className="text-sm font-semibold text-slate-600">Your role does not have access to Road Registry. Please re-login; if the problem persists, contact your administrator.</p>
            </div>
        );
    }

    await dbConnect();
    const { id } = await params;
    const road = await RuralRoad.findById(id).lean();
    if (!road) notFound();

    const canWrite = await canWriteRoadRegistry(session);

    let linkedWork: { _id: string; workName?: string; budgetHead?: string } | null = null;
    const linkedId = road.approvedWork?.toString();
    if (linkedId) {
        const w = await ApprovedWork.findById(linkedId).select('workName budgetHead').lean();
        if (w) linkedWork = { _id: w._id.toString(), workName: w.workName, budgetHead: w.budgetHead };
    }

    const related = await ApprovedWork.find({
        _id: { $ne: road._id },
        savedVillages: { $all: [road.fromVillage, road.toVillage] },
    }).select('workName budgetHead').limit(10).lean();
    const relatedWorks = related.map((w) => ({ _id: w._id.toString(), workName: w.workName, budgetHead: w.budgetHead }));

    const viaNames: string[] = Array.isArray(road.viaVillages) && road.viaVillages.length > 0
        ? road.viaVillages
        : (Array.isArray(road.routeVillages) ? road.routeVillages.slice(1, -1) : []);
    const coordMap = viaNames.length > 0
        ? await resolveVillageCoords(viaNames, road.taluka || road.subDivision || '')
        : new Map<string, { lat: number; lng: number }>();
    const viaWaypoints = viaNames
        .map((name) => ({ name, ...(coordMap.get(name) || {}) }))
        .filter((w): w is { name: string; lat: number; lng: number } =>
            typeof w.lat === 'number' && typeof w.lng === 'number');

    return (
        <RoadRegistryDetailClient
            roadId={id}
            road={serialize(road) as unknown as Parameters<typeof RoadRegistryDetailClient>[0]['road']}
            linkedWork={linkedWork}
            relatedWorks={relatedWorks}
            canWrite={canWrite}
            viaWaypoints={viaWaypoints}
        />
    );
}
