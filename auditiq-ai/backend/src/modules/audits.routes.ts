import { Router } from 'express';
import { z } from 'zod';
import { Audit, AuditProcedure, AuditWorkpaper } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS, AUDIT_STATUSES } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { recallHindsightMemory } from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.AUDITS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
    const sortBy = String(req.query.sortBy || 'createdAt');
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    const query: Record<string, unknown> = { organizationId: orgId };
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { auditCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { scope: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Audit.find(query)
        .populate('auditManagerId', 'name email role')
        .populate('assignedAuditors', 'name email role')
        .populate('frameworks', 'code name')
        .sort({ [sortBy]: sortOrder })
        .skip((page - 1) * limit)
        .limit(limit),
      Audit.countDocuments(query),
    ]);

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.AUDITS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const audit = await Audit.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('auditManagerId', 'name email role')
      .populate('assignedAuditors', 'name email role')
      .populate('frameworks', 'code name version complianceStatus')
      .populate('observations.authorId', 'name role')
      .populate('approvedBy', 'name role');

    if (!audit) throw new AppError('Audit project not found.', 404);

    const [procedures, workpapers] = await Promise.all([
      AuditProcedure.find({ organizationId: orgId, auditId: audit._id })
        .populate('controlId', 'controlCode name status')
        .populate('assignedAuditorId', 'name role'),
      AuditWorkpaper.find({ organizationId: orgId, auditId: audit._id })
        .populate('controlId', 'controlCode name')
        .populate('preparedBy', 'name role')
        .populate('reviewedBy', 'name role')
        .populate('evidenceIds', 'evidenceCode title validationStatus'),
    ]);

    res.json({ audit, procedures, workpapers });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.AUDITS_CREATE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      auditCode: z.string().min(2).optional(),
      title: z.string().min(3),
      auditType: z.enum(['Internal', 'External', 'Regulatory', 'Vendor']).default('Internal'),
      objectives: z.string().min(5),
      scope: z.string().min(5),
      frameworks: z.array(z.string()).default([]),
      auditManagerId: z.string().optional(),
      assignedAuditors: z.array(z.string()).default([]),
      status: z.enum(AUDIT_STATUSES).default('Planned'),
      startDate: z.string(),
      targetEndDate: z.string(),
    });
    const data = schema.parse(req.body);
    const count = await Audit.countDocuments({ organizationId: req.user!.organizationId });
    const auditCode = data.auditCode || `AUD-${new Date().getFullYear()}-${String(count + 1).padStart(3, '0')}`;

    const audit = await Audit.create({
      organizationId: req.user!.organizationId,
      auditCode,
      title: data.title,
      auditType: data.auditType,
      objectives: data.objectives,
      scope: data.scope,
      frameworks: data.frameworks,
      auditManagerId: data.auditManagerId || req.user!.userId,
      assignedAuditors: data.assignedAuditors,
      status: data.status,
      startDate: new Date(data.startDate),
      targetEndDate: new Date(data.targetEndDate),
      progressPercent: data.status === 'Completed' ? 100 : 10,
      timeline: [
        {
          event: 'Audit Project Created',
          details: `Audit initialized with status '${data.status}'.`,
          actorId: req.user!.userId as any,
          actorName: req.user!.name,
          timestamp: new Date(),
        },
      ],
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'AUDIT_CREATED',
      entityType: 'Audit',
      entityId: String(audit._id),
      entityCode: audit.auditCode,
      details: `Created audit '${audit.title}' (${audit.auditCode}).`,
      ipAddress: req.ip,
    });

    // Recall related historical audit memories from Hindsight when new audit is initiated
    const hindsightRecall = await recallHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      query: `${audit.title} ${audit.objectives} ${audit.scope}`,
      auditCode: audit.auditCode,
    });

    if (hindsightRecall.recalled && hindsightRecall.count > 0) {
      audit.timeline.push({
        event: 'Hindsight Audit Memory Recalled',
        details: `Recalled ${hindsightRecall.count} historical audit memory item(s) from bank ${hindsightRecall.bankId}.`,
        actorId: req.user!.userId as any,
        actorName: 'Hindsight Audit Memory',
        timestamp: new Date(),
      });
      await audit.save();
    }

    res.status(201).json({ audit, hindsightRecall });
  })
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.AUDITS_EDIT),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3).optional(),
      objectives: z.string().optional(),
      scope: z.string().optional(),
      status: z.enum(AUDIT_STATUSES).optional(),
      progressPercent: z.number().min(0).max(100).optional(),
      finalReportSummary: z.string().optional(),
      assignedAuditors: z.array(z.string()).optional(),
    });
    const data = schema.parse(req.body);
    const audit = await Audit.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!audit) throw new AppError('Audit not found', 404);

    if (data.status && data.status !== audit.status) {
      audit.timeline.push({
        event: 'Status Updated',
        details: `Changed status from '${audit.status}' to '${data.status}'.`,
        actorId: req.user!.userId as any,
        actorName: req.user!.name,
        timestamp: new Date(),
      });
      if (data.status === 'Completed') {
        audit.completedDate = new Date();
        audit.progressPercent = 100;
      }
    }

    Object.assign(audit, data);
    await audit.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'AUDIT_UPDATED',
      entityType: 'Audit',
      entityId: String(audit._id),
      entityCode: audit.auditCode,
      details: `Updated audit ${audit.auditCode}.`,
      ipAddress: req.ip,
    });

    res.json({ audit });
  })
);

router.post(
  '/:id/approve',
  requirePermission(PERMISSIONS.AUDITS_APPROVE),
  asyncHandler(async (req: AuthRequest, res) => {
    const audit = await Audit.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!audit) throw new AppError('Audit not found', 404);

    audit.approvedBy = req.user!.userId as any;
    audit.approvedAt = new Date();
    if (audit.status === 'Draft') audit.status = 'Planned';
    if (audit.status === 'Under Review') {
      audit.status = 'Completed';
      audit.completedDate = new Date();
      audit.progressPercent = 100;
    }
    audit.timeline.push({
      event: 'Executive Approval',
      details: `Audit approved by ${req.user!.name} (${req.user!.role}).`,
      actorId: req.user!.userId as any,
      actorName: req.user!.name,
      timestamp: new Date(),
    });
    await audit.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'AUDIT_APPROVED',
      entityType: 'Audit',
      entityId: String(audit._id),
      entityCode: audit.auditCode,
      details: `Approved audit ${audit.auditCode}.`,
      ipAddress: req.ip,
    });

    res.json({ audit });
  })
);

router.post(
  '/:id/observations',
  requirePermission(PERMISSIONS.WORKPAPERS_EDIT),
  asyncHandler(async (req: AuthRequest, res) => {
    const { note } = z.object({ note: z.string().min(3) }).parse(req.body);
    const audit = await Audit.findOne({ _id: req.params.id, organizationId: req.user!.organizationId });
    if (!audit) throw new AppError('Audit not found', 404);

    audit.observations.push({
      note,
      authorId: req.user!.userId as any,
      createdAt: new Date(),
    });
    audit.timeline.push({
      event: 'Observation Recorded',
      details: note.slice(0, 120),
      actorId: req.user!.userId as any,
      actorName: req.user!.name,
      timestamp: new Date(),
    });
    await audit.save();
    res.status(201).json({ audit });
  })
);

router.post(
  '/:id/procedures',
  requirePermission(PERMISSIONS.AUDITS_EDIT),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3),
      description: z.string().min(3),
      controlId: z.string().optional(),
      testingSteps: z.array(z.string()).default([]),
      dueDate: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const count = await AuditProcedure.countDocuments({
      organizationId: req.user!.organizationId,
      auditId: req.params.id,
    });
    const procedure = await AuditProcedure.create({
      organizationId: req.user!.organizationId,
      auditId: req.params.id,
      controlId: data.controlId || undefined,
      procedureCode: `PROC-${String(count + 1).padStart(3, '0')}`,
      title: data.title,
      description: data.description,
      testingSteps: data.testingSteps,
      assignedAuditorId: req.user!.userId,
      dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
      createdBy: req.user!.userId,
    });
    res.status(201).json({ procedure });
  })
);

router.post(
  '/:id/workpapers',
  requirePermission(PERMISSIONS.WORKPAPERS_EDIT),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3),
      summary: z.string().min(5),
      controlId: z.string().optional(),
      procedureId: z.string().optional(),
      testingConclusion: z
        .enum(['Effective', 'Partially Effective', 'Ineffective', 'Pending'])
        .default('Pending'),
      evidenceIds: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const count = await AuditWorkpaper.countDocuments({
      organizationId: req.user!.organizationId,
      auditId: req.params.id,
    });
    const workpaper = await AuditWorkpaper.create({
      organizationId: req.user!.organizationId,
      auditId: req.params.id,
      controlId: data.controlId || undefined,
      procedureId: data.procedureId || undefined,
      workpaperCode: `WP-${String(count + 1).padStart(3, '0')}`,
      title: data.title,
      summary: data.summary,
      testingConclusion: data.testingConclusion,
      evidenceIds: data.evidenceIds,
      preparedBy: req.user!.userId,
      status: 'Submitted',
      submittedAt: new Date(),
      createdBy: req.user!.userId,
    });
    res.status(201).json({ workpaper });
  })
);

export default router;
