import mongoose, { Schema, Document } from 'mongoose';
import { USER_ROLES, UserRoleName } from '../types/enums';

export type AuthProvider = 'local' | 'google';
export type UserAccountStatus = 'Pending Verification' | 'Active' | 'Inactive' | 'Locked';
export type OnboardingStatus = 'Pending Verification' | 'Pending Organization' | 'Completed';

export interface IUser extends Document {
  organizationId?: mongoose.Types.ObjectId | null;
  requestedOrganizationName?: string;
  name: string;
  email: string;
  passwordHash?: string | null;
  googleId?: string | null;
  authProviders: AuthProvider[];
  emailVerified: boolean;
  emailVerificationTokenHash?: string | null;
  emailVerificationExpires?: Date | null;
  role: UserRoleName;
  roleId?: mongoose.Types.ObjectId;
  department: string;
  jobTitle: string;
  status: UserAccountStatus;
  onboardingStatus: OnboardingStatus;
  failedLoginAttempts: number;
  lockUntil?: Date | null;
  refreshTokenHash?: string | null;
  refreshTokenExpires?: Date | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpires?: Date | null;
  passwordResetUsedAt?: Date | null;
  lastLoginAt?: Date;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: false,
      default: null,
      index: true,
    },
    requestedOrganizationName: { type: String, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: false, select: false, default: null },
    googleId: { type: String, sparse: true, index: true, default: null },
    authProviders: {
      type: [{ type: String, enum: ['local', 'google'] }],
      default: ['local'],
    },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false, default: null },
    emailVerificationExpires: { type: Date, select: false, default: null },
    role: { type: String, enum: USER_ROLES, default: 'Control Owner' },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role' },
    department: { type: String, default: 'Governance & Risk' },
    jobTitle: { type: String, default: 'Control Owner' },
    status: {
      type: String,
      enum: ['Pending Verification', 'Active', 'Inactive', 'Locked'],
      default: 'Pending Verification',
    },
    onboardingStatus: {
      type: String,
      enum: ['Pending Verification', 'Pending Organization', 'Completed'],
      default: 'Pending Verification',
    },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    refreshTokenHash: { type: String, select: false, default: null },
    refreshTokenExpires: { type: Date, select: false, default: null },
    passwordResetTokenHash: { type: String, select: false, default: null },
    passwordResetExpires: { type: Date, select: false, default: null },
    passwordResetUsedAt: { type: Date, select: false, default: null },
    lastLoginAt: { type: Date },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>('User', UserSchema);
