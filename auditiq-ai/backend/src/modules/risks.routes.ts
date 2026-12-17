import { Router } from 'express';
import { z } from 'zod';
import { computeRiskLevel, Risk, RiskAssessment } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS, RISK_CATEGORIES } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { retainHindsightMemory } from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.RISKS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const category = String(req.query.category || '').trim();
    const level = String(req.query.level || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    const query: Record<string, unknown> = { organizationId: orgId };
    if (category) query.category = category;
    if (level) query.riskLevel = level;
    if (search) {
      query.$or = [
        { riskCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total, allRisks] = await Promise.all([
      Risk.find(query)
        .populate('ownerId', 'name email role')
        .populate('relatedControls', 'controlCode name status')
        .sort({ residualScore: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Risk.countDocuments(query),
      Risk.find({ organizationId: orgId }),
    ]);

    // Build 5x5 heatmap matrix (likelihood 1..5 x impact 1..5)
    const heatmap: Array<{
      likelihood: number;
      impact: number;
      count: number;
      risks: Array<{ _id: string; riskCode: string; title: string; riskLevel: string }>;
    }> = [];
    for (let l = 1; l <= 5; l++) {
      for (let i = 1; i <= 5; i++) {
        const cellRisks = allRisks.filter(
          (r) => r.residualLikelihood === l && r.residualImpact === i
        );
        heatmap.push({
          likelihood: l,
          impact: i,
          count: cellRisks.length,
          risks: cellRisks.map((r) => ({
            _id: String(r._id),
            riskCode: r.riskCode,
            title: r.title,
            riskLevel: r.riskLevel,
          })),
        });
      }
    }

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit), heatmap });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.RISKS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const risk = await Risk.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('ownerId', 'name email role department')
      .populate('relatedControls', 'controlCode name status effectivenessScore');

    if (!risk) throw new AppError('Risk record not found.', 404);

    const assessments = await RiskAssessment.find({
      organizationId: orgId,
      riskId: risk._id,
    })
      .populate('assessedBy', 'name role')
      .sort({ assessmentDate: -1 });

    res.json({ risk, assessments });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.RISKS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3),
      category: z.enum(RISK_CATEGORIES),
      description: z.string().min(5),
      ownerId: z.string().optional(),
      likelihood: z.number().min(1).max(5),
      impact: z.number().min(1).max(5),
      residualLikelihood: z.number().min(1).max(5).optional(),
      residualImpact: z.number().min(1).max(5).optional(),
      mitigationStrategy: z.string().min(5),
      relatedControls: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const inherentScore = data.likelihood * data.impact;
    const resL = data.residualLikelihood || Math.max(1, data.likelihood - 1);
    const resI = data.residualImpact || data.impact;
    const residualScore = resL * resI;
    const count = await Risk.countDocuments({ organizationId: req.user!.organizationId });

    const risk = await Risk.create({
      organizationId: req.user!.organizationId,
      riskCode: `RSK-${String(count + 1).padStart(3, '0')}`,
      title: data.title,
      category: data.category,
      description: data.description,
      ownerId: data.ownerId || req.user!.userId,
      likelihood: data.likelihood,
      impact: data.impact,
      inherentScore,
      residualLikelihood: resL,
      residualImpact: resI,
      residualScore,
      riskLevel: computeRiskLevel(residualScore),
      mitigationStrategy: data.mitigationStrategy,
      relatedControls: data.relatedControls,
      status: 'Mitigating',
      lastReviewedAt: new Date(),
      createdBy: req.user!.userId,
    });

    await RiskAssessment.create({
      organizationId: req.user!.organizationId,
      riskId: risk._id,
      assessedBy: req.user!.userId,
      inherentLikelihood: data.likelihood,
      inherentImpact: data.impact,
      inherentScore,
      residualLikelihood: resL,
      residualImpact: resI,
      residualScore,
      rationale: 'Initial risk identification and baseline scoring.',
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'RISK_CREATED',
      entityType: 'Risk',
      entityId: String(risk._id),
      entityCode: risk.riskCode,
      details: `Created risk ${risk.riskCode}: ${risk.title} (Level: ${risk.riskLevel}).`,
      ipAddress: req.ip,
    });

    res.status(201).json({ risk });
  })
);

router.post(
  '/:id/assess',
  requirePermission(PERMISSIONS.RISKS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      likelihood: z.number().min(1).max(5),
      impact: z.number().min(1).max(5),
      residualLikelihood: z.number().min(1).max(5),
      residualImpact: z.number().min(1).max(5),
      rationale: z.string().min(5),
      status: z.enum(['Identified', 'Mitigating', 'Accepted', 'Monitoring', 'Closed']).optional(),
    });
    const data = schema.parse(req.body);
    const risk = await Risk.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!risk) throw new AppError('Risk not found', 404);

    risk.likelihood = data.likelihood;
    risk.impact = data.impact;
    risk.inherentScore = data.likelihood * data.impact;
    risk.residualLikelihood = data.residualLikelihood;
    risk.residualImpact = data.residualImpact;
    risk.residualScore = data.residualLikelihood * data.residualImpact;
    risk.riskLevel = computeRiskLevel(risk.residualScore);
    if (data.status) risk.status = data.status;
    risk.lastReviewedAt = new Date();
    await risk.save();

    const assessment = await RiskAssessment.create({
      organizationId: req.user!.organizationId,
      riskId: risk._id,
      assessedBy: req.user!.userId,
      inherentLikelihood: data.likelihood,
      inherentImpact: data.impact,
      inherentScore: risk.inherentScore,
      residualLikelihood: data.residualLikelihood,
      residualImpact: data.residualImpact,
      residualScore: risk.residualScore,
      rationale: data.rationale,
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'RISK_ASSESSED',
      entityType: 'Risk',
      entityId: String(risk._id),
      entityCode: risk.riskCode,
      details: `Re-assessed risk ${risk.riskCode} -> Residual score ${risk.residualScore} (${risk.riskLevel}).`,
      ipAddress: req.ip,
    });

    const hindsightOp = await retainHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'risk_assessment',
      content: `Risk ${risk.riskCode} (${risk.title}, ${risk.category}) assessed by ${req.user!.name}. Inherent score: ${risk.inherentScore}/25, Residual score: ${risk.residualScore}/25 (${risk.riskLevel}). Rationale: ${data.rationale}`,
      recordCode: risk.riskCode,
      metadata: {
        riskLevel: risk.riskLevel,
        residualScore: String(risk.residualScore),
      },
    });

    res.json({ risk, assessment, hindsightOperation: hindsightOp });
  })
);

export default router;
