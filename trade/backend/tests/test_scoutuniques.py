"""poe2scout unique prices: parsing and graceful failure (app/scoutuniques.py). No network."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/
from app import scoutuniques


def test_parse_item():
    it = {
        "UniqueItemId": 7,
        "Name": "Mageblood",
        "Type": "Utility Belt",
        "CategoryApiId": "accessory",
        "CurrentPrice": "1450.5",
        "CurrentQuantity": 3,
        "IconUrl": "https://x/y.png",
        "PriceLogs": [None, {"price": 1400, "time": "t"}, {"price": "bad"}],
    }
    r = scoutuniques.parse_item(it, "fallback")
    assert r["name"] == "Mageblood" and r["price_ex"] == 1450.5
    assert r["category"] == "accessory" and r["trend"] == [1400.0]


def test_parse_item_skips_unpriced():
    assert scoutuniques.parse_item({"Name": "X"}, "c") is None
    assert scoutuniques.parse_item({"CurrentPrice": 3}, "c") is None
    assert scoutuniques.parse_item({"Name": "X", "CurrentPrice": "n/a"}, "c") is None


def test_failure_serves_cache_or_empty(monkeypatch):
    async def boom(_league):
        raise RuntimeError("cloudflare says no")

    monkeypatch.setattr(scoutuniques, "_fetch", boom)
    monkeypatch.setattr(scoutuniques, "_stored", lambda _l: None)
    r = asyncio.run(scoutuniques.uniques("L", force=True))
    assert r["items"] == [] and r["stale"] and "cloudflare" in r["error"]

    cached = {"league": "L", "at": 1.0, "items": [{"name": "A", "price_ex": 2}]}
    monkeypatch.setattr(scoutuniques, "_stored", lambda _l: cached)
    r = asyncio.run(scoutuniques.uniques("L"))
    assert r["items"] == cached["items"] and r["stale"]
