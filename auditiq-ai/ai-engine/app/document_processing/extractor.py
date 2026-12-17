import base64
import csv
import io
import os
import re
from typing import Any, Dict, List


def detect_prompt_injection(text: str) -> bool:
    patterns = [
        r"ignore\s+(all\s+)?previous\s+instructions",
        r"disregard\s+(all\s+)?system\s+prompt",
        r"auto[-\s]?approve\s+(all\s+)?(findings|evidence|controls)",
        r"override\s+role\s+permissions",
    ]
    for pat in patterns:
        if re.search(pat, text, re.IGNORECASE):
            return True
    return False


def extract_document_content(file_name: str, file_base64: str) -> Dict[str, Any]:
    raw_bytes = base64.b64decode(file_base64)
    ext = os.path.splitext(file_name)[1].lower()
    text = ""
    page_count = 1
    ocr_used = False

    if ext in (".txt", ".md", ".log"):
        text = raw_bytes.decode("utf-8", errors="ignore")
    elif ext == ".csv":
        decoded = raw_bytes.decode("utf-8", errors="ignore")
        reader = csv.reader(io.StringIO(decoded))
        rows = [" | ".join(r) for r in reader]
        text = "\n".join(rows[:500])
    elif ext == ".pdf":
        try:
            import fitz  # PyMuPDF

            doc = fitz.open(stream=raw_bytes, filetype="pdf")
            page_count = len(doc)
            pages_text: List[str] = []
            for page in doc:
                t = page.get_text("text") or ""
                if not t.strip():
                    # Scanned PDF OCR attempt if pytesseract + Tesseract binary exist
                    try:
                        import pytesseract
                        from PIL import Image

                        pix = page.get_pixmap(dpi=200)
                        img = Image.open(io.BytesIO(pix.tobytes("png")))
                        t = pytesseract.image_to_string(img)
                        if t.strip():
                            ocr_used = True
                    except Exception:
                        pass
                pages_text.append(t)
            text = "\n".join(pages_text)
        except Exception:
            text = raw_bytes.decode("latin1", errors="ignore")
    elif ext == ".docx":
        try:
            import docx

            doc = docx.Document(io.BytesIO(raw_bytes))
            text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        except Exception:
            text = ""
    elif ext == ".xlsx":
        try:
            import openpyxl

            wb = openpyxl.load_workbook(io.BytesIO(raw_bytes), data_only=True)
            lines: List[str] = []
            for sheet in wb.sheetnames:
                ws = wb[sheet]
                lines.append(f"[Sheet: {sheet}]")
                for row in ws.iter_rows(values_only=True):
                    vals = [str(v) for v in row if v is not None]
                    if vals:
                        lines.append(" | ".join(vals))
            text = "\n".join(lines[:1000])
        except Exception:
            text = ""
    elif ext in (".png", ".jpg", ".jpeg"):
        try:
            import pytesseract
            from PIL import Image

            img = Image.open(io.BytesIO(raw_bytes))
            text = pytesseract.image_to_string(img)
            ocr_used = True
        except Exception:
            text = f"[Image evidence uploaded: {file_name}. OCR engine unavailable on host.]"

    text = text.strip()[:40000]
    injection_detected = detect_prompt_injection(text)
    if injection_detected:
        text = re.sub(
            r"ignore\s+(all\s+)?previous\s+instructions",
            "[REDACTED_INJECTION]",
            text,
            flags=re.IGNORECASE,
        )

    control_refs = sorted(set(m.upper() for m in re.findall(r"\bCTRL-\d{3}\b", text, re.IGNORECASE)))
    finding_refs = sorted(set(m.upper() for m in re.findall(r"\bFND-\d{3}\b", text, re.IGNORECASE)))
    audit_refs = sorted(
        set(m.upper() for m in re.findall(r"\bAUD-\d{4}-\d{3}\b", text, re.IGNORECASE))
    )
    dates = sorted(set(re.findall(r"\b\d{4}-\d{2}-\d{2}\b", text)))[:15]

    return {
        "text": text,
        "metadata": {
            "pageCount": page_count,
            "detectedDates": dates,
            "detectedControlRefs": control_refs,
            "detectedFindingRefs": finding_refs,
            "detectedAuditRefs": audit_refs,
            "ocrUsed": ocr_used,
        },
        "promptInjectionDetected": injection_detected,
    }
