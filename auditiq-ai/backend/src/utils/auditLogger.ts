import mongoose from 'mongoose';
import { ActivityLog } from '../models/ActivityLog';

interface LogParams {
  organizationId: mongoose.Types.ObjectId | string;
  actorId?: mongoose.Types.ObjectId | string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityCode?: string;
  details: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordActivityLog(params: LogParams): Promise<void> {
  try {
    await ActivityLog.create({
      organizationId: params.organizationId,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      entityCode: params.entityCode,
      details: params.details,
      metadata: params.metadata,
      ipAddress: params.ipAddress,
      immutable: true,
    });
  } catch (err) {
    console.error('Failed to record immutable activity log:', err);
  }
}
