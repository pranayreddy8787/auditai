import base64
import unittest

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


class TestAIEngineAgents(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.snapshot = {
            "organizationName": "Test Compliance Org",
            "audits": [
                {
                    "id": "a1",
                    "code": "AUD-2025-001",
                    "title": "ISO 27001 Historical Audit",
                    "status": "Completed",
                    "progressPercent": 100,
                }
            ],
            "controls": [
                {
                    "id": "c1",
                    "code": "CTRL-001",
                    "name": "Privileged Access Review",
                    "category": "IAM",
                    "status": "Ineffective",
                    "ownerName": "Kavya",
                }
            ],
            "controlTests": [
                {"id": "t1", "controlId": "c1", "result": "Ineffective", "notes": "3 stale admin accounts"}
            ],
            "findings": [
                {
                    "id": "f1",
                    "code": "FND-001",
                    "title": "Stale Privileged Accounts",
                    "severity": "High",
                    "remediationStatus": "Resolved",
                    "isRecurring": False,
                    "controlCode": "CTRL-001",
                    "rootCause": "Manual review",
                },
                {
                    "id": "f2",
                    "code": "FND-003",
                    "title": "Recurring Contractor Admin Roles",
                    "severity": "Critical",
                    "remediationStatus": "Open",
                    "isRecurring": True,
                    "controlCode": "CTRL-001",
                    "rootCause": "Federation feed gap",
                },
            ],
            "risks": [
                {
                    "id": "r1",
                    "code": "RSK-001",
                    "title": "Privileged IAM Exposure",
                    "category": "Cybersecurity Risk",
                    "residualScore": 20,
                    "riskLevel": "Critical",
                }
            ],
            "remediationTasks": [
                {
                    "id": "rem1",
                    "code": "REM-001",
                    "title": "Enforce SCIM TTL",
                    "status": "Overdue",
                    "dueDate": "2026-01-01",
                    "ownerName": "Kavya",
                }
            ],
            "evidence": [],
            "regulatoryUpdates": [],
            "policies": [],
        }

    async def test_document_intelligence_extracts_controls_and_findings(self):
        sample = b"AUDIT REPORT AUD-2025-001\nDate: 2025-11-12\nControl: CTRL-001\nFinding: Contractor IAM tokens remained active."
        req = DocumentIntelligenceRequest(
            organizationId="org-test",
            fileName="report.txt",
            fileBase64=base64.b64encode(sample).decode("ascii"),
            isHistoricalAuditReport=True,
        )
        res = await run_document_intelligence(req)
        self.assertIn("CTRL-001", res["metadata"]["detectedControlRefs"])
        self.assertTrue(len(res["extractedJson"]["findings"]) >= 1)

    async def test_audit_memory_detects_recurring_failure(self):
        req = AuditMemoryRequest(organizationId="org-test", snapshot=self.snapshot)
        res = await run_audit_memory(req)
        self.assertTrue(len(res["recurringMatches"]) >= 1)
        self.assertIn("FND-001", res["citedRecordIds"])
        self.assertIn("FND-003", res["citedRecordIds"])

    async def test_risk_remediation_compliance_and_copilot(self):
        risk_res = await run_risk_detection(
            RiskDetectionRequest(organizationId="org-test", snapshot=self.snapshot)
        )
        self.assertTrue(len(risk_res["recommendations"]) >= 1)

        rem_res = await run_remediation_agent(
            RemediationRequest(
                organizationId="org-test",
                finding=self.snapshot["findings"][1],
                snapshot=self.snapshot,
            )
        )
        self.assertTrue(len(rem_res["suggestedTasks"]) >= 1)

        comp_res = await run_compliance_intelligence(
            ComplianceIntelligenceRequest(organizationId="org-test", snapshot=self.snapshot)
        )
        self.assertIn("summary", comp_res)

        cop_res = await run_copilot_chat(
            CopilotChatRequest(
                organizationId="org-test",
                userRole="Auditor",
                message="Which controls failed repeatedly?",
                snapshot=self.snapshot,
            )
        )
        self.assertIn("FND-003", cop_res["answer"])


if __name__ == "__main__":
    unittest.main()
