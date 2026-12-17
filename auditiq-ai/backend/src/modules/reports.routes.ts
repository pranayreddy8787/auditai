import { Router } from 'express';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import {
  Audit,
  Control,
  Evidence,
  Finding,
  Framework,
  Organization,
  RemediationTask,
  Requirement,
  Risk,
} from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';

const router = Router();
router.use(authenticate);

export const REPORT_TYPES = [
  'audit-summary',
  'executive-risk',
  'compliance-gap',
  'control-effectiveness',
  'remediation',
  'framework-coverage',
  'historical-audit-comparison',
] as const;

type ReportType = (typeof REPORT_TYPES)[number];

async function buildReportDataset(orgId: string, reportType: ReportType, scopeFilter?: string) {
  const org = await Organization.findById(orgId);
  const generatedAt = new Date().toISOString();

  if (reportType === 'audit-summary') {
    const audits = await Audit.find({ organizationId: orgId })
      .populate('auditManagerId', 'name')
      .sort({ startDate: -1 });
    return {
      title: 'Audit Summary Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'All Organizational Audits',
      columns: ['Audit Code', 'Title', 'Type', 'Status', 'Progress %', 'Manager', 'Target End'],
      rows: audits.map((a: any) => [
        a.auditCode,
        a.title,
        a.auditType,
        a.status,
        `${a.progressPercent}%`,
        a.auditManagerId?.name || 'Unassigned',
        new Date(a.targetEndDate).toISOString().slice(0, 10),
      ]),
      sourceRecords: audits.map((a) => a.auditCode),
    };
  }

  if (reportType === 'executive-risk') {
    const risks = await Risk.find({ organizationId: orgId })
      .populate('ownerId', 'name')
      .sort({ residualScore: -1 });
    return {
      title: 'Executive Risk Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'Enterprise Risk Register',
      columns: ['Risk Code', 'Title', 'Category', 'Inherent', 'Residual', 'Level', 'Owner', 'Status'],
      rows: risks.map((r: any) => [
        r.riskCode,
        r.title,
        r.category,
        r.inherentScore,
        r.residualScore,
        r.riskLevel,
        r.ownerId?.name || 'Unassigned',
        r.status,
      ]),
      sourceRecords: risks.map((r) => r.riskCode),
    };
  }

  if (reportType === 'compliance-gap') {
    const gaps = await Requirement.find({
      organizationId: orgId,
      assessmentStatus: { $in: ['Gap Identified', 'Partially Met', 'Not Assessed'] },
    }).populate('frameworkId', 'code name');
    return {
      title: 'Compliance Gap Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'Non-Met Framework Requirements',
      columns: ['Framework', 'Req Code', 'Domain', 'Title', 'Status', 'Gap Notes'],
      rows: gaps.map((g: any) => [
        g.frameworkId?.code || 'N/A',
        g.requirementCode,
        g.domain,
        g.title,
        g.assessmentStatus,
        g.gapNotes || 'Requires control mapping or evidence verification',
      ]),
      sourceRecords: gaps.map((g) => g.requirementCode),
    };
  }

  if (reportType === 'control-effectiveness') {
    const controls = await Control.find({ organizationId: orgId })
      .populate('ownerId', 'name')
      .sort({ controlCode: 1 });
    return {
      title: 'Control Effectiveness Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'Centralized Control Library',
      columns: ['Control ID', 'Name', 'Category', 'Status', 'Score %', 'Frequency', 'Last Tested', 'Owner'],
      rows: controls.map((c: any) => [
        c.controlCode,
        c.name,
        c.category,
        c.status,
        `${c.effectivenessScore}%`,
        c.testingFrequency,
        c.lastTestedDate ? new Date(c.lastTestedDate).toISOString().slice(0, 10) : 'Never',
        c.ownerId?.name || 'Unassigned',
      ]),
      sourceRecords: controls.map((c) => c.controlCode),
    };
  }

  if (reportType === 'remediation') {
    const tasks = await RemediationTask.find({ organizationId: orgId })
      .populate('findingId', 'findingCode severity')
      .populate('ownerId', 'name')
      .sort({ dueDate: 1 });
    return {
      title: 'Remediation Tracking Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'All Remediation Tasks',
      columns: ['Task Code', 'Finding', 'Title', 'Priority', 'Status', 'Human Approval', 'Due Date', 'Owner'],
      rows: tasks.map((t: any) => [
        t.taskCode,
        t.findingId?.findingCode || 'N/A',
        t.title,
        t.priority,
        t.status,
        t.humanApprovalStatus,
        new Date(t.dueDate).toISOString().slice(0, 10),
        t.ownerId?.name || 'Unassigned',
      ]),
      sourceRecords: tasks.map((t) => t.taskCode),
    };
  }

  if (reportType === 'framework-coverage') {
    const [frameworks, reqs] = await Promise.all([
      Framework.find({ organizationId: orgId }),
      Requirement.find({ organizationId: orgId }),
    ]);
    return {
      title: 'Framework Coverage Report',
      organization: org?.name || 'Organization',
      generatedAt,
      scope: scopeFilter || 'All Configured Frameworks',
      columns: ['Code', 'Framework', 'Version', 'Source Type', 'Total Reqs', 'Mapped', 'Met', 'Status'],
      rows: frameworks.map((fw) => {
        const fwReqs = reqs.filter((r) => String(r.frameworkId) === String(fw._id));
        const mapped = fwReqs.filter((r) => r.mappedControlIds.length > 0).length;
        const met = fwReqs.filter((r) => r.assessmentStatus === 'Met').length;
        return [
          fw.code,
          fw.name,
          fw.version,
          fw.sourceType,
          fwReqs.length,
          mapped,
          met,
          fw.complianceStatus,
        ];
      }),
      sourceRecords: frameworks.map((fw) => fw.code),
    };
  }

  // historical-audit-comparison
  const [audits, findings, evidence] = await Promise.all([
    Audit.find({ organizationId: orgId }).sort({ startDate: 1 }),
    Finding.find({ organizationId: orgId }).populate('controlId', 'controlCode'),
    Evidence.find({ organizationId: orgId }),
  ]);
  return {
    title: 'Historical Audit Comparison Report',
    organization: org?.name || 'Organization',
    generatedAt,
    scope: scopeFilter || 'Cross-Audit Historical Memory Comparison',
    columns: ['Audit Code', 'Title', 'Status', 'Total Findings', 'Recurring Findings', 'Evidence Docs', 'Period'],
    rows: audits.map((a) => {
      const aFindings = findings.filter((f) => String(f.auditId) === String(a._id));
      const aRec = aFindings.filter((f) => f.isRecurring).length;
      const aEv = evidence.filter((e) => String(e.auditId) === String(a._id)).length;
      return [
        a.auditCode,
        a.title,
        a.status,
        aFindings.length,
        aRec,
        aEv,
        `${new Date(a.startDate).toISOString().slice(0, 10)} to ${new Date(a.targetEndDate).toISOString().slice(0, 10)}`,
      ];
    }),
    sourceRecords: audits.map((a) => a.auditCode),
  };
}

router.get(
  '/preview/:type',
  requirePermission(PERMISSIONS.REPORTS_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const reportType = req.params.type as ReportType;
    if (!REPORT_TYPES.includes(reportType)) {
      throw new AppError(`Unsupported report type '${reportType}'.`, 400);
    }
    const dataset = await buildReportDataset(
      req.user!.organizationId,
      reportType,
      String(req.query.scope || '')
    );
    res.json(dataset);
  })
);

router.get(
  '/export/:type',
  requirePermission(PERMISSIONS.REPORTS_EXPORT),
  asyncHandler(async (req: AuthRequest, res) => {
    const reportType = req.params.type as ReportType;
    const format = String(req.query.format || 'pdf').toLowerCase();
    if (!REPORT_TYPES.includes(reportType)) {
      throw new AppError(`Unsupported report type '${reportType}'.`, 400);
    }

    const dataset = await buildReportDataset(
      req.user!.organizationId,
      reportType,
      String(req.query.scope || '')
    );

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'REPORT_EXPORTED',
      entityType: 'Report',
      entityCode: reportType,
      details: `Exported ${dataset.title} in ${format.toUpperCase()} format (${dataset.rows.length} rows).`,
      ipAddress: req.ip,
    });

    if (format === 'xlsx' || format === 'excel') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'AUDITIQ AI';
      workbook.created = new Date();
      const sheet = workbook.addWorksheet(dataset.title.slice(0, 31));

      sheet.addRow([`AUDITIQ AI — ${dataset.title}`]);
      sheet.addRow([`Organization: ${dataset.organization}`]);
      sheet.addRow([`Scope: ${dataset.scope}`]);
      sheet.addRow([`Generated At: ${dataset.generatedAt}`]);
      sheet.addRow([`Source Records: ${dataset.sourceRecords.join(', ')}`]);
      sheet.addRow([]);
      const headerRow = sheet.addRow(dataset.columns);
      headerRow.font = { bold: true };
      dataset.rows.forEach((row) => sheet.addRow(row));

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="auditiq-${reportType}.xlsx"`
      );
      await workbook.xlsx.write(res);
      res.end();
      return;
    }

    // PDF Export
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="auditiq-${reportType}.pdf"`);
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(18).fillColor('#243B64').text(`AUDITIQ AI — ${dataset.title}`);
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor('#667085')
      .text(`Organization: ${dataset.organization}`)
      .text(`Scope / Filter: ${dataset.scope}`)
      .text(`Generated At: ${dataset.generatedAt}`)
      .text(`Source Records: ${dataset.sourceRecords.slice(0, 20).join(', ')}`);
    doc.moveDown(1);

    dataset.rows.forEach((row, idx) => {
      doc
        .fontSize(9)
        .fillColor('#182230')
        .text(`${idx + 1}. ${dataset.columns.map((c, i) => `${c}: ${row[i]}`).join(' | ')}`);
      doc.moveDown(0.25);
    });

    doc.end();
  })
);

export default router;
