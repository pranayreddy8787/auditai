import { Router } from 'express';
import {
  ActivityLog,
  AIRecommendation,
  Audit,
  Control,
  ControlTest,
  Evidence,
  Finding,
  Framework,
  RemediationTask,
  Requirement,
  Risk,
} from '../models';
import { authenticate, AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { computeReadinessForOrg } from '../services/readiness.service';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const now = new Date();
    const in30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [
      audits,
      risks,
      controls,
      controlTests,
      findings,
      remediationTasks,
      evidenceDocs,
      frameworks,
      requirements,
      aiAlerts,
      recentActivities,
      readiness,
    ] = await Promise.all([
      Audit.find({ organizationId: orgId }).populate('auditManagerId', 'name'),
      Risk.find({ organizationId: orgId }),
      Control.find({ organizationId: orgId }),
      ControlTest.find({ organizationId: orgId }).sort({ testedAt: 1 }),
      Finding.find({ organizationId: orgId }),
      RemediationTask.find({ organizationId: orgId }),
      Evidence.find({ organizationId: orgId }),
      Framework.find({ organizationId: orgId }),
      Requirement.find({ organizationId: orgId }),
      AIRecommendation.find({ organizationId: orgId })
        .sort({ createdAt: -1 })
        .limit(6),
      ActivityLog.find({ organizationId: orgId })
        .sort({ createdAt: -1 })
        .limit(10),
      computeReadinessForOrg(orgId),
    ]);

    const activeAudits = audits.filter((a) =>
      ['Planned', 'In Progress', 'Under Review'].includes(a.status)
    ).length;
    const completedAudits = audits.filter((a) => a.status === 'Completed').length;

    const openFindings = findings.filter((f) => f.remediationStatus !== 'Resolved').length;
    const criticalRisks = risks.filter(
      (r) => r.riskLevel === 'Critical' && r.status !== 'Closed'
    ).length;

    const controlsRequiringTesting = controls.filter(
      (c) =>
        c.status === 'Not Tested' ||
        c.status === 'Pending Review' ||
        (c.nextTestingDate && new Date(c.nextTestingDate) <= now)
    ).length;

    const overdueRemediationTasks = remediationTasks.filter(
      (t) =>
        t.status !== 'Resolved' &&
        (t.status === 'Overdue' || new Date(t.dueDate) < now)
    ).length;

    // Missing evidence: controls with 0 linked approved/pending evidence
    const evidenceControlIds = new Set<string>();
    evidenceDocs.forEach((ev) => {
      if (ev.validationStatus !== 'Rejected' && ev.validationStatus !== 'Expired') {
        ev.controlIds.forEach((cid) => evidenceControlIds.add(String(cid)));
      }
    });
    const missingEvidenceCount = controls.filter(
      (c) => !evidenceControlIds.has(String(c._id))
    ).length;

    const upcomingAuditDeadlines = audits
      .filter(
        (a) =>
          a.status !== 'Completed' &&
          a.status !== 'Archived' &&
          new Date(a.targetEndDate) <= in30Days
      )
      .sort((a, b) => new Date(a.targetEndDate).getTime() - new Date(b.targetEndDate).getTime())
      .slice(0, 5);

    // Overall compliance score from framework requirements assessment
    const assessedReqs = requirements.length;
    const metScore = requirements.reduce((acc, r) => {
      if (r.assessmentStatus === 'Met') return acc + 1;
      if (r.assessmentStatus === 'Partially Met') return acc + 0.5;
      return acc;
    }, 0);
    const overallComplianceScore =
      assessedReqs > 0 ? Math.round((metScore / assessedReqs) * 100) : 0;

    // Compliance trend derived from historical ControlTests grouped by month
    const monthBuckets = new Map<string, { total: number; effectiveScore: number }>();
    for (const test of controlTests) {
      const dt = new Date(test.testedAt);
      const label = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(label) || { total: 0, effectiveScore: 0 };
      bucket.total += 1;
      if (test.result === 'Effective') bucket.effectiveScore += 100;
      else if (test.result === 'Partially Effective') bucket.effectiveScore += 60;
      else bucket.effectiveScore += 15;
      monthBuckets.set(label, bucket);
    }
    const complianceTrend = Array.from(monthBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, b]) => ({
        month,
        complianceScore: Math.round(b.effectiveScore / b.total),
        testsExecuted: b.total,
      }));

    // Risk distribution chart
    const riskDistribution = ['Critical', 'High', 'Medium', 'Low'].map((level) => ({
      level,
      count: risks.filter((r) => r.riskLevel === level).length,
    }));

    // Audit progress chart
    const auditProgress = audits.slice(0, 8).map((a) => ({
      auditCode: a.auditCode,
      title: a.title,
      progressPercent: a.progressPercent,
      status: a.status,
    }));

    // Findings by severity
    const findingsBySeverity = ['Critical', 'High', 'Medium', 'Low'].map((severity) => ({
      severity,
      open: findings.filter((f) => f.severity === severity && f.remediationStatus !== 'Resolved')
        .length,
      resolved: findings.filter(
        (f) => f.severity === severity && f.remediationStatus === 'Resolved'
      ).length,
    }));

    // Remediation status breakdown
    const remediationStatusBreakdown = [
      'Open',
      'In Progress',
      'Pending Validation',
      'Resolved',
      'Overdue',
    ].map((status) => ({
      status,
      count: remediationTasks.filter((t) => {
        if (status === 'Overdue') {
          return t.status !== 'Resolved' && (t.status === 'Overdue' || new Date(t.dueDate) < now);
        }
        return t.status === status;
      }).length,
    }));

    res.json({
      kpis: {
        overallComplianceScore,
        auditReadinessScore: readiness.overallScore,
        totalActiveAudits: activeAudits,
        completedAudits,
        openAuditFindings: openFindings,
        criticalRisks,
        controlsRequiringTesting,
        overdueRemediationTasks,
        missingEvidence: missingEvidenceCount,
        upcomingAuditDeadlinesCount: upcomingAuditDeadlines.length,
      },
      charts: {
        complianceTrend,
        riskDistribution,
        auditProgress,
        findingsBySeverity,
        remediationStatusBreakdown,
      },
      upcomingAuditDeadlines,
      recentAIAlerts: aiAlerts,
      recentActivities,
      frameworksSummary: frameworks.map((f) => ({
        _id: f._id,
        code: f.code,
        name: f.name,
        complianceStatus: f.complianceStatus,
        isDemoData: f.isDemoData,
      })),
    });
  })
);

export default router;
