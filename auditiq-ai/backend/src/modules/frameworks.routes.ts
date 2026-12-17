import { Router } from 'express';
import { z } from 'zod';
import { Control, Framework, Requirement } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.FRAMEWORKS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const [frameworks, requirements, controls] = await Promise.all([
      Framework.find({ organizationId: orgId }).sort({ code: 1 }),
      Requirement.find({ organizationId: orgId }),
      Control.find({ organizationId: orgId }),
    ]);

    const enriched = frameworks.map((fw) => {
      const fwReqs = requirements.filter((r) => String(r.frameworkId) === String(fw._id));
      const metCount = fwReqs.filter((r) => r.assessmentStatus === 'Met').length;
      const partialCount = fwReqs.filter((r) => r.assessmentStatus === 'Partially Met').length;
      const gapCount = fwReqs.filter((r) => r.assessmentStatus === 'Gap Identified').length;
      const mappedCount = fwReqs.filter((r) => r.mappedControlIds.length > 0).length;
      const coveragePercent =
        fwReqs.length > 0 ? Math.round((mappedCount / fwReqs.length) * 100) : 0;
      const compliancePercent =
        fwReqs.length > 0
          ? Math.round(((metCount + partialCount * 0.5) / fwReqs.length) * 100)
          : 0;
      const linkedControlsCount = controls.filter((c) =>
        c.relatedFrameworks.some((fid) => String(fid) === String(fw._id))
      ).length;

      return {
        ...fw.toObject(),
        metrics: {
          totalRequirements: fwReqs.length,
          metCount,
          partialCount,
          gapCount,
          mappedCount,
          coveragePercent,
          compliancePercent,
          linkedControlsCount,
        },
      };
    });

    res.json({ items: enriched });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.FRAMEWORKS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const framework = await Framework.findOne({ _id: req.params.id, organizationId: orgId });
    if (!framework) throw new AppError('Framework not found.', 404);

    const requirements = await Requirement.find({
      organizationId: orgId,
      frameworkId: framework._id,
    })
      .populate('mappedControlIds', 'controlCode name status effectivenessScore')
      .populate('evidenceIds', 'evidenceCode title validationStatus')
      .sort({ requirementCode: 1 });

    res.json({ framework, requirements });
  })
);

// Import verified framework content (JSON structured requirements)
router.post(
  '/import',
  requirePermission(PERMISSIONS.FRAMEWORKS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(3),
      version: z.string().default('2024'),
      authority: z.string().min(2),
      description: z.string().min(5),
      isVerifiedContent: z.boolean().default(true),
      requirements: z
        .array(
          z.object({
            requirementCode: z.string().min(1),
            domain: z.string().min(1),
            title: z.string().min(2),
            description: z.string().min(2),
          })
        )
        .min(1),
    });
    const data = schema.parse(req.body);

    const framework = await Framework.create({
      organizationId: req.user!.organizationId,
      code: data.code,
      name: data.name,
      version: data.version,
      authority: data.authority,
      description: data.description,
      sourceType: data.isVerifiedContent ? 'Verified Import' : 'Custom Internal',
      isVerifiedContent: data.isVerifiedContent,
      totalRequirementsCount: data.requirements.length,
      complianceStatus: 'Under Assessment',
      isDemoData: false,
      createdBy: req.user!.userId,
    });

    const createdReqs = await Requirement.insertMany(
      data.requirements.map((r) => ({
        organizationId: req.user!.organizationId,
        frameworkId: framework._id,
        requirementCode: r.requirementCode,
        domain: r.domain,
        title: r.title,
        description: r.description,
        assessmentStatus: 'Not Assessed',
        isDemoData: false,
        createdBy: req.user!.userId,
      }))
    );

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'FRAMEWORK_IMPORTED',
      entityType: 'Framework',
      entityId: String(framework._id),
      entityCode: framework.code,
      details: `Imported framework '${framework.name}' with ${createdReqs.length} requirements.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ framework, requirementsCount: createdReqs.length });
  })
);

router.patch(
  '/requirements/:reqId',
  requirePermission(PERMISSIONS.FRAMEWORKS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      assessmentStatus: z.enum(['Met', 'Partially Met', 'Gap Identified', 'Not Assessed']).optional(),
      mappedControlIds: z.array(z.string()).optional(),
      gapNotes: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const requirement = await Requirement.findOneAndUpdate(
      { _id: req.params.reqId, organizationId: req.user!.organizationId },
      { $set: data },
      { new: true }
    ).populate('mappedControlIds', 'controlCode name status');

    if (!requirement) throw new AppError('Requirement not found', 404);

    // Ensure mapped controls also reference this framework for bidirectional reuse
    if (data.mappedControlIds?.length) {
      await Control.updateMany(
        { _id: { $in: data.mappedControlIds }, organizationId: req.user!.organizationId },
        { $addToSet: { relatedFrameworks: requirement.frameworkId } }
      );
    }

    res.json({ requirement });
  })
);

export default router;
