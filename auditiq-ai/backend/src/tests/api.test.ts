import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { seedVertexDemoData } from '../scripts/seed';

const app = createApp();
let adminToken = '';
let auditorToken = '';
let controlOwnerToken = '';
let managerToken = '';
let orgId = '';

before(async () => {
  await connectDatabase();
  const seeded = await seedVertexDemoData();
  orgId = String(seeded.organization._id);

  const login = async (email: string) => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'AuditIQ@2026!' });
    assert.equal(res.status, 200);
    return res.body.accessToken as string;
  };

  adminToken = await login('admin@vertextech.demo');
  auditorToken = await login('auditor@vertextech.demo');
  controlOwnerToken = await login('owner@vertextech.demo');
  managerToken = await login('manager@vertextech.demo');
});

after(async () => {
  await disconnectDatabase();
});

test('Dashboard calculates live metrics from seeded Vertex Technologies DB records', async () => {
  const res = await request(app)
    .get('/api/v1/dashboard')
    .set('Authorization', `Bearer ${adminToken}`);

  assert.equal(res.status, 200);
  assert.ok(res.body.kpis.overallComplianceScore >= 0);
  assert.ok(res.body.kpis.auditReadinessScore >= 0);
  assert.equal(res.body.kpis.completedAudits, 3);
  assert.ok(res.body.kpis.openAuditFindings > 0);
  assert.ok(res.body.charts.complianceTrend.length > 0);
});

test('RBAC enforces backend permissions across roles', async () => {
  // Control Owner cannot create audits or approve findings
  const createAuditRes = await request(app)
    .post('/api/v1/audits')
    .set('Authorization', `Bearer ${controlOwnerToken}`)
    .send({
      title: 'Unauthorized Audit',
      objectives: 'Test',
      scope: 'Test',
      startDate: new Date().toISOString(),
      targetEndDate: new Date().toISOString(),
    });
  assert.equal(createAuditRes.status, 403);

  // Auditor cannot approve findings (only Audit Manager / CAE / Super Admin)
  const findingsRes = await request(app)
    .get('/api/v1/findings')
    .set('Authorization', `Bearer ${auditorToken}`);
  const firstFindingId = findingsRes.body.items[0]._id;

  const approveByAuditor = await request(app)
    .post(`/api/v1/findings/${firstFindingId}/approve`)
    .set('Authorization', `Bearer ${auditorToken}`);
  assert.equal(approveByAuditor.status, 403);
});

test('Full 10-step Acceptance Scenario: Upload Report -> Audit Memory -> Recurring Failure -> Remediation Draft -> Manager Approval', async () => {
  // 1 & 2 & 3: Upload historical audit report
  const sampleReport = Buffer.from(
    'VERTEX TECHNOLOGIES HISTORICAL AUDIT REPORT\n' +
      'Audit Reference: AUD-2025-001\n' +
      'Control Tested: CTRL-001 Privileged Access Quarterly Review\n' +
      'Finding: Contractor accounts retained admin roles after offboarding.\n' +
      'Date: 2025-11-12\n'
  );
  const uploadRes = await request(app)
    .post('/api/v1/evidence/upload')
    .set('Authorization', `Bearer ${auditorToken}`)
    .field('title', 'Historical Q4 IAM Audit Report')
    .field('isHistoricalAuditReport', 'true')
    .field('runDocumentIntelligence', 'true')
    .attach('file', sampleReport, 'Historical_IAM_Audit_2025.txt');

  assert.equal(uploadRes.status, 201);
  assert.equal(uploadRes.body.evidence.validationStatus, 'AI Evaluated - Pending Human Approval');
  assert.ok(uploadRes.body.evidence.extractedMetadata.detectedControlRefs.includes('CTRL-001'));

  // 4: Auditor / Manager starts a new audit
  const newAuditRes = await request(app)
    .post('/api/v1/audits')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      title: 'FY2026 Q4 Cloud IAM Follow-up Audit',
      auditType: 'Internal',
      objectives: 'Verify CTRL-001 privileged access remediation effectiveness.',
      scope: 'Production AWS IAM & Okta federation',
      status: 'In Progress',
      startDate: new Date().toISOString(),
      targetEndDate: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
  assert.equal(newAuditRes.status, 201);
  const auditId = newAuditRes.body.audit._id;

  // 5 & 6 & 7: Audit Memory & Risk Detection identify recurring failure with citations
  const memoryRes = await request(app)
    .post('/api/v1/ai/audit-memory/analyze')
    .set('Authorization', `Bearer ${auditorToken}`)
    .send({ auditId });
  assert.equal(memoryRes.status, 200);
  assert.ok(memoryRes.body.analysis.recurringMatches.length > 0);
  assert.ok(memoryRes.body.analysis.citedRecordIds.includes('FND-001'));

  // 8: Remediation Agent drafts corrective action plan for FND-003 (does NOT auto-close)
  const findingsRes = await request(app)
    .get('/api/v1/findings?search=FND-003')
    .set('Authorization', `Bearer ${auditorToken}`);
  const fnd003 = findingsRes.body.items[0];
  assert.ok(fnd003);

  const remDraftRes = await request(app)
    .post('/api/v1/ai/remediation/draft')
    .set('Authorization', `Bearer ${auditorToken}`)
    .send({ findingId: fnd003._id });
  assert.equal(remDraftRes.status, 200);
  assert.equal(remDraftRes.body.draftTasks[0].humanApprovalStatus, 'Pending Approval');

  // 9: Manager reviews and approves proposed remediation task
  const draftTaskId = remDraftRes.body.draftTasks[0]._id;
  const approveTaskRes = await request(app)
    .post(`/api/v1/remediation/${draftTaskId}/approve`)
    .set('Authorization', `Bearer ${managerToken}`)
    .send({ decision: 'Approved' });
  assert.equal(approveTaskRes.status, 200);
  assert.equal(approveTaskRes.body.task.humanApprovalStatus, 'Approved');

  // 10: Dashboard reflects updated live records
  const dashAfter = await request(app)
    .get('/api/v1/dashboard')
    .set('Authorization', `Bearer ${managerToken}`);
  assert.equal(dashAfter.status, 200);
  assert.ok(dashAfter.body.kpis.totalActiveAudits >= 3);
  assert.ok(orgId.length > 0);
});
