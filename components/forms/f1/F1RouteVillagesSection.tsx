import WorkRouteEndpointsField from '@/components/WorkRouteEndpointsField';

interface F1RouteVillagesSectionProps {
    savedVillages: string[];
    taluka: string;
    onChange: (villages: string[]) => void;
}

export default function F1RouteVillagesSection({ savedVillages, taluka, onChange }: F1RouteVillagesSectionProps) {
    return (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Route Villages</h2>
            <p className="mt-1 text-xs text-slate-500">Add villages in route order — Start, Via, End. Pick taluka to filter villages.</p>
            <div className="mt-4">
                <WorkRouteEndpointsField
                    value={savedVillages}
                    onChange={onChange}
                    fallbackTaluka={taluka}
                />
            </div>
        </section>
    );
}
