import { getServerIdentity } from '@/lib/accessServer';

function tokenRoles(session: unknown): string[] {
    const user = (session as { user?: { id?: string; role?: string; roles?: string[] } } | null | undefined)?.user;
    const values: (string | undefined)[] = [
        ...(Array.isArray(user?.roles) ? user.roles : []),
        user?.role,
    ];
    return values.filter((value): value is string => typeof value === 'string' && !!value).map((value) => value.toUpperCase());
}

export async function hasServerRole(session: unknown, allowed: string[]): Promise<boolean> {
    const wanted = allowed.map((role) => role.toUpperCase());
    const identity = await getServerIdentity(session);
    if (identity?.roles?.length) {
        return identity.roles.some((role) => wanted.includes(role.toUpperCase()));
    }
    return tokenRoles(session).some((role) => wanted.includes(role));
}
