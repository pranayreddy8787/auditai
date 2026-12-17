import os
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from hindsight_client import Hindsight

ALLOWED_RETENTION_CATEGORIES = {
    "historical_audit_report",
    "audit_summary",
    "control_test_result",
    "audit_finding",
    "remediation_outcome",
    "risk_assessment",
    "regulatory_impact",
    "evidence_reference",
}

_INITIALIZED_BANKS: set[str] = set()


def get_hindsight_config() -> Dict[str, Any]:
    base_url = os.getenv("HINDSIGHT_BASE_URL", "").strip().rstrip("/")
    api_key = os.getenv("HINDSIGHT_API_KEY", "").strip() or None
    budget = os.getenv("HINDSIGHT_RECALL_BUDGET", "mid").strip() or "mid"
    return {
        "configured": bool(base_url),
        "baseUrl": base_url or None,
        "hasApiKey": bool(api_key),
        "budget": budget if budget in ("low", "mid", "high") else "mid",
    }


def bank_id_for_org(organization_id: str) -> str:
    """
    Produces a deterministic, tenant-isolated Hindsight bank_id per organization.
    """
    safe_org = re.sub(r"[^a-zA-Z0-9_-]", "_", (organization_id or "").strip())
    if not safe_org:
        raise ValueError("organization_id is required for multi-tenant Hindsight bank isolation.")
    return f"auditiq_org_{safe_org}"


def should_retain_memory(category: str, content: str) -> bool:
    """
    Memory retention policy: retain only high-signal GRC events (never ephemeral chat noise).
    """
    if category not in ALLOWED_RETENTION_CATEGORIES:
        return False
    return bool(content and len(content.strip()) >= 15)


def _create_client() -> Optional[Hindsight]:
    cfg = get_hindsight_config()
    if not cfg["configured"]:
        return None
    return Hindsight(
        base_url=cfg["baseUrl"],
        api_key=os.getenv("HINDSIGHT_API_KEY", "").strip() or None,
        timeout=20.0,
        max_attempts=2,
    )


async def check_hindsight_health() -> Dict[str, Any]:
    cfg = get_hindsight_config()
    if not cfg["configured"]:
        return {
            "status": "not_configured",
            "configured": False,
            "baseUrl": None,
            "message": "HINDSIGHT_BASE_URL is not configured. Set HINDSIGHT_BASE_URL (and HINDSIGHT_API_KEY if required) to enable persistent Hindsight memory.",
        }

    import httpx

    started = time.perf_counter()
    try:
        headers = {}
        api_key = os.getenv("HINDSIGHT_API_KEY", "").strip()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        async with httpx.AsyncClient(timeout=5.0) as http:
            resp = await http.get(f"{cfg['baseUrl']}/health", headers=headers)
            latency_ms = round((time.perf_counter() - started) * 1000, 1)
            if resp.status_code < 400:
                return {
                    "status": "available",
                    "configured": True,
                    "baseUrl": cfg["baseUrl"],
                    "latencyMs": latency_ms,
                    "details": resp.json() if "application/json" in resp.headers.get("content-type", "") else resp.text[:200],
                }
            return {
                "status": "unavailable",
                "configured": True,
                "baseUrl": cfg["baseUrl"],
                "latencyMs": latency_ms,
                "error": f"HTTP {resp.status_code}: {resp.text[:200]}",
            }
    except Exception as exc:
        return {
            "status": "unavailable",
            "configured": True,
            "baseUrl": cfg["baseUrl"],
            "error": str(exc),
        }


async def ensure_org_bank(client: Hindsight, organization_id: str) -> str:
    bank_id = bank_id_for_org(organization_id)
    cfg = get_hindsight_config()
    cache_key = f"{cfg['baseUrl']}::{bank_id}"
    if cache_key in _INITIALIZED_BANKS:
        return bank_id

    await client.acreate_bank(
        bank_id=bank_id,
        name=f"AUDITIQ Organization Memory ({organization_id})",
        retain_mission=(
            "Extract and preserve structured GRC audit facts: control IDs (CTRL-XXX), "
            "audit codes (AUD-YYYY-XXX), finding codes (FND-XXX), testing dates, test outcomes, "
            "exceptions, evidence references, owners, root causes, and remediation resolutions."
        ),
        reflect_mission=(
            "Analyze historical audit memory strictly from retained organizational evidence. "
            "Distinguish resolved historical findings from active recurring failures and cite exact source codes."
        ),
        enable_observations=True,
    )
    _INITIALIZED_BANKS.add(cache_key)
    return bank_id


async def retain_audit_memory(
    organization_id: str,
    category: str,
    content: str,
    document_id: Optional[str] = None,
    timestamp: Optional[str] = None,
    metadata: Optional[Dict[str, str]] = None,
    entities: Optional[List[Dict[str, str]]] = None,
    tags: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Retains a high-signal GRC memory record into the organization's isolated Hindsight bank.
    Never simulates success when Hindsight is unconfigured or unavailable.
    """
    if not should_retain_memory(category, content):
        return {
            "operation": "retain",
            "retained": False,
            "hindsightStatus": "skipped_policy",
            "reason": f"Category '{category}' or content did not meet retention policy criteria.",
        }

    client = _create_client()
    if client is None:
        return {
            "operation": "retain",
            "retained": False,
            "hindsightStatus": "not_configured",
            "bankId": bank_id_for_org(organization_id),
            "error": "HINDSIGHT_BASE_URL is not configured.",
        }

    started = time.perf_counter()
    bank_id = bank_id_for_org(organization_id)
    try:
        await ensure_org_bank(client, organization_id)

        merged_metadata: Dict[str, str] = {
            "organizationId": str(organization_id),
            "category": category,
            "retainedAt": datetime.now(timezone.utc).isoformat(),
        }
        if metadata:
            for k, v in metadata.items():
                if v is not None:
                    merged_metadata[str(k)] = str(v)

        org_tag = f"org:{organization_id}"
        cat_tag = f"category:{category}"
        merged_tags = sorted(set([org_tag, cat_tag, *(tags or [])]))

        resp = await client.aretain(
            bank_id=bank_id,
            content=content,
            timestamp=timestamp,
            context=category,
            document_id=document_id,
            metadata=merged_metadata,
            entities=entities,
            tags=merged_tags,
        )
        return {
            "operation": "retain",
            "retained": bool(resp.success),
            "hindsightStatus": "ok" if resp.success else "failed",
            "bankId": resp.bank_id or bank_id,
            "itemsCount": resp.items_count,
            "documentId": document_id,
            "category": category,
            "tags": merged_tags,
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    except Exception as exc:
        return {
            "operation": "retain",
            "retained": False,
            "hindsightStatus": "error",
            "bankId": bank_id,
            "documentId": document_id,
            "category": category,
            "error": str(exc),
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    finally:
        await client.aclose()


async def recall_audit_memory(
    organization_id: str,
    query: str,
    tags: Optional[List[str]] = None,
    max_tokens: int = 4096,
    budget: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Recalls historical audit memories strictly from the organization's isolated Hindsight bank.
    Enforces org tag and metadata defense-in-depth checks.
    """
    cfg = get_hindsight_config()
    client = _create_client()
    if client is None:
        return {
            "operation": "recall",
            "recalled": False,
            "hindsightStatus": "not_configured",
            "bankId": bank_id_for_org(organization_id),
            "results": [],
            "error": "HINDSIGHT_BASE_URL is not configured.",
        }

    started = time.perf_counter()
    bank_id = bank_id_for_org(organization_id)
    org_tag = f"org:{organization_id}"
    query_tags = sorted(set(tags)) if tags else [org_tag]
    try:
        resp = await client.arecall(
            bank_id=bank_id,
            query=query,
            max_tokens=max_tokens,
            budget=budget or cfg["budget"],
            tags=query_tags,
            tags_match="any",
            include_entities=True,
            include_chunks=True,
        )

        # Defense-in-depth tenant isolation filter
        isolated_results: List[Dict[str, Any]] = []
        for item in resp.results or []:
            item_meta = item.metadata or {}
            item_tags = item.tags or []
            meta_org = item_meta.get("organizationId")
            if meta_org and meta_org != str(organization_id):
                continue
            if item_tags and not any(t == org_tag for t in item_tags) and not meta_org:
                continue

            isolated_results.append(
                {
                    "id": item.id,
                    "text": item.text,
                    "type": item.type,
                    "context": item.context,
                    "documentId": item.document_id or item_meta.get("recordCode"),
                    "occurredStart": item.occurred_start.isoformat()
                    if hasattr(item.occurred_start, "isoformat")
                    else item.occurred_start,
                    "mentionedAt": item.mentioned_at.isoformat()
                    if hasattr(item.mentioned_at, "isoformat")
                    else item.mentioned_at,
                    "metadata": item_meta,
                    "tags": item_tags,
                }
            )

        return {
            "operation": "recall",
            "recalled": True,
            "hindsightStatus": "ok",
            "bankId": bank_id,
            "query": query,
            "count": len(isolated_results),
            "results": isolated_results,
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    except Exception as exc:
        return {
            "operation": "recall",
            "recalled": False,
            "hindsightStatus": "error",
            "bankId": bank_id,
            "query": query,
            "results": [],
            "error": str(exc),
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    finally:
        await client.aclose()


async def reflect_audit_memory(
    organization_id: str,
    query: str,
    context: Optional[str] = None,
    tags: Optional[List[str]] = None,
) -> Dict[str, Any]:
    client = _create_client()
    if client is None:
        return {
            "operation": "reflect",
            "reflected": False,
            "hindsightStatus": "not_configured",
            "bankId": bank_id_for_org(organization_id),
            "text": None,
            "error": "HINDSIGHT_BASE_URL is not configured.",
        }

    started = time.perf_counter()
    bank_id = bank_id_for_org(organization_id)
    org_tag = f"org:{organization_id}"
    query_tags = sorted(set([org_tag, *(tags or [])]))
    try:
        resp = await client.areflect(
            bank_id=bank_id,
            query=query,
            budget="low",
            context=context,
            tags=query_tags,
            tags_match="any",
            include_facts=True,
        )
        return {
            "operation": "reflect",
            "reflected": True,
            "hindsightStatus": "ok",
            "bankId": bank_id,
            "text": resp.text,
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    except Exception as exc:
        return {
            "operation": "reflect",
            "reflected": False,
            "hindsightStatus": "error",
            "bankId": bank_id,
            "text": None,
            "error": str(exc),
            "latencyMs": round((time.perf_counter() - started) * 1000, 1),
        }
    finally:
        await client.aclose()
