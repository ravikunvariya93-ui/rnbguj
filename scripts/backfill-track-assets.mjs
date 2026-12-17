/**
 * One-time backfill: project legacy survey.features into the canonical trackRoad.assets.
 * Idempotent — skips roads that already have assets. Run: node scripts/backfill-track-assets.mjs
 * Requires MONGODB_URI in .env.local (parsed manually, no dotenv dependency).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, '..', '.env.local');
const env = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
const uriMatch = env.match(/^MONGODB_URI=(.+)$/m);
if (!uriMatch) {
    console.error('MONGODB_URI not found in .env.local');
    process.exit(1);
}

const ASSET_TYPES = new Set([
    'Hume pipe', 'Slab Culvert', 'Vented Causeway', 'Flushed Causeway', 'Box Culvert',
    'Culvert', 'Bridge', 'Slab', 'Drain', 'Other',
]);

await mongoose.connect(uriMatch[1].trim().replace(/^"|"$/g, ''));
const roads = mongoose.connection.db.collection('ruralroads');

let created = 0;
let skipped = 0;

const cursor = roads.find(
    { 'survey.features.0': { $exists: true }, 'trackRoad.assets.0': { $exists: false } },
    { projection: { name: 1, survey: 1, trackRoad: 1 } }
);

for await (const road of cursor) {
    const features = Array.isArray(road.survey?.features) ? road.survey.features : [];
    if (features.length === 0) {
        skipped++;
        continue;
    }
    const assets = features.slice(0, 100).map((feature) => ({
        assetId: String(feature.id || new mongoose.Types.ObjectId()),
        assetType: ASSET_TYPES.has(feature.type) ? feature.type : 'Other',
        ...(typeof feature.chainageM === 'number' ? { chainageKm: feature.chainageM / 1000 } : {}),
        ...(feature.condition ? { condition: feature.condition } : {}),
        ...(typeof feature.lat === 'number' ? { lat: feature.lat } : {}),
        ...(typeof feature.lng === 'number' ? { lng: feature.lng } : {}),
        photos: feature.photoUrl ? [{ url: feature.photoUrl, fileName: '' }] : [],
    }));
    await roads.updateOne(
        { _id: road._id },
        {
            $set: {
                trackRoad: {
                    surfaceType: road.trackRoad?.surfaceType || '',
                    laneType: road.trackRoad?.laneType || '',
                    roadCategory: road.trackRoad?.roadCategory || '',
                    assets,
                },
                featureCount: assets.length,
            },
        }
    );
    created++;
}

console.log(`Backfill complete. Assets created: ${created}, skipped: ${skipped}`);
await mongoose.disconnect();
