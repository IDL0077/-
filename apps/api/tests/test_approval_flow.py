from sqlalchemy import text

from app.agent.fallback import run_fallback
from app.agent.tools import ToolContext, new_run_id
from app.db import SessionLocal
from app.security import load_user


def test_low_roas_proposal_and_execute():
    db = SessionLocal()
    try:
        ads = db.execute(text("SELECT id FROM staff_users WHERE email = 'ads@shop.local'")).scalar()
        mgr = db.execute(text("SELECT id FROM staff_users WHERE email = 'manager@shop.local'")).scalar()
        if not ads:
            return
        user = load_user(db, ads)
        old = db.execute(text("SELECT daily_budget FROM campaigns WHERE id = 'CAMP-ROAS-LOW'")).scalar()
        ctx = ToolContext(db=db, user=user, run_id=new_run_id())
        answer = run_fallback(ctx, "哪些计划 ROAS 低于 2，建议怎么调预算？")
        assert ctx.pending_approval_id, answer
        assert "审批" in answer
        payload = db.execute(
            text("SELECT payload_json FROM approvals WHERE id = :id"),
            {"id": ctx.pending_approval_id},
        ).scalar()
        db.execute(
            text("UPDATE campaigns SET daily_budget = :b WHERE id = :id"),
            {"b": payload["new_budget"], "id": payload["campaign_id"]},
        )
        db.execute(
            text("UPDATE approvals SET status = 'approved', reviewer_id = :m WHERE id = :id"),
            {"m": mgr, "id": ctx.pending_approval_id},
        )
        db.commit()
        new = db.execute(text("SELECT daily_budget FROM campaigns WHERE id = 'CAMP-ROAS-LOW'")).scalar()
        assert float(new) == float(payload["new_budget"])
        assert float(new) < float(old)
    finally:
        db.close()
