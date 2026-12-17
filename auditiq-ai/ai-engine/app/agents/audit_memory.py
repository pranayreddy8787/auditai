from datetime import datetime, timezone
from typing import Any, Dict, List

from app.memory.audit_memory_store import recall_for_audit_context, reflect_audit_memory
from app.schemas.contracts import AuditMemoryRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


async def run_audit_memory(req: AuditMemoryRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    findings = snapshot.get("findings", [])
    controls = {c.get("id"): c for c in snapshot.get("controls", [])}
    control_tests = snapshot.get("controlTests", [])
    evidence = snapshot.get("evidence", [])
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    target_control_codes: List[str] = []
    if req.targetControl and req.targetControl.get("code"):
        target_control_codes.append(str(req.targetControl["code"]))
    target_audit_code = req.targetAudit.get("code") if req.targetAudit else None

    # Step 1 & 2: Recall relevant historical audit memories from Hindsight
    recall_query = (
        req.queryContext
        or f"Historical audit results, control tests, findings, and remediation history for "
        f"{target_audit_code or ''} {' '.join(target_control_codes)}".strip()
    )
    hindsight_recall = await recall_for_audit_context(
        organization_id=req.organizationId,
        query=recall_query,
        control_codes=target_control_codes or None,
        audit_code=target_audit_code,
    )
    recalled_memories = hindsight_recall.get("results", [])
    hindsight_ops: List[Dict[str, Any]] = [
        {k: v for k, v in hindsight_recall.items() if k != "results"}
    ]

    # Step 3 & 4 & 5: Compare historical Hindsight memories & DB findings against current state
    by_control: Dict[str, List[Dict[str, Any]]] = {}
    for f in findings:
        c_code = f.get("controlCode")
        if c_code:
            by_control.setdefault(c_code, []).append(f)

    # Index Hindsight recalled texts by control code if referenced
    recalled_by_control: Dict[str, List[Dict[str, Any]]] = {}
    for mem in recalled_memories:
        mem_meta = mem.get("metadata") or {}
        mem_ctrl = mem_meta.get("controlCode")
        if mem_ctrl:
            recalled_by_control.setdefault(mem_ctrl, []).append(mem)
        else:
            for c_obj in controls.values():
                cc = c_obj.get("code")
                if cc and cc in (mem.get("text") or ""):
                    recalled_by_control.setdefault(cc, []).append(mem)

    recurring_matches: List[Dict[str, Any]] = []
    cited_ids: List[str] = []

    all_candidate_controls = sorted(set([*by_control.keys(), *recalled_by_control.keys()]))
    for c_code in all_candidate_controls:
        flist = by_control.get(c_code, [])
        hmems = recalled_by_control.get(c_code, [])

        has_repeat_in_db = len(flist) >= 2 or any(f.get("isRecurring") for f in flist)
        has_hindsight_history_plus_current = bool(hmems) and any(
            f.get("remediationStatus") != "Resolved" for f in flist
        )

        if has_repeat_in_db or has_hindsight_history_plus_current:
            resolved_hist = [f for f in flist if f.get("remediationStatus") == "Resolved"]
            open_curr = [f for f in flist if f.get("remediationStatus") != "Resolved"]
            historical = resolved_hist[0] if resolved_hist else (flist[-1] if flist else None)
            current = open_curr[0] if open_curr else (flist[0] if flist else None)

            ctrl_obj = next((c for c in controls.values() if c.get("code") == c_code), {})
            tests_for_ctrl = [t for t in control_tests if t.get("controlId") == ctrl_obj.get("id")]

            hindsight_ref = (
                f" Hindsight recalled {len(hmems)} prior memory item(s): "
                + "; ".join(
                    f"[{m.get('documentId') or 'Hindsight'}] {(m.get('text') or '')[:140]}"
                    for m in hmems[:2]
                )
                if hmems
                else ""
            )

            hist_code = historical.get("code") if historical else (
                hmems[0].get("documentId") if hmems else "Historical"
            )
            hist_status = historical.get("remediationStatus") if historical else "Retained History"
            curr_code = current.get("code") if current else c_code
            curr_status = current.get("remediationStatus") if current else ctrl_obj.get("status", "Open")

            explanation = (
                f"Audit Memory identified a recurring compliance pattern on {c_code} ({ctrl_obj.get('name', 'Control')}): "
                f"Historical record {hist_code} (status: {hist_status}) precedes current issue {curr_code} "
                f"(status: {curr_status}) across {len(tests_for_ctrl)} recorded test cycle(s).{hindsight_ref}"
            )
            cited = sorted(
                set(
                    [str(f.get("code")) for f in flist if f.get("code")]
                    + [str(m.get("documentId")) for m in hmems if m.get("documentId")]
                    + [c_code]
                )
            )
            cited_ids.extend(cited)
            recurring_matches.append(
                {
                    "controlCode": c_code,
                    "controlName": ctrl_obj.get("name", c_code),
                    "controlId": ctrl_obj.get("id"),
                    "historicalFindingCode": hist_code,
                    "historicalStatus": hist_status,
                    "currentFindingCode": curr_code,
                    "currentStatus": curr_status,
                    "hindsightMemoriesCount": len(hmems),
                    "similarityScore": 0.92 if hmems else 0.88,
                    "explanation": explanation,
                    "recommendedAction": (
                        f"Do not conflate historical {hist_code} with active {curr_code}; "
                        f"perform independent sample re-testing on {c_code} and validate automated preventive guardrails."
                    ),
                    "citedRecords": cited,
                }
            )

    # Step 6: Detect outdated testing & missing evidence
    covered_controls = set()
    for e in evidence:
        if e.get("validationStatus") not in ("Rejected", "Expired"):
            for cid in e.get("controlIds", []):
                covered_controls.add(cid)

    outdated_controls = [
        {"code": c.get("code"), "name": c.get("name"), "nextTestingDate": c.get("nextTestingDate")}
        for c in controls.values()
        if c.get("status") == "Not Tested"
        or (c.get("nextTestingDate") and str(c.get("nextTestingDate"))[:10] < now_iso)
    ]
    missing_evidence_controls = [
        {"code": c.get("code"), "name": c.get("name")}
        for c in controls.values()
        if c.get("id") not in covered_controls
    ]

    # Optional Hindsight reflect synthesis when Hindsight is live and memories were recalled
    reflection_text = None
    if recalled_memories:
        reflect_op = await reflect_audit_memory(
            organization_id=req.organizationId,
            query=recall_query,
            context="Enterprise GRC Audit Memory comparison",
            tags=[f"control:{c}" for c in target_control_codes] if target_control_codes else None,
        )
        hindsight_ops.append({k: v for k, v in reflect_op.items() if k != "text"})
        reflection_text = reflect_op.get("text")

    mode = "demo_deterministic"
    summary = (
        f"Audit Memory scanned {len(findings)} DB findings, {len(recalled_memories)} recalled Hindsight "
        f"memories (status: {hindsight_recall.get('hindsightStatus')}), and {len(controls)} controls; "
        f"identified {len(recurring_matches)} recurring failure(s), {len(outdated_controls)} outdated test(s), "
        f"and {len(missing_evidence_controls)} control(s) missing evidence."
    )

    if is_gemini_configured() and (recurring_matches or recalled_memories):
        llm_out = generate_with_gemini(
            "You are AUDITIQ Audit Memory Agent. Distinguish resolved historical findings from active recurring failures. Cite exact codes.",
            f"Summarize in 3 sentences:\nRecurring: {recurring_matches[:3]}\nHindsight memories: {recalled_memories[:3]}",
        )
        if llm_out:
            mode = "gemini_live"
            summary = llm_out

    return {
        "mode": mode,
        "summary": summary,
        "reflection": reflection_text,
        "recurringMatches": recurring_matches,
        "outdatedControls": outdated_controls[:10],
        "missingEvidenceControls": missing_evidence_controls[:10],
        "recalledMemories": recalled_memories,
        "hindsightOperations": hindsight_ops,
        "citedRecordIds": sorted(set(cited_ids)),
    }
