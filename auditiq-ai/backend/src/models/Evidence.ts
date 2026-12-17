import mongoose, { Schema, Document } from 'mongoose';
import { EVIDENCE_VALIDATION_STATUSES, EvidenceValidationStatus } from '../types/enums';

export interface IEvidence extends Document {
  organizationId: mongoose.Types.ObjectId;
  evidenceCode: string;
  title: string;
  description: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
  storagePath: string;
  checksumSha256: string;
  auditId?: mongoose.Types.ObjectId;
  controlIds: mongoose.Types.ObjectId[];
  requirementIds: mongoose.Types.ObjectId[];
  uploadedBy: mongoose.Types.ObjectId;
  version: number;
  versionHistory: Array<{
    version: number;
    fileName: string;
    uploadedBy: mongoose.Types.ObjectId;
    uploadedAt: Date;
    notes?: string;
  }>;
  extractedText: string;
  extractedMetadata: {
    pageCount?: number;
    detectedDates?: string[];
    detectedOwners?: string[];
    detectedControlRefs?: string[];
    detectedFindingsCount?: number;
    ocrUsed?: boolean;
  };
  aiEvaluation?: {
    relevant: boolean;
    sufficient: boolean;
    confidence: number;
    summary: string;
    missingElements: string[];
    evaluatedAt: Date;
    mode: string;
    note: string;
  };
  validationStatus: EvidenceValidationStatus;
  validatedBy?: mongoose.Types.ObjectId;
  validatedAt?: Date;
  validationNotes?: string;
  collectionDate: Date;
  expirationDate?: Date;
  isHistoricalAuditReport: boolean;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const EvidenceSchema = new Schema<IEvidence>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    evidenceCode: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    fileName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSizeBytes: { type: Number, required: true },
    storagePath: { type: String, required: true },
    checksumSha256: { type: String, required: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', index: true },
    controlIds: [{ type: Schema.Types.ObjectId, ref: 'Control' }],
    requirementIds: [{ type: Schema.Types.ObjectId, ref: 'Requirement' }],
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    version: { type: Number, default: 1 },
    versionHistory: [
      {
        version: { type: Number, required: true },
        fileName: { type: String, required: true },
        uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        uploadedAt: { type: Date, default: Date.now },
        notes: { type: String },
      },
    ],
    extractedText: { type: String, default: '' },
    extractedMetadata: {
      pageCount: { type: Number },
      detectedDates: [{ type: String }],
      detectedOwners: [{ type: String }],
      detectedControlRefs: [{ type: String }],
      detectedFindingsCount: { type: Number },
      ocrUsed: { type: Boolean, default: false },
    },
    aiEvaluation: {
      relevant: { type: Boolean },
      sufficient: { type: Boolean },
      confidence: { type: Number },
      summary: { type: String },
      missingElements: [{ type: String }],
      evaluatedAt: { type: Date },
      mode: { type: String },
      note: { type: String },
    },
    validationStatus: {
      type: String,
      enum: EVIDENCE_VALIDATION_STATUSES,
      default: 'Pending Review',
    },
    validatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    validatedAt: { type: Date },
    validationNotes: { type: String },
    collectionDate: { type: Date, default: Date.now },
    expirationDate: { type: Date },
    isHistoricalAuditReport: { type: Boolean, default: false },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

EvidenceSchema.index({ organizationId: 1, evidenceCode: 1 }, { unique: true });

export const Evidence = mongoose.model<IEvidence>('Evidence', EvidenceSchema);
