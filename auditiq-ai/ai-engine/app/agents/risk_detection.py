from datetime import datetime, timezone
from typing import Any, Dict, List

from app.memory.audit_memory_store import recall_for_audit_context
from app.schemas.contracts import RiskDetectionRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


async def run_risk_detection(req: RiskDetectionRequest) -> Dict[str, Any]:
    snapshot = req.snapshot
    controls = snapshot.get("controls", [])
    findings = snapshot.get("findings", [])
    tasks = snapshot.get("remediationTasks", [])
    evidence = snapshot.get("evidence", [])
    now = datetime.now(timezone.utc)

    # Recall historical risk assessments & recurring failure memories from Hindsight
    hindsight_recall = await recall_for_audit_context(
        organization_id=req.organizationId,
        query="Recurring control failures, high risk assessments, and unresolved remediation exposures",
    )
    recalled_memories = hindsight_recall.get("results", [])
    hindsight_ops = [{k: v for k, v in hindsight_recall.items() if k != "results"}]

    recommendations: List[Dict[str, Any]] = []

    recurring = [f for f in findings if f.get("isRecurring")]
    if recurring:
        hindsight_note = (
            f" Corroborated by {len(recalled_memories)} recalled Hindsight memory record(s)."
            if recalled_memories
            else ""
        )
        recommendations.append(
            {
                "title": f"Recurring Control Failure Pattern ({len(recurring)} Findings)",
                "riskLevel": "Critical",
                "reasoning": (
                    f"Audit Memory shows findings {', '.join(f.get('code', '') for f in recurring)} "
                    f"re-emerged after prior closure, indicating systemic remediation gaps.{hindsight_note}"
                ),
                "supportingRecords": [
                    {
                        "recordType": "Finding",
                        "recordCode": f.get("code"),
                        "summary": f.get("title"),
                    }
                    for f in recurring[:5]
                ],
                "confidenceLevel": 0.92,
                "recommendedNextStep": "Escalate to Chief Audit Executive and mandate independent verification testing.",
            }
        )

    ineffective = [c for c in controls if c.get("status") in ("Ineffective", "Not Tested")]
    if ineffective:
        recommendations.append(
            {
                "title": f"{len(ineffective)} Controls Ineffective or Never Tested",
                "riskLevel": "High",
                "reasoning": "Ineffective or untested controls leave mapped compliance requirements and residual risks exposed.",
                "supportingRecords": [
                    {
                        "recordType": "Control",
                        "recordCode": c.get("code"),
                        "summary": f"{c.get('name')} ({c.get('status')})",
                    }
                    for c in ineffective[:5]
                ],
                "confidenceLevel": 0.89,
                "recommendedNextStep": "Schedule immediate control walkthroughs and collect fresh operational evidence.",
            }
        )

    covered_controls = set()
    for e in evidence:
        if e.get("validationStatus") not in ("Rejected", "Expired"):
            for cid in e.get("controlIds", []):
                covered_controls.add(cid)
    missing_ev_ctrls = [c for c in controls if c.get("id") not in covered_controls]
    if missing_ev_ctrls:
        recommendations.append(
            {
                "title": f"Missing Audit Evidence for {len(missing_ev_ctrls)} Control(s)",
                "riskLevel": "Medium",
                "reasoning": "Controls without non-expired evidence cannot substantiate operating effectiveness during external audit.",
                "supportingRecords": [
                    {
                        "recordType": "Control",
                        "recordCode": c.get("code"),
                        "summary": c.get("name"),
                    }
                    for c in missing_ev_ctrls[:5]
                ],
                "confidenceLevel": 0.95,
                "recommendedNextStep": "Notify Control Owners to upload validated evidence artifacts.",
            }
        )

    overdue_tasks = [
        t
        for t in tasks
        if t.get("status") != "Resolved"
        and (
            t.get("status") == "Overdue"
            or (t.get("dueDate") and str(t.get("dueDate"))[:10] < now.strftime("%Y-%m-%d"))
        )
    ]
    if overdue_tasks:
        recommendations.append(
            {
                "title": f"{len(overdue_tasks)} Overdue Remediation Task(s)",
                "riskLevel": "High",
                "reasoning": "Delayed remediation extends the exposure window for open audit findings.",
                "supportingRecords": [
                    {
                        "recordType": "RemediationTask",
                        "recordCode": t.get("code"),
                        "summary": t.get("title"),
                    }
                    for t in overdue_tasks[:5]
                ],
                "confidenceLevel": 0.94,
                "recommendedNextStep": "Review blockers with assigned owners and escalate past-due items.",
            }
        )

    mode = "demo_deterministic"
    if is_gemini_configured() and recommendations:
        llm_out = generate_with_gemini(
            "You are AUDITIQ Risk Detection Agent. Provide concise executive prioritization without inventing records.",
            f"Prioritize these grounded risk findings in 2 sentences: {[r['title'] for r in recommendations]}",
        )
        if llm_out:
            mode = "gemini_live"
            recommendations[0]["reasoning"] = f"{recommendations[0]['reasoning']} | AI Synthesis: {llm_out}"

    return {
        "mode": mode,
        "recommendations": recommendations,
        "recalledMemories": recalled_memories,
        "hindsightOperations": hindsight_ops,
    }
