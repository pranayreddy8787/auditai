from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DocumentIntelligenceRequest(BaseModel):
    organizationId: str
    fileName: str
    mimeType: str = "application/octet-stream"
    fileBase64: str
    evidenceCode: Optional[str] = None
    auditCode: Optional[str] = None
    requestedControlIds: List[str] = Field(default_factory=list)
    requestedControlCodes: List[str] = Field(default_factory=list)
    isHistoricalAuditReport: bool = False


class AuditMemoryRequest(BaseModel):
    organizationId: str
    targetAudit: Optional[Dict[str, Any]] = None
    targetControl: Optional[Dict[str, Any]] = None
    queryContext: str = ""
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class RiskDetectionRequest(BaseModel):
    organizationId: str
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class ComplianceIntelligenceRequest(BaseModel):
    organizationId: str
    regulatoryUpdateId: Optional[str] = None
    text: str = ""
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class RemediationRequest(BaseModel):
    organizationId: str
    finding: Dict[str, Any]
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class CopilotChatRequest(BaseModel):
    organizationId: str
    userRole: str
    message: str
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class MemoryRetainRequest(BaseModel):
    organizationId: str
    category: str
    content: str
    recordCode: Optional[str] = None
    controlCode: Optional[str] = None
    auditCode: Optional[str] = None
    timestamp: Optional[str] = None
    metadata: Dict[str, str] = Field(default_factory=dict)


class MemoryRecallRequest(BaseModel):
    organizationId: str
    query: str
    controlCodes: List[str] = Field(default_factory=list)
    auditCode: Optional[str] = None
    maxTokens: int = 4096
