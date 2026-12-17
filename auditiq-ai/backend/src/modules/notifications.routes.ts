import { Router } from 'express';
import { Control, Evidence, Finding, Notification, RegulatoryUpdate, RemediationTask } from '../models';
import { authenticate, AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const notifications = await Notification.find({ organizationId: orgId })
      .sort({ createdAt: -1 })
      .limit(50);
    const unreadCount = await Notification.countDocuments({
      organizationId: orgId,
      isRead: false,
    });
    res.json({ items: notifications, unreadCount });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req: AuthRequest, res) => {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, organizationId: req.user!.organizationId },
      { $set: { isRead: true } },
      { new: true }
    );
    res.json({ notification });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req: AuthRequest, res) => {
    await Notification.updateMany(
      { organizationId: req.user!.organizationId, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ message: 'All notifications marked as read.' });
  })
);

// Trigger deterministic alert scan over live database records
router.post(
  '/scan',
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const now = new Date();
    const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const [controls, evidence, tasks, criticalFindings, regUpdates] = await Promise.all([
      Control.find({ organizationId: orgId, nextTestingDate: { $lte: in14Days } }),
      Evidence.find({ organizationId: orgId, expirationDate: { $lte: now } }),
      RemediationTask.find({
        organizationId: orgId,
        status: { $ne: 'Resolved' },
        dueDate: { $lt: now },
      }),
      Finding.find({
        organizationId: orgId,
        severity: 'Critical',
        remediationStatus: { $ne: 'Resolved' },
      }),
      RegulatoryUpdate.find({ organizationId: orgId, reviewStatus: 'New' }),
    ]);

    let created = 0;
    const ensureAlert = async (payload: {
      type: string;
      severity: 'Critical' | 'High' | 'Medium' | 'Low';
      title: string;
      message: string;
      linkPath: string;
      relatedRecordCode: string;
    }) => {
      const exists = await Notification.findOne({
        organizationId: orgId,
        relatedRecordCode: payload.relatedRecordCode,
        type: payload.type,
        isRead: false,
      });
      if (!exists) {
        await Notification.create({
          organizationId: orgId,
          ...payload,
          isRead: false,
          emailDispatched: false,
        });
        created += 1;
      }
    };

    for (const c of controls.slice(0, 3)) {
      await ensureAlert({
        type: 'Upcoming Testing',
        severity: 'Medium',
        title: `Control testing due: ${c.controlCode}`,
        message: `${c.controlCode} (${c.name}) requires scheduled testing.`,
        linkPath: `/controls/${c._id}`,
        relatedRecordCode: c.controlCode,
      });
    }
    for (const ev of evidence.slice(0, 3)) {
      await ensureAlert({
        type: 'Expired Evidence',
        severity: 'High',
        title: `Expired evidence: ${ev.evidenceCode}`,
        message: `Evidence document '${ev.originalName}' has passed its expiration date.`,
        linkPath: '/evidence',
        relatedRecordCode: ev.evidenceCode,
      });
    }
    for (const t of tasks.slice(0, 3)) {
      await ensureAlert({
        type: 'Remediation Deadline',
        severity: 'High',
        title: `Overdue remediation: ${t.taskCode}`,
        message: `Task '${t.title}' passed its due date (${new Date(t.dueDate).toISOString().slice(0, 10)}).`,
        linkPath: '/remediation',
        relatedRecordCode: t.taskCode,
      });
    }
    for (const f of criticalFindings.slice(0, 3)) {
      await ensureAlert({
        type: f.isRecurring ? 'Recurring Failure' : 'Critical Finding',
        severity: 'Critical',
        title: `${f.isRecurring ? 'Recurring Failure' : 'Critical Finding'}: ${f.findingCode}`,
        message: f.title,
        linkPath: `/findings/${f._id}`,
        relatedRecordCode: f.findingCode,
      });
    }
    for (const u of regUpdates.slice(0, 2)) {
      await ensureAlert({
        type: 'Regulatory Update',
        severity: u.impactSeverity,
        title: `New regulatory update: ${u.updateCode}`,
        message: u.title,
        linkPath: '/regulatory',
        relatedRecordCode: u.updateCode,
      });
    }

    res.json({ scanned: true, newAlertsCreated: created });
  })
);

export default router;
