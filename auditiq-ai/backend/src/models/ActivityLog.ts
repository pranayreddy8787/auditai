import mongoose, { Schema, Document } from 'mongoose';

export interface IActivityLog extends Document {
  organizationId: mongoose.Types.ObjectId;
  actorId?: mongoose.Types.ObjectId;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityCode?: string;
  details: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  immutable: boolean;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String },
    entityCode: { type: String },
    details: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed },
    ipAddress: { type: String },
    immutable: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Enforce immutability of audit activity records
function blockMutation() {
  throw new Error('ActivityLog records are immutable and cannot be modified or deleted.');
}
ActivityLogSchema.pre('updateOne', blockMutation);
ActivityLogSchema.pre('updateMany', blockMutation);
ActivityLogSchema.pre('findOneAndUpdate', blockMutation);
ActivityLogSchema.pre('deleteOne', blockMutation);
ActivityLogSchema.pre('deleteMany', blockMutation);
ActivityLogSchema.pre('findOneAndDelete', blockMutation);

export const ActivityLog = mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema);
