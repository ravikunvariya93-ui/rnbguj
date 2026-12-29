import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import dbConnect from '@/lib/db';
import User from '@/models/User';
import Role from '@/models/Role';
import Jurisdiction from '@/models/Jurisdiction';
import { auth } from '@/auth';
import { ROLE_SEED_MAP } from '@/lib/access';

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

interface RoleLean {
  key: string;
  label?: string;
  modules?: string[];
}

interface UserLean {
  name?: string;
  username?: string;
  roles?: string[];
  role?: string;
  officeType?: string;
  jurisdiction?: string;
}

async function resolveIdentity(uid: string) {
  await dbConnect();
  const user = await User.findById(uid).lean() as unknown as UserLean | null;
  if (!user) return null;

  let roleKeys = Array.isArray(user.roles) ? user.roles.map((k) => String(k).toUpperCase()).filter(Boolean) : [];
  if (roleKeys.length === 0 && user.role) {
    roleKeys = [String(user.role).toUpperCase()];
    await User.findByIdAndUpdate(uid, { $set: { roles: roleKeys }, $unset: { role: '' } }).catch(() => null);
  }

  const roleDocs = await Role.find({ key: { $in: roleKeys } }).lean() as unknown as RoleLean[];
  const roleByKey = new Map(roleDocs.map((r) => [r.key, r]));
  const moduleSet = new Set<string>();
  roleKeys.forEach((k) => {
    const mods = roleByKey.get(k)?.modules ?? ROLE_SEED_MAP[k]?.modules ?? [];
    (mods as string[]).forEach((m) => moduleSet.add(m));
  });
  const primaryKey = roleKeys[0] || '';
  const primaryDoc = roleByKey.get(primaryKey);

  let jurisdictionName = '';
  if (user.jurisdiction && OBJECT_ID_RE.test(String(user.jurisdiction))) {
    const jDoc = await Jurisdiction.findById(user.jurisdiction).select('name').lean() as unknown as { name?: string } | null;
    jurisdictionName = jDoc?.name || '';
  }

  return {
    role: primaryKey,
    roles: roleKeys,
    roleLabel: primaryDoc?.label || ROLE_SEED_MAP[primaryKey]?.label || primaryKey,
    roleLabels: roleKeys.map((k) => roleByKey.get(k)?.label || ROLE_SEED_MAP[k]?.label || k),
    officeType: user.officeType || 'DIVISION',
    jurisdiction: user.jurisdiction || '',
    jurisdictionName,
    modules: Array.from(moduleSet),
    username: user.username,
    name: user.name,
  };
}

// Access-schema truth per user is cached briefly so the sidebar's frequent
// /api/me calls don't hit the DB each time (the uid is part of the cache key).
const resolveIdentityCached = unstable_cache(resolveIdentity, ['api:me:v1'], { revalidate: 30 });

export async function GET() {
  const session = await auth();
  const uid = (session?.user as { id?: string } | undefined)?.id;
  if (!uid || !OBJECT_ID_RE.test(uid)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const payload = await resolveIdentityCached(uid);
    if (!payload) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({ error: 'Failed to resolve identity' }, { status: 500 });
  }
}
