"""Shared commerce rules: which order statuses count as sold and move stock."""

COUNTED_STATUSES = ("paid", "shipped", "completed")
COUNTED_STATUS_SQL = "IN ('paid', 'shipped', 'completed')"


def consumes_stock(status: str) -> bool:
    return status in COUNTED_STATUSES


takes_stock = consumes_stock
