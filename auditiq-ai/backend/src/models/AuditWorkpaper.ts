import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditWorkpaper extends Document {
  organizationId: mongoose.Types.ObjectId;
  auditId: mongoose.Types.ObjectId;
  procedureId?: mongoose.Types.ObjectId;
  controlId?: mongoose.Types.ObjectId;
  workpaperCode: string;
  title: string;
  summary: string;
  testingConclusion: 'Effective' | 'Partially Effective' | 'Ineffective' | 'Pending';
  evidenceIds: mongoose.Types.ObjectId[];
  preparedBy: mongoose.Types.ObjectId;
  reviewedBy?: mongoose.Types.ObjectId;
  status: 'Draft' | 'Submitted' | 'Reviewed' | 'Approved';
  submittedAt?: Date;
  reviewedAt?: Date;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AuditWorkpaperSchema = new Schema<IAuditWorkpaper>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', required: true, index: true },
    procedureId: { type: Schema.Types.ObjectId, ref: 'AuditProcedure' },
    controlId: { type: Schema.Types.ObjectId, ref: 'Control' },
    workpaperCode: { type: String, required: true },
    title: { type: String, required: true },
    summary: { type: String, required: true },
    testingConclusion: {
      type: String,
      enum: ['Effective', 'Partially Effective', 'Ineffective', 'Pending'],
      default: 'Pending',
    },
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: 'Evidence' }],
    preparedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    status: {
      type: String,
      enum: ['Draft', 'Submitted', 'Reviewed', 'Approved'],
      default: 'Draft',
    },
    submittedAt: { type: Date },
    reviewedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const AuditWorkpaper = mongoose.model<IAuditWorkpaper>('AuditWorkpaper', AuditWorkpaperSchema);
