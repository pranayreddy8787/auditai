import mongoose, { Schema, Document } from 'mongoose';

export interface IRiskAssessment extends Document {
  organizationId: mongoose.Types.ObjectId;
  riskId: mongoose.Types.ObjectId;
  assessedBy: mongoose.Types.ObjectId;
  assessmentDate: Date;
  inherentLikelihood: number;
  inherentImpact: number;
  inherentScore: number;
  residualLikelihood: number;
  residualImpact: number;
  residualScore: number;
  rationale: string;
  controlEffectivenessSummary?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RiskAssessmentSchema = new Schema<IRiskAssessment>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    riskId: { type: Schema.Types.ObjectId, ref: 'Risk', required: true, index: true },
    assessedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assessmentDate: { type: Date, default: Date.now },
    inherentLikelihood: { type: Number, required: true, min: 1, max: 5 },
    inherentImpact: { type: Number, required: true, min: 1, max: 5 },
    inherentScore: { type: Number, required: true },
    residualLikelihood: { type: Number, required: true, min: 1, max: 5 },
    residualImpact: { type: Number, required: true, min: 1, max: 5 },
    residualScore: { type: Number, required: true },
    rationale: { type: String, required: true },
    controlEffectivenessSummary: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const RiskAssessment = mongoose.model<IRiskAssessment>('RiskAssessment', RiskAssessmentSchema);
