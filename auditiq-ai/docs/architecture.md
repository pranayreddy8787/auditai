# AUDITIQ AI — System Architecture

## 1. High-Level Architecture

```
+-----------------------------+        HTTPS / REST        +------------------------------+
|  React Frontend (/frontend) | -------------------------> |  Node.js Backend (/backend)  |
|  - 24 Enterprise GRC Pages  |                            |  - Express + TypeScript      |
|  - Auth, Onboarding, Charts | <------------------------- |  - JWT + Refresh + Google    |
+-----------------------------+                            |  - 22 Mongoose Models (RBAC) |
                                                           +---------------+--------------+
                                                                           |
                                                   Internal HTTP +         | Mongoose
                                                   X-AuditIQ-Secret        v
                                                           +---------------+--------------+
+-----------------------------+                            |    MongoDB Atlas / Local     |
|  Python AI Engine           | <------------------------- |  Structured GRC Data & Logs  |
|  (/ai-engine, FastAPI)      |                            +------------------------------+
|  - Document Intelligence    |
|  - Audit Memory Agent       |        Official Hindsight SDK (hindsight-client)
|  - Risk Detection Agent     | --------------------------------------------------------->
|  - Compliance Intelligence  |                            +------------------------------+
|  - Remediation Agent        |                            |   Hindsight Memory Server    |
|  - AuditIQ Copilot          | <------------------------- |  Per-Org Isolated Banks:     |
+--------------+--------------+                            |  auditiq_org_<organizationId>|
               |                                           +------------------------------+
               | Raw Document Chunks Only
               v
+-----------------------------+
| Document Passage Store      |
| (ChromaDB / JSON Cosine)    |
+-----------------------------+
```

---

## 2. Persistent Memory Separation of Concerns

1. **MongoDB Atlas (System of Record)**
   - Stores authoritative structured entities (`Organization`, `User`, `Invitation`, `Audit`, `AuditProcedure`, `AuditWorkpaper`, `Risk`, `RiskAssessment`, `Framework`, `Requirement`, `Control`, `ControlTest`, `Evidence`, `Finding`, `RemediationTask`, `RegulatoryUpdate`, `Policy`, `AgentRun`, `AIRecommendation`, `Conversation`, `Notification`, `ActivityLog`).
   - Enforces immutable `ActivityLog` writes via Mongoose pre-hooks blocking `update*` and `delete*`.

2. **Hindsight (Persistent Agent Memory)**
   - Managed by `ai-engine/app/memory/hindsight_service.py` and `audit_memory_store.py` using the official `hindsight-client` (`Hindsight` / `acreate_bank`, `aretain`, `arecall`, `areflect`).
   - **Multi-Tenant Isolation**:
     - Dedicated bank per organization: `bank_id = f"auditiq_org_{safe_org_id}"`.
     - Mandatory `org:<organizationId>` tag and `metadata.organizationId` attached to every retained memory.
     - Defense-in-depth verification on recall strips any memory whose metadata or tags do not match the requesting tenant.
   - **Selective Retention Policy (`should_retain_memory`)**:
     - Allowed categories: `historical_audit_report`, `audit_summary`, `control_test_result`, `audit_finding`, `remediation_outcome`, `risk_assessment`, `regulatory_impact`, `evidence_reference`.
     - Ephemeral conversational turns and unverified drafts are not retained into long-term memory.

3. **Document Chunk Store (`ai-engine/app/rag/vector_store.py`)**
   - Used strictly for chunk-level passage retrieval within uploaded PDF/DOCX/XLSX evidence files during Document Intelligence processing—not used to duplicate MongoDB agent memory.

---

## 3. Multi-Agent & Hindsight Workflows

- **Document Intelligence Agent**: Parses PDF/DOCX/XLSX/CSV/images, extracts findings/controls/dates, and retains `historical_audit_report` / `evidence_reference` memories in Hindsight.
- **Audit Memory Agent**: Triggered on new audit creation or on-demand analysis; recalls historical memories from Hindsight, reflects across audit cycles, detects recurring control failures, flags outdated tests & missing evidence, and cites source record IDs.
- **Risk Detection Agent**: Combines Hindsight recurring-failure/risk memories with live control/remediation gaps to generate prioritized recommendations requiring human review.
- **Compliance Intelligence Agent**: Recalls prior regulatory/policy assessments and retains newly analyzed regulatory impacts.
- **Remediation Agent**: Recalls prior remediation attempts on the affected control so drafted corrective action plans address root causes; human manager approval is strictly enforced before closure.
- **AuditIQ Copilot**: Role-scoped assistant answering historical and current compliance questions grounded in both Hindsight recalled memories and MongoDB records.

---

## 4. Security & AI Governance Guardrails

- Backend-enforced RBAC across 6 roles (`Super Admin`, `Chief Audit Executive`, `Audit Manager`, `Auditor`, `Compliance Manager`, `Control Owner`).
- Prompt-injection detection & PII redaction prior to LLM/agent execution (`guardPromptPayload`).
- Least-privilege AI constraints: AI agents cannot approve findings, close findings without human validation, modify historical evidence, change control statuses, or bypass tenant boundaries.
