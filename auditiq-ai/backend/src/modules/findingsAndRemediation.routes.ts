import { Router } from 'express';
import { z } from 'zod';
import { Finding, RemediationTask, Control } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { FINDING_SEVERITIES, PERMISSIONS, REMEDIATION_STATUSES } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { retainHindsightMemory } from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

// FINDINGS
router.get(
  '/findings',
  requirePermission(PERMISSIONS.FINDINGS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const severity = String(req.query.severity || '').trim();
    const status = String(req.query.remediationStatus || '').trim();
    const recurring = req.query.isRecurring;
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    const query: Record<string, unknown> = { organizationId: orgId };
    if (severity) query.severity = severity;
    if (status) query.remediationStatus = status;
    if (recurring === 'true') query.isRecurring = true;
    if (search) {
      query.$or = [
        { findingCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { description: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      Finding.find(query)
        .populate('auditId', 'auditCode title')
        .populate('controlId', 'controlCode name status')
        .populate('riskId', 'riskCode title riskLevel')
        .populate('assignedOwnerId', 'name email role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Finding.countDocuments(query),
    ]);

    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  })
);

router.get(
  '/findings/:id',
  requirePermission(PERMISSIONS.FINDINGS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const finding = await Finding.findOne({ _id: req.params.id, organizationId: orgId })
      .populate('auditId', 'auditCode title status')
      .populate('controlId', 'controlCode name status category')
      .populate('riskId', 'riskCode title riskLevel')
      .populate('assignedOwnerId', 'name email role')
      .populate('supportingEvidenceIds', 'evidenceCode title validationStatus originalName')
      .populate('relatedHistoricalFindingIds', 'findingCode title severity remediationStatus createdAt')
      .populate('approvedBy', 'name role')
      .populate('closedBy', 'name role')
      .populate('reassessmentHistory.reviewerId', 'name role');

    if (!finding) throw new AppError('Finding not found.', 404);

    const remediationTasks = await RemediationTask.find({
      organizationId: orgId,
      findingId: finding._id,
    }).populate('ownerId', 'name role');

    res.json({ finding, remediationTasks });
  })
);

router.post(
  '/findings',
  requirePermission(PERMISSIONS.FINDINGS_CREATE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      title: z.string().min(3),
      description: z.string().min(5),
      severity: z.enum(FINDING_SEVERITIES),
      rootCause: z.string().min(3),
      businessImpact: z.string().min(3),
      auditId: z.string().optional(),
      riskId: z.string().optional(),
      controlId: z.string().optional(),
      assignedOwnerId: z.string().optional(),
      correctiveAction: z.string().min(3),
      targetCompletionDate: z.string(),
    });
    const data = schema.parse(req.body);
    const orgId = req.user!.organizationId;
    const count = await Finding.countDocuments({ organizationId: orgId });

    // Check historical findings on same control for automatic recurrence detection
    let isRecurring = false;
    let relatedHistoricalFindingIds: string[] = [];
    let recurrenceAnalysis: Record<string, unknown> | undefined = undefined;
    if (data.controlId) {
      const priorFindings = await Finding.find({
        organizationId: orgId,
        controlId: data.controlId,
      }).sort({ createdAt: -1 });
      if (priorFindings.length > 0) {
        isRecurring = true;
        relatedHistoricalFindingIds = priorFindings.map((pf) => String(pf._id));
        recurrenceAnalysis = {
          explanation: `Audit Memory detected ${priorFindings.length} prior finding(s) linked to the same control (${priorFindings
            .map((p) => p.findingCode)
            .join(', ')}).`,
          similarityScore: 0.86,
          citedRecords: priorFindings.map((p) => p.findingCode),
          analyzedAt: new Date(),
        };
      }
    }

    const finding = await Finding.create({
      organizationId: orgId,
      findingCode: `FND-${String(count + 1).padStart(3, '0')}`,
      title: data.title,
      description: data.description,
      severity: data.severity,
      rootCause: data.rootCause,
      businessImpact: data.businessImpact,
      auditId: data.auditId || undefined,
      riskId: data.riskId || undefined,
      controlId: data.controlId || undefined,
      assignedOwnerId: data.assignedOwnerId || req.user!.userId,
      correctiveAction: data.correctiveAction,
      targetCompletionDate: new Date(data.targetCompletionDate),
      remediationStatus: 'Open',
      isRecurring,
      relatedHistoricalFindingIds,
      recurrenceAnalysis,
      approvalStatus: 'Pending Approval',
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: orgId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'FINDING_CREATED',
      entityType: 'Finding',
      entityId: String(finding._id),
      entityCode: finding.findingCode,
      details: `Logged finding ${finding.findingCode} (${finding.severity})${
        isRecurring ? ' — flagged as RECURRING by Audit Memory' : ''
      }.`,
      ipAddress: req.ip,
    });

    const ctrlDoc = finding.controlId
      ? await Control.findById(finding.controlId).select('controlCode')
      : null;
    const hindsightOp = await retainHindsightMemory({
      organizationId: orgId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'audit_finding',
      content: `Finding ${finding.findingCode} (${finding.severity}${
        isRecurring ? ', RECURRING' : ''
      }): ${finding.title}. Control: ${ctrlDoc?.controlCode || 'N/A'}. Root Cause: ${
        finding.rootCause
      }. Corrective Action: ${finding.correctiveAction}`,
      recordCode: finding.findingCode,
      controlCode: ctrlDoc?.controlCode,
      metadata: {
        severity: finding.severity,
        remediationStatus: finding.remediationStatus,
        isRecurring: String(isRecurring),
      },
    });

    res.status(201).json({ finding, hindsightOperation: hindsightOp });
  })
);

router.post(
  '/findings/:id/approve',
  requirePermission(PERMISSIONS.FINDINGS_APPROVE),
  asyncHandler(async (req: AuthRequest, res) => {
    const finding = await Finding.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!finding) throw new AppError('Finding not found.', 404);

    finding.approvalStatus = 'Approved';
    finding.approvedBy = req.user!.userId as any;
    finding.approvedAt = new Date();
    await finding.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'FINDING_APPROVED',
      entityType: 'Finding',
      entityId: String(finding._id),
      entityCode: finding.findingCode,
      details: `Human approver ${req.user!.name} approved finding ${finding.findingCode}.`,
      ipAddress: req.ip,
    });

    const ctrlDoc = finding.controlId
      ? await Control.findById(finding.controlId).select('controlCode')
      : null;
    await retainHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'audit_finding',
      content: `Finding ${finding.findingCode} (${finding.severity}): ${finding.title} approved by ${req.user!.name}. Status: ${finding.remediationStatus}.`,
      recordCode: finding.findingCode,
      controlCode: ctrlDoc?.controlCode,
      metadata: { approvalStatus: 'Approved', remediationStatus: finding.remediationStatus },
    });

    res.json({ finding });
  })
);

router.post(
  '/findings/:id/reassess',
  requirePermission(PERMISSIONS.FINDINGS_CLOSE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      remediationStatus: z.enum(REMEDIATION_STATUSES),
      notes: z.string().min(3),
    });
    const data = schema.parse(req.body);
    const finding = await Finding.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!finding) throw new AppError('Finding not found.', 404);

    finding.remediationStatus = data.remediationStatus;
    if (data.remediationStatus === 'Resolved') {
      finding.approvalStatus = 'Closed';
      finding.closedBy = req.user!.userId as any;
      finding.closedAt = new Date();
    }
    finding.reassessmentHistory.push({
      date: new Date(),
      reviewerId: req.user!.userId as any,
      outcome: data.remediationStatus,
      notes: data.notes,
    });
    await finding.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'FINDING_REASSESSED',
      entityType: 'Finding',
      entityId: String(finding._id),
      entityCode: finding.findingCode,
      details: `Reassessed finding ${finding.findingCode} -> '${data.remediationStatus}'.`,
      ipAddress: req.ip,
    });

    const ctrlDoc = finding.controlId
      ? await Control.findById(finding.controlId).select('controlCode')
      : null;
    await retainHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'audit_finding',
      content: `Finding ${finding.findingCode} reassessed by ${req.user!.name} to status '${data.remediationStatus}'. Notes: ${data.notes}`,
      recordCode: finding.findingCode,
      controlCode: ctrlDoc?.controlCode,
      metadata: { remediationStatus: data.remediationStatus },
    });

    res.json({ finding });
  })
);

// REMEDIATION TASKS
router.get(
  '/remediation',
  requirePermission(PERMISSIONS.REMEDIATION_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const status = String(req.query.status || '').trim();
    const search = String(req.query.search || '').trim();
    const query: Record<string, unknown> = { organizationId: orgId };
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { taskCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
      ];
    }

    const items = await RemediationTask.find(query)
      .populate('findingId', 'findingCode title severity')
      .populate('ownerId', 'name email role')
      .populate('approvedBy', 'name role')
      .sort({ dueDate: 1 });

    res.json({ items });
  })
);

router.post(
  '/remediation',
  requirePermission(PERMISSIONS.REMEDIATION_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      findingId: z.string(),
      title: z.string().min(3),
      description: z.string().min(3),
      ownerId: z.string().optional(),
      dueDate: z.string(),
      priority: z.enum(['Critical', 'High', 'Medium', 'Low']).default('High'),
      validationChecklist: z.array(z.string()).default([]),
    });
    const data = schema.parse(req.body);
    const count = await RemediationTask.countDocuments({ organizationId: req.user!.organizationId });

    const task = await RemediationTask.create({
      organizationId: req.user!.organizationId,
      taskCode: `REM-${String(count + 1).padStart(3, '0')}`,
      findingId: data.findingId,
      title: data.title,
      description: data.description,
      ownerId: data.ownerId || req.user!.userId,
      dueDate: new Date(data.dueDate),
      status: 'Open',
      priority: data.priority,
      validationChecklist: data.validationChecklist.map((item) => ({ item, completed: false })),
      aiGenerated: false,
      humanApprovalStatus: 'Approved',
      approvedBy: req.user!.userId,
      approvedAt: new Date(),
      createdBy: req.user!.userId,
    });

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'REMEDIATION_CREATED',
      entityType: 'RemediationTask',
      entityId: String(task._id),
      entityCode: task.taskCode,
      details: `Created remediation task ${task.taskCode}: ${task.title}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ task });
  })
);

router.patch(
  '/remediation/:id',
  requirePermission(PERMISSIONS.REMEDIATION_MANAGE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      status: z.enum(REMEDIATION_STATUSES).optional(),
      completionNotes: z.string().optional(),
      validationChecklist: z
        .array(z.object({ item: z.string(), completed: z.boolean() }))
        .optional(),
    });
    const data = schema.parse(req.body);
    const task = await RemediationTask.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!task) throw new AppError('Remediation task not found.', 404);

    if (data.status === 'Resolved' && task.humanApprovalStatus === 'Pending Approval') {
      throw new AppError(
        'AI-drafted remediation plans require manager approval before marking Resolved.',
        400
      );
    }

    Object.assign(task, data);
    if (data.status === 'Resolved') task.completedAt = new Date();
    await task.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'REMEDIATION_UPDATED',
      entityType: 'RemediationTask',
      entityId: String(task._id),
      entityCode: task.taskCode,
      details: `Updated remediation task ${task.taskCode} (status: ${task.status}).`,
      ipAddress: req.ip,
    });

    const hindsightOp =
      task.status === 'Resolved' || task.status === 'Overdue'
        ? await retainHindsightMemory({
            organizationId: req.user!.organizationId,
            actorId: req.user!.userId,
            actorName: req.user!.name,
            actorRole: req.user!.role,
            category: 'remediation_outcome',
            content: `Remediation task ${task.taskCode} (${task.title}) updated to '${task.status}' by ${req.user!.name}. ${task.completionNotes || ''}`,
            recordCode: task.taskCode,
            metadata: { status: task.status },
          })
        : undefined;

    res.json({ task, hindsightOperation: hindsightOp });
  })
);

router.post(
  '/remediation/:id/approve',
  requirePermission(PERMISSIONS.REMEDIATION_APPROVE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      decision: z.enum(['Approved', 'Rejected']).default('Approved'),
    });
    const { decision } = schema.parse(req.body);
    const task = await RemediationTask.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!task) throw new AppError('Remediation task not found.', 404);

    task.humanApprovalStatus = decision;
    task.approvedBy = req.user!.userId as any;
    task.approvedAt = new Date();
    if (decision === 'Approved' && task.status === 'Open') {
      task.status = 'In Progress';
    }
    await task.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'REMEDIATION_HUMAN_APPROVED',
      entityType: 'RemediationTask',
      entityId: String(task._id),
      entityCode: task.taskCode,
      details: `Manager ${req.user!.name} ${decision.toLowerCase()} AI-drafted remediation task ${task.taskCode}.`,
      ipAddress: req.ip,
    });

    const hindsightOp = await retainHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      category: 'remediation_outcome',
      content: `Remediation task ${task.taskCode} (${task.title}) was ${decision.toLowerCase()} by ${req.user!.name}. Current status: ${task.status}.`,
      recordCode: task.taskCode,
      metadata: {
        decision,
        status: task.status,
      },
    });

    res.json({ task, hindsightOperation: hindsightOp });
  })
);

export default router;
