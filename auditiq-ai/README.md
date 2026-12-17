# AUDITIQ AI — Enterprise GRC Intelligence Platform

> **"Find Compliance Gaps Before Auditors Do."**

AUDITIQ AI is a full-stack enterprise Governance, Risk, and Compliance (GRC) platform featuring a **Persistent Long-Term Audit Memory**, multi-agent AI workflows, strict backend-enforced RBAC across 6 roles, and an executive analytics engine backed by MongoDB.

---

## Architecture Overview

- **`/frontend`**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + TanStack Query + React Router v7 + Lucide Icons
- **`/backend`**: Node.js + Express + TypeScript + Mongoose (22 MongoDB schemas), JWT + Refresh Tokens, RBAC, Multer evidence ingestion, PDFKit & ExcelJS report exporters
- **`/ai-engine`**: Python FastAPI + PyMuPDF + python-docx + openpyxl + OCR (`pytesseract`) + Hybrid Vector RAG (ChromaDB / JSON cosine fallback) + Google Gemini API (with transparent deterministic Demo Mode when `GEMINI_API_KEY` is omitted)
- **`/docs`**: API Reference, Database Schema Map, and Security & AI Governance Model
- **`/scripts`**: Local startup and database seeding scripts

---

## Installation Guide

### Prerequisites
- **Node.js** >= 20
- **Python** >= 3.11
- **MongoDB Atlas** URI (or leave `MONGODB_URI` blank with `USE_IN_MEMORY_DB=true` for zero-config embedded MongoDB local development)

### 1. Configure Environment
Copy `.env.example` to `.env` in `/auditiq-ai` (and optionally `/auditiq-ai/backend/.env`):
```bash
cp .env.example .env
```
- To enable live Google Gemini inference, set `GEMINI_API_KEY=your_key`.
- Without `GEMINI_API_KEY`, the AI Engine runs in **clearly labeled Demo Mode** (`demo_deterministic`), performing real document extraction, RAG search, and grounded DB synthesis without fabricating data.

### 2. Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
pip install -r ai-engine/requirements.txt
```

### 3. Seed Demo Data ("Vertex Technologies Pvt. Ltd.")
```bash
npm --prefix backend run seed
```
Seeds fictional demo records clearly labeled as demo data:
- 6 users covering all 6 RBAC roles
- 8 audits, 15 risks, 30 controls, 5 compliance frameworks, 25 requirements
- 20 findings (including recurring control failure chains), 25 evidence documents, 12 remediation tasks, and historical `ControlTest` records

### 4. Run All Services
```powershell
# Terminal 1: Python AI Engine
cd ai-engine
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2: Node.js Backend API
npm --prefix backend run dev

# Terminal 3: React Frontend
npm --prefix frontend run dev
```
Open `http://localhost:5173`.

---

## Demo Login Credentials (Fictional Tenant: Vertex Technologies Pvt. Ltd.)

All demo accounts use password: **`AuditIQ@2026!`**

| Role | Name | Email |
| :--- | :--- | :--- |
| **Super Admin** | Aarav Mehta | `admin@vertextech.demo` |
| **Chief Audit Executive** | Priya Nair | `cae@vertextech.demo` |
| **Audit Manager** | Rohan Kapoor | `manager@vertextech.demo` |
| **Auditor** | Elena Vance | `auditor@vertextech.demo` |
| **Compliance Manager** | Siddharth Rao | `compliance@vertextech.demo` |
| **Control Owner** | Kavya Sharma | `owner@vertextech.demo` |
