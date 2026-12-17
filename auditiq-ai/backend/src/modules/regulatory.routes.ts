import { Router } from 'express';
import { z } from 'zod';
import { Organization, Policy, RegulatoryUpdate } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.REGULATORY_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const [updates, policies, org] = await Promise.all([
      RegulatoryUpdate.find({ organizationId: orgId })
        .populate('affectedControlIds', 'controlCode name status')
        .populate('affectedPolicyIds', 'policyCode title status')
        .populate('reviewedBy', 'name role')
        .sort({ publicationDate: -1 }),
      Policy.find({ organizationId: orgId }).populate('ownerId', 'name role'),
      Organization.findById(orgId).select('regulatorySources'),
    ]);

    res.json({
      items: updates,
      policies,
      configuredSources: org?.regulatorySources || [],
      feedNotice:
        'Regulatory updates shown are from configured organization feeds and structured demo datasets. External real-time scraping is disabled unless an administrator connects an authorized feed.',
    });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.REGULATORY_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3),
      jurisdiction: z.string().min(2),
      frameworkCode: z.string().min(2),
      sourceName: z.string().min(2),
      sourceUrl: z.string().url(),
      publicationDate: z.string(),
      effectiveDate: z.string().optional(),
      affectedRequirement: z.string().min(2),
      summary: z.string().min(5),
      impactAssessment: z.string().min(5),
      impactSeverity: z.enum(['Critical', 'High', 'Medium', 'Low']).default('Medium'),
      affectedControlIds: z.array(z.string()).default([]),
      remediationRecommendations: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const count = await RegulatoryUpdate.countDocuments({ organizationId: req.user!.organizationId });

    const update = await RegulatoryUpdate.create({
      organizationId: req.user!.organizationId,
      updateCode: `REG-${String(count + 1).padStart(3, '0')}`,
      ...data,
      publicationDate: new Date(data.publicationDate),
      effectiveDate: data.effectiveDate ? new Date(data.effectiveDate) : undefined,
      reviewStatus: 'New',
      isConfiguredLiveFeed: false,
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'REGULATORY_UPDATE_LOGGED',
      entityType: 'RegulatoryUpdate',
      entityId: String(update._id),
      entityCode: update.updateCode,
      details: `Logged regulatory update ${update.updateCode}: ${update.title}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ update });
  })
);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.REGULATORY_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      reviewStatus: z.enum(['New', 'Under Review', 'Assessed', 'Action Planned', 'Closed']),
      impactAssessment: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const update = await RegulatoryUpdate.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      { $set: { ...data, reviewedBy: req.user!.userId } },
      { new: true }
    );
    if (!update) throw new AppError('Regulatory update not found', 404);
    res.json({ update });
  })
);

export default router;
