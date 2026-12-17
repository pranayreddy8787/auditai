import json
import math
import os
import re
from typing import Any, Dict, List


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[a-z0-9\-]{2,}", text.lower())


def _cosine_text_similarity(a: str, b: str) -> float:
    ta = _tokenize(a)
    tb = _tokenize(b)
    if not ta or not tb:
        return 0.0
    freq_a: Dict[str, int] = {}
    freq_b: Dict[str, int] = {}
    for w in ta:
        freq_a[w] = freq_a.get(w, 0) + 1
    for w in tb:
        freq_b[w] = freq_b.get(w, 0) + 1
    dot = sum(freq_a[w] * freq_b.get(w, 0) for w in freq_a)
    norm_a = math.sqrt(sum(v * v for v in freq_a.values()))
    norm_b = math.sqrt(sum(v * v for v in freq_b.values()))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return round(dot / (norm_a * norm_b), 4)


class PersistentAuditVectorStore:
    """
    Hybrid RAG vector store using ChromaDB when available, with automatic
    lightweight persistent JSON+cosine vector fallback for environments
    without native C++ ChromaDB wheels.
    """

    def __init__(self, base_dir: str = "./rag_store"):
        self.base_dir = base_dir
        os.makedirs(self.base_dir, exist_ok=True)
        self._chroma_client = None
        try:
            import chromadb  # type: ignore

            self._chroma_client = chromadb.PersistentClient(path=os.path.join(base_dir, "chroma"))
        except Exception:
            self._chroma_client = None

    def _org_file(self, org_id: str) -> str:
        safe = re.sub(r"[^a-zA-Z0-9_\-]", "_", org_id)
        return os.path.join(self.base_dir, f"{safe}.json")

    def upsert_documents(self, org_id: str, docs: List[Dict[str, Any]]) -> None:
        if self._chroma_client is not None:
            try:
                col = self._chroma_client.get_or_create_collection(name=f"auditiq_{org_id[:24]}")
                col.upsert(
                    ids=[d["id"] for d in docs],
                    documents=[d["text"] for d in docs],
                    metadatas=[d.get("metadata", {}) for d in docs],
                )
                return
            except Exception:
                pass

        path = self._org_file(org_id)
        existing: Dict[str, Dict[str, Any]] = {}
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                existing = json.load(f)
        for d in docs:
            existing[d["id"]] = d
        with open(path, "w", encoding="utf-8") as f:
            json.dump(existing, f, indent=2)

    def query(self, org_id: str, query_text: str, top_k: int = 5) -> List[Dict[str, Any]]:
        if self._chroma_client is not None:
            try:
                col = self._chroma_client.get_or_create_collection(name=f"auditiq_{org_id[:24]}")
                if col.count() > 0:
                    res = col.query(query_texts=[query_text], n_results=min(top_k, col.count()))
                    out: List[Dict[str, Any]] = []
                    ids = res.get("ids", [[]])[0]
                    docs = res.get("documents", [[]])[0]
                    metas = res.get("metadatas", [[]])[0]
                    for idx, doc_id in enumerate(ids):
                        out.append(
                            {
                                "id": doc_id,
                                "text": docs[idx],
                                "metadata": metas[idx] if idx < len(metas) else {},
                                "score": 0.85,
                            }
                        )
                    return out
            except Exception:
                pass

        path = self._org_file(org_id)
        if not os.path.exists(path):
            return []
        with open(path, "r", encoding="utf-8") as f:
            existing = json.load(f)
        scored = []
        for doc in existing.values():
            sim = _cosine_text_similarity(query_text, doc.get("text", ""))
            if sim > 0:
                scored.append({**doc, "score": sim})
        scored.sort(key=lambda x: x["score"], reverse=True)
        return scored[:top_k]


vector_store = PersistentAuditVectorStore()
