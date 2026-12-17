import nodemailer from 'nodemailer';
import { env } from '../config/env';

export interface OutboxRecord {
  to: string;
  subject: string;
  text: string;
  html: string;
  actionUrl?: string;
  token?: string;
  sentAt: Date;
}

// In-memory test/dev capture buffer (never exposed via public unauthenticated endpoints)
const devOutbox: OutboxRecord[] = [];

export function getLastEmailForTest(email: string): OutboxRecord | undefined {
  const lower = email.toLowerCase();
  for (let i = devOutbox.length - 1; i >= 0; i--) {
    if (devOutbox[i].to.toLowerCase() === lower) {
      return devOutbox[i];
    }
  }
  return undefined;
}

export function clearTestOutbox(): void {
  devOutbox.length = 0;
}

async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  actionUrl?: string;
  token?: string;
}): Promise<{ deliveredViaSmtp: boolean }> {
  devOutbox.push({
    ...params,
    sentAt: new Date(),
  });
  if (devOutbox.length > 100) devOutbox.shift();

  if (env.smtpHost && env.smtpUser && env.smtpPass) {
    const transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
    await transporter.sendMail({
      from: env.smtpFrom,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { deliveredViaSmtp: true };
  }

  if (env.nodeEnv !== 'test') {
    console.info(
      `[AUDITIQ EMAIL SERVICE - SMTP NOT CONFIGURED] To: ${params.to} | Subject: ${params.subject} | Link: ${params.actionUrl || 'N/A'}`
    );
  }
  return { deliveredViaSmtp: false };
}

export async function sendVerificationEmail(params: {
  to: string;
  name: string;
  token: string;
}): Promise<{ deliveredViaSmtp: boolean }> {
  const verifyUrl = `${env.frontendUrl}/verify-email?token=${encodeURIComponent(
    params.token
  )}&email=${encodeURIComponent(params.to)}`;

  return sendEmail({
    to: params.to,
    subject: 'Verify your AUDITIQ AI account',
    actionUrl: verifyUrl,
    token: params.token,
    text: `Hello ${params.name},\n\nPlease verify your AUDITIQ AI email address by opening this link (valid for 24 hours):\n${verifyUrl}\n\nIf you did not create this account, please ignore this email.`,
    html: `<p>Hello ${params.name},</p><p>Please verify your <strong>AUDITIQ AI</strong> account by clicking the link below (valid for 24 hours):</p><p><a href="${verifyUrl}">Verify Email Address</a></p><p>If you did not request this, you can safely ignore this message.</p>`,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name: string;
  token: string;
}): Promise<{ deliveredViaSmtp: boolean }> {
  const resetUrl = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(
    params.token
  )}&email=${encodeURIComponent(params.to)}`;

  return sendEmail({
    to: params.to,
    subject: 'Reset your AUDITIQ AI password',
    actionUrl: resetUrl,
    token: params.token,
    text: `Hello ${params.name},\n\nA password reset was requested for your AUDITIQ AI account. Use this link within 30 minutes:\n${resetUrl}\n\nIf you did not request a password reset, no changes were made.`,
    html: `<p>Hello ${params.name},</p><p>A password reset was requested for your <strong>AUDITIQ AI</strong> account. This single-use link expires in 30 minutes:</p><p><a href="${resetUrl}">Reset Password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
  });
}

export async function sendInvitationEmail(params: {
  to: string;
  organizationName: string;
  role: string;
  token: string;
}): Promise<{ deliveredViaSmtp: boolean }> {
  const inviteUrl = `${env.frontendUrl}/onboarding?invite=${encodeURIComponent(params.token)}`;

  return sendEmail({
    to: params.to,
    subject: `You are invited to join ${params.organizationName} on AUDITIQ AI`,
    actionUrl: inviteUrl,
    token: params.token,
    text: `You have been invited to join ${params.organizationName} on AUDITIQ AI with role: ${params.role}.\n\nAccept your invitation:\n${inviteUrl}`,
    html: `<p>You have been invited to join <strong>${params.organizationName}</strong> on AUDITIQ AI as <strong>${params.role}</strong>.</p><p><a href="${inviteUrl}">Accept Organization Invitation</a></p>`,
  });
}
