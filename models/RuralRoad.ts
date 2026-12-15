import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import type { RoadSurvey } from '@/lib/roadSurvey';
import { ROAD_CATEGORIES, ROAD_SURFACE_TYPES, ROAD_SURFACE_CONDITIONS } from '@/lib/roadRegistry';

export interface IRuralRoad extends Document {
    name: string;
    fromVillage: string;
    toVillage: string;
    routeVillages?: string[];
    viaVillages?: string[];
    district: string;
    taluka: string;
    subDivision: string;
    roadCategory: string;
    lengthKm?: number;
    widthM?: number;
    surfaceType: string;
    surfaceCondition?: string;
    constructedYear?: number;
    contractorName: string;
    approvedWork?: Types.ObjectId;
    survey?: RoadSurvey;
    surveyedBy?: string;
    surveyedAt?: Date;
    startVillage: string;
    endVillage: string;
    hasSurvey: boolean;
    featureCount: number;
    maintenance: Array<{
        date: Date;
        type: string;
        agency: string;
        amount?: number;
        remarks?: string;
    }>;
    createdAt: Date;
    updatedAt: Date;
}

const RoadSurveyEndpointSchema = new Schema({
    village: { type: String, required: true },
    lat: { type: Number },
    lng: { type: Number },
}, { _id: false });

const RoadSurveyPointSchema = new Schema({
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    accuracy: { type: Number },
    at: { type: Date, required: true },
}, { _id: false });

const RoadSurveyFeatureSchema = new Schema({
    id: { type: String, required: true },
    type: { type: String, required: true },
    label: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    note: { type: String },
    at: { type: Date, required: true },
    condition: { type: String, enum: ['Good', 'Fair', 'Poor', 'Damaged'] },
    chainageM: { type: Number },
    photoUrl: { type: String },
}, { _id: false });

const RoadSurveySchema = new Schema({
    start: { type: RoadSurveyEndpointSchema, required: true },
    end: { type: RoadSurveyEndpointSchema, required: true },
    status: { type: String, enum: ['in-progress', 'completed'], default: 'in-progress' },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date },
    path: { type: [RoadSurveyPointSchema], default: [] },
    features: { type: [RoadSurveyFeatureSchema], default: [] },
    authorId: { type: String },
    authorName: { type: String },
}, { _id: false });

const MaintenanceSchema = new Schema({
    date: { type: Date, required: true },
    type: { type: String, enum: ['Periodic Renewal', 'Patchwork', 'Resurfacing', 'Other'], required: true },
    agency: { type: String, required: true },
    amount: { type: Number },
    remarks: { type: String },
}, { timestamps: true });

const RuralRoadSchema: Schema = new Schema({
    name: { type: String, required: true },
    fromVillage: { type: String, required: true },
    toVillage: { type: String, required: true },
    routeVillages: { type: [String], default: [] },
    viaVillages: { type: [String], default: [] },
    district: { type: String, default: 'Bhavnagar' },
    taluka: { type: String },
    subDivision: { type: String },
    roadCategory: { type: String, enum: [...ROAD_CATEGORIES, ''] },
    lengthKm: { type: Number },
    widthM: { type: Number },
    surfaceType: { type: String, enum: [...ROAD_SURFACE_TYPES, ''] },
    surfaceCondition: { type: String, enum: [...ROAD_SURFACE_CONDITIONS, ''] },
    constructedYear: { type: Number },
    contractorName: { type: String },
    approvedWork: { type: Schema.Types.ObjectId, ref: 'ApprovedWork', index: true },
    survey: { type: RoadSurveySchema, default: undefined },
    surveyedBy: { type: String },
    surveyedAt: { type: Date },
    startVillage: { type: String, default: '' },
    endVillage: { type: String, default: '' },
    hasSurvey: { type: Boolean, default: false, index: true },
    featureCount: { type: Number, default: 0 },
    maintenance: { type: [MaintenanceSchema], default: [] },
}, {
    timestamps: true,
});

RuralRoadSchema.index({ taluka: 1 });
RuralRoadSchema.index({ subDivision: 1 });
RuralRoadSchema.index({ fromVillage: 1 });
RuralRoadSchema.index({ name: 1 });

if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.RuralRoad) {
        delete mongoose.models.RuralRoad;
    }
}

const RuralRoad: Model<IRuralRoad> = mongoose.models.RuralRoad || mongoose.model<IRuralRoad>('RuralRoad', RuralRoadSchema);

export default RuralRoad;
