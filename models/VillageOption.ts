import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IVillageOption extends Document {
    key: string;
    name: string;
    taluka: string;
    active: boolean;
    createdAt: Date;
    updatedAt: Date;
}

const VillageOptionSchema: Schema = new Schema({
    key: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    taluka: { type: String, default: '' },
    active: { type: Boolean, default: true },
}, {
    timestamps: true,
});

VillageOptionSchema.index({ active: 1 });

if (process.env.NODE_ENV !== 'production') {
    if (mongoose.models.VillageOption) {
        delete mongoose.models.VillageOption;
    }
}

const VillageOption: Model<IVillageOption> = mongoose.models.VillageOption || mongoose.model<IVillageOption>('VillageOption', VillageOptionSchema);

export default VillageOption;
