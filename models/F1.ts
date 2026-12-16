import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IF1Record extends Document {
    division: string;
    districtName: string;
    taluka: string;
    areaType: string;
    planNo: string;
    roadName: string;
    roadCategory: string;
    roadNumber: string;
    schemeType: string;
    surfaceType: string;
    carriageWayType: string;
    chainageFrom: string;
    chainageTo: string;
    lengthKm: number;
    savedVillages: string[];
    sourceRow: number;
    sourceFile: string;
    importedAt: Date;
    searchText: string;
    createdAt: Date;
    updatedAt: Date;
}

const F1Schema: Schema = new Schema({
    division: { type: String, default: '' },
    districtName: { type: String, default: '' },
    taluka: { type: String, default: '' },
    areaType: { type: String, default: '' },
    planNo: { type: String, default: '' },
    roadName: { type: String, default: '' },
    roadCategory: { type: String, default: '' },
    roadNumber: { type: String, default: '' },
    schemeType: { type: String, default: '' },
    surfaceType: { type: String, default: '' },
    carriageWayType: { type: String, default: '' },
    chainageFrom: { type: String, default: '' },
    chainageTo: { type: String, default: '' },
    lengthKm: { type: Number, default: 0 },
    savedVillages: { type: [String], default: [] },
    sourceRow: { type: Number, default: 0 },
    sourceFile: { type: String, default: '' },
    importedAt: { type: Date, default: Date.now },
    searchText: { type: String, default: '' },
}, { timestamps: true, collection: 'f1' });

F1Schema.index({ sourceRow: 1 });
F1Schema.index({ roadName: 1 });
F1Schema.index({ taluka: 1 });
F1Schema.index({ searchText: 1 });

if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.F1) {
        delete mongoose.models.F1;
    }
}

const F1: Model<IF1Record> = mongoose.models.F1 || mongoose.model<IF1Record>('F1', F1Schema);

export default F1;
