import { Router } from 'express';
import { z } from 'zod';
import { Control, ControlTest, Evidence, Finding } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { CONTROL_STATUSES, PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { retainHindsightMemory } from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

function computeNextTestDate(baseDate: Date, freq: string): Date {
  const next = new Date(baseDate);
  if (freq === 'Monthly') next.setMonth(next.getMonth() + 1);
  else if (freq === 'Quarterly') next.setMonth(next.getMonth() + 3);
  else if (freq === 'Semi-Annual') next.setMonth(next.getMonth() + 6);
  else next.setFullYear(next.getFullYear() + 1);
  return next;
}

router.get(
  '/',
  requirePermission(PERMISSIONS.CONTROLS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const status = String(req.query.status || '').trim();
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 30)));

    const query: Record<string, unknown> = { organizationId: orgId };
    if (status) query.status = status;
    if (category) query.category = category;
    if (search) {
      query.$or = [
        { controlCode: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Control.find(query)
        .populate('ownerId', 'name email role')
        .populate('relatedFrameworks', 'code name')
        .sort({ controlCode: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Control.countDocuments(query),
    ]);

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.CONTROLS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const control = await Control.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('ownerId', 'name email role department')
      .populate('relatedFrameworks', 'code name version');

    if (!control) throw new AppError('Control not found.', 404);

    const [tests, evidence, findings] = await Promise.all([
      ControlTest.find({ organizationId: orgId, controlId: control._id })
        .populate('testerId', 'name role')
        .populate('auditId', 'auditCode title')
        .sort({ testedAt: -1 }),
      Evidence.find({ organizationId: orgId, controlIds: control._id }).sort({ createdAt: -1 }),
      Finding.find({ organizationId: orgId, controlId: control._id }).sort({ createdAt: -1 }),
    ]);

    res.json({ control, tests, evidence, findings });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.CONTROLS_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      controlCode: z.string().min(2).optional(),
      name: z.string().min(3),
      description: z.string().min(5),
      objective: z.string().min(5),
      category: z.string().min(2),
      relatedFrameworks: z.array(z.string()).default([]),
      ownerId: z.string().optional(),
      testingFrequency: z.enum(['Monthly', 'Quarterly', 'Semi-Annual', 'Annual']).default('Quarterly'),
      testingMethodology: z.string().min(3),
      evidenceRequirements: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const count = await Control.countDocuments({ organizationId: req.user!.organizationId });
    const controlCode = data.controlCode || `CTRL-${String(count + 1).padStart(3, '0')}`;

    const control = await Control.create({
      organizationId: req.user!.organizationId,
      controlCode,
      name: data.name,
      description: data.description,
      objective: data.objective,
      category: data.category,
      relatedFrameworks: data.relatedFrameworks,
      ownerId: data.ownerId || req.user!.userId,
      testingFrequency: data.testingFrequency,
      testingMethodology: data.testingMethodology,
      evidenceRequirements: data.evidenceRequirements,
      status: 'Not Tested',
      effectivenessScore: 0,
      nextTestingDate: computeNextTestDate(new Date(), data.testingFrequency),
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'CONTROL_CREATED',
      entityType: 'Control',
      entityId: String(control._id),
      entityCode: control.controlCode,
      details: `Created control ${control.controlCode}: ${control.name}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ control });
  })
);

router.post(
  '/:id/tests',
  requirePermission(PERMISSIONS.CONTROLS_TEST),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      auditId: z.string().optional(),
      testingPeriod: z.string().min(2),
      methodologyUsed: z.string().min(3),
      sampleSize: z.number().min(1).default(15),
      exceptionsFound: z.number().min(0).default(0),
      result: z.enum(CONTROL_STATUSES),
      notes: z.string().min(5),
      evidenceIds: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const control = await Control.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!control) throw new AppError('Control not found.', 404);

    const testedAt = new Date();
    const test = await ControlTest.create({
      organizationId: req.user!.organizationId,
      controlId: control._id,
      auditId: data.auditId || undefined,
      testerId: req.user!.userId,
      testedAt,
      testingPeriod: data.testingPeriod,
      methodologyUsed: data.methodologyUsed,
      sampleSize: data.sampleSize,
      exceptionsFound: data.exceptionsFound,
      result: data.result,
      notes: data.notes,
      evidenceIds: data.evidenceIds,
      createdBy: req.user!.userId,
    });

    control.status = data.result;
    control.lastTestedDate = testedAt;
    control.nextTestingDate = computeNextTestDate(testedAt, control.testingFrequency);
    control.effectivenessScore =
      data.result === 'Effective'
        ? 95
        : data.result === 'Partially Effective'
          ? 65
          : data.result === 'Ineffective'
            ? 25
            : 50;
    await control.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'CONTROL_TESTED',
      entityType: 'ControlTest',
      entityId: String(test._id),
      entityCode: control.controlCode,
      details: `Tested ${control.controlCode} with result '${data.result}' (${data.exceptionsFound} exceptions).`,
      ipAddress: req.ip,
    });

    const hindsightOp = await retainHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'control_test_result',
      content: `Control ${control.controlCode} (${control.name}) tested for period ${data.testingPeriod} by ${req.user!.name}. Result: ${data.result}. Exceptions: ${data.exceptionsFound}/${data.sampleSize}. Notes: ${data.notes}`,
      recordCode: `${control.controlCode}-TEST-${testedAt.toISOString().slice(0, 10)}`,
      controlCode: control.controlCode,
      timestamp: testedAt.toISOString(),
      metadata: {
        result: data.result,
        exceptionsFound: String(data.exceptionsFound),
        testingPeriod: data.testingPeriod,
      },
    });

    res.status(201).json({ test, control, hindsightOperation: hindsightOp });
  })
);

export default router;
