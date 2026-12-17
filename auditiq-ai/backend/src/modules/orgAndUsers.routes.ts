import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { Invitation, Organization, Role, User } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS, ROLE_PERMISSION_MATRIX, USER_ROLES } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { sha256String } from '../utils/security';
import { sendInvitationEmail } from '../services/email.service';

const router = Router();
router.use(authenticate);

// Organization Settings
router.get(
  '/organization',
  asyncHandler(async (req: AuthRequest, res) => {
    const org = await Organization.findById(req.user!.organizationId);
    if (!org) throw new AppError('Organization not found', 404);
    res.json({ organization: org });
  })
);

router.patch(
  '/organization',
  requirePermission(PERMISSIONS.ORG_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      industry: z.string().optional(),
      headquarters: z.string().optional(),
      timezone: z.string().optional(),
      readinessWeights: z
        .object({
          controlEffectiveness: z.number().min(0).max(100),
          evidenceAvailability: z.number().min(0).max(100),
          openFindings: z.number().min(0).max(100),
          overdueRemediation: z.number().min(0).max(100),
          testingFreshness: z.number().min(0).max(100),
          frameworkCoverage: z.number().min(0).max(100),
        })
        .optional(),
      aiGovernance: z
        .object({
          allowGeminiExternal: z.boolean().optional(),
          requireHumanApprovalForFindings: z.boolean().optional(),
          requireHumanApprovalForEvidence: z.boolean().optional(),
          requireHumanApprovalForRemediation: z.boolean().optional(),
          promptInjectionGuardEnabled: z.boolean().optional(),
          piiRedactionEnabled: z.boolean().optional(),
        })
        .optional(),
      notificationSettings: z
        .object({
          inAppEnabled: z.boolean().optional(),
          emailDigestEnabled: z.boolean().optional(),
          emailWebhookUrl: z.string().optional(),
          testingReminderDays: z.number().min(1).max(90).optional(),
        })
        .optional(),
      regulatorySources: z
        .array(
          z.object({
            name: z.string(),
            url: z.string().url(),
            jurisdiction: z.string(),
            enabled: z.boolean(),
          })
        )
        .optional(),
    });

    const data = schema.parse(req.body);
    if (data.readinessWeights) {
      const sum = Object.values(data.readinessWeights).reduce((a, b) => a + b, 0);
      if (sum !== 100) {
        throw new AppError(`Readiness weights must sum to 100 (currently ${sum}).`, 400);
      }
    }

    const org = await Organization.findByIdAndUpdate(
      req.user!.organizationId,
      { $set: data },
      { new: true }
    );
    if (!org) throw new AppError('Organization not found', 404);

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'ORG_SETTINGS_UPDATED',
      entityType: 'Organization',
      entityId: String(org._id),
      details: `Updated organization configuration fields: ${Object.keys(data).join(', ')}.`,
      ipAddress: req.ip,
    });

    res.json({ organization: org });
  })
);

// Users
router.get(
  '/users',
  asyncHandler(async (req: AuthRequest, res) => {
    const search = String(req.query.search || '').trim();
    const roleFilter = String(req.query.role || '').trim();
    const query: Record<string, unknown> = { organizationId: req.user!.organizationId };
    if (roleFilter) query.role = roleFilter;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } },
      ];
    }
    const users = await User.find(query).sort({ createdAt: -1 });
    res.json({ users });
  })
);

router.post(
  '/users',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(8),
      role: z.enum(USER_ROLES),
      department: z.string().default('Governance & Risk'),
      jobTitle: z.string().default('Specialist'),
    });
    const data = schema.parse(req.body);
    const roleDoc = await Role.findOne({
      organizationId: req.user!.organizationId,
      name: data.role,
    });
    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      organizationId: req.user!.organizationId,
      name: data.name,
      email: data.email.toLowerCase(),
      passwordHash,
      authProviders: ['local'],
      emailVerified: true,
      role: data.role,
      roleId: roleDoc?._id,
      department: data.department,
      jobTitle: data.jobTitle,
      status: 'Active',
      onboardingStatus: 'Completed',
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: String(user._id),
      details: `Created user ${user.email} with role ${user.role}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ user });
  })
);

router.patch(
  '/users/:id',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      role: z.enum(USER_ROLES).optional(),
      department: z.string().optional(),
      jobTitle: z.string().optional(),
      status: z.enum(['Active', 'Inactive', 'Locked']).optional(),
    });
    const data = schema.parse(req.body);
    if (String(req.params.id) === req.user!.userId && data.role && data.role !== req.user!.role) {
      throw new AppError('Users cannot modify their own role.', 403);
    }
    const updateData: Record<string, unknown> = { ...data };
    if (data.role) {
      const roleDoc = await Role.findOne({
        organizationId: req.user!.organizationId,
        name: data.role,
      });
      if (roleDoc) updateData.roleId = roleDoc._id;
    }

    const user = await User.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      { $set: updateData },
      { new: true }
    );
    if (!user) throw new AppError('User not found', 404);

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: String(user._id),
      details: `Updated user ${user.email} (${Object.keys(data).join(', ')}).`,
      ipAddress: req.ip,
    });

    res.json({ user });
  })
);

router.post(
  '/users/invite',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      email: z.string().email(),
      role: z.enum(USER_ROLES),
    });
    const data = schema.parse(req.body);
    const email = data.email.toLowerCase();

    const existingMember = await User.findOne({
      email,
      organizationId: req.user!.organizationId,
    });
    if (existingMember) {
      throw new AppError('This user is already a member of your organization.', 409);
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const org = await Organization.findById(req.user!.organizationId);

    const invitation = await Invitation.create({
      organizationId: req.user!.organizationId,
      email,
      role: data.role,
      tokenHash: sha256String(rawToken),
      status: 'Pending',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      invitedBy: req.user!.userId,
    });

    await sendInvitationEmail({
      to: email,
      organizationName: org?.name || 'Organization',
      role: data.role,
      token: rawToken,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'USER_INVITED',
      entityType: 'Invitation',
      entityId: String(invitation._id),
      details: `Invited ${email} to join as ${data.role}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      invitation: {
        id: invitation._id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
    });
  })
);

router.get(
  '/users/invitations',
  requirePermission(PERMISSIONS.USERS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const invitations = await Invitation.find({
      organizationId: req.user!.organizationId,
    })
      .select('-tokenHash')
      .sort({ createdAt: -1 });
    res.json({ invitations });
  })
);

router.get(
  '/roles',
  asyncHandler(async (req: AuthRequest, res) => {
    const roles = await Role.find({ organizationId: req.user!.organizationId });
    res.json({ roles, permissionMatrix: ROLE_PERMISSION_MATRIX });
  })
);

export default router;
