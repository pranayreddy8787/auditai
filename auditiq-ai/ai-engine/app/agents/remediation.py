from typing import Any, Dict
from app.schemas.contracts import ComplianceIntelligenceRequest, RemediationRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


def run_compliance_intelligence(req: ComplianceIntelligenceRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    updates = snapshot.get("regulatoryUpdates", [])
    target = next((u for u in updates if u.get("id") == req.regulatoryUpdateId), None)
    if not target and updates:
        target = updates[0]

    controls = snapshot.get("controls", [])
    policies = snapshot.get("policies", [])
    needs_rev = [p for p in policies if p.get("status") == "Needs Revision"]

    affected_controls = [c.get("code") for c in controls[:4]]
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

    return {
        "mode": mode,
        "summary": summary,
        "affectedControls": affected_controls,
        "policyMismatches": [f"{p.get('code')}: {p.get('title')}" for p in needs_rev],
        "recommendations": [
            "Map affected regulatory requirement to control testing procedures.",
            "Schedule policy revision review for items marked 'Needs Revision'.",
        ],
    }


def run_remediation_agent(req: RemediationRequest) -> Dict[str, Any]:
    f = req.finding
    severity = f.get("severity", "High")
    ctrl = f.get("controlCode") or "Control"
    mode = "demo_deterministic"

    summary = (
        f"Drafted human-reviewable remediation plan for {f.get('code')} ({ctrl}). "
        f"Addresses root cause: {f.get('rootCause')}. Requires Audit/Compliance Manager approval before execution closure."
    )

    if is_gemini_configured():
        llm_out = generate_with_gemini(
            "You are AUDITIQ Remediation Agent. Draft actionable remediation plans. Never auto-close findings.",
            f"Draft a 2-sentence corrective action summary for finding {f}.",
        )
        if llm_out:
            mode = "gemini_live"
            summary = llm_out[:500]

    return {
        "mode": mode,
        "correctiveActionSummary": summary,
        "suggestedTasks": [
            {
                "title": f"Implement technical guardrail for {f.get('code')} ({ctrl})",
                "description": f"Address root cause '{f.get('rootCause')}' and enforce automated drift/exception blocking.",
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
