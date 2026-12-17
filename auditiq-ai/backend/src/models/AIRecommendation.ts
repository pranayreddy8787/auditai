import mongoose, { Schema, Document } from 'mongoose';

export interface IAIRecommendation extends Document {
  organizationId: mongoose.Types.ObjectId;
  recommendationCode: string;
  agentRunId?: mongoose.Types.ObjectId;
  agentName: string;
  category:
    | 'Recurring Failure Alert'
    | 'Risk Detection'
    | 'Remediation Plan'
    | 'Evidence Assessment'
    | 'Regulatory Impact';
  title: string;
  riskLevel: 'Critical' | 'High' | 'Medium' | 'Low';
  reasoning: string;
  supportingRecords: Array<{
    recordType: string;
    recordCode: string;
    recordId?: string;
    summary: string;
  }>;
  confidenceLevel: number;
  recommendedNextStep: string;
  proposedPayload?: Record<string, unknown>;
  relatedAuditId?: mongoose.Types.ObjectId;
  relatedControlId?: mongoose.Types.ObjectId;
  relatedFindingId?: mongoose.Types.ObjectId;
  approvalStatus: 'Pending Human Review' | 'Approved' | 'Rejected' | 'Implemented';
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reviewNotes?: string;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AIRecommendationSchema = new Schema<IAIRecommendation>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    recommendationCode: { type: String, required: true, trim: true },
    agentRunId: { type: Schema.Types.ObjectId, ref: 'AgentRun' },
    agentName: { type: String, required: true },
    category: {
      type: String,
      enum: [
        'Recurring Failure Alert',
        'Risk Detection',
        'Remediation Plan',
        'Evidence Assessment',
        'Regulatory Impact',
      ],
      required: true,
    },
    title: { type: String, required: true },
    riskLevel: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], required: true },
    reasoning: { type: String, required: true },
    supportingRecords: [
      {
        recordType: { type: String, required: true },
        recordCode: { type: String, required: true },
        recordId: { type: String },
        summary: { type: String, required: true },
      },
    ],
    confidenceLevel: { type: Number, required: true, min: 0, max: 1 },
    recommendedNextStep: { type: String, required: true },
    proposedPayload: { type: Schema.Types.Mixed },
    relatedAuditId: { type: Schema.Types.ObjectId, ref: 'Audit' },
    relatedControlId: { type: Schema.Types.ObjectId, ref: 'Control' },
    relatedFindingId: { type: Schema.Types.ObjectId, ref: 'Finding' },
    approvalStatus: {
      type: String,
      enum: ['Pending Human Review', 'Approved', 'Rejected', 'Implemented'],
      default: 'Pending Human Review',
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    reviewNotes: { type: String },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

AIRecommendationSchema.index({ organizationId: 1, recommendationCode: 1 }, { unique: true });

export const AIRecommendation = mongoose.model<IAIRecommendation>('AIRecommendation', AIRecommendationSchema);
