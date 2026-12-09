"""Market feed for Exile Desk (the Tauri app this fork is docked into).

Exile Desk's info bars, Vaal Street panel and flip ideas used to run on its own copy of the GGG
exchange archive. They now read this backend instead, through two loopback endpoints:

* ``/api/exiledesk/prices`` — what one unit of every currency is worth in Exalted (``Graph.values()``,
  the app's one value table) with its GGG metadata id, so Exile Desk can match its own ids.
* ``/api/exiledesk/series`` — hourly ``units``/``amount`` of every item traded directly against one
  quote currency (same shape Exile Desk's flip ranking was built on: per item and hour, the busiest
  market of that item against the quote).

Read-only; nothing here writes the DB or touches the trade site.
"""

from __future__ import annotations

import time

from . import db
from .digest import TRADED_ONLY, _hour

_SERIES_ROWS = (
    "SELECT hour, cur_a, cur_b, vol_a, vol_b FROM digest_markets WHERE league=? AND hour>=?" + TRADED_ONLY
)


def series_from_rows(rows, quote_metas: set[str]) -> list[dict]:
    """Per item, per hour: the busiest market of that item against the quote (by quote volume).

    ``units`` = items traded, ``amount`` = quote currency paid. Rows are (hour, cur_a, cur_b, vol_a,
    vol_b); markets of two quote ids or of none are skipped."""
    best: dict[tuple[str, int], tuple[float, float]] = {}
    for hour, a, b, va, vb in rows:
        a_quote, b_quote = a in quote_metas, b in quote_metas
        if a_quote == b_quote or not va or not vb:
            continue
        item, units, amount = (b, vb, va) if a_quote else (a, va, vb)
        key = (item, int(hour))
        if key not in best or amount > best[key][1]:
            best[key] = (float(units), float(amount))
    by_item: dict[str, list[dict]] = {}
    for (item, hour), (units, amount) in sorted(best.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        by_item.setdefault(item, []).append({"hour": hour, "units": units, "amount": amount})
    return [{"item": item, "points": points} for item, points in by_item.items()]


def prices_from_values(values: dict[str, float], reference: str, metas, names) -> list[dict]:
    """Every valued currency in Exalted, with its GGG metadata ids. ``values`` are in ``reference``."""
    per_ex = values.get("exalted") if reference != "exalted" else 1.0
    if not per_ex or per_ex <= 0:
        return []
    out = []
    for tid, v in values.items():
        if not v or v <= 0:
            continue
        out.append({"id": tid, "name": names(tid), "metas": list(metas(tid)), "value_ex": v / per_ex})
    out.sort(key=lambda r: r["id"])
    return out


def series(league: str, quote_metas: list[str], hours: int) -> dict:
    since = _hour(time.time()) - hours * 3600
    with db.q() as c:
        rows = c.execute(_SERIES_ROWS, (league, since)).fetchall()
        latest = c.execute("SELECT MAX(hour) FROM digest_markets WHERE league=?", (league,)).fetchone()[0]
    tuples = [(r["hour"], r["cur_a"], r["cur_b"], r["vol_a"], r["vol_b"]) for r in rows]
    return {"latest": int(latest or 0), "series": series_from_rows(tuples, set(quote_metas))}


def hourly_move(points: list[dict]) -> float | None:
    """(price an hour before the last point) / (last price) on one price line, or None."""
    if len(points) < 2:
        return None
    last = points[-1]
    prev = next((p for p in reversed(points[:-1]) if p["hour"] <= last["hour"] - 3600), None)
    if not prev or not prev.get("rate") or not last.get("rate"):
        return None
    return prev["rate"] / last["rate"]


def trend(g, ids: list[str], league: str) -> dict[str, float]:
    """Per id: how its price moved over the last hour, as prev/now in Exalted, on the same smoothed
    pricing chain Trade's board draws its line from (board._to_ref over board._priced_history), so
    the trend matches the value and not one market's raw hourly print."""
    # The module, not the arbitrage package's board() facade function of the same name.
    from .arbitrage.board import _priced_history, _to_ref

    history = _priced_history(league, 2)
    ref = g.s["reference"]
    ex_move = 1.0
    if ref != "exalted":
        ex_move = hourly_move(_to_ref(g, "exalted", 2, history)) or 1.0
    out: dict[str, float] = {}
    for c in ids:
        if c == "exalted":
            out[c] = 1.0
            continue
        move = 1.0 if c == ref else hourly_move(_to_ref(g, c, 2, history))
        if move:
            out[c] = move / ex_move
    return out
