"""No market seed (the ExileDesk build): the backend builds Trading → Mods' tables itself
(app/main.py _mods_build_loop). Empty tables → one build; a fresh build → nothing; a failed build
retries sooner."""

import asyncio
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # backend/
from app import main


class _Stop(Exception):
    pass


def _run(monkeypatch, *, pools, built_at, result):
    calls, sleeps, kv = [], [], {"mods_built_at": built_at}

    async def refresh(force=False):
        calls.append(force)
        assert main._mods_building  # the Mods tab says "building" meanwhile
        return result

    async def sleep(s):
        sleeps.append(s)
        if len(sleeps) > 1:
            raise _Stop

    monkeypatch.setattr(main.modpool, "pools", lambda: pools)
    monkeypatch.setattr(main.modpool, "refresh", refresh)
    monkeypatch.setattr(main.db, "kv_get", lambda k, d=None: kv.get(k, d))
    monkeypatch.setattr(main.db, "kv_set", lambda k, v: kv.__setitem__(k, v))
    monkeypatch.setattr(main.asyncio, "sleep", sleep)
    with pytest.raises(_Stop):
        asyncio.run(main._mods_build_loop())
    assert not main._mods_building
    return calls, sleeps, kv


def test_empty_tables_are_built_once_and_stamped(monkeypatch):
    calls, sleeps, kv = _run(monkeypatch, pools=[], built_at=0, result={"pools": 94, "last_error": None})
    assert calls == [False]  # cached sources are fine (refresh's own 1-day max age)
    assert sleeps == [main.MODS_START_DELAY_S, main.MODS_CHECK_S]
    assert kv["mods_built_at"] > 0


def test_a_fresh_build_is_left_alone(monkeypatch):
    import time

    calls, sleeps, _ = _run(monkeypatch, pools=[{"id": "x"}], built_at=time.time(), result={})
    assert calls == []
    assert sleeps[-1] == main.MODS_CHECK_S


def test_a_failed_build_retries_sooner(monkeypatch):
    calls, sleeps, kv = _run(monkeypatch, pools=[], built_at=0, result={"pools": 0, "last_error": "offline"})
    assert calls == [False]
    assert sleeps[-1] == main.MODS_RETRY_S
    assert kv["mods_built_at"] == 0
