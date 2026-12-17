import { Router } from 'express';
import { z } from 'zod';
import { Organization } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { computeReadinessForOrg } from '../services/readiness.service';
import { recordActivityLog } from '../utils/auditLogger';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const readiness = await computeReadinessForOrg(req.user!.organizationId);
    res.json(readiness);
  })
);

router.put(
  '/weights',
  requirePermission(PERMISSIONS.ORG_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      controlEffectiveness: z.number().min(0).max(100),
      evidenceAvailability: z.number().min(0).max(100),
      openFindings: z.number().min(0).max(100),
      overdueRemediation: z.number().min(0).max(100),
      testingFreshness: z.number().min(0).max(100),
      frameworkCoverage: z.number().min(0).max(100),
    });
    const weights = schema.parse(req.body);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (total !== 100) {
      throw new AppError(`Readiness scoring weights must total 100% (currently ${total}%).`, 400);
    }
    await Organization.findByIdAndUpdate(req.user!.organizationId, {
      $set: { readinessWeights: weights },
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'READINESS_WEIGHTS_UPDATED',
      entityType: 'Organization',
      entityId: req.user!.organizationId,
      details: `Updated readiness engine weights: ${JSON.stringify(weights)}`,
      ipAddress: req.ip,
    });

    const readiness = await computeReadinessForOrg(req.user!.organizationId);
    res.json(readiness);
  })
);

export default router;
