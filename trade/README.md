# ExileDesk Trade

A local desktop trading desk for Path of Exile 2: live searches in folders, one-hotkey travel to
hideout, Currency Exchange arbitrage and flipping after gold fees, stash and merchant tracking,
and price boards — all off the same live exchange rates, all running on your machine.

ExileDesk Trade is a fork of [Arbiter](https://github.com/Shazambom/shazam-poe2-dashboard) by
Shazambom (MIT). The fork has its own update channel and sends no telemetry, logs or reports
anywhere — the only outbound traffic is pathofexile.com, public market-data sources, and update
checks against this repository's releases.

## Install

Download `ExileDesk-Trade-Setup-<version>.exe` from
[Releases](https://github.com/m4vik/ExileDesk-Trade/releases) (or the portable `.zip`). Builds
are unsigned, so Windows SmartScreen asks once: **More info → Run anyway**. Log in from the top
bar with your Path of Exile or Steam account to use trade features.

An existing Arbiter profile (`%APPDATA%\Arbiter`) is copied over on first launch; the Arbiter
install itself is left untouched.

## Build from source (Windows)

Requirements: Node 22+, Python 3.12, Git for Windows.

```
Build-Exe.cmd
```

Produces `desktop\release\ExileDesk-Trade-Setup-<ver>.exe`, the portable zip and `latest.yml`.
To publish an update, bump `desktop/package.json` → `version`, build, and upload those three
files (plus the `.blockmap`) to a GitHub release; installed apps update automatically.

Dev loop and architecture: [`docs/dev-notes.md`](docs/dev-notes.md) and [`CLAUDE.md`](CLAUDE.md).

## License

MIT — see [LICENSE](LICENSE). Original work © Shazambom; fork changes © m4vik.
