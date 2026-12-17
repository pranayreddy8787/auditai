from typing import Any, Dict, List
from app.rag.vector_store import vector_store


def sync_snapshot_to_memory(org_id: str, snapshot: Dict[str, Any]) -> int:
    docs: List[Dict[str, Any]] = []
    for f in snapshot.get("findings", []):
        docs.append(
            {
                "id": f"finding_{f.get('code')}",
                "text": (
                    f"Finding {f.get('code')}: {f.get('title')} | Severity: {f.get('severity')} | "
                    f"Status: {f.get('remediationStatus')} | Control: {f.get('controlCode')} | "
                    f"Root Cause: {f.get('rootCause')} | Corrective Action: {f.get('correctiveAction')}"
                ),
                "metadata": {"type": "Finding", "code": str(f.get("code", ""))},
            }
        )
    for c in snapshot.get("controls", []):
        docs.append(
            {
                "id": f"control_{c.get('code')}",
                "text": (
                    f"Control {c.get('code')}: {c.get('name')} | Category: {c.get('category')} | "
                    f"Status: {c.get('status')} | Owner: {c.get('ownerName')}"
                ),
                "metadata": {"type": "Control", "code": str(c.get("code", ""))},
            }
        )
    for a in snapshot.get("audits", []):
        docs.append(
            {
                "id": f"audit_{a.get('code')}",
                "text": (
                    f"Audit {a.get('code')}: {a.get('title')} | Status: {a.get('status')} | "
                    f"Scope: {a.get('scope')}"
                ),
                "metadata": {"type": "Audit", "code": str(a.get("code", ""))},
            }
        )
    if docs:
        vector_store.upsert_documents(org_id, docs)
    return len(docs)
