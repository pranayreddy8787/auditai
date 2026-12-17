import { Router } from 'express';
import { z } from 'zod';
import {
  AgentRun,
  AIRecommendation,
  Audit,
  Control,
  Conversation,
  Finding,
  Notification,
  RemediationTask,
  Risk,
} from '../models';
import { aiRateLimiter, authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import {
  buildOrgContextSnapshot,
  callAIEngine,
  getHindsightMemoryStatus,
  guardPromptPayload,
  logHindsightOperations,
  recallHindsightMemory,
} from '../services/aiBridge.service';

const router = Router();
router.use(authenticate);

// 1. Audit Memory Agent: analyze an audit / control for historical recurring issues
router.post(
  '/audit-memory/analyze',
  aiRateLimiter,
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      auditId: z.string().optional(),
      controlId: z.string().optional(),
      queryContext: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const orgId = req.user!.organizationId;
    const started = Date.now();

    const snapshot = await buildOrgContextSnapshot(orgId, req.user!.role, req.user!.userId);
    const targetAudit = data.auditId
      ? snapshot.audits.find((a) => a.id === data.auditId)
      : undefined;
    const targetControl = data.controlId
      ? snapshot.controls.find((c) => c.id === data.controlId)
      : undefined;

    const aiRes = await callAIEngine('/agents/audit-memory', {
      organizationId: orgId,
      targetAudit,
      targetControl,
      queryContext: data.queryContext || '',
      snapshot,
    });

    let resultPayload: any;
    let mode: 'gemini_live' | 'demo_deterministic' = 'demo_deterministic';

    if (aiRes.ok && aiRes.data) {
      resultPayload = aiRes.data;
      mode = aiRes.data.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic';
    } else {
      // Grounded deterministic fallback using live DB records
      const findings = await Finding.find({ organizationId: orgId })
        .populate('controlId', 'controlCode name status')
        .sort({ createdAt: -1 });
      const controls = await Control.find({ organizationId: orgId });

      const byControl = new Map<string, typeof findings>();
      for (const f of findings) {
        if (f.controlId) {
          const key = String((f.controlId as any)._id || f.controlId);
          const list = byControl.get(key) || [];
          list.push(f);
          byControl.set(key, list);
        }
      }

      const recurringMatches: Array<Record<string, unknown>> = [];
      for (const [ctrlId, list] of byControl.entries()) {
        if (list.length >= 2 || list.some((x) => x.isRecurring)) {
          const ctrl = controls.find((c) => String(c._id) === ctrlId);
          const historical = list.find((f) => f.remediationStatus === 'Resolved') || list[list.length - 1];
          const current = list[0];
          recurringMatches.push({
            controlCode: ctrl?.controlCode || 'Unknown',
            controlName: ctrl?.name || 'Unknown Control',
            controlId: ctrlId,
            historicalFindingCode: historical.findingCode,
            historicalStatus: historical.remediationStatus,
            currentFindingCode: current.findingCode,
            currentStatus: current.remediationStatus,
            similarityScore: 0.89,
            explanation: `Control ${ctrl?.controlCode} had prior finding ${historical.findingCode} (${historical.title}, status: ${historical.remediationStatus}). Subsequent testing/evidence in ${current.findingCode} (${current.title}) indicates the issue recurred.`,
            recommendedAction:
              'Perform targeted sample re-testing and validate root cause fix effectiveness.',
            citedRecords: list.map((f) => f.findingCode),
          });
        }
      }

      resultPayload = {
        mode: 'demo_deterministic',
        summary:
          recurringMatches.length > 0
            ? `Audit Memory identified ${recurringMatches.length} recurring control failure pattern(s) from historical records.`
            : 'No recurring control failures detected in current audit scope.',
        recurringMatches,
        citedRecordIds: recurringMatches.flatMap((m: any) => m.citedRecords),
      };
    }

    const agentRun = await AgentRun.create({
      organizationId: orgId,
      agentName: 'AuditMemoryAgent',
      triggeredBy: req.user!.userId,
      userRole: req.user!.role,
      executionMode: mode,
      inputSummary: `Audit Memory scan (${data.auditId || data.controlId || 'Organization-wide'})`,
      outputSummary: resultPayload.summary,
      citedRecordIds: resultPayload.citedRecordIds || [],
      confidenceScore: 0.89,
      status: 'Completed',
      durationMs: Date.now() - started,
      promptInjectionDetected: false,
      createdBy: req.user!.userId,
    });

    // Persist Risk Detection / Recurring Failure recommendation for human review
    const createdRecommendations: any[] = [];
    const recCountBase = await AIRecommendation.countDocuments({ organizationId: orgId });
    for (let i = 0; i < (resultPayload.recurringMatches || []).slice(0, 3).length; i++) {
      const m = resultPayload.recurringMatches[i];
      const existing = await AIRecommendation.findOne({
        organizationId: orgId,
        category: 'Recurring Failure Alert',
        title: { $regex: m.controlCode, $options: 'i' },
        approvalStatus: 'Pending Human Review',
      });
      if (!existing) {
        const rec: any = await AIRecommendation.create({
          organizationId: orgId,
          recommendationCode: `REC-${String(recCountBase + createdRecommendations.length + 1).padStart(3, '0')}`,
          agentRunId: agentRun._id,
          agentName: 'AuditMemoryAgent',
          category: 'Recurring Failure Alert',
          title: `Recurring Control Failure Detected: ${m.controlCode} — ${m.controlName}`,
          riskLevel: 'Critical',
          reasoning: m.explanation,
          supportingRecords: (m.citedRecords || []).map((code: string) => ({
            recordType: 'Finding',
            recordCode: code,
            summary: `Historical/current finding reference ${code}`,
          })),
          confidenceLevel: m.similarityScore || 0.89,
          recommendedNextStep: m.recommendedAction,
          relatedAuditId: data.auditId || undefined,
          relatedControlId: m.controlId || undefined,
          approvalStatus: 'Pending Human Review',
          createdBy: req.user!.userId,
        });
        createdRecommendations.push(rec);

        await Notification.create({
          organizationId: orgId,
          type: 'Recurring Failure',
          severity: 'Critical',
          title: `AI Audit Memory: Recurring Failure on ${m.controlCode}`,
          message: m.explanation,
          linkPath: '/governance',
          relatedRecordCode: rec.recommendationCode,
          isRead: false,
        });
      }
    }

    const hindsightOperations: Array<Record<string, any>> = aiRes.data?.hindsightOperations || [];
    if (hindsightOperations.length > 0) {
      await logHindsightOperations({
        organizationId: orgId,
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        operations: hindsightOperations,
      });
    }

    res.json({
      agentRun,
      analysis: resultPayload,
      createdRecommendations,
      hindsightOperations,
    });
  })
);

// 2. Risk Detection Agent
router.post(
  '/risk-detection/analyze',
  aiRateLimiter,
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const started = Date.now();
    const snapshot = await buildOrgContextSnapshot(orgId, req.user!.role, req.user!.userId);

    const aiRes = await callAIEngine('/agents/risk-detection', {
      organizationId: orgId,
      snapshot,
    });

    let recommendations: any[] = [];
    let mode: 'gemini_live' | 'demo_deterministic' = 'demo_deterministic';

    if (aiRes.ok && aiRes.data) {
      recommendations = aiRes.data.recommendations || [];
      mode = aiRes.data.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic';
    } else {
      const now = new Date();
      const ineffectiveControls = snapshot.controls.filter(
        (c: any) => c.status === 'Ineffective' || c.status === 'Not Tested'
      );
      const overdueTasks = snapshot.remediationTasks.filter(
        (t: any) => t.status !== 'Resolved' && new Date(t.dueDate) < now
      );
      const recurringFindings = snapshot.findings.filter((f: any) => f.isRecurring);

      if (recurringFindings.length > 0) {
        recommendations.push({
          title: `Recurring Control Weakness Across ${recurringFindings.length} Finding(s)`,
          riskLevel: 'Critical',
          reasoning: `Audit Memory and Risk Detection found recurring failures (${recurringFindings
            .map((f: any) => f.code)
            .join(', ')}), indicating remediation fixes were not sustained.`,
          supportingRecords: recurringFindings.map((f: any) => ({
            recordType: 'Finding',
            recordCode: f.code,
            summary: f.title,
          })),
          confidenceLevel: 0.91,
          recommendedNextStep:
            'Escalate to Chief Audit Executive and schedule independent control re-testing.',
        });
      }
      if (ineffectiveControls.length > 0) {
        recommendations.push({
          title: `${ineffectiveControls.length} Controls Ineffective or Untested`,
          riskLevel: 'High',
          reasoning: `Controls ${ineffectiveControls
            .slice(0, 5)
            .map((c: any) => c.code)
            .join(', ')} currently lack effective operating status.`,
          supportingRecords: ineffectiveControls.slice(0, 5).map((c: any) => ({
            recordType: 'Control',
            recordCode: c.code,
            summary: `${c.name} (${c.status})`,
          })),
          confidenceLevel: 0.88,
          recommendedNextStep: 'Assign auditors to execute control testing and collect fresh evidence.',
        });
      }
      if (overdueTasks.length > 0) {
        recommendations.push({
          title: `${overdueTasks.length} Overdue Remediation Commitments`,
          riskLevel: 'High',
          reasoning: `Overdue tasks (${overdueTasks
            .map((t: any) => t.code)
            .join(', ')}) increase residual compliance exposure.`,
          supportingRecords: overdueTasks.map((t: any) => ({
            recordType: 'RemediationTask',
            recordCode: t.code,
            summary: t.title,
          })),
          confidenceLevel: 0.94,
          recommendedNextStep: 'Review blockers with Control Owners and update target timelines.',
        });
      }
    }

    const agentRun = await AgentRun.create({
      organizationId: orgId,
      agentName: 'RiskDetectionAgent',
      triggeredBy: req.user!.userId,
      userRole: req.user!.role,
      executionMode: mode,
      inputSummary: 'Enterprise risk & control gap scan',
      outputSummary: `Generated ${recommendations.length} risk recommendation(s) with cited records.`,
      citedRecordIds: recommendations.flatMap((r) =>
        (r.supportingRecords || []).map((sr: any) => sr.recordCode)
      ),
      confidenceScore: 0.9,
      status: 'Completed',
      durationMs: Date.now() - started,
      createdBy: req.user!.userId,
    });

    const recCount = await AIRecommendation.countDocuments({ organizationId: orgId });
    const saved = [];
    for (let i = 0; i < recommendations.length; i++) {
      const r = recommendations[i];
      const doc = await AIRecommendation.create({
        organizationId: orgId,
        recommendationCode: `REC-${String(recCount + i + 1).padStart(3, '0')}`,
        agentRunId: agentRun._id,
        agentName: 'RiskDetectionAgent',
        category: 'Risk Detection',
        title: r.title,
        riskLevel: r.riskLevel || 'High',
        reasoning: r.reasoning,
        supportingRecords: r.supportingRecords || [],
        confidenceLevel: r.confidenceLevel || 0.85,
        recommendedNextStep: r.recommendedNextStep,
        approvalStatus: 'Pending Human Review',
        createdBy: req.user!.userId,
      });
      saved.push(doc);
    }

    res.json({ agentRun, recommendations: saved, mode });
  })
);

// 3. Remediation Agent: drafts corrective action plan & tasks (NEVER auto-closes findings)
router.post(
  '/remediation/draft',
  aiRateLimiter,
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (req: AuthRequest, res) => {
    const { findingId } = z.object({ findingId: z.string() }).parse(req.body);
    const orgId = req.user!.organizationId;
    const finding = await Finding.findOne({ _id: findingId, organizationId: orgId })
      .populate('controlId', 'controlCode name')
      .populate('assignedOwnerId', 'name role');
    if (!finding) throw new AppError('Finding not found.', 404);

    const started = Date.now();
    const snapshot = await buildOrgContextSnapshot(orgId, req.user!.role, req.user!.userId);
    const aiRes = await callAIEngine('/agents/remediation', {
      organizationId: orgId,
      finding: {
        code: finding.findingCode,
        title: finding.title,
        severity: finding.severity,
        rootCause: finding.rootCause,
        businessImpact: finding.businessImpact,
        controlCode: (finding.controlId as any)?.controlCode,
      },
      snapshot,
    });

    const plan = aiRes.ok && aiRes.data
      ? aiRes.data
      : {
          mode: 'demo_deterministic',
          correctiveActionSummary: `Implement automated monitoring and peer-reviewed verification for ${
            (finding.controlId as any)?.controlCode || finding.findingCode
          } to address root cause: ${finding.rootCause}`,
          suggestedTasks: [
            {
              title: `Remediate root cause for ${finding.findingCode}`,
              description: `Execute corrective action and document configuration changes addressing: ${finding.title}`,
              priority: finding.severity,
              dueInDays: finding.severity === 'Critical' ? 14 : 30,
              validationChecklist: [
                'Configuration/process change deployed to production',
                'Updated evidence screenshot or export uploaded to Evidence Repository',
                'Independent Auditor sample re-test completed with 0 exceptions',
              ],
            },
          ],
        };

    const agentRun = await AgentRun.create({
      organizationId: orgId,
      agentName: 'RemediationAgent',
      triggeredBy: req.user!.userId,
      userRole: req.user!.role,
      executionMode: plan.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic',
      inputSummary: `Draft corrective action plan for ${finding.findingCode}`,
      outputSummary: plan.correctiveActionSummary,
      citedRecordIds: [finding.findingCode],
      confidenceScore: 0.87,
      status: 'Completed',
      durationMs: Date.now() - started,
      createdBy: req.user!.userId,
    });

    const taskCount = await RemediationTask.countDocuments({ organizationId: orgId });
    const createdTasks = [];
    for (let i = 0; i < (plan.suggestedTasks || []).length; i++) {
      const t = plan.suggestedTasks[i];
      const task = await RemediationTask.create({
        organizationId: orgId,
        taskCode: `REM-${String(taskCount + i + 1).padStart(3, '0')}`,
        findingId: finding._id,
        title: t.title,
        description: t.description,
        ownerId: finding.assignedOwnerId || req.user!.userId,
        dueDate: new Date(Date.now() + (t.dueInDays || 21) * 24 * 60 * 60 * 1000),
        status: 'Open',
        priority: t.priority || finding.severity,
        validationChecklist: (t.validationChecklist || []).map((item: string) => ({
          item,
          completed: false,
        })),
        aiGenerated: true,
        humanApprovalStatus: 'Pending Approval',
        createdBy: req.user!.userId,
      });
      createdTasks.push(task);
    }

    const recCount = await AIRecommendation.countDocuments({ organizationId: orgId });
    const recommendation = await AIRecommendation.create({
      organizationId: orgId,
      recommendationCode: `REC-${String(recCount + 1).padStart(3, '0')}`,
      agentRunId: agentRun._id,
      agentName: 'RemediationAgent',
      category: 'Remediation Plan',
      title: `AI-Drafted Remediation Plan for ${finding.findingCode}`,
      riskLevel: finding.severity,
      reasoning: plan.correctiveActionSummary,
      supportingRecords: [
        {
          recordType: 'Finding',
          recordCode: finding.findingCode,
          recordId: String(finding._id),
          summary: finding.title,
        },
      ],
      confidenceLevel: 0.87,
      recommendedNextStep:
        'Audit Manager or Compliance Manager must review and approve proposed remediation tasks.',
      relatedFindingId: finding._id,
      approvalStatus: 'Pending Human Review',
      createdBy: req.user!.userId,
    });

    const hindsightOps = aiRes.data?.hindsightOperations || [];
    if (hindsightOps.length > 0) {
      await logHindsightOperations({
        organizationId: orgId,
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        operations: hindsightOps,
      });
    }

    res.json({ agentRun, draftTasks: createdTasks, recommendation, plan, hindsightOperations: hindsightOps });
  })
);

// 4. Compliance Intelligence Agent: analyze regulatory update
router.post(
  '/compliance-intelligence/analyze',
  aiRateLimiter,
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      regulatoryUpdateId: z.string().optional(),
      text: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const orgId = req.user!.organizationId;
    const started = Date.now();
    const snapshot = await buildOrgContextSnapshot(orgId, req.user!.role, req.user!.userId);

    const aiRes = await callAIEngine('/agents/compliance-intelligence', {
      organizationId: orgId,
      regulatoryUpdateId: data.regulatoryUpdateId,
      text: data.text || '',
      snapshot,
    });

    const targetUpdate = data.regulatoryUpdateId
      ? snapshot.regulatoryUpdates.find((u: any) => u.id === data.regulatoryUpdateId)
      : snapshot.regulatoryUpdates[0];

    const result = aiRes.ok && aiRes.data
      ? aiRes.data
      : {
          mode: 'demo_deterministic',
          summary: targetUpdate
            ? `Mapped regulatory update ${(targetUpdate as any).code} (${(targetUpdate as any).frameworkCode}) against ${snapshot.controls.length} controls and ${snapshot.policies.length} policies.`
            : 'Analyzed regulatory obligations against organization control baseline.',
          affectedControls: snapshot.controls.slice(0, 3).map((c: any) => c.code),
          policyMismatches: snapshot.policies
            .filter((p: any) => p.status === 'Needs Revision')
            .map((p: any) => `${p.code}: ${p.title}`),
          recommendations: [
            'Update mapped control testing procedures to incorporate revised requirement timeline.',
            'Review policies flagged as Needs Revision and route for Compliance Manager sign-off.',
          ],
        };

    const agentRun = await AgentRun.create({
      organizationId: orgId,
      agentName: 'ComplianceIntelligenceAgent',
      triggeredBy: req.user!.userId,
      userRole: req.user!.role,
      executionMode: result.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic',
      inputSummary: `Regulatory impact analysis (${(targetUpdate as any)?.code || 'General'})`,
      outputSummary: result.summary,
      citedRecordIds: [...(result.affectedControls || [])],
      confidenceScore: 0.85,
      status: 'Completed',
      durationMs: Date.now() - started,
      createdBy: req.user!.userId,
    });

    const hindsightOps = aiRes.data?.hindsightOperations || [];
    if (hindsightOps.length > 0) {
      await logHindsightOperations({
        organizationId: orgId,
        actorId: req.user!.userId,
        actorName: req.user!.name,
        actorRole: req.user!.role,
        operations: hindsightOps,
      });
    }

    res.json({ agentRun, analysis: result, hindsightOperations: hindsightOps });
  })
);

// 5. AuditIQ Copilot Chat & Conversation History
router.get(
  '/copilot/conversations',
  asyncHandler(async (req: AuthRequest, res) => {
    const conversations = await Conversation.find({
      organizationId: req.user!.organizationId,
      userId: req.user!.userId,
    }).sort({ updatedAt: -1 });
    res.json({ items: conversations });
  })
);

router.post(
  '/copilot/chat',
  aiRateLimiter,
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      conversationId: z.string().optional(),
      message: z.string().min(2).max(4000),
    });
    const { conversationId, message } = schema.parse(req.body);
    const orgId = req.user!.organizationId;
    const started = Date.now();

    const guard = guardPromptPayload(message);
    if (guard.injectionDetected) {
      await AgentRun.create({
        organizationId: orgId,
        agentName: 'AuditIQCopilot',
        triggeredBy: req.user!.userId,
        userRole: req.user!.role,
        executionMode: 'demo_deterministic',
        inputSummary: 'Blocked prompt injection attempt in Copilot',
        outputSummary: 'Request blocked by AI governance prompt-injection guard.',
        status: 'Blocked_Safety',
        promptInjectionDetected: true,
        durationMs: Date.now() - started,
        createdBy: req.user!.userId,
      });
      throw new AppError(
        'Security policy triggered: prompt-injection or permission-bypass attempt blocked.',
        400
      );
    }

    const snapshot = await buildOrgContextSnapshot(orgId, req.user!.role, req.user!.userId);

    const aiRes = await callAIEngine('/copilot/chat', {
      organizationId: orgId,
      userRole: req.user!.role,
      message: guard.safeText,
      snapshot,
    });

    let replyText = '';
    let citations: Array<{ recordType: string; recordCode: string; title: string }> = [];
    let mode: 'gemini_live' | 'demo_deterministic' = 'demo_deterministic';
    let uncertaintyNote = '';

    if (aiRes.ok && aiRes.data) {
      replyText = aiRes.data.answer;
      citations = aiRes.data.citations || [];
      mode = aiRes.data.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic';
      uncertaintyNote = aiRes.data.uncertaintyNote || '';
    } else {
      // Grounded local Copilot fallback strictly using DB snapshot
      const q = guard.safeText.toLowerCase();
      if (q.includes('risk') || q.includes('top five')) {
        const topRisks = [...snapshot.risks]
          .sort((a: any, b: any) => b.residualScore - a.residualScore)
          .slice(0, 5);
        replyText = topRisks.length
          ? `Top ${topRisks.length} enterprise risks for ${snapshot.organizationName} (sorted by residual score):\n` +
            topRisks
              .map(
                (r: any, idx) =>
                  `${idx + 1}. [${r.code}] ${r.title} — ${r.riskLevel} (Residual: ${r.residualScore}/25, Category: ${r.category})`
              )
              .join('\n')
          : 'No risk records found in the organization database.';
        citations = topRisks.map((r: any) => ({
          recordType: 'Risk',
          recordCode: r.code,
          title: r.title,
        }));
      } else if (q.includes('recurring') || q.includes('more than once') || q.includes('repeat')) {
        const rec = snapshot.findings.filter((f: any) => f.isRecurring);
        replyText = rec.length
          ? `Found ${rec.length} recurring finding(s) flagged by Persistent Audit Memory:\n` +
            rec
              .map(
                (f: any) =>
                  `- [${f.code}] ${f.title} (${f.severity}, Control: ${f.controlCode || 'N/A'}, Status: ${f.remediationStatus})`
              )
              .join('\n')
          : 'No findings are currently flagged as recurring in database records.';
        citations = rec.map((f: any) => ({
          recordType: 'Finding',
          recordCode: f.code,
          title: f.title,
        }));
      } else if (q.includes('overdue') || q.includes('remediation')) {
        const now = new Date();
        const overdue = snapshot.remediationTasks.filter(
          (t: any) => t.status !== 'Resolved' && (t.status === 'Overdue' || new Date(t.dueDate) < now)
        );
        replyText = overdue.length
          ? `There are ${overdue.length} overdue remediation task(s):\n` +
            overdue
              .map((t: any) => `- [${t.code}] ${t.title} (Owner: ${t.ownerName}, Due: ${String(t.dueDate).slice(0, 10)})`)
              .join('\n')
          : 'No overdue remediation tasks found in the database.';
        citations = overdue.map((t: any) => ({
          recordType: 'RemediationTask',
          recordCode: t.code,
          title: t.title,
        }));
      } else if (q.includes('missing') && q.includes('evidence')) {
        const covered = new Set<string>();
        snapshot.evidence.forEach((e: any) =>
          (e.controlIds || []).forEach((cid: string) => covered.add(cid))
        );
        const missing = snapshot.controls.filter((c: any) => !covered.has(c.id));
        replyText = missing.length
          ? `${missing.length} control(s) currently have no linked evidence document:\n` +
            missing.slice(0, 8).map((c: any) => `- [${c.code}] ${c.name} (${c.status})`).join('\n')
          : 'All controls in scope have linked evidence documents.';
        citations = missing.slice(0, 8).map((c: any) => ({
          recordType: 'Control',
          recordCode: c.code,
          title: c.name,
        }));
      } else if (q.includes('high') || q.includes('unresolved') || q.includes('finding')) {
        const open = snapshot.findings.filter(
          (f: any) =>
            f.remediationStatus !== 'Resolved' &&
            (q.includes('high') ? ['Critical', 'High'].includes(f.severity) : true)
        );
        replyText = open.length
          ? `Unresolved findings matching your query (${open.length}):\n` +
            open
              .slice(0, 8)
              .map((f: any) => `- [${f.code}] ${f.title} (${f.severity}, ${f.remediationStatus})`)
              .join('\n')
          : 'No matching unresolved findings found.';
        citations = open.slice(0, 8).map((f: any) => ({
          recordType: 'Finding',
          recordCode: f.code,
          title: f.title,
        }));
      } else {
        replyText =
          `[AuditIQ Copilot — Grounded DB Summary for ${snapshot.organizationName}]\n` +
          `• Audits: ${snapshot.audits.length} total (${snapshot.audits.filter((a: any) => a.status === 'In Progress').length} In Progress)\n` +
          `• Controls: ${snapshot.controls.length} total (${snapshot.controls.filter((c: any) => c.status === 'Effective').length} Effective)\n` +
          `• Open Findings: ${snapshot.findings.filter((f: any) => f.remediationStatus !== 'Resolved').length} (${snapshot.findings.filter((f: any) => f.isRecurring).length} recurring)\n` +
          `• Risks: ${snapshot.risks.length} (${snapshot.risks.filter((r: any) => r.riskLevel === 'Critical').length} Critical)\n` +
          `Ask specifically about top risks, recurring findings, overdue remediation, missing evidence, ISO 27001 audit history, or regulatory updates.`;
        citations = snapshot.audits.slice(0, 3).map((a: any) => ({
          recordType: 'Audit',
          recordCode: a.code,
          title: a.title,
        }));
      }
      uncertaintyNote =
        'Running in local deterministic mode (Gemini API key not configured or Python AI service offline). Answers are strictly grounded in MongoDB records.';
    }

    let conv = conversationId
      ? await Conversation.findOne({
          _id: conversationId,
          organizationId: orgId,
          userId: req.user!.userId,
        })
      : null;

    if (!conv) {
      conv = await Conversation.create({
        organizationId: orgId,
        userId: req.user!.userId,
        userRole: req.user!.role,
        title: message.slice(0, 60),
        messages: [],
        createdBy: req.user!.userId,
      });
    }

    conv.messages.push(
      { role: 'user', content: message, timestamp: new Date() },
      {
        role: 'assistant',
        content: replyText,
        citations,
        mode,
        uncertaintyNote,
        timestamp: new Date(),
      }
    );
    await conv.save();

    await AgentRun.create({
      organizationId: orgId,
      agentName: 'AuditIQCopilot',
      triggeredBy: req.user!.userId,
      userRole: req.user!.role,
      executionMode: mode,
      inputSummary: message.slice(0, 140),
      outputSummary: replyText.slice(0, 200),
      citedRecordIds: citations.map((c) => c.recordCode),
      confidenceScore: 0.88,
      status: 'Completed',
      durationMs: Date.now() - started,
      createdBy: req.user!.userId,
    });

    res.json({
      conversation: conv,
      reply: {
        content: replyText,
        citations,
        mode,
        uncertaintyNote,
      },
    });
  })
);

// 6. Human Approval of AI Recommendations (Least-Privilege Governance Gate)
router.post(
  '/recommendations/:id/review',
  requirePermission(PERMISSIONS.AI_APPROVE_RECOMMENDATIONS),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      decision: z.enum(['Approved', 'Rejected']),
      reviewNotes: z.string().min(2),
    });
    const data = schema.parse(req.body);
    const rec = await AIRecommendation.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!rec) throw new AppError('AI recommendation not found.', 404);

    rec.approvalStatus = data.decision;
    rec.reviewedBy = req.user!.userId as any;
    rec.reviewedAt = new Date();
    rec.reviewNotes = data.reviewNotes;
    await rec.save();

    // If approved and linked to a finding, also approve any pending AI remediation tasks on that finding
    if (data.decision === 'Approved' && rec.relatedFindingId) {
      await RemediationTask.updateMany(
        {
          organizationId: req.user!.organizationId,
          findingId: rec.relatedFindingId,
          humanApprovalStatus: 'Pending Approval',
        },
        {
          $set: {
            humanApprovalStatus: 'Approved',
            approvedBy: req.user!.userId,
            approvedAt: new Date(),
          },
        }
      );
    }

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'AI_RECOMMENDATION_REVIEWED',
      entityType: 'AIRecommendation',
      entityId: String(rec._id),
      entityCode: rec.recommendationCode,
      details: `${req.user!.name} (${req.user!.role}) ${data.decision.toLowerCase()} AI recommendation ${rec.recommendationCode}.`,
      ipAddress: req.ip,
    });

    res.json({ recommendation: rec });
  })
);

// 7. Hindsight Memory Status & Direct Recall Endpoints
router.get(
  '/memory/status',
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (_req, res) => {
    const status = await getHindsightMemoryStatus();
    res.json(status);
  })
);

router.post(
  '/memory/recall',
  aiRateLimiter,
  requirePermission(PERMISSIONS.AI_RUN),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      query: z.string().min(2).max(1000),
      controlCodes: z.array(z.string()).optional(),
      auditCode: z.string().optional(),
    });
    const data = schema.parse(req.body);
    const recalled = await recallHindsightMemory({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      query: data.query,
      controlCodes: data.controlCodes,
      auditCode: data.auditCode,
    });
    res.json(recalled);
  })
);

export default router;
