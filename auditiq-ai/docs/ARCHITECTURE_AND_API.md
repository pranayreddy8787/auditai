# AUDITIQ AI — Database, Security & API Documentation

## 1. Database Setup & Tenant Isolation (22 MongoDB Collections)
All schemas reside in `/backend/src/models/`:
1. `Organization` — Tenant profile, readiness weights, AI governance flags, regulatory source list
2. `Role` — RBAC permission sets per organization
3. `User` — Tenant-isolated users with bcrypt password hashes & revocable refresh token hashes
4. `Audit` — Full lifecycle (`Draft`, `Planned`, `In Progress`, `Under Review`, `Completed`, `Archived`), timeline, observations
5. `AuditProcedure` — Step-level testing procedures per audit
6. `AuditWorkpaper` — Submitted workpapers linked to controls & evidence
7. `Risk` — Enterprise risk register with 5×5 inherent & residual scores
8. `RiskAssessment` — Historical risk reassessment log
9. `Framework` — Compliance standards (`Demo Seed (Fictionalized)` vs `Verified Import`)
10. `Requirement` — Framework requirements mapped to reusable controls
11. `Control` — Centralized control library with testing frequency & effectiveness
12. `ControlTest` — Historical control testing cycles used for compliance trends & audit memory
13. `Evidence` — Uploaded artifacts with SHA-256 checksum, extracted text, AI advisory evaluation, and human validation status
14. `Finding` — Audit findings with recurrence detection, root cause, and human closure tracking
15. `RemediationTask` — Corrective action tasks with checklists and human approval status for AI-drafted plans
16. `RegulatoryUpdate` — Tracked regulatory notices with source URL, publication/effective dates, and impact assessment
17. `Policy` — Organizational policies mapped to frameworks & controls
18. `AgentRun` — Traceable execution log for all 5 AI agents + AuditIQ Copilot
19. `AIRecommendation` — AI-proposed alerts & plans awaiting human manager approval
20. `Conversation` — Persistent AuditIQ Copilot conversation history with citations
21. `Notification` — In-app alerts for due tests, expired evidence, overdue remediation, recurring failures
22. `ActivityLog` — **Immutable** audit activity records (Mongoose pre-hooks block `update*` and `delete*`)

## 2. REST API Endpoints (`/api/v1`)
- **Auth**: `POST /auth/login`, `POST /auth/setup-organization`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`
- **Dashboard**: `GET /dashboard`
- **Audits**: `GET /audits`, `GET /audits/:id`, `POST /audits`, `PATCH /audits/:id`, `POST /audits/:id/approve`, `POST /audits/:id/observations`, `POST /audits/:id/procedures`, `POST /audits/:id/workpapers`
- **Risks**: `GET /risks`, `GET /risks/:id`, `POST /risks`, `POST /risks/:id/assess`
- **Frameworks**: `GET /frameworks`, `GET /frameworks/:id`, `POST /frameworks/import`, `PATCH /frameworks/requirements/:reqId`
- **Controls**: `GET /controls`, `GET /controls/:id`, `POST /controls`, `POST /controls/:id/tests`
- **Evidence**: `GET /evidence`, `POST /evidence/upload`, `POST /evidence/:id/validate`, `GET /evidence/:id/download`
- **Findings & Remediation**: `GET /findings`, `GET /findings/:id`, `POST /findings`, `POST /findings/:id/approve`, `POST /findings/:id/reassess`, `GET /remediation`, `POST /remediation`, `PATCH /remediation/:id`, `POST /remediation/:id/approve`
- **Regulatory**: `GET /regulatory`, `POST /regulatory`, `PATCH /regulatory/:id/status`
- **Readiness**: `GET /readiness`, `PUT /readiness/weights`
- **AI Multi-Agent & Copilot**: `POST /ai/audit-memory/analyze`, `POST /ai/risk-detection/analyze`, `POST /ai/remediation/draft`, `POST /ai/compliance-intelligence/analyze`, `GET /ai/copilot/conversations`, `POST /ai/copilot/chat`, `POST /ai/recommendations/:id/review`
- **Reports**: `GET /reports/preview/:type`, `GET /reports/export/:type?format=pdf|xlsx`
- **Notifications & Governance**: `GET /notifications`, `POST /notifications/scan`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `GET /governance`

## 3. AI Least-Privilege & Security Guardrails
- Prompt-injection patterns are detected and blocked/redacted before entering AI pipelines (`AgentRun.status = Blocked_Safety`).
- Evidence uploaded and evaluated by Document Intelligence transitions only to `AI Evaluated - Pending Human Approval`; only authorized human roles (`evidence:validate`) can mark `Approved`.
- AI Remediation Agent drafts tasks with `humanApprovalStatus = Pending Approval`; tasks cannot be resolved without human manager approval (`remediation:approve`).
