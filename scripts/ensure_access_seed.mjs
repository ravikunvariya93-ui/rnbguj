import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';

// Load .env.local manually if not loaded (same approach as ensure_indexes.mjs)
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

// One-off migration: these seeds used to run on every login + /api/me request via
// ensureAccessSeeded(). Kept here so they run once per environment instead.
// Keep in sync with MODULES/ROLE_SEEDS in lib/access.ts and ensureAccessSeeded in lib/accessServer.ts.
const ALL_MODULE_KEYS = [
  'dashboard',
  'tasks',
  'f1',
  'approved-works',
  'technical-sanctions',
  'packages',
  'committee',
  'tenders',
  'agreements',
  'bills',
  'excess-proposals',
  'time-limit-proposals',
  'contractors',
  'road-registry',
  'progress-roads',
  'progress-buildings',
  'knowledge',
  'reports',
  'admin',
];

const FULL_APP = ALL_MODULE_KEYS.filter((k) => k !== 'admin');
const NO_BILLS = FULL_APP.filter((k) => k !== 'bills');
const NO_BILLS_NO_ROAD = NO_BILLS.filter((k) => k !== 'road-registry');

const ROLE_SEEDS = [
  { key: 'ADMIN', label: 'Administrator', modules: ALL_MODULE_KEYS },
  { key: 'TENDERCLERK', label: 'Tender Clerk', modules: NO_BILLS },
  { key: 'AAE', label: 'Additional Assistant Engineer (AAE)', modules: NO_BILLS },
  { key: 'DEE', label: 'Deputy Executive Engineer (DEE)', modules: NO_BILLS },
  { key: 'SDC', label: 'Sub Divisional Clerk (SDC)', modules: NO_BILLS_NO_ROAD },
];

const JURISDICTION_SEEDS = [
  {
    name: 'State Road and Building Division, Bhavnagar',
    type: 'DIVISION',
    matchKey: 'State Road and Building Division, Bhavnagar',
  },
];

async function run() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI not found in environment or .env.local');
    process.exit(1);
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db();
    console.log(`Target Database: ${db.databaseName}`);

    const roles = db.collection('roles');
    const jurisdictions = db.collection('jurisdictions');

    let roleUpserts = 0;
    for (const r of ROLE_SEEDS) {
      const res = await roles.updateOne(
        { key: r.key },
        { $setOnInsert: { ...r, isSystem: true, createdAt: new Date(), updatedAt: new Date() } },
        { upsert: true }
      );
      roleUpserts += res.upsertedCount || 0;
    }
    console.log(`Role seeds: ${ROLE_SEEDS.length} checked, ${roleUpserts} inserted`);

    // Additive grants — mirror lib/accessServer.ts ensureAccessSeeded().
    await roles.updateMany({ modules: { $ne: 'tasks' } }, { $addToSet: { modules: 'tasks' } });
    await roles.updateMany({ modules: { $ne: 'knowledge' } }, { $addToSet: { modules: 'knowledge' } });
    await roles.updateMany(
      { $and: [{ modules: 'packages' }, { modules: { $ne: 'progress-roads' } }] },
      { $addToSet: { modules: 'progress-roads' } }
    );
    await roles.updateMany(
      { $and: [{ modules: 'packages' }, { modules: { $ne: 'progress-buildings' } }] },
      { $addToSet: { modules: 'progress-buildings' } }
    );
    await roles.updateMany(
      { $and: [{ modules: 'approved-works' }, { modules: { $ne: 'f1' } }] },
      { $addToSet: { modules: 'f1' } }
    );
    await roles.updateMany(
      { key: { $in: ['ADMIN', 'AAE', 'DEE', 'TENDERCLERK'] }, modules: { $ne: 'road-registry' } },
      { $addToSet: { modules: 'road-registry' } }
    );
    await roles.updateMany(
      {
        $and: [
          { $or: [{ modules: 'bills' }, { modules: 'excess-proposals' }] },
          { modules: { $ne: 'time-limit-proposals' } },
        ],
      },
      { $addToSet: { modules: 'time-limit-proposals' } }
    );

    let jurisdictionUpserts = 0;
    for (const seed of JURISDICTION_SEEDS) {
      const res = await jurisdictions.updateOne(
        { $or: [{ name: seed.name }, { matchKey: seed.matchKey }] },
        {
          $setOnInsert: { name: seed.name, matchKey: seed.matchKey },
          $set: { type: seed.type },
        },
        { upsert: true }
      );
      jurisdictionUpserts += res.upsertedCount || 0;
    }
    console.log(`Jurisdiction seeds: ${JURISDICTION_SEEDS.length} checked, ${jurisdictionUpserts} inserted`);

    console.log('Access seed complete.');
  } catch (error) {
    console.error('Access seed failed:', error);
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}

run();
