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
            )
            return model.embed_documents(texts)
        except Exception:
            return None
    try:
        client = OpenAI(api_key=settings.llm_api_key, base_url=settings.llm_base_url)
        out = client.embeddings.create(model="text-embedding-3-small", input=texts)
        return [item.embedding for item in out.data]
    except Exception:
        return None


def vector_literal(values: list[float]) -> str:
    return "[" + ",".join(f"{v:.8f}" for v in values) + "]"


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
