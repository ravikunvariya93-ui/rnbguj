import { canAccessModuleServer } from '@/lib/accessServer';
import { hasServerRole } from '@/lib/serverRoles';
import { ROAD_SURVEY_WRITE_ROLES } from '@/lib/roles';

export const ROAD_REGISTRY_MODULE = 'road-registry';

export async function canReadRoadRegistry(session: unknown): Promise<boolean> {
    return canAccessModuleServer(session, ROAD_REGISTRY_MODULE);
}

export async function canWriteRoadRegistry(session: unknown): Promise<boolean> {
    if (!(await canReadRoadRegistry(session))) return false;
    return hasServerRole(session, ROAD_SURVEY_WRITE_ROLES);
}

export const ROAD_REGISTRY_FORBIDDEN = 'Your role does not have access to Road Registry';
export const ROAD_REGISTRY_WRITE_FORBIDDEN = 'Only an AAE or administrator can modify the Road Registry';
