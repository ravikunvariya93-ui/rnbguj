import { redirect } from 'next/navigation';
import dbConnect from '@/lib/db';
import ProgressEntry from '@/models/ProgressEntry';
import Package from '@/models/Package';
import ApprovedWork from '@/models/ApprovedWork';
import { auth } from '@/auth';
import { canAccessModuleServer } from '@/lib/accessServer';

const HIDDEN_PROGRESS_IDS = new Set([
    '6b140364f45433da209c126b',
    '6b14036ff45433da209c126f',
]);

export interface ProgressRow {
    _id: string;
    packageId: string;
    workName: string;
    date: string | Date;
    physicalPercent: number;
    chainageFrom?: string;
    chainageTo?: string;
    remarks?: string;
    authorName?: string;
    authorRole?: string;
    photos?: { url: string; fileName?: string }[];
}

export interface PackageOption {
    _id: string;
    packageId?: number;
    packageName: string;
    subDivision?: string;
    workType?: string;
    buildingType?: string;
}

interface WorkMeta {
    workName: string;
    workType?: string;
    buildingType?: string;
}

export interface ClassifiedEntry {
    entry: ProgressRow;
    pkg?: PackageOption;
    workType: string;
    buildingType: string;
}

export interface ProgressFilters {
    q?: string;
    buildingType?: string;
    status?: string;
}

export interface ProgressData {
    roads: ClassifiedEntry[];
    buildings: ClassifiedEntry[];
    entries: ProgressRow[];
    buildingTypes: string[];
}

function normalizeName(value: string): string {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function loadProgressData(
    allowedKeys: string[],
    filters: ProgressFilters = {}
): Promise<ProgressData | null> {
    const session = await auth();
    const uid = (session?.user as { id?: string } | undefined)?.id;
    if (!uid) redirect('/login');
    const permissions = await Promise.all(allowedKeys.map((k) => canAccessModuleServer(session, k)));
    if (!permissions.some(Boolean)) return null;

    await dbConnect();
    const [rawPackages, rawWorks, raw] = await Promise.all([
        Package.find({}).select('packageId packageName subDivision workType buildingType').sort({ packageId: -1 }).lean(),
        ApprovedWork.find({}).select('workName workType buildingType').lean(),
        ProgressEntry.find({}).sort({ date: -1, createdAt: -1 }).limit(500).lean(),
    ]);
    const packages = JSON.parse(JSON.stringify(rawPackages)) as PackageOption[];
    const works = JSON.parse(JSON.stringify(rawWorks)) as WorkMeta[];
    const allEntries = JSON.parse(JSON.stringify(raw)) as ProgressRow[];
    const entries = allEntries.filter((e) => !HIDDEN_PROGRESS_IDS.has(String(e._id)));

    const packageMap = new Map(packages.map((p) => [String(p._id), p]));
    const workTypeByName = new Map<string, WorkMeta>();
    for (const w of works) {
        if (w.workName) workTypeByName.set(normalizeName(w.workName), w);
    }

    const buildingTypeSet = new Set<string>();
    for (const w of works) if (w.buildingType) buildingTypeSet.add(w.buildingType);
    for (const p of packages) if (p.buildingType) buildingTypeSet.add(p.buildingType);
    const buildingTypes = Array.from(buildingTypeSet).sort((a, b) => a.localeCompare(b));

    const allRoads: ClassifiedEntry[] = [];
    const allBuildings: ClassifiedEntry[] = [];
    for (const entry of entries) {
        const pkg = packageMap.get(String(entry.packageId));
        const work = workTypeByName.get(normalizeName(entry.workName));
        const workType = work?.workType || pkg?.workType || '';
        const buildingType = work?.buildingType || pkg?.buildingType || '';
        const isBuilding = /^build/i.test(workType) || !!work?.buildingType || !!pkg?.buildingType;
        (isBuilding ? allBuildings : allRoads).push({ entry, pkg, workType, buildingType });
    }

    const q = (filters.q || '').trim().toLowerCase();
    const buildingType = (filters.buildingType || '').trim();
    const status = (filters.status || '').trim().toLowerCase();
    const matches = (item: ClassifiedEntry) => {
        if (buildingType && item.buildingType !== buildingType) return false;
        if (status === 'pending' && Number(item.entry.physicalPercent) >= 100) return false;
        if (status === 'completed' && Number(item.entry.physicalPercent) < 100) return false;
        if (q) {
            const haystack = [item.entry.workName, item.entry.remarks, item.entry.authorName]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        return true;
    };

    const roads = allRoads.filter(matches);
    const buildings = allBuildings.filter(matches);
    const visible = new Set([...roads, ...buildings].map((item) => String(item.entry._id)));
    return {
        roads,
        buildings,
        entries: entries.filter((e) => visible.has(String(e._id))),
        buildingTypes,
    };
}
