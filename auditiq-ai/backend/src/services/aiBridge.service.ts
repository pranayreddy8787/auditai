import axios from 'axios';
import { env } from '../config/env';
import {
  Audit,
  Control,
  ControlTest,
  Evidence,
  Finding,
  Framework,
  Organization,
  Policy,
  RegulatoryUpdate,
  RemediationTask,
  Risk,
} from '../models';
import { detectPromptInjection, redactSensitivePII, sanitizeTextForAI } from '../utils/security';
import { recordActivityLog } from '../utils/auditLogger';

export interface OrgContextSnapshot {
  organizationName: string;
  userRole: string;
  audits: Array<Record<string, unknown>>;
  controls: Array<Record<string, unknown>>;
  controlTests: Array<Record<string, unknown>>;
  findings: Array<Record<string, unknown>>;
  evidence: Array<Record<string, unknown>>;
  risks: Array<Record<string, unknown>>;
  remediationTasks: Array<Record<string, unknown>>;
  regulatoryUpdates: Array<Record<string, unknown>>;
  policies: Array<Record<string, unknown>>;
  frameworks: Array<Record<string, unknown>>;
}

export async function buildOrgContextSnapshot(
  organizationId: string,
  userRole: string,
  userId: string
): Promise<OrgContextSnapshot> {
  const [
    org,
    audits,
    controls,
    controlTests,
    findings,
    evidence,
    risks,
    remediationTasks,
    regulatoryUpdates,
    policies,
    frameworks,
  ] = await Promise.all([
    Organization.findById(organizationId).lean(),
    Audit.find({ organizationId }).lean(),
    Control.find({ organizationId }).populate('ownerId', 'name email role').lean(),
    ControlTest.find({ organizationId }).sort({ testedAt: -1 }).lean(),
    Finding.find({ organizationId })
      .populate('assignedOwnerId', 'name email role')
      .populate('controlId', 'controlCode name')
      .lean(),
    Evidence.find({ organizationId }).select('-extractedText').lean(),
    Risk.find({ organizationId }).populate('ownerId', 'name role').lean(),
    RemediationTask.find({ organizationId }).populate('ownerId', 'name role').lean(),
    RegulatoryUpdate.find({ organizationId }).lean(),
    Policy.find({ organizationId }).lean(),
    Framework.find({ organizationId }).lean(),
  ]);

  // Role-based data access scoping for AI Copilot & Agents
  const isControlOwner = userRole === 'Control Owner';
  const scopedControls = isControlOwner
    ? controls.filter((c: any) => String(c.ownerId?._id || c.ownerId) === userId)
    : controls;
  const scopedFindings = isControlOwner
    ? findings.filter((f: any) => String(f.assignedOwnerId?._id || f.assignedOwnerId) === userId)
    : findings;
  const scopedTasks = isControlOwner
    ? remediationTasks.filter((t: any) => String(t.ownerId?._id || t.ownerId) === userId)
    : remediationTasks;

  return {
    organizationName: org?.name || 'Organization',
    userRole,
    audits: audits.map((a: any) => ({
      id: String(a._id),
      code: a.auditCode,
      title: a.title,
      status: a.status,
      auditType: a.auditType,
      progressPercent: a.progressPercent,
      startDate: a.startDate,
      targetEndDate: a.targetEndDate,
      scope: a.scope,
    })),
    controls: scopedControls.map((c: any) => ({
      id: String(c._id),
      code: c.controlCode,
      name: c.name,
      category: c.category,
      status: c.status,
      effectivenessScore: c.effectivenessScore,
      lastTestedDate: c.lastTestedDate,
      nextTestingDate: c.nextTestingDate,
      ownerName: c.ownerId?.name || 'Unassigned',
    })),
    controlTests: controlTests.map((t: any) => ({
      id: String(t._id),
      controlId: String(t.controlId),
      auditId: t.auditId ? String(t.auditId) : null,
      testedAt: t.testedAt,
      testingPeriod: t.testingPeriod,
      result: t.result,
      exceptionsFound: t.exceptionsFound,
      notes: t.notes,
    })),
    findings: scopedFindings.map((f: any) => ({
      id: String(f._id),
      code: f.findingCode,
      title: f.title,
      severity: f.severity,
      remediationStatus: f.remediationStatus,
      isRecurring: f.isRecurring,
      controlCode: f.controlId?.controlCode || null,
      controlName: f.controlId?.name || null,
      ownerName: f.assignedOwnerId?.name || 'Unassigned',
      rootCause: f.rootCause,
      correctiveAction: f.correctiveAction,
      targetCompletionDate: f.targetCompletionDate,
      createdAt: f.createdAt,
    })),
    evidence: evidence.map((e: any) => ({
      id: String(e._id),
      code: e.evidenceCode,
      title: e.title,
      originalName: e.originalName,
      validationStatus: e.validationStatus,
      expirationDate: e.expirationDate,
      controlIds: (e.controlIds || []).map(String),
      isHistoricalAuditReport: e.isHistoricalAuditReport,
    })),
    risks: risks.map((r: any) => ({
      id: String(r._id),
      code: r.riskCode,
      title: r.title,
      category: r.category,
      inherentScore: r.inherentScore,
      residualScore: r.residualScore,
      riskLevel: r.riskLevel,
      status: r.status,
    })),
    remediationTasks: scopedTasks.map((t: any) => ({
      id: String(t._id),
      code: t.taskCode,
      title: t.title,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      ownerName: t.ownerId?.name || 'Unassigned',
    })),
    regulatoryUpdates: regulatoryUpdates.map((u: any) => ({
      id: String(u._id),
      code: u.updateCode,
      title: u.title,
      frameworkCode: u.frameworkCode,
      sourceUrl: u.sourceUrl,
      affectedRequirement: u.affectedRequirement,
      impactSeverity: u.impactSeverity,
      reviewStatus: u.reviewStatus,
    })),
    policies: policies.map((p: any) => ({
      id: String(p._id),
      code: p.policyCode,
      title: p.title,
      status: p.status,
    })),
    frameworks: frameworks.map((fw: any) => ({
      id: String(fw._id),
      code: fw.code,
      name: fw.name,
      complianceStatus: fw.complianceStatus,
    })),
  };
}

export async function callAIEngine<T = any>(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data?: T; fallbackUsed: boolean; error?: string }> {
  try {
    const resp = await axios.post(`${env.aiEngineUrl}${endpoint}`, payload, {
      headers: {
        'X-AuditIQ-Secret': env.aiEngineSharedSecret,
        'Content-Type': 'application/json',
      },
      timeout: 15000,
    });
    return { ok: true, data: resp.data as T, fallbackUsed: false };
  } catch (err: any) {
    return {
      ok: false,
      fallbackUsed: true,
      error: err?.message || 'Python AI Engine unreachable',
    };
  }
}

export function guardPromptPayload(text: string): {
  safeText: string;
  injectionDetected: boolean;
  reason?: string;
} {
  const check = detectPromptInjection(text);
  const redacted = redactSensitivePII(sanitizeTextForAI(text));
  return {
    safeText: redacted,
    injectionDetected: check.flagged,
    reason: check.matchedPattern,
  };
}

export async function getHindsightMemoryStatus(): Promise<Record<string, unknown>> {
  try {
    const resp = await axios.get(`${env.aiEngineUrl}/memory/status`, {
      headers: { 'X-AuditIQ-Secret': env.aiEngineSharedSecret },
      timeout: 5000,
    });
    return resp.data;
  } catch (err: any) {
    return {
      status: 'ai_engine_unreachable',
      configured: false,
      error: err?.message || 'Python AI Engine unreachable',
    };
  }
}

export async function logHindsightOperations(params: {
  organizationId: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  operations: Array<Record<string, any>>;
}) {
  for (const op of params.operations || []) {
    const opName = String(op.operation || 'memory').toUpperCase();
    const status = String(op.hindsightStatus || 'unknown');
    console.info(
      `[HINDSIGHT ${opName}] org=${params.organizationId} bank=${op.bankId || 'n/a'} status=${status} doc=${op.documentId || 'n/a'} count=${op.count ?? op.itemsCount ?? 0}`
    );
    await recordActivityLog({
      organizationId: params.organizationId,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: `HINDSIGHT_${opName}`,
      entityType: 'HindsightMemory',
      entityId: op.bankId ? String(op.bankId) : undefined,
      entityCode: op.documentId ? String(op.documentId) : undefined,
      details: `Hindsight ${opName.toLowerCase()} (status: ${status}, bank: ${op.bankId || 'n/a'}${
        op.count !== undefined ? `, recalled: ${op.count}` : ''
      }${op.itemsCount !== undefined ? `, items: ${op.itemsCount}` : ''}${
        op.error ? `, note: ${op.error}` : ''
      }).`,
      metadata: op,
    });
  }
}

export async function retainHindsightMemory(params: {
  organizationId: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  category: string;
  content: string;
  recordCode?: string;
  controlCode?: string;
  auditCode?: string;
  timestamp?: string;
  metadata?: Record<string, string>;
}): Promise<Record<string, any>> {
  const aiRes = await callAIEngine('/memory/retain', {
    organizationId: params.organizationId,
    category: params.category,
    content: params.content,
    recordCode: params.recordCode,
    controlCode: params.controlCode,
    auditCode: params.auditCode,
    timestamp: params.timestamp,
    metadata: params.metadata || {},
  });

  const op = aiRes.ok && aiRes.data
    ? aiRes.data
    : {
        operation: 'retain',
        retained: false,
        hindsightStatus: 'ai_engine_unreachable',
        documentId: params.recordCode,
        error: aiRes.error || 'AI Engine unreachable',
      };

  await logHindsightOperations({
    organizationId: params.organizationId,
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    operations: [op],
  });
  return op;
}

export async function recallHindsightMemory(params: {
  organizationId: string;
  actorId?: string;
  actorName: string;
  actorRole: string;
  query: string;
  controlCodes?: string[];
  auditCode?: string;
}): Promise<Record<string, any>> {
  const aiRes = await callAIEngine('/memory/recall', {
    organizationId: params.organizationId,
    query: params.query,
    controlCodes: params.controlCodes || [],
    auditCode: params.auditCode,
  });

  const op = aiRes.ok && aiRes.data
    ? aiRes.data
    : {
        operation: 'recall',
        recalled: false,
        hindsightStatus: 'ai_engine_unreachable',
        results: [],
        error: aiRes.error || 'AI Engine unreachable',
      };

  await logHindsightOperations({
    organizationId: params.organizationId,
    actorId: params.actorId,
    actorName: params.actorName,
    actorRole: params.actorRole,
    operations: [{ ...op, results: undefined }],
  });
  return op;
}
