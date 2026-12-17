import mongoose, { Schema, Document } from 'mongoose';
import { RISK_CATEGORIES, RiskCategory } from '../types/enums';

export interface IRisk extends Document {
  organizationId: mongoose.Types.ObjectId;
  riskCode: string;
  title: string;
  category: RiskCategory;
  description: string;
  ownerId: mongoose.Types.ObjectId;
  likelihood: number; // 1..5
  impact: number; // 1..5
  inherentScore: number; // 1..25
  residualLikelihood: number; // 1..5
  residualImpact: number; // 1..5
  residualScore: number; // 1..25
  riskLevel: 'Critical' | 'High' | 'Medium' | 'Low';
  mitigationStrategy: string;
  relatedControls: mongoose.Types.ObjectId[];
  status: 'Identified' | 'Mitigating' | 'Accepted' | 'Monitoring' | 'Closed';
  lastReviewedAt?: Date;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export function computeRiskLevel(score: number): 'Critical' | 'High' | 'Medium' | 'Low' {
  if (score >= 17) return 'Critical';
  if (score >= 10) return 'High';
  if (score >= 5) return 'Medium';
  return 'Low';
}

const RiskSchema = new Schema<IRisk>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    riskCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, enum: RISK_CATEGORIES, required: true },
    description: { type: String, required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    likelihood: { type: Number, required: true, min: 1, max: 5 },
    impact: { type: Number, required: true, min: 1, max: 5 },
    inherentScore: { type: Number, required: true, min: 1, max: 25 },
    residualLikelihood: { type: Number, required: true, min: 1, max: 5 },
    residualImpact: { type: Number, required: true, min: 1, max: 5 },
    residualScore: { type: Number, required: true, min: 1, max: 25 },
    riskLevel: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], required: true },
    mitigationStrategy: { type: String, required: true },
    relatedControls: [{ type: Schema.Types.ObjectId, ref: 'Control' }],
    status: {
      type: String,
      enum: ['Identified', 'Mitigating', 'Accepted', 'Monitoring', 'Closed'],
      default: 'Mitigating',
    },
    lastReviewedAt: { type: Date },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

RiskSchema.index({ organizationId: 1, riskCode: 1 }, { unique: true });

export const Risk = mongoose.model<IRisk>('Risk', RiskSchema);
