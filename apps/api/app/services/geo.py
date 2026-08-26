from __future__ import annotations

CITY_PROVINCE = {
    "上海": "上海",
    "北京": "北京",
    "广州": "广东",
    "深圳": "广东",
    "杭州": "浙江",
    "成都": "四川",
    "武汉": "湖北",
    "南京": "江苏",
    "西安": "陕西",
    "苏州": "江苏",
}


def province_of(city: str) -> str:
    return CITY_PROVINCE.get((city or "").strip(), "")


def provinces() -> list[str]:
    return sorted(set(CITY_PROVINCE.values()))
