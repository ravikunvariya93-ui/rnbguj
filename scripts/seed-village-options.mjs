/**
 * Seed the VillageOption master with the complete Bhavnagar district
 * taluka -> village directory (sourced from villageinfo.in Census 2011 lists).
 *
 * Idempotent: upserts by normalized village name key; sets taluka/active.
 * Run: node scripts/seed-village-options.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const env = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const uri = env.match(/^MONGODB_URI=(.+)$/m)?.[1].trim().replace(/^"|"$/g, '');
if (!uri) {
    console.error('MONGODB_URI not found in .env.local');
    process.exit(1);
}

const dataFile = path.join(__dirname, 'data', 'bhavnagar-villages.json');
const directory = JSON.parse(fs.readFileSync(dataFile, 'utf8'));

const normalizeKey = (name) => name.trim().toLowerCase().replace(/\s+/g, ' ');

await mongoose.connect(uri);
const col = mongoose.connection.db.collection('villageoptions');

let upserted = 0;
const talukaCounts = {};

for (const [taluka, villages] of Object.entries(directory)) {
    talukaCounts[taluka] = 0;
    for (const rawName of villages) {
        const name = String(rawName || '').trim();
        if (!name) continue;
        // Composite key: the same village name can exist in several talukas.
        const key = `${normalizeKey(name)}|${taluka.toLowerCase()}`;
        const now = new Date();
        await col.updateOne(
            { key },
            {
                $set: { name, taluka, active: true, updatedAt: now },
                $setOnInsert: { key, createdAt: now },
            },
            { upsert: true }
        );
        upserted++;
        talukaCounts[taluka]++;
    }
}

console.log('Upserted village options:', upserted);
for (const [t, c] of Object.entries(talukaCounts)) console.log(`  ${t}: ${c}`);

const totalDocs = await col.countDocuments({ active: true });
console.log('Active VillageOption docs total:', totalDocs);

const ghogha = await col.countDocuments({ taluka: 'Ghogha', active: true });
console.log('Ghogha options in DB:', ghogha);

const chada = await col.findOne({ key: 'chada' });
const ningala = await col.findOne({ key: 'ningala' });
console.log('Chada taluka:', chada?.taluka || '(unset)', '| Ningala taluka:', ningala?.taluka || '(unset)');

await mongoose.disconnect();
