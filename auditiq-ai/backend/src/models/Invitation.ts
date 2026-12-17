import mongoose, { Schema, Document } from 'mongoose';
import { USER_ROLES, UserRoleName } from '../types/enums';

export interface IInvitation extends Document {
  organizationId: mongoose.Types.ObjectId;
  email: string;
  role: UserRoleName;
  tokenHash: string;
  status: 'Pending' | 'Accepted' | 'Revoked' | 'Expired';
  expiresAt: Date;
  invitedBy: mongoose.Types.ObjectId;
  acceptedAt?: Date;
  acceptedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const InvitationSchema = new Schema<IInvitation>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    role: { type: String, enum: USER_ROLES, required: true },
    tokenHash: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['Pending', 'Accepted', 'Revoked', 'Expired'],
      default: 'Pending',
    },
    expiresAt: { type: Date, required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    acceptedAt: { type: Date },
    acceptedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Invitation = mongoose.model<IInvitation>('Invitation', InvitationSchema);
