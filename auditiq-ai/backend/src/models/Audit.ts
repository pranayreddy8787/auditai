import mongoose, { Schema, Document } from 'mongoose';
import { AUDIT_STATUSES, AuditStatus } from '../types/enums';

export interface IAudit extends Document {
  organizationId: mongoose.Types.ObjectId;
  auditCode: string;
  title: string;
  auditType: 'Internal' | 'External' | 'Regulatory' | 'Vendor';
  objectives: string;
  scope: string;
  frameworks: mongoose.Types.ObjectId[];
  auditManagerId: mongoose.Types.ObjectId;
  assignedAuditors: mongoose.Types.ObjectId[];
  status: AuditStatus;
  startDate: Date;
  targetEndDate: Date;
  completedDate?: Date;
  progressPercent: number;
  observations: Array<{
    note: string;
    authorId: mongoose.Types.ObjectId;
    createdAt: Date;
  }>;
  timeline: Array<{
    event: string;
    details: string;
    actorId?: mongoose.Types.ObjectId;
    actorName?: string;
    timestamp: Date;
  }>;
  finalReportSummary?: string;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AuditSchema = new Schema<IAudit>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    auditCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    auditType: { type: String, enum: ['Internal', 'External', 'Regulatory', 'Vendor'], default: 'Internal' },
    objectives: { type: String, required: true },
    scope: { type: String, required: true },
    frameworks: [{ type: Schema.Types.ObjectId, ref: 'Framework' }],
    auditManagerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignedAuditors: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    status: { type: String, enum: AUDIT_STATUSES, default: 'Draft' },
    startDate: { type: Date, required: true },
    targetEndDate: { type: Date, required: true },
    completedDate: { type: Date },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    observations: [
      {
        note: { type: String, required: true },
        authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    timeline: [
      {
        event: { type: String, required: true },
        details: { type: String, required: true },
        actorId: { type: Schema.Types.ObjectId, ref: 'User' },
        actorName: { type: String },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    finalReportSummary: { type: String },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

AuditSchema.index({ organizationId: 1, auditCode: 1 }, { unique: true });

export const Audit = mongoose.model<IAudit>('Audit', AuditSchema);
