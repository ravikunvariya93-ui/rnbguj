import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const env = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
const uri = env.match(/^MONGODB_URI=(.+)$/m)?.[1].trim().replace(/^"|"$/g, '');
if (!uri) {
    console.error('MONGODB_URI not found in .env.local');
    process.exit(1);
}

const fileName = 'F1 F2 Bhavnagar (30-07-26) FINAL';
const filePath = [path.join(root, `${fileName}.xlsx`), path.join(root, `${fileName}.xls`)].find(fs.existsSync);
if (!filePath) {
    console.error(`F1 workbook not found in ${root}`);
    process.exit(1);
}

const fieldIndexes = [
    ['division', 0],
    ['districtName', 1],
    ['taluka', 2],
    ['areaType', 3],
    ['planNo', 4],
    ['roadName', 5],
    ['roadCategory', 6],
    ['roadNumber', 7],
    ['schemeType', 8],
    ['surfaceType', 9],
    ['carriageWayType', 10],
    ['chainageFrom', 11],
    ['chainageTo', 12],
    ['lengthKm', 13],
];

const workbook = XLSX.readFile(filePath, { cellDates: true });
const sheetName = workbook.SheetNames.find((name) => name.toLowerCase() === 'f1 details (2)')
    || workbook.SheetNames.find((name) => /^f1/i.test(name));
if (!sheetName) {
    console.error(`No F1 sheet found. Sheets: ${workbook.SheetNames.join(', ')}`);
    process.exit(1);
}

const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', raw: false });
const now = new Date();
const documents = [];

for (let index = 5; index < rows.length; index++) {
    const row = rows[index] || [];
    if (!row.some((cell) => String(cell ?? '').trim())) continue;

    const roadName = String(row[5] ?? '').trim();
    if (!roadName) continue;

    const document = {
        _id: new mongoose.Types.ObjectId(),
        savedVillages: [],
        sourceRow: index + 1,
        sourceFile: path.basename(filePath),
        importedAt: now,
        createdAt: now,
        updatedAt: now,
    };

    for (const [key, columnIndex] of fieldIndexes) {
        const value = row[columnIndex];
        const text = value === undefined || value === null ? '' : String(value).trim();
        if (key === 'lengthKm') {
            document[key] = Number(text.replace(/,/g, '')) || 0;
        } else {
            document[key] = text;
        }
    }

    document.searchText = fieldIndexes
        .map(([key]) => String(document[key] ?? '').trim())
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    documents.push(document);
}

try {
    await mongoose.connect(uri);
    const collection = mongoose.connection.db.collection('f1');
    const removed = (await collection.deleteMany({})).deletedCount;
    if (documents.length > 0) await collection.insertMany(documents, { ordered: true });
    const roadRows = documents.filter((document) => document.roadName).length;
    console.log(`F1 sheet: ${sheetName}`);
    console.log(`Replaced ${removed} records with ${documents.length} rows (${roadRows} named roads).`);
} finally {
    await mongoose.disconnect();
}
