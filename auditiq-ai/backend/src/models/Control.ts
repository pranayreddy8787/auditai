import mongoose, { Schema, Document } from 'mongoose';
import { CONTROL_STATUSES, ControlStatus } from '../types/enums';

export interface IControl extends Document {
  organizationId: mongoose.Types.ObjectId;
  controlCode: string;
  name: string;
  description: string;
  objective: string;
  category: string;
  relatedFrameworks: mongoose.Types.ObjectId[];
  ownerId: mongoose.Types.ObjectId;
  testingFrequency: 'Monthly' | 'Quarterly' | 'Semi-Annual' | 'Annual';
  lastTestedDate?: Date;
  nextTestingDate?: Date;
  testingMethodology: string;
  evidenceRequirements: string[];
  status: ControlStatus;
  effectivenessScore: number; // 0..100
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ControlSchema = new Schema<IControl>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    controlCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    objective: { type: String, required: true },
    category: { type: String, required: true },
    relatedFrameworks: [{ type: Schema.Types.ObjectId, ref: 'Framework' }],
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    testingFrequency: {
      type: String,
      enum: ['Monthly', 'Quarterly', 'Semi-Annual', 'Annual'],
      default: 'Quarterly',
    },
    lastTestedDate: { type: Date },
    nextTestingDate: { type: Date },
    testingMethodology: { type: String, required: true },
    evidenceRequirements: [{ type: String }],
    status: { type: String, enum: CONTROL_STATUSES, default: 'Not Tested' },
    effectivenessScore: { type: Number, default: 0, min: 0, max: 100 },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

ControlSchema.index({ organizationId: 1, controlCode: 1 }, { unique: true });

export const Control = mongoose.model<IControl>('Control', ControlSchema);
