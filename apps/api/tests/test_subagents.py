from app.agent.skills_loader import load_skills, skills_for_agent
from app.agent.subagents import route_subagents, team_catalog


def test_skills_loaded():
    names = {s.name for s in load_skills()}
    assert "gmv-drop-diagnosis" in names
    assert "inventory-reorder" in names
    assert "ads-roas-optimize" in names
    assert "listing-review" in names
    assert "margin-audit" in names
    assert {s.name for s in skills_for_agent("ads_analyst")} == {"ads-roas-optimize"}


def test_route_ads_query():
    hits = route_subagents("哪些计划 ROAS 低于 2，建议怎么调预算？")
    assert hits == ["ads_analyst"]


def test_route_gmv_query():
    hits = route_subagents("为什么今天 GMV 比 7 日均下降？")
    assert "sales_analyst" in hits


def test_team_catalog_shape():
    team = team_catalog()
    ids = [a["id"] for a in team["subagents"]]
    assert ids[0] == "sales_analyst"
    assert team["supervisor"]["id"] == "orchestrator"
    assert len(team["skills"]) >= 5
    assert team["pattern"] == "supervisor_subagents_as_tools"
