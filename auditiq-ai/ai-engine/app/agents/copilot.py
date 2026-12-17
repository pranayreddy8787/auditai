from typing import Any, Dict, List
from app.memory.audit_memory_store import sync_snapshot_to_memory
from app.rag.vector_store import vector_store
from app.schemas.contracts import CopilotChatRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


def run_copilot_chat(req: CopilotChatRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    sync_snapshot_to_memory(req.organizationId, snapshot)

    q = req.message.lower()
    citations: List[Dict[str, str]] = []
    answer = ""
    uncertainty = ""

    risks = snapshot.get("risks", [])
    controls = snapshot.get("controls", [])
    findings = snapshot.get("findings", [])
    audits = snapshot.get("audits", [])
    tasks = snapshot.get("remediationTasks", [])
    evidence = snapshot.get("evidence", [])
    reg_updates = snapshot.get("regulatoryUpdates", [])

    if "risk" in q or "top five" in q:
        top = sorted(risks, key=lambda r: r.get("residualScore", 0), reverse=True)[:5]
        if top:
            lines = [
                f"{idx + 1}. [{r.get('code')}] {r.get('title')} — {r.get('riskLevel')} (Residual {r.get('residualScore')}/25, {r.get('category')})"
                for idx, r in enumerate(top)
            ]
            answer = f"Top {len(top)} compliance & enterprise risks for {snapshot.get('organizationName')}:\n" + "\n".join(lines)
            citations = [{"recordType": "Risk", "recordCode": r["code"], "title": r["title"]} for r in top]
        else:
            answer = "No risk records are present in your accessible organization scope."
    elif "recurring" in q or "more than once" in q or "repeat" in q:
        rec = [f for f in findings if f.get("isRecurring")]
        if rec:
            answer = "Recurring findings identified by Persistent Audit Memory:\n" + "\n".join(
                f"- [{f['code']}] {f['title']} ({f['severity']}, Control: {f.get('controlCode')}, Status: {f['remediationStatus']})"
                for f in rec
            )
            citations = [{"recordType": "Finding", "recordCode": f["code"], "title": f["title"]} for f in rec]
        else:
            answer = "No recurring findings are currently recorded."
    elif "overdue" in q or "remediation" in q:
        overdue = [t for t in tasks if t.get("status") == "Overdue"]
        if overdue:
            answer = f"Overdue remediation tasks ({len(overdue)}):\n" + "\n".join(
                f"- [{t['code']}] {t['title']} (Owner: {t.get('ownerName')}, Due: {str(t.get('dueDate'))[:10]})"
                for t in overdue
            )
            citations = [{"recordType": "RemediationTask", "recordCode": t["code"], "title": t["title"]} for t in overdue]
        else:
            answer = "No overdue remediation tasks found."
    elif "missing" in q and "evidence" in q:
        covered = set()
        for e in evidence:
            if e.get("validationStatus") not in ("Rejected", "Expired"):
                for cid in e.get("controlIds", []):
                    covered.add(cid)
        missing = [c for c in controls if c.get("id") not in covered]
        if missing:
            answer = f"Controls missing valid evidence ({len(missing)}):\n" + "\n".join(
                f"- [{c['code']}] {c['name']} ({c['status']})" for c in missing[:10]
            )
            citations = [{"recordType": "Control", "recordCode": c["code"], "title": c["name"]} for c in missing[:10]]
        else:
            answer = "All controls in scope have linked non-expired evidence."
    elif "iso" in q or "previous" in q or "compare" in q:
        iso_audits = [a for a in audits if "iso" in str(a.get("title", "")).lower()] or audits[:3]
        answer = "Audit history & comparison:\n" + "\n".join(
            f"- [{a['code']}] {a['title']} — Status: {a['status']} ({a['progressPercent']}%)"
            for a in iso_audits
        )
        citations = [{"recordType": "Audit", "recordCode": a["code"], "title": a["title"]} for a in iso_audits]
    elif "regulatory" in q:
        if reg_updates:
            answer = "Tracked regulatory updates:\n" + "\n".join(
                f"- [{u['code']}] {u['title']} ({u['frameworkCode']}, Impact: {u['impactSeverity']}, Status: {u['reviewStatus']})"
                for u in reg_updates
            )
            citations = [{"recordType": "RegulatoryUpdate", "recordCode": u["code"], "title": u["title"]} for u in reg_updates]
        else:
            answer = "No regulatory updates found."
    else:
        rag_hits = vector_store.query(req.organizationId, req.message, top_k=4)
        open_high = [
            f for f in findings if f.get("remediationStatus") != "Resolved" and f.get("severity") in ("Critical", "High")
        ]
        answer = (
            f"Summary for {snapshot.get('organizationName')} (Role scope: {req.userRole}):\n"
            f"- Active/Total Audits: {len(audits)}\n"
            f"- Unresolved High/Critical Findings: {len(open_high)}\n"
            f"- Effective Controls: {len([c for c in controls if c.get('status') == 'Effective'])}/{len(controls)}\n"
        )
        if rag_hits:
            answer += "\nRelevant Audit Memory Matches:\n" + "\n".join(
                f"- [{h.get('metadata', {}).get('code', h['id'])}] {h['text'][:160]}" for h in rag_hits
            )
        citations = [
            {
                "recordType": str(h.get("metadata", {}).get("type", "Record")),
                "recordCode": str(h.get("metadata", {}).get("code", h["id"])),
                "title": h["text"][:60],
            }
            for h in rag_hits
        ]

    mode = "demo_deterministic"
    if is_gemini_configured():
        llm_out = generate_with_gemini(
            "You are AuditIQ Copilot. Answer ONLY using the provided grounded records. Never invent audits, controls, or regulations.",
            f"User Role: {req.userRole}\nQuestion: {req.message}\n\nGrounded Database Context:\n{answer}\nCitations: {citations}",
        )
        if llm_out:
            mode = "gemini_live"
            answer = llm_out
    else:
        uncertainty = "Demo Mode active (GEMINI_API_KEY not set). Response synthesized deterministically from verified database records."

    return {
        "mode": mode,
        "answer": answer,
        "citations": citations,
        "uncertaintyNote": uncertainty,
    }
