/**
 * One-time backfill: move embedded roadSurvey from ApprovedWork into RuralRoad.
 * Idempotent — keyed on RuralRoad.approvedWork. Run: node scripts/migrate-road-surveys.mjs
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

await mongoose.connect(uriMatch[1].trim().replace(/^"|"$/g, ''));
const db = mongoose.connection.db;
const works = db.collection('approvedworks');
const roads = db.collection('ruralroads');

const CATEGORIES = new Set(['VR', 'VR NP', 'ODR', 'MDR', 'SH']);

let created = 0;
let skipped = 0;
let cleared = 0;

const cursor = works.find(
    { roadSurvey: { $exists: true, $ne: null } },
    { projection: { workName: 1, taluka: 1, subDivision: 1, roadCategory: 1, length: 1, savedVillages: 1, roadSurvey: 1 } }
);

for await (const work of cursor) {
    const survey = work.roadSurvey;
    const existing = await roads.findOne({ approvedWork: work._id });
    if (existing) {
        if (!existing.survey) {
            await roads.updateOne(
                { _id: existing._id },
                {
                    $set: {
                        survey,
                        startVillage: survey?.start?.village || existing.startVillage || '',
                        endVillage: survey?.end?.village || existing.endVillage || '',
                        hasSurvey: true,
                        featureCount: survey?.features?.length || 0,
                        surveyedBy: survey?.authorName || existing.surveyedBy || '',
                        surveyedAt: survey?.completedAt || survey?.startedAt || new Date(),
                    },
                }
            );
        }
        skipped++;
    } else {
        const fromVillage = survey?.start?.village || work.savedVillages?.[0] || '';
        const toVillage = survey?.end?.village || work.savedVillages?.[1] || '';
        await roads.insertOne({
            name: work.workName || `${fromVillage} ${toVillage} Road`,
            fromVillage,
            toVillage,
            startVillage: fromVillage,
            endVillage: toVillage,
            district: 'Bhavnagar',
            taluka: work.taluka || '',
            subDivision: work.subDivision || '',
            roadCategory: CATEGORIES.has(work.roadCategory) ? work.roadCategory : '',
            ...(typeof work.length === 'number' && work.length > 0 ? { lengthKm: work.length } : {}),
            approvedWork: work._id,
            survey,
            hasSurvey: true,
            featureCount: survey?.features?.length || 0,
            surveyedBy: survey?.authorName || '',
            surveyedAt: survey?.completedAt || survey?.startedAt || new Date(),
            maintenance: [],
            createdAt: new Date(),
            updatedAt: new Date(),
        });
        created++;
    }
    await works.updateOne({ _id: work._id }, { $unset: { roadSurvey: '' } });
    cleared++;
}

console.log(`Migration complete. Created: ${created}, already existed: ${skipped}, cleared from works: ${cleared}`);
await mongoose.disconnect();
