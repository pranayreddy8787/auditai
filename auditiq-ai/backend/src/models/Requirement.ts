import mongoose, { Schema, Document } from 'mongoose';

export interface IRequirement extends Document {
  organizationId: mongoose.Types.ObjectId;
  frameworkId: mongoose.Types.ObjectId;
  requirementCode: string;
  domain: string;
  title: string;
  description: string;
  mappedControlIds: mongoose.Types.ObjectId[];
  assessmentStatus: 'Met' | 'Partially Met' | 'Gap Identified' | 'Not Assessed';
  gapNotes?: string;
  evidenceIds: mongoose.Types.ObjectId[];
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RequirementSchema = new Schema<IRequirement>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    frameworkId: { type: Schema.Types.ObjectId, ref: 'Framework', required: true, index: true },
    requirementCode: { type: String, required: true, trim: true },
    domain: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    mappedControlIds: [{ type: Schema.Types.ObjectId, ref: 'Control' }],
    assessmentStatus: {
      type: String,
      enum: ['Met', 'Partially Met', 'Gap Identified', 'Not Assessed'],
      default: 'Not Assessed',
    },
    gapNotes: { type: String },
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: 'Evidence' }],
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

RequirementSchema.index({ organizationId: 1, frameworkId: 1, requirementCode: 1 }, { unique: true });

export const Requirement = mongoose.model<IRequirement>('Requirement', RequirementSchema);
