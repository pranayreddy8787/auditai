import { Router } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { env } from '../config/env';
import { AgentRun, AIRecommendation, Control, Evidence, Finding } from '../models';
import { authenticate, AuthRequest, requirePermission } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { PERMISSIONS } from '../types/enums';
import { recordActivityLog } from '../utils/auditLogger';
import { sha256Buffer, validateEvidenceFile } from '../utils/security';
import { callAIEngine, guardPromptPayload, logHindsightOperations } from '../services/aiBridge.service';
import { Audit } from '../models';

if (!fs.existsSync(env.uploadDir)) {
  fs.mkdirSync(env.uploadDir, { recursive: true });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadSizeMb * 1024 * 1024 },
});

const router = Router();
router.use(authenticate);

function extractPlainFallback(buf: Buffer, ext: string): string {
  if (['.txt', '.csv'].includes(ext)) {
    return buf.toString('utf-8').slice(0, 50000);
  }
  // Basic printable ASCII extraction fallback when Python document processor isn't running
  const raw = buf.toString('latin1').replace(/[^\x20-\x7E\n\r\t]/g, ' ');
  return raw.replace(/\s{3,}/g, ' ').trim().slice(0, 15000);
}

router.get(
  '/',
  requirePermission(PERMISSIONS.EVIDENCE_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const orgId = req.user!.organizationId;
    const status = String(req.query.validationStatus || '').trim();
    const auditId = String(req.query.auditId || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    const query: Record<string, unknown> = { organizationId: orgId };
    if (status) query.validationStatus = status;
    if (auditId) query.auditId = auditId;
    if (search) {
      query.$or = [
        { evidenceCode: { $regex: search, $options: 'i' } },
        { title: { $regex: search, $options: 'i' } },
        { originalName: { $regex: search, $options: 'i' } },
      ];
    }

    const [items, total, controls] = await Promise.all([
      Evidence.find(query)
        .select('-extractedText')
        .populate('auditId', 'auditCode title')
        .populate('controlIds', 'controlCode name')
        .populate('uploadedBy', 'name role')
        .populate('validatedBy', 'name role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Evidence.countDocuments(query),
      Control.find({ organizationId: orgId }).select('_id controlCode name'),
    ]);

    // Detect missing evidence controls & expired documents
    const now = new Date();
    const coveredControlIds = new Set<string>();
    const allOrgEvidence = await Evidence.find({ organizationId: orgId }).select(
      'controlIds validationStatus expirationDate'
    );
    let expiredCount = 0;
    allOrgEvidence.forEach((ev) => {
      const isExp =
        ev.validationStatus === 'Expired' ||
        (ev.expirationDate && new Date(ev.expirationDate) < now);
      if (isExp) expiredCount += 1;
      if (!isExp && ev.validationStatus !== 'Rejected') {
        ev.controlIds.forEach((c) => coveredControlIds.add(String(c)));
      }
    });
    const missingControls = controls.filter((c) => !coveredControlIds.has(String(c._id)));

    res.json({
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      diagnostics: {
        expiredCount,
        missingEvidenceControlsCount: missingControls.length,
        missingEvidenceControls: missingControls.slice(0, 10),
      },
    });
  })
);

router.post(
  '/upload',
  requirePermission(PERMISSIONS.EVIDENCE_UPLOAD),
  upload.single('file'),
  asyncHandler(async (req: AuthRequest, res) => {
    if (!req.file) {
      throw new AppError('No evidence file provided.', 400);
    }

    const validation = validateEvidenceFile(req.file.originalname, req.file.mimetype);
    if (!validation.valid) {
      throw new AppError(validation.error || 'Invalid file.', 400);
    }

    const bodySchema = z.object({
      title: z.string().min(2),
      description: z.string().optional(),
      auditId: z.string().optional(),
      controlIds: z.union([z.string(), z.array(z.string())]).optional(),
      requirementIds: z.union([z.string(), z.array(z.string())]).optional(),
      expirationDate: z.string().optional(),
      isHistoricalAuditReport: z.union([z.boolean(), z.string()]).optional(),
      runDocumentIntelligence: z.union([z.boolean(), z.string()]).optional(),
    });
    const body = bodySchema.parse(req.body);

    const parseIds = (val?: string | string[]) => {
      if (!val) return [];
      if (Array.isArray(val)) return val.filter(Boolean);
      return val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    };

    const controlIds = parseIds(body.controlIds);
    const requirementIds = parseIds(body.requirementIds);
    const isHistoricalAuditReport =
      body.isHistoricalAuditReport === true || body.isHistoricalAuditReport === 'true';
    const runDocAI =
      body.runDocumentIntelligence === undefined ||
      body.runDocumentIntelligence === true ||
      body.runDocumentIntelligence === 'true';

    const orgId = req.user!.organizationId;
    const orgDir = path.join(env.uploadDir, orgId);
    if (!fs.existsSync(orgDir)) fs.mkdirSync(orgDir, { recursive: true });

    const safeExt = path.extname(req.file.originalname).toLowerCase();
    const storedName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`;
    const storagePath = path.join(orgDir, storedName);
    fs.writeFileSync(storagePath, req.file.buffer);

    const checksumSha256 = sha256Buffer(req.file.buffer);
    const count = await Evidence.countDocuments({ organizationId: orgId });
    const evidenceCode = `EVD-${String(count + 1).padStart(3, '0')}`;

    // Attempt extraction via Python AI Engine Document Intelligence Agent
    let extractedText = '';
    let extractedMetadata: Record<string, unknown> = {};
    let aiEvaluation: Record<string, unknown> | undefined = undefined;
    let extractedRecords: Record<string, unknown> | undefined = undefined;

    let hindsightOperations: Array<Record<string, any>> = [];
    if (runDocAI) {
      const started = Date.now();
      const [linkedControls, linkedAudit] = await Promise.all([
        controlIds.length
          ? Control.find({ _id: { $in: controlIds }, organizationId: orgId }).select('controlCode')
          : Promise.resolve([]),
        body.auditId
          ? Audit.findOne({ _id: body.auditId, organizationId: orgId }).select('auditCode')
          : Promise.resolve(null),
      ]);

      const aiRes = await callAIEngine('/agents/document-intelligence', {
        organizationId: orgId,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype,
        fileBase64: req.file.buffer.toString('base64'),
        evidenceCode,
        auditCode: linkedAudit?.auditCode || undefined,
        requestedControlIds: controlIds,
        requestedControlCodes: linkedControls.map((c) => c.controlCode),
        isHistoricalAuditReport,
      });

      if (aiRes.ok && aiRes.data) {
        extractedText = aiRes.data.extractedText || '';
        extractedMetadata = aiRes.data.metadata || {};
        extractedRecords = aiRes.data.extractedJson;
        hindsightOperations = aiRes.data.hindsightOperations || [];
        if (hindsightOperations.length > 0) {
          await logHindsightOperations({
            organizationId: orgId,
            actorId: req.user!.userId,
            actorName: req.user!.name,
            actorRole: req.user!.role,
            operations: hindsightOperations,
          });
        }
        aiEvaluation = {
          relevant: aiRes.data.evaluation?.relevant ?? true,
          sufficient: aiRes.data.evaluation?.sufficient ?? false,
          confidence: aiRes.data.evaluation?.confidence ?? 0.78,
          summary: aiRes.data.evaluation?.summary || 'Document analyzed by Document Intelligence Agent.',
          missingElements: aiRes.data.evaluation?.missingElements || [],
          evaluatedAt: new Date(),
          mode: aiRes.data.mode || 'demo_deterministic',
          note: 'AI evaluation is advisory only. Human validation is strictly required before approval.',
        };

        await AgentRun.create({
          organizationId: orgId,
          agentName: 'DocumentIntelligenceAgent',
          triggeredBy: req.user!.userId,
          userRole: req.user!.role,
          executionMode: aiRes.data.mode === 'gemini_live' ? 'gemini_live' : 'demo_deterministic',
          inputSummary: `Processed uploaded file '${req.file.originalname}' (${evidenceCode})`,
          outputSummary: String(aiEvaluation.summary || 'Extracted document metadata and controls.'),
          citedRecordIds: [evidenceCode, ...(aiRes.data.metadata?.detectedControlRefs || [])],
          confidenceScore: Number(aiEvaluation.confidence || 0.78),
          status: 'Completed',
          durationMs: Date.now() - started,
          promptInjectionDetected: Boolean(aiRes.data.promptInjectionDetected),
          createdBy: req.user!.userId,
        });
      }
    }

    if (!extractedText) {
      extractedText = extractPlainFallback(req.file.buffer, safeExt);
      const guard = guardPromptPayload(extractedText);
      const detectedControlRefs = Array.from(
        new Set((extractedText.match(/\bCTRL-\d{3}\b/gi) || []).map((s) => s.toUpperCase()))
      );
      const detectedDates = Array.from(
        new Set(extractedText.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [])
      ).slice(0, 10);
      extractedMetadata = {
        detectedControlRefs,
        detectedDates,
        ocrUsed: false,
      };
      if (!aiEvaluation && runDocAI) {
        aiEvaluation = {
          relevant: detectedControlRefs.length > 0 || extractedText.length > 80,
          sufficient: extractedText.length > 250,
          confidence: 0.74,
          summary: `Extracted ${extractedText.length} characters locally (Python AI Engine fallback). Detected control references: ${
            detectedControlRefs.join(', ') || 'None'
          }.`,
          missingElements:
            extractedText.length < 250 ? ['Document text is brief; verify completeness manually.'] : [],
          evaluatedAt: new Date(),
          mode: 'demo_deterministic',
          note: 'Advisory AI evaluation only. Human reviewer must validate and approve evidence.',
        };
      }
      if (guard.injectionDetected) {
        extractedText = guard.safeText;
      }
    }

    // Never allow AI to mark evidence Approved
    const validationStatus = aiEvaluation
      ? 'AI Evaluated - Pending Human Approval'
      : 'Pending Review';

    const evidence = await Evidence.create({
      organizationId: orgId,
      evidenceCode,
      title: body.title,
      description: body.description || '',
      fileName: storedName,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      storagePath,
      checksumSha256,
      auditId: body.auditId || undefined,
      controlIds,
      requirementIds,
      uploadedBy: req.user!.userId,
      version: 1,
      versionHistory: [
        {
          version: 1,
          fileName: req.file.originalname,
          uploadedBy: req.user!.userId as any,
          uploadedAt: new Date(),
          notes: 'Initial upload',
        },
      ],
      extractedText,
      extractedMetadata,
      aiEvaluation,
      validationStatus,
      collectionDate: new Date(),
      expirationDate: body.expirationDate ? new Date(body.expirationDate) : undefined,
      isHistoricalAuditReport,
      createdBy: req.user!.userId,
    });

    // If historical audit report extracted findings or controls, persist extracted findings as Draft / Pending Human Approval
    const persistedExtractedFindings: string[] = [];
    if (extractedRecords && Array.isArray(extractedRecords.findings)) {
      const existingFindingCount = await Finding.countDocuments({ organizationId: orgId });
      let idx = 1;
      for (const fItem of extractedRecords.findings.slice(0, 5) as Array<Record<string, any>>) {
        const matchedControl = fItem.controlCode
          ? await Control.findOne({ organizationId: orgId, controlCode: fItem.controlCode })
          : null;
        const fCode = `FND-${String(existingFindingCount + idx).padStart(3, '0')}`;
        idx += 1;
        await Finding.create({
          organizationId: orgId,
          findingCode: fCode,
          title: fItem.title || `Extracted Finding from ${req.file.originalname}`,
          description:
            fItem.description ||
            `Extracted by Document Intelligence Agent from ${evidenceCode} (${req.file.originalname}).`,
          severity: ['Critical', 'High', 'Medium', 'Low'].includes(fItem.severity)
            ? fItem.severity
            : 'High',
          rootCause: fItem.rootCause || 'Extracted from uploaded audit report; verify root cause.',
          businessImpact:
            fItem.businessImpact || 'Potential compliance exposure pending auditor review.',
          auditId: body.auditId || undefined,
          controlId: matchedControl?._id || controlIds[0] || undefined,
          supportingEvidenceIds: [evidence._id],
          assignedOwnerId: req.user!.userId,
          correctiveAction:
            fItem.correctiveAction || 'Review extracted finding and assign corrective action.',
          targetCompletionDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          remediationStatus: isHistoricalAuditReport ? 'Resolved' : 'Open',
          approvalStatus: 'Pending Approval',
          sourceDocumentRef: `${evidenceCode} (${req.file.originalname})`,
          createdBy: req.user!.userId,
        });
        persistedExtractedFindings.push(fCode);
      }

      if (persistedExtractedFindings.length > 0) {
        const recCount = await AIRecommendation.countDocuments({ organizationId: orgId });
        await AIRecommendation.create({
          organizationId: orgId,
          recommendationCode: `REC-${String(recCount + 1).padStart(3, '0')}`,
          agentName: 'DocumentIntelligenceAgent',
          category: 'Evidence Assessment',
          title: `Extracted ${persistedExtractedFindings.length} finding(s) from ${req.file.originalname}`,
          riskLevel: 'Medium',
          reasoning: `Document Intelligence Agent parsed ${evidenceCode} and staged extracted findings (${persistedExtractedFindings.join(
            ', '
          )}) for human auditor review.`,
          supportingRecords: [
            {
              recordType: 'Evidence',
              recordCode: evidenceCode,
              recordId: String(evidence._id),
              summary: req.file.originalname,
            },
          ],
          confidenceLevel: Number(aiEvaluation?.confidence || 0.8),
          recommendedNextStep:
            'Review extracted findings and validate evidence accuracy before approving.',
          approvalStatus: 'Pending Human Review',
          createdBy: req.user!.userId,
        });
      }
    }

    await recordActivityLog({
      organizationId: orgId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'EVIDENCE_UPLOADED',
      entityType: 'Evidence',
      entityId: String(evidence._id),
      entityCode: evidence.evidenceCode,
      details: `Uploaded evidence '${evidence.originalName}' (${evidenceCode}). Validation status: ${validationStatus}.`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      evidence,
      extractedRecords,
      persistedExtractedFindings,
      hindsightOperations,
    });
  })
);

router.post(
  '/:id/validate',
  requirePermission(PERMISSIONS.EVIDENCE_VALIDATE),
  asyncHandler(async (req: AuthRequest, res) => {
    const schema = z.object({
      validationStatus: z.enum(['Approved', 'Rejected', 'Expired']),
      validationNotes: z.string().min(2),
    });
    const data = schema.parse(req.body);
    const evidence = await Evidence.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!evidence) throw new AppError('Evidence record not found.', 404);

    evidence.validationStatus = data.validationStatus;
    evidence.validationNotes = data.validationNotes;
    evidence.validatedBy = req.user!.userId as any;
    evidence.validatedAt = new Date();
    await evidence.save();

    await recordActivityLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorName: req.user!.name,
      actorRole: req.user!.role,
      action: 'EVIDENCE_VALIDATED',
      entityType: 'Evidence',
      entityId: String(evidence._id),
      entityCode: evidence.evidenceCode,
      details: `Human reviewer marked ${evidence.evidenceCode} as '${data.validationStatus}'.`,
      ipAddress: req.ip,
    });

    res.json({ evidence });
  })
);

router.get(
  '/:id/download',
  requirePermission(PERMISSIONS.EVIDENCE_VIEW),
  asyncHandler(async (req: AuthRequest, res) => {
    const evidence = await Evidence.findOne({
      _id: req.params.id,
      organizationId: req.user!.organizationId,
    });
    if (!evidence) throw new AppError('Evidence not found.', 404);
    if (!fs.existsSync(evidence.storagePath)) {
      throw new AppError('Demo evidence placeholder record has no binary file on disk.', 404);
    }
    res.download(evidence.storagePath, evidence.originalName);
  })
);

export default router;
