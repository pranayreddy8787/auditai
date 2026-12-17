import mongoose, { Schema, Document } from 'mongoose';

export interface IAuditProcedure extends Document {
  organizationId: mongoose.Types.ObjectId;
  auditId: mongoose.Types.ObjectId;
  controlId?: mongoose.Types.ObjectId;
  procedureCode: string;
  title: string;
  description: string;
  testingSteps: string[];
  assignedAuditorId?: mongoose.Types.ObjectId;
  status: 'Not Started' | 'In Progress' | 'Completed' | 'Blocked';
  dueDate?: Date;
  completedAt?: Date;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AuditProcedureSchema = new Schema<IAuditProcedure>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', required: true, index: true },
    controlId: { type: Schema.Types.ObjectId, ref: 'Control' },
    procedureCode: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    testingSteps: [{ type: String }],
    assignedAuditorId: { type: Schema.Types.ObjectId, ref: 'User' },
    status: {
      type: String,
      enum: ['Not Started', 'In Progress', 'Completed', 'Blocked'],
      default: 'Not Started',
    },
    dueDate: { type: Date },
    completedAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const AuditProcedure = mongoose.model<IAuditProcedure>('AuditProcedure', AuditProcedureSchema);
