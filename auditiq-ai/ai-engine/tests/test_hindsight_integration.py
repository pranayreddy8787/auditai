import base64
import json
import os
import re
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from app.agents.audit_memory import run_audit_memory
from app.agents.copilot import run_copilot_chat
from app.agents.document_intelligence import run_document_intelligence
from app.agents.remediation import run_compliance_intelligence, run_remediation_agent
from app.agents.risk_detection import run_risk_detection
from app.memory import hindsight_service
from app.memory.audit_memory_store import (
    bank_id_for_org,
    check_hindsight_health,
    recall_for_audit_context,
    retain_grc_record,
)
from app.schemas.contracts import (
    AuditMemoryRequest,
    ComplianceIntelligenceRequest,
    CopilotChatRequest,
    DocumentIntelligenceRequest,
    RemediationRequest,
    RiskDetectionRequest,
)


class PersistentHindsightWireStore:
    """
    File-backed Hindsight OpenAPI wire server used in integration tests so the real
    official `hindsight-client` SDK executes genuine HTTP requests, serialization,
    Pydantic parsing, and cross-session persistence across restarts.
    """

    def __init__(self, db_path: str):
        self.db_path = db_path
        self.lock = threading.Lock()
        if not os.path.exists(self.db_path):
            self._save({"banks": {}, "memories": {}})

    def _load(self):
        with open(self.db_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def _save(self, data):
        with open(self.db_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)

    def upsert_bank(self, bank_id: str, payload: dict):
        with self.lock:
            db = self._load()
            db["banks"][bank_id] = {
                "bank_id": bank_id,
                "name": payload.get("name") or bank_id,
                "disposition": {"skepticism": 3, "literalism": 3, "empathy": 3},
                "mission": payload.get("reflect_mission") or payload.get("mission") or "",
            }
            db["memories"].setdefault(bank_id, [])
            self._save(db)
            return db["banks"][bank_id]

    def retain_items(self, bank_id: str, payload: dict):
        with self.lock:
            db = self._load()
            db["memories"].setdefault(bank_id, [])
            doc_id = payload.get("document_id")
            items = payload.get("items", [])
            for idx, item in enumerate(items):
                mem_id = f"mem_{len(db['memories'][bank_id]) + 1}_{idx}"
                db["memories"][bank_id].append(
                    {
                        "id": mem_id,
                        "text": item.get("content", ""),
                        "type": "experience",
                        "context": item.get("context"),
                        "document_id": item.get("document_id") or doc_id,
                        "occurred_start": item.get("timestamp"),
                        "metadata": item.get("metadata") or {},
                        "tags": item.get("tags") or [],
                        "entities": [e.get("text") for e in (item.get("entities") or []) if e.get("text")],
                    }
                )
            self._save(db)
            return {
                "success": True,
                "bank_id": bank_id,
                "items_count": len(items),
                "async": False,
            }

    def recall(self, bank_id: str, payload: dict):
        with self.lock:
            db = self._load()
            mems = db["memories"].get(bank_id, [])
            query_terms = set(re.findall(r"[a-z0-9_-]{2,}", (payload.get("query") or "").lower()))
            req_tags = set(payload.get("tags") or [])
            tags_match = payload.get("tags_match", "any")

            matched = []
            for m in mems:
                m_tags = set(m.get("tags") or [])
                if req_tags:
                    if tags_match == "all" and not req_tags.issubset(m_tags):
                        continue
                    elif tags_match == "any" and not req_tags.intersection(m_tags):
                        continue
                text_terms = set(re.findall(r"[a-z0-9_-]{2,}", (m.get("text") or "").lower()))
                overlap = len(query_terms.intersection(text_terms))
                if overlap > 0 or not query_terms:
                    matched.append((overlap, m))

            matched.sort(key=lambda x: x[0], reverse=True)
            return {"results": [m for _, m in matched[:10]]}


def start_hindsight_test_server(store: PersistentHindsightWireStore, fail_mode: bool = False):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            return

        def _send_json(self, code: int, body: dict):
            raw = json.dumps(body).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if fail_mode:
                self._send_json(503, {"detail": "Service unavailable"})
                return
            if self.path == "/health":
                self._send_json(200, {"status": "ok"})
                return
            self._send_json(404, {"detail": "Not found"})

        def do_PUT(self):
            if fail_mode:
                self._send_json(503, {"detail": "Service unavailable"})
                return
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length) or b"{}")
            m = re.match(r"^/v1/default/banks/([^/]+)$", self.path)
            if m:
                res = store.upsert_bank(m.group(1), payload)
                self._send_json(200, res)
                return
            self._send_json(404, {"detail": "Not found"})

        def do_POST(self):
            if fail_mode:
                self._send_json(503, {"detail": "Service unavailable"})
                return
            length = int(self.headers.get("Content-Length", 0))
            payload = json.loads(self.rfile.read(length) or b"{}")
            m_ret = re.match(r"^/v1/default/banks/([^/]+)/memories$", self.path)
            if m_ret:
                res = store.retain_items(m_ret.group(1), payload)
                self._send_json(200, res)
                return
            m_rec = re.match(r"^/v1/default/banks/([^/]+)/memories/recall$", self.path)
            if m_rec:
                res = store.recall(m_rec.group(1), payload)
                self._send_json(200, res)
                return
            m_ref = re.match(r"^/v1/default/banks/([^/]+)/reflect$", self.path)
            if m_ref:
                rec = store.recall(m_ref.group(1), {"query": payload.get("query", "")})
                summary = " | ".join(r["text"][:100] for r in rec["results"][:2]) or "No memories."
                self._send_json(200, {"text": f"Reflected synthesis: {summary}"})
                return
            self._send_json(404, {"detail": "Not found"})

    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=srv.serve_forever, daemon=True)
    thread.start()
    return srv


class TestHindsightIntegration(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "hindsight_wire_db.json")
        self.store = PersistentHindsightWireStore(self.db_path)
        self.server = start_hindsight_test_server(self.store)
        port = self.server.server_address[1]
        self.prev_url = os.environ.get("HINDSIGHT_BASE_URL")
        os.environ["HINDSIGHT_BASE_URL"] = f"http://127.0.0.1:{port}"
        hindsight_service._INITIALIZED_BANKS.clear()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        if self.prev_url is None:
            os.environ.pop("HINDSIGHT_BASE_URL", None)
        else:
            os.environ["HINDSIGHT_BASE_URL"] = self.prev_url
        hindsight_service._INITIALIZED_BANKS.clear()
        self.tmpdir.cleanup()

    async def test_live_demonstration_retain_recall_cross_session_and_remediation(self):
        # 0. Health check
        health = await check_hindsight_health()
        self.assertEqual(health["status"], "available")

        # 1, 2, 3: Upload historical audit report -> Extract -> Retain in Hindsight
        hist_report = (
            b"HISTORICAL AUDIT REPORT AUD-2025-001\n"
            b"Date: 2025-10-15\n"
            b"Control Tested: CTRL-001 Privileged Access Quarterly Review\n"
            b"Finding: Contractor IAM administrator accounts remained active 45 days after offboarding.\n"
        )
        doc_res = await run_document_intelligence(
            DocumentIntelligenceRequest(
                organizationId="org_alpha",
                fileName="Historical_ISO27001_2025.txt",
                fileBase64=base64.b64encode(hist_report).decode("ascii"),
                evidenceCode="EVD-HIST-001",
                auditCode="AUD-2025-001",
                requestedControlCodes=["CTRL-001"],
                isHistoricalAuditReport=True,
            )
        )
        self.assertTrue(doc_res["hindsightOperations"][0]["retained"])
        self.assertEqual(doc_res["hindsightOperations"][0]["hindsightStatus"], "ok")

        # Retention policy check: low-signal ephemeral category must be skipped
        skipped = await retain_grc_record(
            organization_id="org_alpha",
            category="ephemeral_chat",
            content="hi copilot thanks",
        )
        self.assertFalse(skipped["retained"])
        self.assertEqual(skipped["hindsightStatus"], "skipped_policy")

        # Simulate cross-session persistence: shut down HTTP server, start new server on same disk DB
        self.server.shutdown()
        self.server.server_close()
        new_store = PersistentHindsightWireStore(self.db_path)
        self.server = start_hindsight_test_server(new_store)
        os.environ["HINDSIGHT_BASE_URL"] = f"http://127.0.0.1:{self.server.server_address[1]}"
        hindsight_service._INITIALIZED_BANKS.clear()

        # 4, 5, 6, 7, 8: New audit initiated -> Ask Audit Memory Agent about CTRL-001 -> Recall & identify recurring
        snapshot = {
            "organizationName": "Alpha Corp",
            "audits": [
                {"id": "a2", "code": "AUD-2026-009", "title": "FY2026 IAM Follow-up Audit", "status": "In Progress", "progressPercent": 20}
            ],
            "controls": [
                {"id": "c1", "code": "CTRL-001", "name": "Privileged Access Quarterly Review", "category": "IAM", "status": "Ineffective", "ownerName": "Admin", "nextTestingDate": "2026-01-01"}
            ],
            "controlTests": [
                {"id": "t1", "controlId": "c1", "result": "Ineffective", "notes": "Active contractor admin tokens found again"}
            ],
            "findings": [
                {
                    "id": "f_curr",
                    "code": "FND-009",
                    "title": "Contractor IAM admin tokens still active",
                    "severity": "Critical",
                    "remediationStatus": "Open",
                    "isRecurring": False,
                    "controlCode": "CTRL-001",
                    "rootCause": "Contractor federation group excluded from HR offboarding webhook",
                }
            ],
            "risks": [],
            "remediationTasks": [],
            "evidence": [],
            "regulatoryUpdates": [],
            "policies": [],
        }

        mem_res = await run_audit_memory(
            AuditMemoryRequest(
                organizationId="org_alpha",
                targetAudit={"code": "AUD-2026-009", "title": "FY2026 IAM Follow-up Audit"},
                targetControl={"code": "CTRL-001"},
                queryContext="CTRL-001 historical contractor IAM audit findings",
                snapshot=snapshot,
            )
        )
        self.assertTrue(len(mem_res["recalledMemories"]) >= 1)
        self.assertEqual(mem_res["recalledMemories"][0]["documentId"], "EVD-HIST-001")
        self.assertTrue(len(mem_res["recurringMatches"]) >= 1)
        self.assertIn("EVD-HIST-001", mem_res["citedRecordIds"])
        self.assertIn("CTRL-001", mem_res["citedRecordIds"])
        self.assertIn("Reflected synthesis", mem_res["reflection"])

        # 9: Generate remediation recommendation informed by Hindsight
        rem_res = await run_remediation_agent(
            RemediationRequest(
                organizationId="org_alpha",
                finding=snapshot["findings"][0],
                snapshot=snapshot,
            )
        )
        self.assertTrue(len(rem_res["recalledMemories"]) >= 1)
        self.assertIn("Hindsight", rem_res["correctiveActionSummary"])

        # Risk Detection, Compliance Intelligence & Copilot integration
        risk_res = await run_risk_detection(RiskDetectionRequest(organizationId="org_alpha", snapshot=snapshot))
        self.assertTrue(risk_res["hindsightOperations"][0]["recalled"])

        comp_res = await run_compliance_intelligence(
            ComplianceIntelligenceRequest(organizationId="org_alpha", snapshot=snapshot)
        )
        self.assertTrue(comp_res["hindsightOperations"][0]["recalled"])

        cop_res = await run_copilot_chat(
            CopilotChatRequest(
                organizationId="org_alpha",
                userRole="Auditor",
                message="What happened in our previous audit for CTRL-001?",
                snapshot=snapshot,
            )
        )
        self.assertIn("Hindsight Persistent Memory Recall", cop_res["answer"])
        self.assertIn("EVD-HIST-001", cop_res["answer"])

    async def test_multi_tenant_organization_isolation(self):
        # Org A retains confidential finding
        res_a = await retain_grc_record(
            organization_id="org_alpha_secret",
            category="audit_finding",
            content="CONFIDENTIAL ORG ALPHA: CTRL-001 failed with 12 unrevoked root keys.",
            record_code="FND-ALPHA-1",
            control_code="CTRL-001",
        )
        self.assertTrue(res_a["retained"])
        self.assertEqual(res_a["bankId"], bank_id_for_org("org_alpha_secret"))

        # Org B queries Hindsight for CTRL-001 and must receive 0 memories from Org A
        recall_b = await recall_for_audit_context(
            organization_id="org_beta_other",
            query="CONFIDENTIAL ORG ALPHA CTRL-001 unrevoked root keys",
            control_codes=["CTRL-001"],
        )
        self.assertTrue(recall_b["recalled"])
        self.assertEqual(len(recall_b["results"]), 0)

    async def test_error_handling_never_simulates_success_when_unconfigured_or_unavailable(self):
        # Unconfigured HINDSIGHT_BASE_URL
        os.environ.pop("HINDSIGHT_BASE_URL", None)
        unconf_health = await check_hindsight_health()
        self.assertEqual(unconf_health["status"], "not_configured")

        unconf_retain = await retain_grc_record(
            organization_id="org_alpha",
            category="audit_finding",
            content="Test finding when unconfigured",
            record_code="FND-999",
        )
        self.assertFalse(unconf_retain["retained"])
        self.assertEqual(unconf_retain["hindsightStatus"], "not_configured")

        # Unavailable server returning HTTP 503
        fail_server = start_hindsight_test_server(self.store, fail_mode=True)
        try:
            os.environ["HINDSIGHT_BASE_URL"] = f"http://127.0.0.1:{fail_server.server_address[1]}"
            hindsight_service._INITIALIZED_BANKS.clear()

            bad_health = await check_hindsight_health()
            self.assertEqual(bad_health["status"], "unavailable")

            bad_retain = await retain_grc_record(
                organization_id="org_alpha",
                category="audit_finding",
                content="Test finding during 503 outage",
                record_code="FND-503",
            )
            self.assertFalse(bad_retain["retained"])
            self.assertEqual(bad_retain["hindsightStatus"], "error")

            bad_recall = await recall_for_audit_context(
                organization_id="org_alpha",
                query="CTRL-001",
            )
            self.assertFalse(bad_recall["recalled"])
            self.assertEqual(bad_recall["hindsightStatus"], "error")
        finally:
            fail_server.shutdown()
            fail_server.server_close()


if __name__ == "__main__":
    unittest.main()
