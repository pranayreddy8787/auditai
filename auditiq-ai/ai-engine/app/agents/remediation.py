from typing import Any, Dict, List

from app.memory.audit_memory_store import recall_for_audit_context, retain_grc_record
from app.schemas.contracts import ComplianceIntelligenceRequest, RemediationRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


async def run_compliance_intelligence(req: ComplianceIntelligenceRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    updates = snapshot.get("regulatoryUpdates", [])
    target = next((u for u in updates if u.get("id") == req.regulatoryUpdateId), None)
    if not target and updates:
        target = updates[0]

    controls = snapshot.get("controls", [])
    policies = snapshot.get("policies", [])
    needs_rev = [p for p in policies if p.get("status") == "Needs Revision"]
    affected_controls = [c.get("code") for c in controls[:4]]

    recall_op = await recall_for_audit_context(
        organization_id=req.organizationId,
        query=f"Previous regulatory impacts and policy mismatches for {target.get('frameworkCode') if target else 'compliance'}",
    )
    hindsight_ops: List[Dict[str, Any]] = [{k: v for k, v in recall_op.items() if k != "results"}]

    mode = "demo_deterministic"
    summary = (
        f"Analyzed regulatory item {target.get('code') if target else 'input text'} "
        f"({target.get('frameworkCode') if target else 'Multi-Framework'}) against {len(controls)} controls and {len(policies)} policies."
    )

    if is_gemini_configured():
        llm_out = generate_with_gemini(
            "You are AUDITIQ Compliance Intelligence Agent. Never fabricate regulatory citations.",
            f"Assess impact of regulatory update {target} on policies {[p.get('title') for p in policies]}.",
        )
        if llm_out:
            mode = "gemini_live"
            summary = llm_out[:600]

    if target:
        retain_op = await retain_grc_record(
            organization_id=req.organizationId,
            category="regulatory_impact",
            content=(
                f"Regulatory Update {target.get('code')} ({target.get('frameworkCode')}): "
                f"{target.get('title')}. Requirement: {target.get('affectedRequirement')}. "
                f"Summary: {summary}"
            ),
            record_code=target.get("code"),
            control_code=affected_controls[0] if affected_controls else None,
            extra_metadata={"frameworkCode": str(target.get("frameworkCode", ""))},
        )
        hindsight_ops.append(retain_op)

    return {
        "mode": mode,
        "summary": summary,
        "affectedControls": affected_controls,
        "policyMismatches": [f"{p.get('code')}: {p.get('title')}" for p in needs_rev],
        "recalledMemories": recall_op.get("results", []),
        "hindsightOperations": hindsight_ops,
        "recommendations": [
            "Map affected regulatory requirement to control testing procedures.",
            "Schedule policy revision review for items marked 'Needs Revision'.",
        ],
    }


async def run_remediation_agent(req: RemediationRequest) -> Dict[str, Any]:
    f = req.finding
    severity = f.get("severity", "High")
    ctrl = f.get("controlCode") or "Control"

    # Recall past remediation outcomes for this control from Hindsight
    recall_op = await recall_for_audit_context(
        organization_id=req.organizationId,
        query=f"Prior remediation actions and root causes for {ctrl} and {f.get('code')}",
        control_codes=[ctrl] if f.get("controlCode") else None,
    )
    recalled_memories = recall_op.get("results", [])
    hindsight_ops = [{k: v for k, v in recall_op.items() if k != "results"}]

    historical_context = (
        f" Informed by {len(recalled_memories)} recalled Hindsight remediation/finding memory record(s)."
        if recalled_memories
        else ""
    )

    mode = "demo_deterministic"
    summary = (
        f"Drafted human-reviewable remediation plan for {f.get('code')} ({ctrl}). "
        f"Addresses root cause: {f.get('rootCause')}.{historical_context} "
        f"Requires Audit/Compliance Manager approval before execution closure."
    )

    if is_gemini_configured():
        llm_out = generate_with_gemini(
            "You are AUDITIQ Remediation Agent. Draft actionable remediation plans using historical context. Never auto-close findings.",
            f"Finding: {f}\nRecalled Hindsight history: {recalled_memories[:3]}\nDraft a 2-sentence corrective action summary.",
        )
        if llm_out:
            mode = "gemini_live"
            summary = llm_out[:500]

    return {
        "mode": mode,
        "correctiveActionSummary": summary,
        "recalledMemories": recalled_memories,
        "hindsightOperations": hindsight_ops,
        "suggestedTasks": [
            {
                "title": f"Implement technical guardrail for {f.get('code')} ({ctrl})",
                "description": (
                    f"Address root cause '{f.get('rootCause')}' and enforce automated drift/exception blocking."
                    + (
                        f" Prevent recurrence of prior memory issue: {(recalled_memories[0].get('text') or '')[:120]}"
                        if recalled_memories
                        else ""
                    )
                ),
                "priority": severity,
                "dueInDays": 14 if severity == "Critical" else 30,
                "validationChecklist": [
                    "Remediation configuration deployed and verified by Control Owner",
                    "Fresh operational evidence uploaded to Evidence Repository",
                    "Independent Auditor sample re-test completed with 0 exceptions",
                ],
            }
        ],
    }
