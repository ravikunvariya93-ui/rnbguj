import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';

// Load .env.local manually if not loaded (same approach as backup_database.mjs)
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

// Keep in sync with the schema declarations in models/.
const INDEXES = {
  approvedworks: [
    { keys: { workName: 1 } },
    { keys: { subDivision: 1 } },
    { keys: { workType: 1 } },
    { keys: { approvalYear: 1 } },
    { keys: { budgetHead: 1 } },
    { keys: { estimateConsultant: 1 } },
    { keys: { roadCategory: 1 } },
    { keys: { jobNumberApprovalDate: 1 } },
  ],
  technicalsanctions: [
    { keys: { workName: 1 } },
    { keys: { tsDate: -1 } },
  ],
  packages: [
    { keys: { packageId: 1 }, options: { unique: true, sparse: true } },
    { keys: { 'works.workName': 1 } },
    { keys: { workType: 1 } },
    { keys: { budgetHead: 1 } },
    { keys: { committee: 1 } },
  ],
  tenders: [
    { keys: { packageId: 1 } },
    { keys: { packageId: 1, trialNo: -1 } },
    { keys: { cancelled: 1 } },
    { keys: { proposalDate: 1 } },
    { keys: { tenderApprovalDate: 1 } },
    { keys: { acceptanceLetterDate: 1 } },
    { keys: { workOrderDate: 1 } },
    { keys: { contractorName: 1 } },
  ],
  bills: [
    { keys: { workOrderId: 1 } },
    { keys: { billDate: 1 } },
    { keys: { createdAt: -1 } },
  ],
  workorders: [
    { keys: { loaId: 1 } },
    { keys: { agreementYear: 1, agreementNo: 1 } },
    { keys: { notRequired: 1 } },
    { keys: { createdAt: -1 } },
  ],
  agencies: [
    {
      keys: { name: 1 },
      options: { collation: { locale: 'en', strength: 2 } },
    },
  ],
  loas: [
    { keys: { tenderId: 1 } },
    { keys: { acceptanceLetterDate: 1 } },
    { keys: { createdAt: -1 } },
  ],
  boqs: [{ keys: { tenderId: 1 } }],
  dtps: [
    { keys: { tsId: 1 } },
    { keys: { createdAt: -1 } },
  ],
  approvals: [
    { keys: { tenderId: 1 } },
    { keys: { createdAt: -1 } },
  ],
  ruralroads: [
    { keys: { approvedWork: 1 } },
    { keys: { f1: 1 } },
    { keys: { hasSurvey: 1 } },
    { keys: { taluka: 1 } },
    { keys: { subDivision: 1 } },
    { keys: { fromVillage: 1 } },
    { keys: { name: 1 } },
    { keys: { mobileDraftId: 1 }, options: { unique: true, sparse: true } },
  ],
};

async function run() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI not found in environment or .env.local');
    process.exit(1);
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  let created = 0;
  let skipped = 0;
  let failed = 0;

  try {
    console.log('Connecting to MongoDB...');
    await client.connect();
    const db = client.db();
    console.log(`Target Database: ${db.databaseName}`);

    for (const [collectionName, indexes] of Object.entries(INDEXES)) {
      const collection = db.collection(collectionName);
      for (const { keys, options = {} } of indexes) {
        try {
          await collection.createIndex(keys, options);
          created++;
          console.log(`  ✓ ${collectionName}: ${JSON.stringify(keys)}`);
        } catch (error) {
          // 85 = IndexOptionsConflict, 86 = IndexKeySpecsConflict
          if (error.code === 85 || error.code === 86) {
            skipped++;
            console.warn(`  ! ${collectionName}: ${JSON.stringify(keys)} already exists with different options`);
          } else {
            failed++;
            console.error(`  ✗ ${collectionName}: ${JSON.stringify(keys)} — ${error.message}`);
          }
        }
      }
    }

    console.log(`\nIndexes: ${created} ensured, ${skipped} skipped, ${failed} failed.`);
    if (failed > 0) process.exitCode = 1;
  } catch (error) {
    console.error('Index provisioning failed:', error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

run();
