import { Router } from 'express';
import { ActivityLog, AgentRun, AIRecommendation, Organization } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { getHindsightMemoryStatus } from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.LOGS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const [org, agentRuns, recommendations, activityLogs, hindsightLogs, hindsightStatus] =
      await Promise.all([
        Organization.findById(orgId).select('aiGovernance'),
        AgentRun.find({ organizationId: orgId })
          .populate('triggeredBy', 'name role')
          .sort({ createdAt: -1 })
          .limit(50),
        AIRecommendation.find({ organizationId: orgId })
          .populate('reviewedBy', 'name role')
          .sort({ createdAt: -1 })
          .limit(50),
        ActivityLog.find({ organizationId: orgId })
          .sort({ createdAt: -1 })
          .limit(100),
        ActivityLog.find({
          organizationId: orgId,
          action: { $regex: '^HINDSIGHT_' },
        })
          .sort({ createdAt: -1 })
          .limit(40),
        getHindsightMemoryStatus(),
      ]);

    res.json({
      aiGovernance: org?.aiGovernance,
      leastPrivilegePolicy: {
        aiCanApproveOwnFindings: false,
        aiCanCloseFindingsWithoutHuman: false,
        aiCanModifyHistoricalEvidence: false,
        aiCanChangeControlStatusWithoutAuth: false,
        aiCanInventRegulations: false,
        aiCanBypassRBAC: false,
      },
      hindsightStatus,
      hindsightLogs,
      agentRuns,
      recommendations,
      activityLogs,
    });
  })
);

export default router;
