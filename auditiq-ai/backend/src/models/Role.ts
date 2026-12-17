import mongoose, { Schema, Document } from 'mongoose';
import { USER_ROLES, UserRoleName } from '../types/enums';

export interface IRole extends Document {
  organizationId: mongoose.Types.ObjectId;
  name: UserRoleName;
  description: string;
  permissions: string[];
  isSystemRole: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const RoleSchema = new Schema<IRole>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, enum: USER_ROLES, required: true },
    description: { type: String, required: true },
    permissions: [{ type: String, required: true }],
    isSystemRole: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

RoleSchema.index({ organizationId: 1, name: 1 }, { unique: true });

export const Role = mongoose.model<IRole>('Role', RoleSchema);
