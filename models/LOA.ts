import mongoose, { Schema, Document } from 'mongoose';

export interface ILOA extends Document {
    tenderId: mongoose.Schema.Types.ObjectId;
    stampDuty: number;
    defectLiabilityPeriod: string;
    workDurationMonths: number;
    acceptanceLetterWorksheetNo: string;
    acceptanceLetterDate: Date;
    notices?: { wsNo?: string; noticeDate?: Date }[];
    createdAt: Date;
    updatedAt: Date;
}

const LOASchema: Schema = new Schema({
    tenderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tender', required: true },
    stampDuty: { type: Number },
    defectLiabilityPeriod: { type: String },
    workDurationMonths: { type: Number },
    acceptanceLetterWorksheetNo: { type: String },
    acceptanceLetterDate: { type: Date },
    notices: [{
        wsNo: { type: String },
        noticeDate: { type: Date },
    }],
}, {
    timestamps: true,
});

LOASchema.index({ tenderId: 1 });
LOASchema.index({ acceptanceLetterDate: 1 });
LOASchema.index({ createdAt: -1 });

// Delete existing model to prevent overwrite error in development hot reload
if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.LOA) {
        delete mongoose.models.LOA;
    }
}

const LOA = mongoose.models.LOA || mongoose.model<ILOA>('LOA', LOASchema);

export default LOA;
