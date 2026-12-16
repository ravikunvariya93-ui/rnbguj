import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';
import dbConnect from '@/lib/db';
import { displayF1Value, F1_COLUMNS } from '@/lib/f1Data';
import { canWriteRoadRegistry } from '@/lib/roadRegistryAccess';
import F1 from '@/models/F1';
import RuralRoad from '@/models/RuralRoad';
import F1RoadRegistryCard from '@/components/F1RegistryCard';

export default async function F1DetailPage({ params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user) redirect('/login');
    if (!(await canAccessModuleServer(session, 'f1'))) redirect('/f1');

    const { id } = await params;
    await dbConnect();
    const record = await F1.findById(id).lean();
    if (!record) notFound();

    const values = record as unknown as Record<string, unknown>;
    const [linkedRoadDoc, canWrite] = await Promise.all([
        RuralRoad.findOne({ f1: record._id })
            .select('name fromVillage toVillage hasSurvey featureCount')
            .lean()
            .catch(() => null),
        canWriteRoadRegistry(session),
    ]);
    const linkedRoad = linkedRoadDoc ? {
        _id: linkedRoadDoc._id.toString(),
        name: linkedRoadDoc.name,
        fromVillage: linkedRoadDoc.fromVillage,
        toVillage: linkedRoadDoc.toVillage,
        hasSurvey: Boolean(linkedRoadDoc.hasSurvey),
        featureCount: linkedRoadDoc.featureCount || 0,
    } : null;
    const villages = Array.isArray(values.savedVillages) ? values.savedVillages.map(String) : [];

    return (
        <div className="mx-auto max-w-[100%] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <Link href="/f1" className="text-xs font-bold text-emerald-700 hover:text-emerald-900">← Back to F1</Link>
                    <h1 className="mt-2 text-2xl font-black text-slate-900">{displayF1Value(values.roadName) || 'F1 Record'}</h1>
                    <p className="mt-1 text-sm text-slate-600">
                        Row {displayF1Value(values.sourceRow) || '—'} · {displayF1Value(values.sourceFile) || 'F1 statement'}
                    </p>
                </div>
                <Link
                    href={`/f1/${id}/edit`}
                    className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                    Edit Record
                </Link>
            </div>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-200 px-5 py-4">
                    <h2 className="text-lg font-bold text-slate-900">Road Details</h2>
                    <p className="mt-1 text-xs text-slate-500">Values are shown exactly as recorded in the F1 statement.</p>
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
                    {F1_COLUMNS.map((column, index) => (
                        <div
                            key={column.key}
                            className={`min-w-0 border-b border-slate-100 px-5 py-4 ${index % 3 !== 2 ? 'xl:border-r' : ''}`}
                        >
                            <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{column.label}</dt>
                            <dd className="mt-1 break-words text-sm font-semibold text-slate-900">
                                {displayF1Value(values[column.key]) || '—'}
                            </dd>
                        </div>
                    ))}
                    <div className="min-w-0 border-b border-slate-100 px-5 py-4">
                        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Route Villages</dt>
                        <dd className="mt-1 break-words text-sm font-semibold text-slate-900">
                            {Array.isArray(values.savedVillages) && values.savedVillages.length > 0
                                ? values.savedVillages.join(' → ')
                                : '—'}
                        </dd>
                    </div>
                </dl>
            </section>

            <F1RoadRegistryCard
                f1Id={id}
                linkedRoad={linkedRoad}
                villages={villages}
                roadName={displayF1Value(values.roadName)}
                taluka={displayF1Value(values.taluka)}
                district={displayF1Value(values.districtName)}
                roadCategory={displayF1Value(values.roadCategory)}
                lengthKm={Number(values.lengthKm) || 0}
                canWrite={canWrite}
            />
        </div>
    );
}
