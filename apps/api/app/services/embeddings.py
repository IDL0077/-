from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings


def embed_texts(texts: list[str]) -> list[list[float]] | None:
    if not settings.llm_api_key or not texts:
        return None
    try:
        from openai import OpenAI
    except ImportError:
        try:
            from langchain_openai import OpenAIEmbeddings
        except ImportError:
            return None
        try:
            model = OpenAIEmbeddings(
                api_key=settings.llm_api_key,
                base_url=settings.llm_base_url,
                model="text-embedding-3-small",
                timeout=4,
            )
            return model.embed_documents(texts)
        except Exception:
            return None
    try:
        client = OpenAI(api_key=settings.llm_api_key, base_url=settings.llm_base_url, timeout=4.0)
        out = client.embeddings.create(model="text-embedding-3-small", input=texts)
        return [item.embedding for item in out.data]
    except Exception:
        return None


def vector_literal(values: list[float]) -> str:
    return "[" + ",".join(f"{v:.8f}" for v in values) + "]"


def search_chunks(db: Session, query: str, limit: int = 6) -> dict:
    q = (query or "").strip()
    if not q:
        return {"hits": [], "mode": "empty"}
    like = f"%{q}%"
    try:
        has_emb = db.execute(text("SELECT 1 FROM knowledge_chunks WHERE embedding IS NOT NULL LIMIT 1")).first()
        if has_emb:
            vectors = embed_texts([q])
            if vectors:
                rows = db.execute(
                    text(
                        """
                        SELECT d.id AS document_id, d.title, d.category, c.content
                        FROM knowledge_chunks c
                        JOIN knowledge_documents d ON d.id = c.document_id
                        WHERE c.embedding IS NOT NULL
                        ORDER BY c.embedding <=> CAST(:q AS vector)
                        LIMIT :lim
                        """
                    ),
                    {"q": vector_literal(vectors[0]), "lim": limit},
                ).mappings().all()
                if rows:
                    return {"hits": [dict(r) for r in rows], "mode": "vector"}
    except Exception:
        db.rollback()
    try:
        rows = db.execute(
            text(
                """
                SELECT d.id AS document_id, d.title, d.category, c.content
                FROM knowledge_chunks c
                JOIN knowledge_documents d ON d.id = c.document_id
                WHERE c.content ILIKE :q OR d.title ILIKE :q
                LIMIT :lim
                """
            ),
            {"q": like, "lim": limit},
        ).mappings().all()
        if rows:
            return {"hits": [dict(r) for r in rows], "mode": "keyword"}
    except Exception:
        db.rollback()
    try:
        docs = db.execute(
            text(
                """
                SELECT id AS document_id, title, category, left(content, 400) AS content
                FROM knowledge_documents
                WHERE title ILIKE :q OR content ILIKE :q
                ORDER BY id DESC
                LIMIT :lim
                """
            ),
            {"q": like, "lim": limit},
        ).mappings().all()
        return {"hits": [dict(r) for r in docs], "mode": "keyword"}
    except Exception:
        db.rollback()
        return {"hits": [], "mode": "keyword"}


def save_chunks(db: Session, document_id: int, chunks: list[str]) -> None:
    db.execute(text("DELETE FROM knowledge_chunks WHERE document_id = :id"), {"id": document_id})
    vectors = embed_texts(chunks)
    for idx, ch in enumerate(chunks):
        emb = vectors[idx] if vectors and idx < len(vectors) else None
        if emb:
            db.execute(
                text(
                    """
                    INSERT INTO knowledge_chunks (document_id, chunk_index, content, embedding)
                    VALUES (:d, :i, :c, CAST(:e AS vector))
                    """
                ),
                {"d": document_id, "i": idx, "c": ch, "e": vector_literal(emb)},
            )
        else:
            db.execute(
                text("INSERT INTO knowledge_chunks (document_id, chunk_index, content) VALUES (:d, :i, :c)"),
                {"d": document_id, "i": idx, "c": ch},
            )
