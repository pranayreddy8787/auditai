import mongoose, { Schema, Document } from 'mongoose';

export interface INotification extends Document {
  organizationId: mongoose.Types.ObjectId;
  recipientUserId?: mongoose.Types.ObjectId;
  recipientRole?: string;
  type:
    | 'Upcoming Testing'
    | 'Expired Evidence'
    | 'Overdue Task'
    | 'Regulatory Update'
    | 'Critical Finding'
    | 'Recurring Failure'
    | 'Pending Approval'
    | 'Remediation Deadline';
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  title: string;
  message: string;
  linkPath?: string;
  relatedRecordCode?: string;
  isRead: boolean;
  emailDispatched: boolean;
  isDemoData: boolean;
  createdBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    recipientRole: { type: String },
    type: {
      type: String,
      enum: [
        'Upcoming Testing',
        'Expired Evidence',
        'Overdue Task',
        'Regulatory Update',
        'Critical Finding',
        'Recurring Failure',
        'Pending Approval',
        'Remediation Deadline',
      ],
      required: true,
    },
    severity: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], default: 'Medium' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    linkPath: { type: String },
    relatedRecordCode: { type: String },
    isRead: { type: Boolean, default: false },
    emailDispatched: { type: Boolean, default: false },
    isDemoData: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);
