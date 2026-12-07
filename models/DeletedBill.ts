import mongoose, { Schema, Document, Model } from 'mongoose';

/**
 * Archive of bills removed from the Bills list. The full bill document is kept
 * in `bill` so it can be restored later; the flat fields are denormalised for
 * fast listing/searching on /bills/deleted.
 */
export interface IDeletedBill extends Document {
    originalId: mongoose.Schema.Types.ObjectId;
    workOrderId?: mongoose.Schema.Types.ObjectId;
    billType?: string;
    runningBillNumber?: number;
    billDate?: Date;
    grossAmount?: number;
    netPaidAmount?: number;
    packageName?: string;
    contractorName?: string;
    bill: Record<string, unknown>;
    deletedAt: Date;
    deletedById?: string;
    deletedByName?: string;
    deletedByUsername?: string;
    createdAt: Date;
    updatedAt: Date;
}

const DeletedBillSchema: Schema = new Schema({
    originalId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    workOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkOrder' },
    billType: { type: String },
    runningBillNumber: { type: Number },
    billDate: { type: Date },
    grossAmount: { type: Number },
    netPaidAmount: { type: Number },
    packageName: { type: String },
    contractorName: { type: String },
    bill: { type: Schema.Types.Mixed, required: true },
    deletedAt: { type: Date, default: Date.now, index: true },
    deletedById: { type: String },
    deletedByName: { type: String },
    deletedByUsername: { type: String },
}, {
    timestamps: true,
});

DeletedBillSchema.index({ deletedAt: -1 });

if (process.env.NODE_ENV !== 'production') delete mongoose.models.DeletedBill;

const DeletedBill: Model<IDeletedBill> = mongoose.models.DeletedBill || mongoose.model<IDeletedBill>('DeletedBill', DeletedBillSchema);

export default DeletedBill;
