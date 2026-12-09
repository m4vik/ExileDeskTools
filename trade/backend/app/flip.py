"""Flipping helpers: pair spreads, whole-number exchange ratios and price confidence.

Pure functions first (tested in tests/test_flip.py), then the thin readers the API calls.

* Spread — what a flipper earns by buying low and selling high in ONE market. The digest's listed
  ratios are full of bait (a 1:1 listing beside a real 1:500), so the spread is read from what
  EXECUTED: each traded hour's price (vol_a / vol_b), and the volume-weighted 25th and 75th
  percentile of those hours across the window. The quartiles, not min/max, so one misclick hour
  doesn't open a 300% "spread".
* Integer ratio — the in-game exchange takes whole quantities only, so a rate of 3.37 has to be
  entered as e.g. 64:19. `integer_ratio` finds the smallest whole amounts whose ratio lands within
  a tolerance of the market rate, and the closest one overall.
* Confidence — "few" (too few traded hours to trust), "volatile" (hourly prices wander), or
  "stable". Drives the badge on Board cards and the spread table.

The formulas are written from scratch; no third-party code is copied.
"""

from __future__ import annotations

import math
import time
from collections.abc import Iterable, Sequence

# ------------------------------------------------------------------ confidence
FEW_MIN_POINTS = 4  # fewer traded hours than this in the window: not enough to trust
FEW_MIN_COVERAGE = 0.15  # …or under 15% of the window's hours traded
VOLATILE_MAD = 0.05  # median absolute deviation of log price above ~5%: the price wanders

CONFIDENCE_LABELS = {
    "few": "few trades",
    "volatile": "volatile",
    "stable": "stable",
}


def volatility(prices: Iterable[float]) -> float | None:
    """Robust spread of a price series: the median absolute deviation of log price from its
    median. ~0.01 is a steady market, 0.05+ one that moves 5% hour to hour. None if < 2 prices."""
    logs = sorted(math.log(p) for p in prices if p and p > 0)
    if len(logs) < 2:
        return None
    med = _median(logs)
    return _median(sorted(abs(x - med) for x in logs))


def confidence(
    prices: Sequence[float], window_h: float | None = None, points: int | None = None
) -> dict:
    """{label, points, volatility} for a market's traded prices over a window.

    `points` defaults to len(prices) (one per traded hour); `window_h` lets coverage count, so a
    market with 5 traded hours out of 168 still reads as "few"."""
    n = len(prices) if points is None else points
    vol = volatility(prices)
    coverage = (n / window_h) if window_h else 1.0
    if n < FEW_MIN_POINTS or coverage < FEW_MIN_COVERAGE or vol is None:
        label = "few"
    elif vol > VOLATILE_MAD:
        label = "volatile"
    else:
        label = "stable"
    return {
        "label": label,
        "points": n,
        "volatility": None if vol is None else round(vol, 4),
    }


# ------------------------------------------------------------------ integer ratio
def integer_ratio(
    rate: float,
    max_qty: int = 100,
    side: str = "any",
    tol_pct: float = 0.5,
) -> dict | None:
    """Whole amounts (give, get) whose get/give ratio is closest to `rate` (get per give).

    The smaller side of the trade is enumerated from 1 to `max_qty`; the other side follows from the
    rate (so 1 Divine → 500 Exalted is reachable with max_qty=100). `side`:
      * "any"   — nearest ratio either way (a listing you post and wait on);
      * "floor" — never ask for more than the market gives (get/give ≤ rate): a trade that fills now.
    Returns {"give", "get", "dev_pct", "short": {...} | None}: the closest ratio found, plus the
    smallest amounts within `tol_pct` of the rate (what's comfortable to type). None if rate ≤ 0."""
    if not rate or rate <= 0 or not math.isfinite(rate) or max_qty < 1:
        return None
    cands: set[tuple[int, int]] = set()
    if rate >= 1:
        for give in range(1, max_qty + 1):
            x = give * rate
            for get in (math.floor(x), math.ceil(x)):
                if get >= 1:
                    cands.add((give, get))
    else:
        for get in range(1, max_qty + 1):
            x = get / rate
            for give in (math.floor(x), math.ceil(x)):
                if give >= 1:
                    cands.add((give, get))
    eps = 1e-12
    rows = []
    for give, get in cands:
        dev = (get / give) / rate - 1.0
        if side == "floor" and dev > eps:
            continue
        rows.append((abs(dev), max(give, get), give, get, dev))
    if not rows:
        return None
    best = min(rows, key=lambda r: (r[0], r[1]))
    within = [r for r in rows if r[0] * 100 <= tol_pct + eps]
    short = min(within, key=lambda r: (r[1], r[0])) if within else None

    def pack(r):
        return {"give": r[2], "get": r[3], "dev_pct": round(r[4] * 100, 3)}

    return {**pack(best), "short": pack(short) if short else None}


# ------------------------------------------------------------------ spreads
def _median(sorted_xs: Sequence[float]) -> float:
    n = len(sorted_xs)
    m = n // 2
    return sorted_xs[m] if n % 2 else (sorted_xs[m - 1] + sorted_xs[m]) / 2


def weighted_quantile(pairs: Sequence[tuple[float, float]], q: float) -> float:
    """q-quantile of values weighted by w, over [(value, weight)]. Weights ≤ 0 count as 0."""
    xs = sorted((v, max(w, 0.0)) for v, w in pairs)
    total = sum(w for _v, w in xs)
    if total <= 0:
        return _median([v for v, _w in xs])
    acc = 0.0
    for v, w in xs:
        acc += w
        if acc >= q * total - 1e-12:
            return v
    return xs[-1][0]


def market_spread(hours: Sequence[dict], window_h: float) -> dict | None:
    """One market's flip spread from its traded hours [{hour, vol_a, vol_b}] (a per b each hour).

    Low/high are the volume-weighted 25th/75th percentile hourly price, `last` the newest hour's.
    spread_pct = how much more `a` the high side pays per `b` than the low side costs. Prices are
    oriented so they read ≥ 1 ('flip' says whether the market's a/b were swapped)."""
    traded = [h for h in hours if h.get("vol_a") and h.get("vol_b")]
    if not traded:
        return None
    traded = sorted(traded, key=lambda h: h["hour"])
    # Each hour's price of b (in a), weighted by how many b traded that hour — units of the thing
    # being priced, so an expensive outlier hour doesn't outweigh the rest by its own price.
    pts = [(h["vol_a"] / h["vol_b"], float(h["vol_b"])) for h in traded]
    last = pts[-1][0]
    mid = weighted_quantile(pts, 0.5)
    flip = mid < 1
    if flip:  # read it as b per a instead, so the numbers are ≥ 1
        pts = [(h["vol_b"] / h["vol_a"], float(h["vol_a"])) for h in traded]
        last, mid = pts[-1][0], weighted_quantile(pts, 0.5)
    low = weighted_quantile(pts, 0.25)
    high = weighted_quantile(pts, 0.75)
    vol_a = sum(h["vol_a"] for h in traded)
    vol_b = sum(h["vol_b"] for h in traded)
    conf = confidence([p for p, _w in pts], window_h)
    return {
        "flip": flip,
        "low": low,
        "high": high,
        "mid": mid,
        "last": last,
        "spread_pct": (high / low - 1.0) * 100 if low > 0 else None,
        "hours": len(traded),
        "volume_a": vol_a,
        "volume_b": vol_b,
        "confidence": conf,
    }


def pair_spreads(
    rows: Iterable[dict],
    window_h: float,
    resolve=lambda m: m,
    name=lambda i: i,
    ref_value: dict[str, float] | None = None,
    min_hours: int = 3,
) -> list[dict]:
    """Every market's spread over the window from digest rows [{hour, cur_a, cur_b, vol_a, vol_b}].

    `resolve` maps the digest's metadata ids to trade ids (markets it can't resolve are dropped),
    `ref_value` prices each side in the reference so rows carry `value_ref` (what traded, per day)."""
    by_market: dict[tuple[str, str], list[dict]] = {}
    for r in rows:
        by_market.setdefault((r["cur_a"], r["cur_b"]), []).append(r)
    ref_value = ref_value or {}
    out = []
    for (ma, mb), hours in by_market.items():
        a, b = resolve(ma), resolve(mb)
        if not a or not b or a == b:
            continue
        s = market_spread(hours, window_h)
        if not s or s["hours"] < min_hours or s["spread_pct"] is None:
            continue
        # Oriented so the price reads ≥ 1: `base` is priced in `quote`.
        base, quote = (a, b) if s["flip"] else (b, a)
        base_vol = s["volume_a"] if s["flip"] else s["volume_b"]
        quote_vol = s["volume_b"] if s["flip"] else s["volume_a"]
        va = base_vol * (ref_value.get(base) or 0)
        vb = quote_vol * (ref_value.get(quote) or 0)
        value = va or vb
        days = max(window_h / 24.0, 1e-9)
        out.append(
            {
                "base": base,
                "quote": quote,
                "base_name": name(base),
                "quote_name": name(quote),
                "low": s["low"],
                "high": s["high"],
                "mid": s["mid"],
                "last": s["last"],
                "spread_pct": round(s["spread_pct"], 3),
                "hours": s["hours"],
                "volume_base": base_vol,
                "volume_quote": quote_vol,
                "value_ref_per_day": round(value / days, 3) if value else None,
                "confidence": s["confidence"],
                # Whole amounts to post: buy `base` at the low (give quote, get base) and sell it
                # at the high (give base, get quote).
                "buy_hint": integer_ratio(1.0 / s["low"], side="any"),
                "sell_hint": integer_ratio(s["high"], side="any"),
            }
        )
    out.sort(key=lambda r: (r["value_ref_per_day"] or 0), reverse=True)
    return out


# ------------------------------------------------------------------ readers (API)
SPREAD_SQL = """SELECT hour, cur_a, cur_b, vol_a, vol_b FROM digest_markets
                WHERE league=? AND hour>=? AND vol_a>0 AND vol_b>0"""


def spreads(league: str, hours: int = 24, min_hours: int = 3) -> list[dict]:
    from . import db
    from .arbitrage import graph
    from .currencies import registry

    hours = max(1, min(int(hours), 336))
    since = (int(time.time()) // 3600) * 3600 - hours * 3600
    with db.q() as c:
        rows = [dict(r) for r in c.execute(SPREAD_SQL, (league, since)).fetchall()]
    try:
        rv = graph.cached_graph().values()
    except Exception:  # a cold graph must not fail the table; rows just lose their value column
        rv = {}
    return pair_spreads(
        rows,
        hours,
        resolve=registry.resolve_meta,
        name=registry.name,
        ref_value=rv,
        min_hours=min_hours,
    )


# Watched pairs (user data, `flip_watches` in USER_KV): [{base, quote, threshold_pct}].
def _clean_watch(w: dict) -> dict | None:
    try:
        base, quote = str(w["base"]), str(w["quote"])
        thr = float(w.get("threshold_pct", 5))
    except (KeyError, TypeError, ValueError):
        return None
    if not base or not quote or base == quote or not math.isfinite(thr):
        return None
    return {"base": base, "quote": quote, "threshold_pct": max(0.0, min(thr, 1000.0))}


def clean_watches(items: Iterable[dict]) -> list[dict]:
    seen, out = set(), []
    for w in items or []:
        c = _clean_watch(w) if isinstance(w, dict) else None
        if c and (c["base"], c["quote"]) not in seen:
            seen.add((c["base"], c["quote"]))
            out.append(c)
    return out[:100]
