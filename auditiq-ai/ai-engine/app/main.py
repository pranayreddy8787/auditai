import os

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:
    pass

from fastapi import FastAPI, Header, HTTPException

from app.agents.audit_memory import run_audit_memory
from app.agents.copilot import run_copilot_chat
from app.agents.document_intelligence import run_document_intelligence
from app.agents.remediation import run_compliance_intelligence, run_remediation_agent
from app.agents.risk_detection import run_risk_detection
from app.memory.audit_memory_store import (
    check_hindsight_health,
    recall_for_audit_context,
    retain_grc_record,
)
from app.schemas.contracts import (
    AuditMemoryRequest,
    ComplianceIntelligenceRequest,
    CopilotChatRequest,
    DocumentIntelligenceRequest,
    MemoryRecallRequest,
    MemoryRetainRequest,
    RemediationRequest,
    RiskDetectionRequest,
)
from app.services.gemini_client import is_gemini_configured

SHARED_SECRET = os.getenv("AI_ENGINE_SHARED_SECRET", "auditiq-internal-ai-bridge-secret")

app = FastAPI(title="AUDITIQ AI Multi-Agent Engine (Hindsight Memory Enabled)", version="1.1.0")


def _verify_bridge_secret(secret: str | None) -> None:
    if secret != SHARED_SECRET:
        raise HTTPException(status_code=403, detail="Unauthorized internal AI engine access.")


@app.get("/health")
async def health():
    hindsight = await check_hindsight_health()
    return {
        "service": "AUDITIQ AI Engine",
        "status": "healthy",
        "geminiConfigured": is_gemini_configured(),
        "mode": "gemini_live" if is_gemini_configured() else "demo_deterministic",
        "hindsight": hindsight,
    }


@app.get("/memory/status")
async def memory_status(x_auditiq_secret: str | None = Header(default=None)):
    _verify_bridge_secret(x_auditiq_secret)
    return await check_hindsight_health()


@app.post("/memory/retain")
async def memory_retain(
    req: MemoryRetainRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await retain_grc_record(
        organization_id=req.organizationId,
        category=req.category,
        content=req.content,
        record_code=req.recordCode,
        control_code=req.controlCode,
        audit_code=req.auditCode,
        timestamp=req.timestamp,
        extra_metadata=req.metadata,
    )


@app.post("/memory/recall")
async def memory_recall(
    req: MemoryRecallRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await recall_for_audit_context(
        organization_id=req.organizationId,
        query=req.query,
        control_codes=req.controlCodes or None,
        audit_code=req.auditCode,
        max_tokens=req.maxTokens,
    )


@app.post("/agents/document-intelligence")
async def document_intelligence(
    req: DocumentIntelligenceRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_document_intelligence(req)


@app.post("/agents/audit-memory")
async def audit_memory(
    req: AuditMemoryRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_audit_memory(req)


@app.post("/agents/risk-detection")
async def risk_detection(
    req: RiskDetectionRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_risk_detection(req)


@app.post("/agents/compliance-intelligence")
async def compliance_intelligence(
    req: ComplianceIntelligenceRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_compliance_intelligence(req)


@app.post("/agents/remediation")
async def remediation(
    req: RemediationRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_remediation_agent(req)


@app.post("/copilot/chat")
async def copilot_chat(
    req: CopilotChatRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return await run_copilot_chat(req)
