import mongoose, { Schema, Document } from 'mongoose';
import { CONTROL_STATUSES, ControlStatus } from '../types/enums';

export interface IControlTest extends Document {
  organizationId: mongoose.Types.ObjectId;
  controlId: mongoose.Types.ObjectId;
  auditId?: mongoose.Types.ObjectId;
  testerId: mongoose.Types.ObjectId;
  testedAt: Date;
  testingPeriod: string;
  methodologyUsed: string;
  sampleSize: number;
  exceptionsFound: number;
  result: ControlStatus;
  notes: string;
  evidenceIds: mongoose.Types.ObjectId[];
  reviewedBy?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ControlTestSchema = new Schema<IControlTest>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    controlId: { type: Schema.Types.ObjectId, ref: 'Control', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', index: true },
    testerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    testedAt: { type: Date, required: true, default: Date.now },
    testingPeriod: { type: String, required: true },
    methodologyUsed: { type: String, required: true },
    sampleSize: { type: Number, default: 10 },
    exceptionsFound: { type: Number, default: 0 },
    result: { type: String, enum: CONTROL_STATUSES, required: true },
    notes: { type: String, required: true },
    evidenceIds: [{ type: Schema.Types.ObjectId, ref: 'Evidence' }],
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const ControlTest = mongoose.model<IControlTest>('ControlTest', ControlTestSchema);
