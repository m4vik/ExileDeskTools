"""Exile Desk feed (app/exiledesk_feed.py): the shapes Exile Desk's info bars and flip ideas read."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/
from app import exiledesk_feed

CHAOS = "Metadata/Items/Currency/CurrencyRerollRare"
EX = "Metadata/Items/Currency/CurrencyAddModToRare"
DIV = "Metadata/Items/Currency/CurrencyModValues"


def test_series_keeps_the_busiest_quote_market_per_item_and_hour():
    rows = [
        (3600, DIV, CHAOS, 2, 20),  # 2 div for 20 chaos
        (3600, CHAOS, DIV, 50, 4),  # quote first: 4 div for 50 chaos — busier, wins
        (7200, DIV, CHAOS, 1, 11),
        (3600, EX, DIV, 100, 1),  # no chaos side: skipped
        (3600, CHAOS, CHAOS, 1, 1),  # both sides quote: skipped
        (3600, EX, CHAOS, 0, 5),  # no volume: skipped
    ]
    out = exiledesk_feed.series_from_rows(rows, {CHAOS})
    assert out == [{"item": DIV, "points": [{"hour": 3600, "units": 4.0, "amount": 50.0}, {"hour": 7200, "units": 1.0, "amount": 11.0}]}]


def test_prices_are_in_exalted_whatever_the_reference():
    values = {"exalted": 0.01, "divine": 1.0, "chaos": 0.1, "dead": 0}
    metas = {"exalted": [EX], "divine": [DIV], "chaos": [CHAOS]}
    out = exiledesk_feed.prices_from_values(values, "divine", lambda t: metas.get(t, []), lambda t: t.title())
    by = {r["id"]: r for r in out}
    assert set(by) == {"exalted", "divine", "chaos"}
    assert by["exalted"]["value_ex"] == 1.0
    assert by["divine"]["value_ex"] == 100.0
    assert abs(by["chaos"]["value_ex"] - 10.0) < 1e-9
    assert by["divine"]["metas"] == [DIV]


def test_no_exalted_value_means_no_prices():
    assert exiledesk_feed.prices_from_values({"divine": 1.0}, "divine", lambda t: [], str) == []


def test_hourly_move_compares_with_the_point_an_hour_back():
    pts = [{"hour": 0, "rate": 8.0}, {"hour": 3600, "rate": 9.0}, {"hour": 5400, "rate": 10.0}]
    assert exiledesk_feed.hourly_move(pts) == 0.8, "the 1h-back point is hour 0, not the 30-min one"
    assert exiledesk_feed.hourly_move(pts[:1]) is None
    assert exiledesk_feed.hourly_move([{"hour": 0, "rate": 0}, {"hour": 3600, "rate": 2}]) is None
