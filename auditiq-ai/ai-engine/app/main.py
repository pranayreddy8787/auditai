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
from app.schemas.contracts import (
    AuditMemoryRequest,
    ComplianceIntelligenceRequest,
    CopilotChatRequest,
    DocumentIntelligenceRequest,
    RemediationRequest,
    RiskDetectionRequest,
)
from app.services.gemini_client import is_gemini_configured

SHARED_SECRET = os.getenv("AI_ENGINE_SHARED_SECRET", "auditiq-internal-ai-bridge-secret")

app = FastAPI(title="AUDITIQ AI Multi-Agent Engine", version="1.0.0")


def _verify_bridge_secret(secret: str | None) -> None:
    if secret != SHARED_SECRET:
        raise HTTPException(status_code=403, detail="Unauthorized internal AI engine access.")


@app.get("/health")
def health():
    return {
        "service": "AUDITIQ AI Engine",
        "status": "healthy",
        "geminiConfigured": is_gemini_configured(),
        "mode": "gemini_live" if is_gemini_configured() else "demo_deterministic",
    }


@app.post("/agents/document-intelligence")
def document_intelligence(
    req: DocumentIntelligenceRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_document_intelligence(req)


@app.post("/agents/audit-memory")
def audit_memory(
    req: AuditMemoryRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_audit_memory(req)


@app.post("/agents/risk-detection")
def risk_detection(
    req: RiskDetectionRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_risk_detection(req)


@app.post("/agents/compliance-intelligence")
def compliance_intelligence(
    req: ComplianceIntelligenceRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_compliance_intelligence(req)


@app.post("/agents/remediation")
def remediation(
    req: RemediationRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_remediation_agent(req)


@app.post("/copilot/chat")
def copilot_chat(
    req: CopilotChatRequest,
    x_auditiq_secret: str | None = Header(default=None),
):
    _verify_bridge_secret(x_auditiq_secret)
    return run_copilot_chat(req)
