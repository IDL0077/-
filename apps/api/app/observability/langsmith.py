"""Optional LangSmith / LangChain tracing. No-op when the key is empty."""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Iterator

from app.config import settings


def configure_langsmith() -> None:
    if not settings.langsmith_api_key or not settings.langsmith_tracing:
        os.environ.pop("LANGCHAIN_TRACING_V2", None)
        return
    os.environ["LANGCHAIN_TRACING_V2"] = "true"
    os.environ["LANGCHAIN_API_KEY"] = settings.langsmith_api_key
    os.environ["LANGSMITH_API_KEY"] = settings.langsmith_api_key
    os.environ["LANGCHAIN_PROJECT"] = settings.langsmith_project
    os.environ["LANGSMITH_PROJECT"] = settings.langsmith_project


def langsmith_status() -> dict:
    on = bool(settings.langsmith_api_key) and bool(settings.langsmith_tracing)
    return {
        "configured": bool(settings.langsmith_api_key),
        "enabled": on,
        "project": settings.langsmith_project,
        "backend": "langsmith" if on else "local",
    }


def run_url(run_id: str) -> str | None:
    if not settings.langsmith_api_key or not settings.langsmith_tracing:
        return None
    project = settings.langsmith_project
    return f"https://smith.langchain.com/o/default/projects/p/{project}?search={run_id}"


@contextmanager
def tracing_scope(run_id: str) -> Iterator[str | None]:
    configure_langsmith()
    url = run_url(run_id)
    if url:
        os.environ["LANGCHAIN_SESSION"] = run_id
    yield url
