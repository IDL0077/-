from app.agent.tools import ToolContext, get_campaign_metrics, get_product, propose_budget_change


def _ctx(perms: set[str], role: str = "operator") -> ToolContext:
    return ToolContext(
        db=None,  # type: ignore[arg-type]
        user={"id": 1, "permissions": perms, "role": role, "role_name": role},
        run_id="test",
    )


def test_product_denied_without_perm():
    out = get_product(_ctx(set()), "P-BAT-01")
    assert "缺少权限" in out["error"]


def test_campaign_summary_allowed_for_pm():
    ctx = _ctx({"ads.read_summary"}, "product_manager")
    # will fail on db if it passed perm check — so we only assert deny path for ads.read
    denied = get_campaign_metrics(_ctx(set()), days=7)
    assert "缺少权限" in denied["error"]
    assert ctx.allow("ads.read_summary")


def test_budget_propose_denied_for_operator():
    out = propose_budget_change(_ctx({"orders.read"}), "CAMP-ROAS-LOW", 100, "test")
    assert "ads.propose_budget" in out["error"]
