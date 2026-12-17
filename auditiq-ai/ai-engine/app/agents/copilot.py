import re
from typing import Any, Dict, List

from app.memory.audit_memory_store import recall_for_audit_context
from app.schemas.contracts import CopilotChatRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


async def run_copilot_chat(req: CopilotChatRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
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

    # Extract any explicit CTRL-XXX or AUD-YYYY-XXX references to target Hindsight recall
    ctrl_refs = [m.upper() for m in re.findall(r"\bCTRL-\d{3}\b", req.message, re.IGNORECASE)]
    recall_op = await recall_for_audit_context(
        organization_id=req.organizationId,
        query=req.message,
        control_codes=ctrl_refs or None,
    )
    recalled_memories = recall_op.get("results", [])
    hindsight_ops = [{k: v for k, v in recall_op.items() if k != "results"}]

    if "risk" in q or "top five" in q:
        top = sorted(risks, key=lambda r: r.get("residualScore", 0), reverse=True)[:5]
        if top:
            lines = [
                f"{idx + 1}. [{r.get('code')}] {r.get('title')} — {r.get('riskLevel')} (Residual {r.get('residualScore')}/25, {r.get('category')})"
                for idx, r in enumerate(top)
            ]
            answer = (
                f"Top {len(top)} compliance & enterprise risks for {snapshot.get('organizationName')}:\n"
                + "\n".join(lines)
            )
            citations = [
                {"recordType": "Risk", "recordCode": r["code"], "title": r["title"]} for r in top
            ]
        else:
            answer = "No risk records are present in your accessible organization scope."
    elif "last tested" in q or ("when" in q and "control" in q):
        target_ctrls = (
            [c for c in controls if c.get("code") in ctrl_refs] if ctrl_refs else controls[:8]
        )
        if target_ctrls:
            answer = "Control testing history:\n" + "\n".join(
                f"- [{c['code']}] {c['name']} — Status: {c['status']}, Last Tested: {str(c.get('lastTestedDate') or 'Never')[:10]}, Next Due: {str(c.get('nextTestingDate') or 'Unscheduled')[:10]}"
                for c in target_ctrls
            )
            citations = [
                {"recordType": "Control", "recordCode": c["code"], "title": c["name"]}
                for c in target_ctrls
            ]
        else:
            answer = "No matching control testing records found."
    elif "recurring" in q or "repeated" in q or "more than once" in q or "repeating" in q:
        rec = [f for f in findings if f.get("isRecurring")]
        if rec:
            answer = "Controls & findings with repeated compliance failures:\n" + "\n".join(
                f"- [{f['code']}] {f['title']} ({f['severity']}, Control: {f.get('controlCode')}, Status: {f['remediationStatus']})"
                for f in rec
            )
            citations = [
                {"recordType": "Finding", "recordCode": f["code"], "title": f["title"]} for f in rec
            ]
        else:
            answer = "No recurring findings are currently recorded in MongoDB."
    elif "overdue" in q or "remediation" in q or "recommended" in q:
        relevant_tasks = [t for t in tasks if t.get("status") != "Resolved"]
        if "overdue" in q:
            relevant_tasks = [t for t in tasks if t.get("status") == "Overdue"]
        if relevant_tasks:
            answer = f"Remediation actions ({len(relevant_tasks)}):\n" + "\n".join(
                f"- [{t['code']}] {t['title']} (Status: {t['status']}, Owner: {t.get('ownerName')}, Due: {str(t.get('dueDate'))[:10]})"
                for t in relevant_tasks[:10]
            )
            citations = [
                {"recordType": "RemediationTask", "recordCode": t["code"], "title": t["title"]}
                for t in relevant_tasks[:10]
            ]
        else:
            answer = "No matching remediation tasks found."
    elif "immediate attention" in q or "need attention" in q:
        urgent_ctrls = [c for c in controls if c.get("status") in ("Ineffective", "Not Tested")]
        if urgent_ctrls:
            answer = f"Controls requiring immediate attention ({len(urgent_ctrls)}):\n" + "\n".join(
                f"- [{c['code']}] {c['name']} ({c['status']}, Owner: {c.get('ownerName')})"
                for c in urgent_ctrls[:10]
            )
            citations = [
                {"recordType": "Control", "recordCode": c["code"], "title": c["name"]}
                for c in urgent_ctrls[:10]
            ]
        else:
            answer = "No controls are currently marked Ineffective or Not Tested."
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
            citations = [
                {"recordType": "Control", "recordCode": c["code"], "title": c["name"]}
                for c in missing[:10]
            ]
        else:
            answer = "All controls in scope have linked non-expired evidence."
    elif "previous" in q or "previously" in q or "iso" in q or "compare" in q or "happened" in q:
        past_audits = [a for a in audits if a.get("status") == "Completed"] or audits[:3]
        hist_findings = [f for f in findings if f.get("remediationStatus") == "Resolved"][:5]
        answer = "Previous audits & historical findings:\n" + "\n".join(
            f"- [{a['code']}] {a['title']} — Status: {a['status']} ({a['progressPercent']}%)"
            for a in past_audits
        )
        if hist_findings:
            answer += "\n\nHistorical findings:\n" + "\n".join(
                f"- [{f['code']}] {f['title']} ({f['severity']}, Control: {f.get('controlCode')}, Status: {f['remediationStatus']})"
                for f in hist_findings
            )
        citations = [
            {"recordType": "Audit", "recordCode": a["code"], "title": a["title"]}
            for a in past_audits
        ] + [
            {"recordType": "Finding", "recordCode": f["code"], "title": f["title"]}
            for f in hist_findings
        ]
    elif "regulatory" in q:
        if reg_updates:
            answer = "Tracked regulatory updates:\n" + "\n".join(
                f"- [{u['code']}] {u['title']} ({u['frameworkCode']}, Impact: {u['impactSeverity']}, Status: {u['reviewStatus']})"
                for u in reg_updates
            )
            citations = [
                {"recordType": "RegulatoryUpdate", "recordCode": u["code"], "title": u["title"]}
                for u in reg_updates
            ]
        else:
            answer = "No regulatory updates found."
    else:
        open_high = [
            f
            for f in findings
            if f.get("remediationStatus") != "Resolved"
            and f.get("severity") in ("Critical", "High")
        ]
        answer = (
            f"Summary for {snapshot.get('organizationName')} (Role scope: {req.userRole}):\n"
            f"- Active/Total Audits: {len(audits)}\n"
            f"- Unresolved High/Critical Findings: {len(open_high)}\n"
            f"- Effective Controls: {len([c for c in controls if c.get('status') == 'Effective'])}/{len(controls)}"
        )

    if recalled_memories:
        answer += "\n\nHindsight Persistent Memory Recall:\n" + "\n".join(
            f"- [{m.get('documentId') or 'Hindsight'}] {m.get('text', '')[:180]}"
            for m in recalled_memories[:4]
        )
        for m in recalled_memories[:4]:
            if m.get("documentId"):
                citations.append(
                    {
                        "recordType": "HindsightMemory",
                        "recordCode": str(m["documentId"]),
                        "title": (m.get("text") or "")[:60],
                    }
                )

    mode = "demo_deterministic"
    if is_gemini_configured():
        llm_out = generate_with_gemini(
            "You are AuditIQ Copilot. Answer ONLY using grounded database records and recalled Hindsight memories. Never invent audits, controls, or regulations.",
            f"User Role: {req.userRole}\nQuestion: {req.message}\n\nGrounded Context:\n{answer}\nCitations: {citations}",
        )
        if llm_out:
            mode = "gemini_live"
            answer = llm_out
    else:
        h_status = recall_op.get("hindsightStatus", "not_configured")
        uncertainty = (
            f"Deterministic grounded mode (GEMINI_API_KEY unset; Hindsight status: {h_status}). "
            f"All claims cite verified database or recalled Hindsight records."
        )

    return {
        "mode": mode,
        "answer": answer,
        "citations": citations,
        "hindsightOperations": hindsight_ops,
        "uncertaintyNote": uncertainty,
    }
