import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';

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
    const packages = db.collection('packages');
    const counters = db.collection('counters');

    await packages.createIndex({ packageId: 1 }, { unique: true, sparse: true });

    const docs = await packages.find({}, { projection: { _id: 1, packageId: 1 } }).sort({ _id: 1 }).toArray();
    let next = docs.reduce((max, d) => Math.max(max, Number(d.packageId) || 0), 0);

    const updates = [];
    for (const doc of docs) {
      if (doc.packageId === undefined || doc.packageId === null) {
        next += 1;
        updates.push({ updateOne: { filter: { _id: doc._id }, update: { $set: { packageId: next } } } });
      }
    }

    if (updates.length > 0) {
      await packages.bulkWrite(updates, { ordered: true });
    }
    await counters.updateOne({ _id: 'packageId' }, { $set: { seq: next } }, { upsert: true });
    console.log(`Assigned ${updates.length} Package IDs; ${docs.length} packages total; counter = ${next}.`);
  } finally {
    await client.close();
  }
}

run().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
