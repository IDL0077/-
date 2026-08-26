from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.security import get_db, require_perm
from app.services.embeddings import save_chunks, search_chunks
from app.services.ops_tables import chunk_text

router = APIRouter(tags=["knowledge"])


class DocIn(BaseModel):
    title: str
    category: str = "ops"
    content: str


def _row(r) -> dict:
    d = dict(r)
    for k, v in list(d.items()):
        if isinstance(v, datetime):
            d[k] = v.isoformat()
    return d


@router.get("/api/knowledge/search")
def search_docs(q: str, user: dict = Depends(require_perm("knowledge.read")), db: Session = Depends(get_db)):
    return search_chunks(db, q, limit=8)


@router.get("/api/knowledge")
def list_docs(q: str = "", user: dict = Depends(require_perm("knowledge.read")), db: Session = Depends(get_db)):
    like = f"%{q.strip()}%" if q.strip() else None
    rows = db.execute(
        text(
            """
            SELECT id, title, category, left(content, 180) AS excerpt, created_at, version
            FROM knowledge_documents
            WHERE CAST(:q AS TEXT) IS NULL OR title ILIKE :q OR content ILIKE :q
            ORDER BY id DESC
            """
        ),
        {"q": like},
    ).mappings().all()
    return {"items": [_row(r) for r in rows]}


@router.get("/api/knowledge/{doc_id}")
def get_doc(doc_id: int, user: dict = Depends(require_perm("knowledge.read")), db: Session = Depends(get_db)):
    row = db.execute(text("SELECT * FROM knowledge_documents WHERE id = :id"), {"id": doc_id}).mappings().first()
    if not row:
        raise HTTPException(404, "文档不存在")
    return _row(row)


@router.post("/api/knowledge")
def create_doc(body: DocIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    if not body.title.strip() or not body.content.strip():
        raise HTTPException(400, "标题和正文不能空")
    row = db.execute(
        text(
            """
            INSERT INTO knowledge_documents (title, category, content)
            VALUES (:title, :category, :content)
            RETURNING id
            """
        ),
        {"title": body.title.strip(), "category": body.category.strip() or "ops", "content": body.content.strip()},
    ).first()
    doc_id = row[0]
    save_chunks(db, doc_id, chunk_text(body.content.strip()))
    db.commit()
    return {"id": doc_id}


@router.patch("/api/knowledge/{doc_id}")
def update_doc(doc_id: int, body: DocIn, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    if not body.title.strip() or not body.content.strip():
        raise HTTPException(400, "标题和正文不能空")
    row = db.execute(text("SELECT id FROM knowledge_documents WHERE id = :id"), {"id": doc_id}).first()
    if not row:
        raise HTTPException(404, "文档不存在")
    db.execute(
        text(
            """
            UPDATE knowledge_documents
            SET title = :title, category = :category, content = :content,
                version = version + 1, updated_at = now()
            WHERE id = :id
            """
        ),
        {"title": body.title.strip(), "category": body.category.strip() or "ops", "content": body.content.strip(), "id": doc_id},
    )
    save_chunks(db, doc_id, chunk_text(body.content.strip()))
    db.commit()
    return {"ok": True, "id": doc_id}


@router.delete("/api/knowledge/{doc_id}")
def delete_doc(doc_id: int, user: dict = Depends(require_perm("data.import")), db: Session = Depends(get_db)):
    row = db.execute(text("SELECT id FROM knowledge_documents WHERE id = :id"), {"id": doc_id}).first()
    if not row:
        raise HTTPException(404, "文档不存在")
    db.execute(text("DELETE FROM knowledge_chunks WHERE document_id = :id"), {"id": doc_id})
    db.execute(text("DELETE FROM knowledge_documents WHERE id = :id"), {"id": doc_id})
    db.commit()
    return {"ok": True}
