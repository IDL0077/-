from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


@dataclass(frozen=True)
class Skill:
    name: str
    description: str
    agent: str
    source: str
    body: str
    path: str

    def prompt_block(self, limit: int = 1800) -> str:
        text = self.body.strip()
        if len(text) > limit:
            text = text[:limit] + "\n…"
        return f"## Skill `{self.name}`\n{self.description}\n\n{text}"


def _skills_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "packages" / "data" / "skills"
        if candidate.is_dir():
            return candidate
    return here.parents[4] / "packages" / "data" / "skills"


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    text = raw.lstrip("\ufeff")
    if not text.startswith("---"):
        return {}, text
    parts = text.split("---", 2)
    if len(parts) < 3:
        return {}, text
    meta: dict[str, str] = {}
    for line in parts[1].splitlines():
        line = line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, value = line.split(":", 1)
        meta[key.strip()] = value.strip().strip('"').strip("'")
    return meta, parts[2].strip()


@lru_cache(maxsize=1)
def load_skills() -> tuple[Skill, ...]:
    root = _skills_root()
    items: list[Skill] = []
    if not root.exists():
        return tuple()
    for path in sorted(root.glob("*/SKILL.md")):
        meta, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
        name = meta.get("name") or path.parent.name
        items.append(
            Skill(
                name=name,
                description=meta.get("description") or "",
                agent=meta.get("agent") or "",
                source=meta.get("source") or "original",
                body=body,
                path=str(path),
            )
        )
    return tuple(items)


def skills_for_agent(agent_id: str) -> list[Skill]:
    return [s for s in load_skills() if s.agent == agent_id]


def match_skills(agent_id: str, message: str) -> list[Skill]:
    owned = skills_for_agent(agent_id)
    q = message.lower()
    hit = [s for s in owned if s.name.replace("-", " ") in q or any(token in q for token in s.name.split("-"))]
    return hit or owned
