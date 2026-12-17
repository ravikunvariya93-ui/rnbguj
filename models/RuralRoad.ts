import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { ROAD_SURVEY_CONDITIONS, type RoadSurvey } from '@/lib/roadSurvey';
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
    scheme?: string;
    lastTreatmentYear?: number;
    surveyorName?: string;
    surveyorDesignation?: string;
    remarks?: string;
    approvedWork?: Types.ObjectId;
    f1?: Types.ObjectId;
    survey?: RoadSurvey;
    surveyedBy?: string;
    surveyedAt?: Date;
    importedKmlFileName?: string;
    importedKmlAt?: Date;
    mobileDraftId?: string;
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
    trackRoad?: {
        surfaceType: string;
        laneType: string;
        roadCategory: string;
        assets: Array<{
            assetId: string;
            assetType: string;
            chainageKm?: number;
            lengthM?: number;
            widthM?: number;
            vents?: number;
            condition?: string;
            yearBuilt?: number;
            lat?: number;
            lng?: number;
            photos: Array<{ url: string; fileName?: string }>;
        }>;
    };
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
    condition: { type: String, enum: [...ROAD_SURVEY_CONDITIONS] },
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
    authorDesignation: { type: String },
}, { _id: false });

const MaintenanceSchema = new Schema({
    date: { type: Date, required: true },
    type: { type: String, enum: ['Periodic Renewal', 'Patchwork', 'Resurfacing', 'Other'], required: true },
    agency: { type: String, required: true },
    amount: { type: Number },
    remarks: { type: String },
}, { timestamps: true });

const TrackRoadPhotoSchema = new Schema({
    url: { type: String, required: true },
    fileName: { type: String, default: '' },
}, { _id: false });

const TrackRoadAssetSchema = new Schema({
    assetId: { type: String, required: true },
    assetType: { type: String, required: true },
    chainageKm: { type: Number },
    lengthM: { type: Number },
    widthM: { type: Number },
    vents: { type: Number },
    condition: { type: String },
    yearBuilt: { type: Number },
    lat: { type: Number },
    lng: { type: Number },
    photos: { type: [TrackRoadPhotoSchema], default: [] },
}, { _id: false });

const TrackRoadSchema = new Schema({
    surfaceType: { type: String, default: '' },
    laneType: { type: String, default: '' },
    roadCategory: { type: String, default: '' },
    assets: { type: [TrackRoadAssetSchema], default: [] },
}, { _id: false });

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
    scheme: { type: String },
    lastTreatmentYear: { type: Number },
    surveyorName: { type: String },
    surveyorDesignation: { type: String },
    remarks: { type: String },
    approvedWork: { type: Schema.Types.ObjectId, ref: 'ApprovedWork', index: true },
    f1: { type: Schema.Types.ObjectId, ref: 'F1', index: true },
    survey: { type: RoadSurveySchema, default: undefined },
    surveyedBy: { type: String },
    surveyedAt: { type: Date },
    importedKmlFileName: { type: String },
    importedKmlAt: { type: Date },
    mobileDraftId: { type: String },
    startVillage: { type: String, default: '' },
    endVillage: { type: String, default: '' },
    hasSurvey: { type: Boolean, default: false, index: true },
    featureCount: { type: Number, default: 0 },
    maintenance: { type: [MaintenanceSchema], default: [] },
    trackRoad: { type: TrackRoadSchema, default: undefined },
}, {
    timestamps: true,
});

RuralRoadSchema.index({ taluka: 1 });
RuralRoadSchema.index({ subDivision: 1 });
RuralRoadSchema.index({ fromVillage: 1 });
RuralRoadSchema.index({ name: 1 });
RuralRoadSchema.index({ mobileDraftId: 1 }, { unique: true, sparse: true });

if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.RuralRoad) {
        delete mongoose.models.RuralRoad;
    }
}

const RuralRoad: Model<IRuralRoad> = mongoose.models.RuralRoad || mongoose.model<IRuralRoad>('RuralRoad', RuralRoadSchema);

export default RuralRoad;
