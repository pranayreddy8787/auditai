import mongoose, { Schema, Document } from 'mongoose';

export interface IFramework extends Document {
  organizationId: mongoose.Types.ObjectId;
  code: string;
  name: string;
  version: string;
  authority: string;
  description: string;
  sourceType: 'Verified Import' | 'Demo Seed (Fictionalized)' | 'Custom Internal';
  isVerifiedContent: boolean;
  totalRequirementsCount: number;
  complianceStatus: 'Compliant' | 'Partially Compliant' | 'Non-Compliant' | 'Under Assessment';
  lastAssessmentDate?: Date;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FrameworkSchema = new Schema<IFramework>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    version: { type: String, required: true },
    authority: { type: String, required: true },
    description: { type: String, required: true },
    sourceType: {
      type: String,
      enum: ['Verified Import', 'Demo Seed (Fictionalized)', 'Custom Internal'],
      default: 'Demo Seed (Fictionalized)',
    },
    isVerifiedContent: { type: Boolean, default: false },
    totalRequirementsCount: { type: Number, default: 0 },
    complianceStatus: {
      type: String,
      enum: ['Compliant', 'Partially Compliant', 'Non-Compliant', 'Under Assessment'],
      default: 'Under Assessment',
    },
    lastAssessmentDate: { type: Date },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

FrameworkSchema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Framework = mongoose.model<IFramework>('Framework', FrameworkSchema);
