"""Flip helpers: whole-number exchange ratios, price confidence and pair spreads (app/flip.py)."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/
from app import datapolicy, flip


# ------------------------------------------------------------------ integer_ratio
def test_ratio_exact_integer_rate():
    r = flip.integer_ratio(3.0)
    assert (r["give"], r["get"], r["dev_pct"]) == (1, 3, 0.0)
    assert r["short"] == {"give": 1, "get": 3, "dev_pct": 0.0}


def test_ratio_finds_close_fraction():
    r = flip.integer_ratio(3.37, max_qty=100)
    assert abs(r["get"] / r["give"] / 3.37 - 1) < 0.001
    s = r["short"]
    assert s is not None and abs(s["dev_pct"]) <= 0.5
    assert max(s["give"], s["get"]) <= max(r["give"], r["get"])  # short is never longer


def test_ratio_below_one_enumerates_the_small_side():
    # 1 Chaos buys 0.0125 Divine: need ~80 Chaos per Divine.
    r = flip.integer_ratio(0.0125)
    assert r["get"] >= 1 and r["give"] >= r["get"]
    assert abs(r["dev_pct"]) < 0.01


def test_ratio_large_rate_reachable():
    r = flip.integer_ratio(500.0, max_qty=10)
    assert (r["give"], r["get"]) == (1, 500)


def test_ratio_floor_never_asks_more_than_market():
    for rate in (1.37, 2.71828, 0.333, 47.5, 0.0123):
        r = flip.integer_ratio(rate, side="floor")
        assert r["get"] / r["give"] <= rate * (1 + 1e-9)
        assert r["dev_pct"] <= 0
        if r["short"]:
            assert r["short"]["get"] / r["short"]["give"] <= rate * (1 + 1e-9)


def test_ratio_tolerance_controls_short():
    tight = flip.integer_ratio(3.37, tol_pct=0.01)
    loose = flip.integer_ratio(3.37, tol_pct=5)
    assert loose["short"]["give"] <= tight["short"]["give"]
    assert flip.integer_ratio(3.37, max_qty=1, tol_pct=0.01)["short"] is None


@pytest.mark.parametrize("bad", [0, -1, float("inf"), float("nan"), None])
def test_ratio_rejects_bad_rates(bad):
    assert flip.integer_ratio(bad) is None


# ------------------------------------------------------------------ confidence
def test_confidence_few_when_thin():
    assert flip.confidence([10, 10.1])["label"] == "few"
    # 10 points in a week is under 15% coverage
    assert flip.confidence([10.0] * 10, window_h=168)["label"] == "few"


def test_confidence_stable_and_volatile():
    steady = [100, 100.5, 99.8, 100.2, 100.1, 99.9, 100.3, 100.0]
    assert flip.confidence(steady, window_h=24)["label"] == "stable"
    wild = [100, 130, 80, 120, 70, 140, 90, 115]
    c = flip.confidence(wild, window_h=24)
    assert c["label"] == "volatile" and c["volatility"] > flip.VOLATILE_MAD


def test_volatility_ignores_one_outlier():
    # one misclick hour does not make a steady market volatile (median, not stdev)
    prices = [100.0] * 9 + [1000.0]
    assert flip.volatility(prices) == 0
    assert flip.confidence(prices, window_h=24)["label"] == "stable"


# ------------------------------------------------------------------ spreads
def _hours(prices, vol=100):
    """Digest rows for one market (a per b = price): vol_a = price*vol, vol_b = vol."""
    return [
        {"hour": 3600 * i, "cur_a": "A", "cur_b": "B", "vol_a": p * vol, "vol_b": vol}
        for i, p in enumerate(prices)
    ]


def test_weighted_quantile():
    pts = [(1, 1), (2, 1), (3, 1), (4, 1)]
    assert flip.weighted_quantile(pts, 0.25) == 1
    assert flip.weighted_quantile(pts, 0.5) == 2
    assert flip.weighted_quantile(pts, 0.75) == 3
    # heavy weight pulls the median
    assert flip.weighted_quantile([(1, 1), (10, 9)], 0.5) == 10


def test_market_spread_quartiles_ignore_extremes():
    s = flip.market_spread(_hours([100, 100, 101, 102, 103, 104, 900, 1]), 24)
    assert not s["flip"]
    assert 99 <= s["low"] <= 101 and 102 <= s["high"] <= 104
    assert 0 < s["spread_pct"] < 6
    assert s["hours"] == 8 and s["last"] == 1


def test_market_spread_orients_cheap_side():
    # A per B is 0.01 → read as 100 B per A
    s = flip.market_spread(_hours([0.01, 0.0101, 0.0099, 0.01]), 24)
    assert s["flip"] and 98 < s["mid"] < 102


def test_pair_spreads_orientation_value_and_hints():
    rows = _hours([100, 101, 102, 103, 104, 105])
    out = flip.pair_spreads(
        rows,
        24,
        resolve=lambda m: m.lower(),
        name=str.upper,
        ref_value={"a": 1.0, "b": 100.0},
    )
    assert len(out) == 1
    r = out[0]
    # 100+ A per B → B is priced in A
    assert (r["base"], r["quote"]) == ("b", "a")
    assert r["low"] < r["high"] and r["spread_pct"] > 0
    assert r["volume_base"] == 600
    assert r["value_ref_per_day"] == pytest.approx(600 * 100.0)
    # buy hint: give A, get B at ~1/low; sell hint: give B, get A at ~high
    assert r["buy_hint"]["get"] / r["buy_hint"]["give"] == pytest.approx(1 / r["low"], rel=0.01)
    assert r["sell_hint"]["get"] / r["sell_hint"]["give"] == pytest.approx(r["high"], rel=0.01)


def test_pair_spreads_drops_thin_and_unresolved():
    rows = _hours([100, 101])  # 2 hours < min_hours 3
    assert flip.pair_spreads(rows, 24) == []
    rows = _hours([100, 101, 102, 103])
    assert flip.pair_spreads(rows, 24, resolve=lambda m: None) == []


# ------------------------------------------------------------------ watches
def test_clean_watches():
    got = flip.clean_watches(
        [
            {"base": "divine", "quote": "exalted", "threshold_pct": "4"},
            {"base": "divine", "quote": "exalted", "threshold_pct": 9},  # duplicate
            {"base": "x", "quote": "x"},  # same currency
            {"base": "chaos"},  # missing quote
            "junk",
            {"base": "chaos", "quote": "exalted", "threshold_pct": -3},
        ]
    )
    assert got == [
        {"base": "divine", "quote": "exalted", "threshold_pct": 4.0},
        {"base": "chaos", "quote": "exalted", "threshold_pct": 0.0},
    ]


def test_flip_watches_are_user_data():
    assert datapolicy.is_user_kv("flip_watches")
