import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IPackage extends Document {
    packageId?: number;
    packageName: string;
    subDivision?: string;
    workType?: string;
    buildingType?: string;
    works: {
        workId: mongoose.Schema.Types.ObjectId;
        workName: string;
        amount: number; // Snapshot of amount
        tsNotRequired?: boolean;
    }[];
    dtpConsultant?: string;
    budgetHead?: string;
    committee?: string;
    committeeDate?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const PackageSchema: Schema = new Schema({
    packageId: { type: Number, unique: true, sparse: true },
    packageName: { type: String, required: true },
    subDivision: { type: String },
    workType: { type: String },
    buildingType: { type: String },
    budgetHead: { type: String },
    works: [{
        workId: { type: mongoose.Schema.Types.ObjectId, ref: 'TechnicalSanction' },
        workName: { type: String },
        amount: { type: Number },
        tsNotRequired: { type: Boolean, default: false }
    }],
    dtpConsultant: { type: String },
    committee: { type: String },
    committeeDate: { type: Date },
}, {
    timestamps: true,
});

PackageSchema.index({ createdAt: 1 });
PackageSchema.index({ subDivision: 1, createdAt: -1 });
PackageSchema.index({ packageName: 1 });
PackageSchema.index({ 'works.workName': 1 });
PackageSchema.index({ workType: 1 });
PackageSchema.index({ budgetHead: 1 });
PackageSchema.index({ committee: 1 });

// Avoid recompiling model in watch mode
if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.Package) {
        delete mongoose.models.Package;
    }
}

const Package: Model<IPackage> = mongoose.models.Package || mongoose.model<IPackage>('Package', PackageSchema);

export default Package;
