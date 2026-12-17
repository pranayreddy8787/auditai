import mongoose, { Schema, Document } from 'mongoose';

export interface IPolicy extends Document {
  organizationId: mongoose.Types.ObjectId;
  policyCode: string;
  title: string;
  category: string;
  version: string;
  ownerId: mongoose.Types.ObjectId;
  summary: string;
  content: string;
  relatedFrameworkIds: mongoose.Types.ObjectId[];
  relatedControlIds: mongoose.Types.ObjectId[];
  status: 'Draft' | 'Active' | 'Needs Revision' | 'Archived';
  lastReviewedAt?: Date;
  nextReviewDate?: Date;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PolicySchema = new Schema<IPolicy>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    policyCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, required: true },
    version: { type: String, default: '1.0' },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    summary: { type: String, required: true },
    content: { type: String, required: true },
    relatedFrameworkIds: [{ type: Schema.Types.ObjectId, ref: 'Framework' }],
    relatedControlIds: [{ type: Schema.Types.ObjectId, ref: 'Control' }],
    status: { type: String, enum: ['Draft', 'Active', 'Needs Revision', 'Archived'], default: 'Active' },
    lastReviewedAt: { type: Date },
    nextReviewDate: { type: Date },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

PolicySchema.index({ organizationId: 1, policyCode: 1 }, { unique: true });

export const Policy = mongoose.model<IPolicy>('Policy', PolicySchema);
