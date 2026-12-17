import mongoose, { Schema, Document } from 'mongoose';

export type AgentName =
  | 'DocumentIntelligenceAgent'
  | 'AuditMemoryAgent'
  | 'ComplianceIntelligenceAgent'
  | 'RiskDetectionAgent'
  | 'RemediationAgent'
  | 'AuditIQCopilot';

export interface IAgentRun extends Document {
  organizationId: mongoose.Types.ObjectId;
  agentName: AgentName;
  triggeredBy: mongoose.Types.ObjectId;
  userRole: string;
  executionMode: 'gemini_live' | 'demo_deterministic';
  inputSummary: string;
  outputSummary: string;
  citedRecordIds: string[];
  confidenceScore?: number;
  status: 'Running' | 'Completed' | 'Failed' | 'Blocked_Safety';
  durationMs: number;
  promptInjectionDetected: boolean;
  errorMessage?: string;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AgentRunSchema = new Schema<IAgentRun>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    agentName: {
      type: String,
      enum: [
        'DocumentIntelligenceAgent',
        'AuditMemoryAgent',
        'ComplianceIntelligenceAgent',
        'RiskDetectionAgent',
        'RemediationAgent',
        'AuditIQCopilot',
      ],
      required: true,
    },
    triggeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userRole: { type: String, required: true },
    executionMode: {
      type: String,
      enum: ['gemini_live', 'demo_deterministic'],
      default: 'demo_deterministic',
    },
    inputSummary: { type: String, required: true },
    outputSummary: { type: String, required: true },
    citedRecordIds: [{ type: String }],
    confidenceScore: { type: Number, min: 0, max: 1 },
    status: {
      type: String,
      enum: ['Running', 'Completed', 'Failed', 'Blocked_Safety'],
      default: 'Completed',
    },
    durationMs: { type: Number, default: 0 },
    promptInjectionDetected: { type: Boolean, default: false },
    errorMessage: { type: String },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const AgentRun = mongoose.model<IAgentRun>('AgentRun', AgentRunSchema);
