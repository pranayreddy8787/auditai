import mongoose, { Schema, Document } from 'mongoose';

export interface IRegulatoryUpdate extends Document {
  organizationId: mongoose.Types.ObjectId;
  updateCode: string;
  title: string;
  jurisdiction: string;
  frameworkCode: string;
  sourceName: string;
  sourceUrl: string;
  publicationDate: Date;
  effectiveDate?: Date;
  affectedRequirement: string;
  summary: string;
  impactAssessment: string;
  impactSeverity: 'Critical' | 'High' | 'Medium' | 'Low';
  affectedControlIds: mongoose.Types.ObjectId[];
  affectedPolicyIds: mongoose.Types.ObjectId[];
  remediationRecommendations: string[];
  reviewStatus: 'New' | 'Under Review' | 'Assessed' | 'Action Planned' | 'Closed';
  reviewedBy?: mongoose.Types.ObjectId;
  isConfiguredLiveFeed: boolean;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RegulatoryUpdateSchema = new Schema<IRegulatoryUpdate>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    updateCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    jurisdiction: { type: String, required: true },
    frameworkCode: { type: String, required: true },
    sourceName: { type: String, required: true },
    sourceUrl: { type: String, required: true },
    publicationDate: { type: Date, required: true },
    effectiveDate: { type: Date },
    affectedRequirement: { type: String, required: true },
    summary: { type: String, required: true },
    impactAssessment: { type: String, required: true },
    impactSeverity: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
    affectedControlIds: [{ type: Schema.Types.ObjectId, ref: 'Control' }],
    affectedPolicyIds: [{ type: Schema.Types.ObjectId, ref: 'Policy' }],
    remediationRecommendations: [{ type: String }],
    reviewStatus: {
      type: String,
      enum: ['New', 'Under Review', 'Assessed', 'Action Planned', 'Closed'],
      default: 'New',
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isConfiguredLiveFeed: { type: Boolean, default: false },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

RegulatoryUpdateSchema.index({ organizationId: 1, updateCode: 1 }, { unique: true });

export const RegulatoryUpdate = mongoose.model<IRegulatoryUpdate>('RegulatoryUpdate', RegulatoryUpdateSchema);
