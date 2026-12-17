import mongoose, { Schema, Document } from 'mongoose';

export interface IReadinessWeights {
  controlEffectiveness: number;
  evidenceAvailability: number;
  openFindings: number;
  overdueRemediation: number;
  testingFreshness: number;
  frameworkCoverage: number;
}

export interface IOrganization extends Document {
  name: string;
  slug: string;
  industry: string;
  headquarters: string;
  timezone: string;
  isDemoOrganization: boolean;
  readinessWeights: IReadinessWeights;
  aiGovernance: {
    allowGeminiExternal: boolean;
    requireHumanApprovalForFindings: boolean;
    requireHumanApprovalForEvidence: boolean;
    requireHumanApprovalForRemediation: boolean;
    promptInjectionGuardEnabled: boolean;
    piiRedactionEnabled: boolean;
  };
  notificationSettings: {
    inAppEnabled: boolean;
    emailDigestEnabled: boolean;
    emailWebhookUrl?: string;
    testingReminderDays: number;
  };
  regulatorySources: Array<{
    name: string;
    url: string;
    jurisdiction: string;
    enabled: boolean;
    lastCheckedAt?: Date;
  }>;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const OrganizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    industry: { type: String, default: 'Enterprise Technology & Cloud SaaS' },
    headquarters: { type: String, default: 'Bengaluru, India' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    isDemoOrganization: { type: Boolean, default: false },
    readinessWeights: {
      controlEffectiveness: { type: Number, default: 25 },
      evidenceAvailability: { type: Number, default: 20 },
      openFindings: { type: Number, default: 15 },
      overdueRemediation: { type: Number, default: 15 },
      testingFreshness: { type: Number, default: 15 },
      frameworkCoverage: { type: Number, default: 10 },
    },
    aiGovernance: {
      allowGeminiExternal: { type: Boolean, default: true },
      requireHumanApprovalForFindings: { type: Boolean, default: true },
      requireHumanApprovalForEvidence: { type: Boolean, default: true },
      requireHumanApprovalForRemediation: { type: Boolean, default: true },
      promptInjectionGuardEnabled: { type: Boolean, default: true },
      piiRedactionEnabled: { type: Boolean, default: true },
    },
    notificationSettings: {
      inAppEnabled: { type: Boolean, default: true },
      emailDigestEnabled: { type: Boolean, default: false },
      emailWebhookUrl: { type: String },
      testingReminderDays: { type: Number, default: 14 },
    },
    regulatorySources: [
      {
        name: { type: String, required: true },
        url: { type: String, required: true },
        jurisdiction: { type: String, default: 'Global' },
        enabled: { type: Boolean, default: true },
        lastCheckedAt: { type: Date },
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Organization = mongoose.model<IOrganization>('Organization', OrganizationSchema);
