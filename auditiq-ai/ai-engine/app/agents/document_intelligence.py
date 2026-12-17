import json
import re
from typing import Any, Dict, List
from app.document_processing.extractor import extract_document_content
from app.rag.vector_store import vector_store
from app.schemas.contracts import DocumentIntelligenceRequest
from app.services.gemini_client import generate_with_gemini, is_gemini_configured


def run_document_intelligence(req: DocumentIntelligenceRequest) -> Dict[str, Any]:
    extracted = extract_document_content(req.fileName, req.fileBase64)
    text = extracted["text"]
    metadata = extracted["metadata"]

    # Index document chunks into RAG store for persistent memory retrieval
    if text:
        chunk_size = 1500
        chunks = [text[i : i + chunk_size] for i in range(0, min(len(text), 9000), chunk_size)]
        docs = [
            {
                "id": f"ev_{req.fileName}_{idx}",
                "text": chunk,
                "metadata": {"type": "Evidence", "fileName": req.fileName, "chunk": idx},
            }
            for idx, chunk in enumerate(chunks)
        ]
        vector_store.upsert_documents(req.organizationId, docs)

    extracted_findings: List[Dict[str, Any]] = []
    # Heuristic extraction of finding lines from audit reports
    for line in text.splitlines():
        if re.search(r"(finding|gap|exception|deficiency|non-compliance|failed)\s*:", line, re.IGNORECASE):
            cleaned = re.sub(r"^[^:]+:\s*", "", line).strip()
            if len(cleaned) > 10:
                ctrl_match = re.search(r"\bCTRL-\d{3}\b", line, re.IGNORECASE)
                extracted_findings.append(
                    {
                        "title": cleaned[:110],
                        "description": f"Extracted from {req.fileName}: {cleaned}",
                        "severity": "High" if "critical" not in line.lower() else "Critical",
                        "controlCode": ctrl_match.group(0).upper()
                        if ctrl_match
                        else (metadata["detectedControlRefs"][0] if metadata["detectedControlRefs"] else None),
                    }
                )

    if req.isHistoricalAuditReport and not extracted_findings and len(text) > 40:
        extracted_findings.append(
            {
                "title": f"Historical Audit Observation from {req.fileName}",
                "description": text[:280],
                "severity": "High",
                "controlCode": metadata["detectedControlRefs"][0]
                if metadata["detectedControlRefs"]
                else None,
            }
        )

    mode = "demo_deterministic"
    summary = (
        f"Extracted {len(text)} characters across {metadata['pageCount']} page(s) from '{req.fileName}'. "
        f"Detected control refs: {', '.join(metadata['detectedControlRefs']) or 'None'}. "
        f"Identified {len(extracted_findings)} finding reference(s)."
    )

    if is_gemini_configured() and text:
        prompt = (
            f"Analyze this audit/evidence document ({req.fileName}). Return concise JSON with keys: "
            f"summary (string), missingElements (array of strings), relevant (bool), sufficient (bool).\n\n"
            f"Document excerpt:\n{text[:4500]}"
        )
        llm_out = generate_with_gemini(
            "You are AUDITIQ Document Intelligence Agent. Never invent findings or approve compliance autonomously.",
            prompt,
        )
        if llm_out:
            mode = "gemini_live"
            try:
                match = re.search(r"\{.*\}", llm_out, re.DOTALL)
                if match:
                    parsed = json.loads(match.group(0))
                    summary = parsed.get("summary", summary)
            except Exception:
                summary = llm_out[:500]

    relevant = bool(metadata["detectedControlRefs"] or len(text) > 80)
    sufficient = len(text) >= 200
    missing_elements = []
    if not metadata["detectedDates"]:
        missing_elements.append("No explicit test/effective date detected in text.")
    if not metadata["detectedControlRefs"]:
        missing_elements.append("No explicit CTRL-XXX identifier referenced in document.")
    if len(text) < 200:
        missing_elements.append("Extracted text is short; verify attached artifact manually.")

    return {
        "mode": mode,
        "extractedText": text,
        "metadata": {
            **metadata,
            "detectedFindingsCount": len(extracted_findings),
        },
        "extractedJson": {
            "controls": metadata["detectedControlRefs"],
            "audits": metadata["detectedAuditRefs"],
            "dates": metadata["detectedDates"],
            "findings": extracted_findings,
        },
        "evaluation": {
            "relevant": relevant,
            "sufficient": sufficient,
            "confidence": 0.86 if relevant and sufficient else 0.68,
            "summary": summary,
            "missingElements": missing_elements,
        },
        "promptInjectionDetected": extracted["promptInjectionDetected"],
    }
