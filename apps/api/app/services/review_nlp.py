from __future__ import annotations

import re
from collections import Counter

STOP = frozenset(
    """
    的 了 是 我 很 非常 这个 那个 还是 但是 而且 因为 所以 买了 收到 用着
    可以 感觉 真的 有点 不是 一个 一下 之后 已经 还要 什么 怎么 这么 那么
    自己 我们 你们 他们 东西 时候 现在 如果 虽然 因此 以及 或者 只是 没有
    就是 还好 一般 特别 超级 好评 差评 这次 这款 还有 比较 觉得 真是 确实
    不过 然后 开始 出来 进去 过来 起来 下去 上来 这里 那里 今天 昨天 之前
    以后 一直 完全 基本 应该 可能 好像 有些 有的 每个 所有
    """.split()
)

_RUN = re.compile(r"[\u4e00-\u9fff]+|[A-Za-z]{3,}")


def tokenize(text: str) -> list[str]:
    out: list[str] = []
    for run in _RUN.findall(text or ""):
        if run.isascii():
            out.append(run.lower())
            continue
        if 2 <= len(run) <= 4 and run not in STOP:
            out.append(run)
        for n in (2, 3):
            if len(run) < n:
                continue
            for i in range(len(run) - n + 1):
                gram = run[i : i + n]
                if gram not in STOP:
                    out.append(gram)
    return out


def top_keywords(texts: list[str], n: int = 8) -> list[dict]:
    counts: Counter[str] = Counter()
    for t in texts:
        counts.update(tokenize(t))
    return [{"word": w, "count": c} for w, c in counts.most_common(n)]
