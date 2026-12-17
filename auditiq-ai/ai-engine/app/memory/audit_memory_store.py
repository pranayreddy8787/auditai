from typing import Any, Dict, List, Optional

from app.memory.hindsight_service import (
    bank_id_for_org,
    check_hindsight_health,
    recall_audit_memory,
    reflect_audit_memory,
    retain_audit_memory,
)


async def retain_grc_record(
    organization_id: str,
    category: str,
    content: str,
    record_code: Optional[str] = None,
    control_code: Optional[str] = None,
    audit_code: Optional[str] = None,
    timestamp: Optional[str] = None,
    extra_metadata: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """
    Delegates persistent GRC agent memory retention exclusively to Hindsight.
    """
    metadata: Dict[str, str] = {}
    if record_code:
        metadata["recordCode"] = record_code
    if control_code:
        metadata["controlCode"] = control_code
    if audit_code:
        metadata["auditCode"] = audit_code
    if extra_metadata:
        metadata.update({k: str(v) for k, v in extra_metadata.items() if v is not None})

    tags: List[str] = []
    entities: List[Dict[str, str]] = []
    if control_code:
        tags.append(f"control:{control_code}")
        entities.append({"text": control_code, "type": "Control"})
    if audit_code:
        tags.append(f"audit:{audit_code}")
        entities.append({"text": audit_code, "type": "Audit"})
    if record_code:
        tags.append(f"record:{record_code}")
        entities.append({"text": record_code, "type": "Record"})

    return await retain_audit_memory(
        organization_id=organization_id,
        category=category,
        content=content,
        document_id=record_code,
        timestamp=timestamp,
        metadata=metadata,
        entities=entities or None,
        tags=tags,
    )


async def recall_for_audit_context(
    organization_id: str,
    query: str,
    control_codes: Optional[List[str]] = None,
    audit_code: Optional[str] = None,
    max_tokens: int = 4096,
) -> Dict[str, Any]:
    tags: List[str] = []
    if control_codes:
        tags.extend([f"control:{c}" for c in control_codes if c])
    elif audit_code:
        # Only filter by audit tag when recalling a specific audit without control-level cross-audit lookup
        pass

    return await recall_audit_memory(
        organization_id=organization_id,
        query=query,
        tags=tags or None,
        max_tokens=max_tokens,
    )


__all__ = [
    "bank_id_for_org",
    "check_hindsight_health",
    "retain_grc_record",
    "recall_for_audit_context",
    "reflect_audit_memory",
]
