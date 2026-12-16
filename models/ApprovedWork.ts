import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export interface IApprovedWork extends Document {
    circle: string;
    district: string;
    subDivision: string;
    taluka: string;
    constituencyName: string; // Name of Consituancy
    budgetType: string; // Type of Budget
    wmsItemCode: string;
    approvalYear: string; // Year of Approval
    jobNumberApprovalDate: Date;
    jobNumberAmount: number; // Rs. In Lacks
    workName: string;
    proposedLength: number; // K.M./Meter
    contractProvision: string;
    rpmsCode: string;
    type: string;
    budgetHead: string;
    projectType: string;
    mlaName: string;
    roadCategory: string; // Category of Road
    workType: string; // Type of Work
    parliamentaryConstituency: string;
    mpName: string;
    natureOfWork: string;
    schemeName: string;
    buildingType?: string;
    length: number;
    chainage: string;
    estimateConsultant: string;
    f1?: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const ApprovedWorkSchema: Schema = new Schema({
    circle: { type: String, default: 'Panchayat R&B Circle, Rajkot' }, // Default based on context usually
    district: { type: String, default: 'Bhavnagar' },
    subDivision: { type: String },
    taluka: { type: String },
    constituencyName: { type: String },
    budgetType: { type: String },
    wmsItemCode: { type: String },
    approvalYear: { type: String },
    jobNumberApprovalDate: { type: Date },
    jobNumberAmount: { type: Number },
    workName: { type: String, required: true },
    proposedLength: { type: Number },
    contractProvision: { type: String },
    rpmsCode: { type: String },
    type: { type: String },
    budgetHead: { type: String },
    projectType: { type: String },
    mlaName: { type: String },
    roadCategory: { type: String },
    workType: { type: String },
    parliamentaryConstituency: { type: String },
    mpName: { type: String },
    natureOfWork: { type: String },
    schemeName: { type: String },
    buildingType: { type: String },
    length: { type: Number },
    chainage: { type: String },
    estimateConsultant: { type: String },
    f1: { type: Schema.Types.ObjectId, ref: 'F1' },
    remarks: { type: String },
}, {
    timestamps: true,
});

ApprovedWorkSchema.index({ workType: 1 });
ApprovedWorkSchema.index({ approvalYear: 1 });
ApprovedWorkSchema.index({ subDivision: 1 });
ApprovedWorkSchema.index({ workName: 1 });
ApprovedWorkSchema.index({ budgetHead: 1 });
ApprovedWorkSchema.index({ estimateConsultant: 1 });
ApprovedWorkSchema.index({ roadCategory: 1 });
ApprovedWorkSchema.index({ jobNumberApprovalDate: 1 });

// Avoid recompiling model in watch mode
if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.ApprovedWork) {
        delete mongoose.models.ApprovedWork;
    }
}

const ApprovedWork: Model<IApprovedWork> = mongoose.models.ApprovedWork || mongoose.model<IApprovedWork>('ApprovedWork', ApprovedWorkSchema);

export default ApprovedWork;
