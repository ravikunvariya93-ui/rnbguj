import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IAgency extends Document {
    name: string;
    proprietorName?: string;
    address?: string;
    mobileNo?: string;
    agencyType?: string;
    gstNo?: string;
    createdAt: Date;
    updatedAt: Date;
}

const AgencySchema: Schema = new Schema({
    name: { type: String, required: true },
    proprietorName: { type: String },
    address: { type: String },
    mobileNo: { type: String },
    agencyType: { type: String },
    gstNo: { type: String },
}, {
    timestamps: true,
});

// Contractor lookups use collation({ locale: 'en', strength: 2 }); the index
// must be created with the same collation to be usable by those queries.
AgencySchema.index({ name: 1 }, { collation: { locale: 'en', strength: 2 } });

// Avoid recompiling model in watch mode
if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.Agency) {
        delete mongoose.models.Agency;
    }
}

const Agency: Model<IAgency> = mongoose.models.Agency || mongoose.model<IAgency>('Agency', AgencySchema);

export default Agency;
