"""Unique item prices from poe2scout — the only price source the app has for uniques, and the one
that matters in the first hours of a league, before the exchange digest has any history.

GET https://api.poe2scout.com/poe2/Leagues/{league}/Items/Categories   (UniqueCategories[].ApiId)
GET https://api.poe2scout.com/poe2/Leagues/{league}/Uniques/ByCategory?category=…&perPage=250&page=…

poe2scout publishes no API terms; it is a free, Cloudflare-fronted community service, so every
call goes through the shared `poe2scout` gateway policy (1/s, 20/min — the same budget the history
backfill uses) and the result is cached for an hour in memory and in kv_ops (survives a restart).
A refresh is only ever user-triggered or on first read. Every failure degrades to the last cached
answer (or an empty list) — never an error on the page.
"""

from __future__ import annotations

import asyncio
import logging
import time
import urllib.parse

from starlette.concurrency import run_in_threadpool

from . import db, gateway

log = logging.getLogger(__name__)

BASE = "https://api.poe2scout.com/poe2"
TTL_S = 3600
MAX_PAGES = 8  # per category; a category of 2,000 uniques is far beyond any real one
FALLBACK_CATEGORIES = ["accessory", "armour", "flask", "jewel", "map", "weapon"]

_lock = asyncio.Lock()
_mem: dict[str, dict] = {}


def _key(league: str) -> str:
    return f"scout_uniques:{league}"


async def _get(path: str):
    r = await gateway.request(
        "GET", f"{BASE}{path}", policy="poe2scout", headers={"Accept": "application/json"}
    )
    r.raise_for_status()
    return r.json()


async def _categories(enc: str) -> list[str]:
    try:
        data = await _get(f"/Leagues/{enc}/Items/Categories")
        cats = [c.get("ApiId") for c in data.get("UniqueCategories", []) if c.get("ApiId")]
        return cats or FALLBACK_CATEGORIES
    except Exception as exc:
        log.warning("poe2scout unique categories failed: %s", exc)
        return FALLBACK_CATEGORIES


def parse_item(it: dict, cat: str) -> dict | None:
    """One poe2scout unique → {name, base, category, price_ex, quantity, icon, trend}. Pure."""
    name = it.get("Name") or it.get("Text")
    price = it.get("CurrentPrice")
    if not name or price is None:
        return None
    try:
        price = float(price)
    except (TypeError, ValueError):
        return None
    logs = [p for p in (it.get("PriceLogs") or []) if isinstance(p, dict)]
    trend = [
        float(p["price"]) for p in logs if isinstance(p.get("price"), (int, float))
    ]
    return {
        "id": it.get("UniqueItemId") or it.get("ItemId"),
        "name": name,
        "base": it.get("Type") or (it.get("ItemMetadata") or {}).get("base_type"),
        "category": it.get("CategoryApiId") or cat,
        "price_ex": price,
        "quantity": it.get("CurrentQuantity"),
        "icon": it.get("IconUrl"),
        "trend": trend,
    }


async def _fetch(league: str) -> list[dict]:
    enc = urllib.parse.quote(league)
    out: list[dict] = []
    for cat in await _categories(enc):
        page = 1
        while page <= MAX_PAGES:
            data = await _get(
                f"/Leagues/{enc}/Uniques/ByCategory?category={urllib.parse.quote(cat)}"
                f"&perPage=250&page={page}"
            )
            for it in data.get("Items", []):
                row = parse_item(it, cat)
                if row:
                    out.append(row)
            if page >= int(data.get("Pages") or 1):
                break
            page += 1
    out.sort(key=lambda r: r["price_ex"], reverse=True)
    return out


def _stored(league: str) -> dict | None:
    hit = _mem.get(league)
    if hit:
        return hit
    try:
        hit = db.kv_get(_key(league))
    except Exception:
        hit = None
    if hit:
        _mem[league] = hit
    return hit


async def uniques(league: str, force: bool = False) -> dict:
    """{league, at, items, stale, error}. Served from cache when fresh; otherwise fetched (one
    crawl at a time). A failed fetch returns the last cached answer marked stale."""
    cached = await run_in_threadpool(_stored, league)
    if cached and not force and time.time() - cached["at"] < TTL_S:
        return {**cached, "stale": False, "error": None}
    async with _lock:
        cached = await run_in_threadpool(_stored, league)
        if cached and not force and time.time() - cached["at"] < TTL_S:
            return {**cached, "stale": False, "error": None}
        try:
            items = await _fetch(league)
        except Exception as exc:
            log.warning("poe2scout uniques %s failed: %s", league, exc)
            if cached:
                return {**cached, "stale": True, "error": str(exc)[:200]}
            return {"league": league, "at": None, "items": [], "stale": True, "error": str(exc)[:200]}
        doc = {"league": league, "at": time.time(), "items": items}
        _mem[league] = doc
        try:
            await run_in_threadpool(db.kv_set, _key(league), doc)
        except Exception as exc:
            log.warning("caching uniques failed: %s", exc)
        return {**doc, "stale": False, "error": None}
