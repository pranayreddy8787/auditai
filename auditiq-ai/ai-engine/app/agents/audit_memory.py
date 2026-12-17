from typing import Any, Dict, List
from app.memory.audit_memory_store import sync_snapshot_to_memory
from app.rag.vector_store import vector_store
from app.schemas.contracts import AuditMemoryRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


def run_audit_memory(req: AuditMemoryRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    sync_snapshot_to_memory(req.organizationId, snapshot)

    findings = snapshot.get("findings", [])
    controls = {c.get("id"): c for c in snapshot.get("controls", [])}
    control_tests = snapshot.get("controlTests", [])

    # Group findings by controlCode to detect recurring patterns across audits
    by_control: Dict[str, List[Dict[str, Any]]] = {}
    for f in findings:
        c_code = f.get("controlCode")
        if c_code:
            by_control.setdefault(c_code, []).append(f)

    recurring_matches: List[Dict[str, Any]] = []
    cited_ids: List[str] = []

    for c_code, flist in by_control.items():
        if len(flist) >= 2 or any(f.get("isRecurring") for f in flist):
            resolved_hist = [f for f in flist if f.get("remediationStatus") == "Resolved"]
            open_curr = [f for f in flist if f.get("remediationStatus") != "Resolved"]
            historical = resolved_hist[0] if resolved_hist else flist[-1]
            current = open_curr[0] if open_curr else flist[0]

            ctrl_obj = next((c for c in controls.values() if c.get("code") == c_code), {})
            tests_for_ctrl = [t for t in control_tests if t.get("controlId") == ctrl_obj.get("id")]

            explanation = (
                f"Persistent Audit Memory identified a recurring pattern on {c_code} ({ctrl_obj.get('name', 'Control')}): "
                f"Historical finding {historical.get('code')} ('{historical.get('title')}') was previously marked "
                f"'{historical.get('remediationStatus')}'. Current record {current.get('code')} ('{current.get('title')}') "
                f"shows similar control exceptions across {len(tests_for_ctrl)} recorded test cycle(s)."
            )
            cited = sorted(set([str(f.get("code")) for f in flist if f.get("code")] + [c_code]))
            cited_ids.extend(cited)
            recurring_matches.append(
                {
                    "controlCode": c_code,
                    "controlName": ctrl_obj.get("name", c_code),
                    "controlId": ctrl_obj.get("id"),
                    "historicalFindingCode": historical.get("code"),
                    "historicalStatus": historical.get("remediationStatus"),
                    "currentFindingCode": current.get("code"),
                    "currentStatus": current.get("remediationStatus"),
                    "similarityScore": 0.91,
                    "explanation": explanation,
                    "recommendedAction": (
                        f"Do not conflate historical {historical.get('code')} with current {current.get('code')}; "
                        f"execute targeted root-cause re-testing on {c_code} with fresh sample evidence."
                    ),
                    "citedRecords": cited,
                }
            )

    rag_hits = vector_store.query(
        req.organizationId,
        req.queryContext or (req.targetAudit or {}).get("title", "recurring control failure"),
        top_k=4,
    )

    mode = "demo_deterministic"
    summary = (
        f"Audit Memory scanned {len(findings)} historical & active findings across {len(controls)} controls "
        f"and detected {len(recurring_matches)} recurring failure chain(s)."
    )

    if is_gemini_configured() and recurring_matches:
        llm_out = generate_with_gemini(
            "You are AUDITIQ Audit Memory Agent. Distinguish clearly between resolved historical findings and active recurring failures. Cite exact codes.",
            f"Summarize these grounded recurring matches in 3 sentences:\n{recurring_matches[:3]}",
        )
        if llm_out:
            mode = "gemini_live"
            summary = llm_out

    return {
        "mode": mode,
        "summary": summary,
        "recurringMatches": recurring_matches,
        "ragContextHits": rag_hits,
        "citedRecordIds": sorted(set(cited_ids)),
    }
