import { unstable_cache } from 'next/cache';
import ApprovedWork from '@/models/ApprovedWork';
import Package from '@/models/Package';
import Tender from '@/models/Tender';
import WorkOrder from '@/models/WorkOrder';
import { cleanOptions } from '@/lib/filterParams';
import RuralRoad from '@/models/RuralRoad';

// Filter dropdown data changes rarely but is re-queried on every list render.
// Cache it for 5 minutes to remove 5-12 round trips per page view.

export const getApprovedWorkFilterOptions = unstable_cache(
  async () => {
    const [subDivisions, consultants, approvalYears, roadCategories, workTypes, schemes, natures] = await Promise.all([
      ApprovedWork.distinct('subDivision'),
      ApprovedWork.distinct('estimateConsultant'),
      ApprovedWork.distinct('approvalYear'),
      ApprovedWork.distinct('roadCategory'),
      ApprovedWork.distinct('workType'),
      ApprovedWork.distinct('schemeName'),
      ApprovedWork.distinct('natureOfWork'),
    ]);
    return {
      subDivisions: cleanOptions(subDivisions),
      consultants: cleanOptions(consultants),
      approvalYears: cleanOptions(approvalYears),
      roadCategories: cleanOptions(roadCategories),
      workTypes: cleanOptions(workTypes),
      schemes: cleanOptions(schemes),
      natures: cleanOptions(natures),
    };
  },
  ['reference:approved-work-filter-options:v1'],
  { revalidate: 300 },
);

export const getPackageFilterOptions = unstable_cache(
  async () => {
    const [subDivisionsPkg, subDivisionsAw, workTypesPkg, workTypesAw, budgetHeadsPkg, budgetHeadsAw, dtpConsultants] = await Promise.all([
      Package.distinct('subDivision'),
      ApprovedWork.distinct('subDivision'),
      Package.distinct('workType'),
      ApprovedWork.distinct('workType'),
      Package.distinct('budgetHead'),
      ApprovedWork.distinct('budgetHead'),
      Package.distinct('dtpConsultant'),
    ]);
    return {
      subDivisionsPkg: subDivisionsPkg as string[],
      subDivisionsAw: subDivisionsAw as string[],
      workTypesPkg: workTypesPkg as string[],
      workTypesAw: workTypesAw as string[],
      budgetHeadsPkg: budgetHeadsPkg as string[],
      budgetHeadsAw: budgetHeadsAw as string[],
      dtpConsultants: dtpConsultants as string[],
    };
  },
  ['reference:package-filter-options:v1'],
  { revalidate: 300 },
);

export const getCommitteeFilterOptions = unstable_cache(
  async () => {
    const [subDivisionsPkg, subDivisionsAw, workTypesPkg, workTypesAw, budgetHeadsPkg, budgetHeadsAw] = await Promise.all([
      Package.distinct('subDivision'),
      ApprovedWork.distinct('subDivision'),
      Package.distinct('workType'),
      ApprovedWork.distinct('workType'),
      Package.distinct('budgetHead'),
      ApprovedWork.distinct('budgetHead'),
    ]);
    return {
      subDivisionsPkg: subDivisionsPkg as string[],
      subDivisionsAw: subDivisionsAw as string[],
      workTypesPkg: workTypesPkg as string[],
      workTypesAw: workTypesAw as string[],
      budgetHeadsPkg: budgetHeadsPkg as string[],
      budgetHeadsAw: budgetHeadsAw as string[],
    };
  },
  ['reference:committee-filter-options:v1'],
  { revalidate: 300 },
);

export const getTenderFilterOptions = unstable_cache(
  async () => {
    const [
      years,
      rawSubDivisions,
      rawWorkTypesAw,
      rawWorkTypesPkg,
      allApprovedWorks,
      rawBuildingTypesAw,
      rawBuildingTypesPkg,
      rawBudgetHeadsAw,
      rawBudgetHeadsPkg,
    ] = await Promise.all([
      Tender.distinct('tenderNoticeYear') as Promise<string[]>,
      Package.distinct('subDivision') as Promise<string[]>,
      ApprovedWork.distinct('workType') as Promise<string[]>,
      Package.distinct('workType') as Promise<string[]>,
      ApprovedWork.find({}).select('workName workType buildingType').lean(),
      ApprovedWork.distinct('buildingType') as Promise<string[]>,
      Package.distinct('buildingType') as Promise<string[]>,
      ApprovedWork.distinct('budgetHead') as Promise<string[]>,
      Package.distinct('budgetHead') as Promise<string[]>,
    ]);
    return {
      years,
      rawSubDivisions,
      rawWorkTypesAw,
      rawWorkTypesPkg,
      allApprovedWorks,
      rawBuildingTypesAw,
      rawBuildingTypesPkg,
      rawBudgetHeadsAw,
      rawBudgetHeadsPkg,
    };
  },
  ['reference:tender-filter-options:v1'],
  { revalidate: 300 },
);

export const getRoadFilterOptions = unstable_cache(
  async () => {
    const [talukas, subDivisions, roadCategories, surfaceTypes, fromVillages, toVillages] = await Promise.all([
      RuralRoad.distinct('taluka'),
      RuralRoad.distinct('subDivision'),
      RuralRoad.distinct('roadCategory'),
      RuralRoad.distinct('surfaceType'),
      RuralRoad.distinct('fromVillage'),
      RuralRoad.distinct('toVillage'),
    ]);
    return {
      talukas: cleanOptions(talukas),
      subDivisions: cleanOptions(subDivisions),
      roadCategories: cleanOptions(roadCategories),
      surfaceTypes: cleanOptions(surfaceTypes),
      fromVillages: cleanOptions(fromVillages),
      toVillages: cleanOptions(toVillages),
    };
  },
  ['reference:road-filter-options:v1'],
  { revalidate: 300 },
);

export const getAgreementFilterOptions = unstable_cache(
  async () =>
    WorkOrder.distinct('agreementYear', { notRequired: { $ne: true } }) as Promise<string[]>,
  ['reference:agreement-filter-options:v1'],
  { revalidate: 300 },
);
