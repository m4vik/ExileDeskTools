#!/usr/bin/env python3
"""Read a local Trade diagnostic log and report full-sync blockers as JSON.

    python3 ops/t0-scan.py --log data/install-reports.log
    python3 ops/t0-scan.py --log backend.log --version 0.3.6 --since "2026-09-25 19:25:00"

For a version and its prereleases, exit 2 on a blocker, 3 without evidence of
a healthy startup, or 0 on validation. A summary alone exits 0.
"""

from __future__ import annotations

import argparse
import json
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

_STAMP = r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}"
_HEADER = re.compile(rf"^===== ({_STAMP}) from (\S+) =====$")
_LOCAL = re.compile(rf"^({_STAMP})(?:[,.]\d+)? \w+ poe2arb\.diag: (.+)$")
_ROW = re.compile(r"^v(\S+) (\S+) (?:frozen=\S+ )?\[(T0|seed|mods)\]: (.*)$")
_T0 = re.compile(r"([a-z][a-z0-9-]*): (.*)")
_MODS = re.compile(r"snapshot v(-?\d+) pools=(\d+)\b")


def parse(lines: Iterable[str]) -> list[dict]:
    """Accept legacy install-report envelopes and the fork's local diagnostic logger."""
    events = []
    stamp = client = None
    for raw in lines:
        line = raw.rstrip("\r\n")
        if header := _HEADER.fullmatch(line):
            stamp, client = header.groups()
            continue
        at, origin = stamp, client
        if local := _LOCAL.fullmatch(line):
            at, line = local.groups()
            origin = None
        row = _ROW.fullmatch(line)
        if not row:
            continue
        version, platform, tag, msg = row.groups()
        if tag == "T0" and (event := _T0.fullmatch(msg)):
            kind, msg = event.groups()
        elif tag == "seed" and msg.startswith("FAILED ("):
            kind, msg = "seed-failed", msg.removeprefix("FAILED (")
        elif tag == "mods" and (mods := _MODS.match(msg)):
            kind = "ok" if int(mods[2]) > 0 else "mods-empty"
            msg = mods[0]
        else:
            continue
        events.append(
            {
                "at": at,
                "client": origin,
                "version": version,
                "platform": platform,
                "kind": kind,
                "msg": msg,
            }
        )
    return events


def summarize(events: Iterable[dict]) -> dict:
    """Group blocker counts, first/last timestamps and one example per platform."""
    result = {}
    for event in events:
        if event["kind"] == "ok":
            continue
        by_platform = result.setdefault(event["version"], {})
        by_kind = by_platform.setdefault(event["platform"], {})
        at = event["at"]
        entry = by_kind.setdefault(
            event["kind"], {"count": 0, "first": at, "last": at, "sample": event["msg"]}
        )
        entry["count"] += 1
        if at:
            entry["first"] = min(entry["first"] or at, at)
            entry["last"] = max(entry["last"] or at, at)
    return result


def _release_events(
    events: Iterable[dict], version: str, since: str | None
) -> Iterator[dict]:
    for event in events:
        if event["version"] != version and not event["version"].startswith(version + "-"):
            continue
        if not since or (event["at"] or "") >= since:
            yield event


def blockers(events: Iterable[dict], xyz: str, since: str | None = None) -> list[tuple]:
    keys = (
        (e["version"], e["platform"], e["kind"])
        for e in _release_events(events, xyz, since)
        if e["kind"] != "ok"
    )
    return list(dict.fromkeys(keys))


def validated(
    events: Iterable[dict], xyz: str, since: str | None = None
) -> list[tuple]:
    return [
        (e["version"], e["platform"], e["at"])
        for e in _release_events(events, xyz, since)
        if e["kind"] == "ok"
    ]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--log", required=True, type=Path, help="Local diagnostic log file"
    )
    parser.add_argument("--version", help="Stable x.y.z line including prereleases")
    parser.add_argument("--since", help="Inclusive cutoff as YYYY-MM-DD HH:MM:SS")
    args = parser.parse_args(argv)
    with args.log.open(encoding="utf-8", errors="replace") as log:
        events = parse(log)
    if not args.version:
        print(json.dumps(summarize(events), indent=2))
        return 0
    line = list(_release_events(events, args.version, args.since))
    found = blockers(line, args.version)
    ok = validated(line, args.version)
    detail = {
        f"{v} {p}": kinds
        for v, platforms in summarize(line).items()
        for p, kinds in platforms.items()
    }
    report = {
        "version": args.version,
        "since": args.since,
        "blockers": found,
        "validated_by": ok,
        "detail": detail,
    }
    print(json.dumps(report, indent=2))
    if found:
        return 2
    return 0 if ok else 3


if __name__ == "__main__":
    raise SystemExit(main())
