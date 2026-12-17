import mongoose, { Schema, Document } from 'mongoose';
import {
  FINDING_SEVERITIES,
  FindingSeverity,
  REMEDIATION_STATUSES,
  RemediationStatus,
} from '../types/enums';

export interface IFinding extends Document {
  organizationId: mongoose.Types.ObjectId;
  findingCode: string;
  title: string;
  description: string;
  severity: FindingSeverity;
  rootCause: string;
  businessImpact: string;
  auditId?: mongoose.Types.ObjectId;
  riskId?: mongoose.Types.ObjectId;
  controlId?: mongoose.Types.ObjectId;
  supportingEvidenceIds: mongoose.Types.ObjectId[];
  assignedOwnerId: mongoose.Types.ObjectId;
  correctiveAction: string;
  targetCompletionDate: Date;
  remediationStatus: RemediationStatus;
  isRecurring: boolean;
  relatedHistoricalFindingIds: mongoose.Types.ObjectId[];
  recurrenceAnalysis?: {
    explanation: string;
    similarityScore: number;
    citedRecords: string[];
    analyzedAt: Date;
  };
  approvalStatus: 'Draft' | 'Pending Approval' | 'Approved' | 'Closed';
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  reassessmentHistory: Array<{
    date: Date;
    reviewerId: mongoose.Types.ObjectId;
    outcome: string;
    notes: string;
  }>;
  sourceDocumentRef?: string;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FindingSchema = new Schema<IFinding>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    findingCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    severity: { type: String, enum: FINDING_SEVERITIES, required: true },
    rootCause: { type: String, required: true },
    businessImpact: { type: String, required: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', index: true },
    riskId: { type: Schema.Types.ObjectId, ref: 'Risk' },
    controlId: { type: Schema.Types.ObjectId, ref: 'Control', index: true },
    supportingEvidenceIds: [{ type: Schema.Types.ObjectId, ref: 'Evidence' }],
    assignedOwnerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    correctiveAction: { type: String, required: true },
    targetCompletionDate: { type: Date, required: true },
    remediationStatus: { type: String, enum: REMEDIATION_STATUSES, default: 'Open' },
    isRecurring: { type: Boolean, default: false },
    relatedHistoricalFindingIds: [{ type: Schema.Types.ObjectId, ref: 'Finding' }],
    recurrenceAnalysis: {
      explanation: { type: String },
      similarityScore: { type: Number },
      citedRecords: [{ type: String }],
      analyzedAt: { type: Date },
    },
    approvalStatus: {
      type: String,
      enum: ['Draft', 'Pending Approval', 'Approved', 'Closed'],
      default: 'Approved',
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    closedAt: { type: Date },
    reassessmentHistory: [
      {
        date: { type: Date, default: Date.now },
        reviewerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        outcome: { type: String, required: true },
        notes: { type: String, required: true },
      },
    ],
    sourceDocumentRef: { type: String },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

FindingSchema.index({ organizationId: 1, findingCode: 1 }, { unique: true });

export const Finding = mongoose.model<IFinding>('Finding', FindingSchema);
