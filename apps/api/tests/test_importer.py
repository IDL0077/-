from decimal import Decimal

from app.services.importer import (
    apply_manual_records,
    parse_csv,
    prepare_manual_order,
    preview_payload,
    template_csv,
    validate_dict_rows,
)


def test_parse_products_ok():
    raw = "id,name,category,brand,price,cost,status\nP1,耳机,数码,声界,199,80,on_sale\n".encode("utf-8")
    out = parse_csv("products", raw)
    assert out["ok"] is True
    assert out["rows"][0]["id"] == "P1"
    assert str(out["rows"][0]["price"]) == "199"


def test_parse_chinese_headers():
    raw = "商品编码,商品名称,类目,品牌,售价,成本\nP2,杯子,家居,栖所,39,12\n".encode("utf-8")
    out = parse_csv("products", raw)
    assert out["ok"] is True
    assert out["rows"][0]["id"] == "P2"


def test_parse_missing_column():
    raw = b"id,name\nP1,x\n"
    out = parse_csv("products", raw)
    assert out["ok"] is False
    assert "缺少列" in out["errors"][0]["message"]


def test_parse_bad_number():
    raw = "id,name,category,brand,price,cost\nP1,a,数码,b,abc,1\n".encode("utf-8")
    out = parse_csv("products", raw)
    assert out["ok"] is False
    assert out["errors"][0]["row"] == 2


def test_preview_limits_rows():
    header = "id,name,category,brand,price,cost\n"
    body = "".join(f"P{i},n,c,b,1,1\n" for i in range(25))
    parsed = parse_csv("products", (header + body).encode())
    prev = preview_payload(parsed)
    assert prev["count"] == 25
    assert len(prev["preview"]) == 20


def test_template_has_bom():
    data = template_csv("orders")
    assert data.startswith("\ufeff".encode("utf-8"))
    assert b"customer_id" in data


def test_validate_dict_rows_product():
    out = validate_dict_rows(
        "products",
        [{"id": "P9", "name": "杯", "category": "家居", "brand": "x", "price": 39, "cost": 12}],
    )
    assert out["ok"] is True
    assert out["rows"][0]["id"] == "P9"
    assert out["rows"][0]["price"] == Decimal("39")


def test_validate_dict_rows_chinese_keys():
    out = validate_dict_rows(
        "products",
        [{"商品编码": "P2", "商品名称": "杯", "类目": "家居", "品牌": "栖所", "售价": "39", "成本": "12"}],
    )
    assert out["ok"] is True
    assert out["rows"][0]["id"] == "P2"


def test_validate_dict_rows_missing_column():
    out = validate_dict_rows("inventory", [{"stock": 3}])
    assert out["ok"] is False
    assert "缺少列" in out["errors"][0]["message"]


def test_prepare_manual_order_fills_pay():
    head, items = prepare_manual_order(
        {"id": "O1", "customer_id": 1, "created_at": "2026-01-01"},
        [{"product_id": "P1", "quantity": 2, "unit_price": "10", "discount_amount": "1"}],
    )
    assert items[0]["order_id"] == "O1"
    assert Decimal(items[0]["payment_amount"]) == Decimal("19")
    assert Decimal(head["payment_amount"]) == Decimal("19")
    assert head["status"] == "paid"


def test_prepare_manual_order_keeps_explicit_pay():
    head, items = prepare_manual_order(
        {"id": "O1", "customer_id": 1, "created_at": "2026-01-01", "payment_amount": "50"},
        [{"order_id": "O1", "product_id": "P1", "quantity": 1, "unit_price": "10", "payment_amount": "8"}],
    )
    assert Decimal(items[0]["payment_amount"]) == Decimal("8")
    assert Decimal(head["payment_amount"]) == Decimal("50")


def test_preview_rows_from_manual_validate():
    out = validate_dict_rows(
        "products",
        [{"id": "P9", "name": "杯", "category": "家居", "brand": "x", "price": 39, "cost": 12}],
    )
    from app.services.importer import _preview_rows

    prev = _preview_rows(out["rows"])
    assert prev[0]["id"] == "P9"
    assert "39" in str(prev[0]["price"])


def test_manual_records_rejects_ads():
    try:
        apply_manual_records(None, "ads", [{"campaign_id": "x"}])  # type: ignore[arg-type]
        raise AssertionError("should reject ads")
    except ValueError as exc:
        assert "商品和库存" in str(exc)
