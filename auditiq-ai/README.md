# AUDITIQ AI — Enterprise GRC Intelligence Platform

> **"Find Compliance Gaps Before Auditors Do."**

AUDITIQ AI is a full-stack enterprise Governance, Risk, and Compliance (GRC) platform powered by **Hindsight Persistent Agent Memory**, multi-agent AI workflows, MongoDB Atlas structured storage, production authentication (email verification + Google OAuth 2.0 + RBAC), and real-time audit readiness analytics.

---

## Architecture Overview

- **`/frontend`**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + TanStack Query + React Router v7
- **`/backend`**: Node.js + Express + TypeScript + Mongoose (22 MongoDB schemas), JWT + HTTP-only refresh token rotation, Google OAuth 2.0, RBAC, Multer evidence ingestion, PDFKit & ExcelJS exporters
- **`/ai-engine`**: Python FastAPI + official `hindsight-client` (`1.3.2`) + PyMuPDF + `python-docx` + `openpyxl` + Google Gemini API
- **`/docs`**: [architecture.md](docs/architecture.md), [ARCHITECTURE_AND_API.md](docs/ARCHITECTURE_AND_API.md), and [testing-report.md](docs/testing-report.md)

### Hindsight Persistent Agent Memory Architecture

AUDITIQ AI uses **[Hindsight](https://hindsight.vectorize.io/)** (`hindsight-client`) as its primary persistent agent memory system:
- **MongoDB Atlas** stores all structured GRC records (`Organizations`, `Users`, `Audits`, `Controls`, `ControlTests`, `Findings`, `Evidence`, `RemediationTasks`, `Risks`, `ActivityLogs`).
- **Hindsight** stores long-term episodic & semantic audit memory per organization using isolated memory banks (`bank_id = auditiq_org_<organizationId>`).
- **Document Chunk Retrieval** (`ai-engine/app/rag/vector_store.py`) is scoped strictly to passage-level retrieval over raw uploaded PDF/DOCX/XLSX documents during Document Intelligence ingestion, avoiding duplication of Hindsight's persistent agent memory.

---

## Retain & Recall Workflows

### Retain Workflow (Memory Ingestion)
Memories are retained selectively under `ai-engine/app/memory/hindsight_service.py` (`should_retain_memory`)—ephemeral chat noise is never stored:
1. **Historical Audit Reports & Evidence**: `DocumentIntelligenceAgent` extracts controls, findings, dates, and evidence references and calls `client.aretain(...)` with `category="historical_audit_report"` or `"evidence_reference"`.
2. **Control Tests**: `POST /api/v1/controls/:id/tests` retains `category="control_test_result"` with testing date, exceptions, and tester metadata.
3. **Findings & Reassessments**: `POST /api/v1/findings` and `/findings/:id/reassess` retain `category="audit_finding"` with severity, root cause, and remediation status.
4. **Remediation Outcomes**: Manager approvals/resolutions retain `category="remediation_outcome"`.
5. **Risk Assessments & Regulatory Impacts**: Risk reassessments and regulatory impact analyses retain `category="risk_assessment"` and `"regulatory_impact"`.

### Recall Workflow (Audit Initiation & Multi-Agent Grounding)
1. When a new audit is initiated (`POST /api/v1/audits`) or **Audit Memory Agent** runs (`POST /api/v1/ai/audit-memory/analyze`), the backend calls `/memory/recall` / `/agents/audit-memory`.
2. `AuditMemoryAgent` queries the organization's isolated Hindsight bank via `client.arecall(...)` (and `client.areflect(...)` when recalled context exists) using control tags (`control:CTRL-XXX`) and audit context.
3. Recalled historical findings, test dates, and remediation outcomes are compared against current MongoDB records to detect **recurring compliance failures**, **outdated testing**, and **missing evidence**, always citing exact source codes (`EVD-XXX`, `FND-XXX`, `CTRL-XXX`, `AUD-YYYY-XXX`).
4. Every retain/recall operation is traced in `ActivityLog` (`HINDSIGHT_RETAIN`, `HINDSIGHT_RECALL`) and visible in **AI Governance & Activity Logs** (`/governance`).

---

## Required Credentials & Environment Variables

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

| Variable | Purpose |
| :--- | :--- |
| `MONGODB_URI` | MongoDB Atlas URI (leave empty + `USE_IN_MEMORY_DB=true` for local embedded dev) |
| `HINDSIGHT_BASE_URL` | Hindsight Cloud (`https://api.hindsight.vectorize.io`) or self-hosted (`http://localhost:8888`) |
| `HINDSIGHT_API_KEY` | API key for Hindsight Cloud / authenticated Hindsight server |
| `HINDSIGHT_RECALL_BUDGET` | Recall budget (`low`, `mid`, `high`; default `mid`) |
| `GEMINI_API_KEY` | Optional Google Gemini API key (without it, agents run in grounded `demo_deterministic` mode) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional Google OAuth 2.0 credentials for Google Sign-In |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` | SMTP credentials for email verification, password reset, and invitations |

> **Honest Availability Handling**: When `HINDSIGHT_BASE_URL` is unset or unreachable, AUDITIQ AI never simulates Hindsight success; operations explicitly report `not_configured` / `unavailable` / `error` and trace them in `ActivityLog`.

---

## Installation & Local Startup

### 1. Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
pip install -r ai-engine/requirements.txt
```

### 2. Optional: Start Self-Hosted Hindsight Server
```bash
docker run --rm -p 8888:8888 -p 9999:9999 \
  -e HINDSIGHT_API_LLM_API_KEY=$GEMINI_API_KEY \
  -v $HOME/.hindsight-docker:/home/hindsight/.pg0 \
  ghcr.io/vectorize-io/hindsight:latest
```
Then set `HINDSIGHT_BASE_URL=http://localhost:8888` in `.env`.

### 3. Run Application Services
```powershell
# Terminal 1: Python AI Engine (Port 8000)
cd ai-engine
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2: Node.js Backend API (Port 5000)
npm --prefix backend run dev

# Terminal 3: React Frontend (Port 5173)
npm --prefix frontend run dev
```

Open `http://localhost:5173/signup` to register an account, verify your email, and complete organization onboarding.

---

## Testing Instructions

### Python AI Engine & Hindsight Integration Tests
```bash
cd ai-engine
python -m unittest tests/test_agents.py tests/test_hindsight_integration.py -v
```
Tests retain, recall, reflect, cross-session persistence, multi-tenant `bank_id` isolation, source citations, retention policy filtering, and `503`/unconfigured error handling over real HTTP via the official `hindsight-client` SDK.

### Backend Auth & GRC Acceptance Tests
```bash
cd backend
NODE_ENV=test npm test
```

### Frontend TypeScript & Production Build
```bash
npm --prefix frontend run build
```
