import mongoose, { Schema, Document } from 'mongoose';
import { REMEDIATION_STATUSES, RemediationStatus } from '../types/enums';

export interface IRemediationTask extends Document {
  organizationId: mongoose.Types.ObjectId;
  taskCode: string;
  findingId: mongoose.Types.ObjectId;
  title: string;
  description: string;
  ownerId: mongoose.Types.ObjectId;
  dueDate: Date;
  status: RemediationStatus;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  validationChecklist: Array<{
    item: string;
    completed: boolean;
  }>;
  aiGenerated: boolean;
  humanApprovalStatus: 'Pending Approval' | 'Approved' | 'Rejected' | 'Not Required';
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  completedAt?: Date;
  completionNotes?: string;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RemediationTaskSchema = new Schema<IRemediationTask>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    taskCode: { type: String, required: true, trim: true },
    findingId: { type: Schema.Types.ObjectId, ref: 'Finding', required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueDate: { type: Date, required: true },
    status: { type: String, enum: REMEDIATION_STATUSES, default: 'Open' },
    priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'High' },
    validationChecklist: [
      {
        item: { type: String, required: true },
        completed: { type: Boolean, default: false },
      },
    ],
    aiGenerated: { type: Boolean, default: false },
    humanApprovalStatus: {
      type: String,
      enum: ['Pending Approval', 'Approved', 'Rejected', 'Not Required'],
      default: 'Not Required',
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    completedAt: { type: Date },
    completionNotes: { type: String },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

RemediationTaskSchema.index({ organizationId: 1, taskCode: 1 }, { unique: true });

export const RemediationTask = mongoose.model<IRemediationTask>('RemediationTask', RemediationTaskSchema);
