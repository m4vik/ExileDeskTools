# Code signing policy

How ExileDesk Trade desktop releases are built and what to expect on first run.

## Privacy

ExileDesk Trade transfers no information to other networked systems beyond what the features
need (pathofexile.com, public market-data sources) and update checks against this repository's
GitHub Releases. It sends no telemetry. See [`SECURITY.md`](SECURITY.md) for the host list.

## Signing status

- **Windows (x64):** `ExileDesk-Trade-Setup-<version>.exe` and the portable
  `ExileDesk-Trade-<version>-win-x64.zip` are **unsigned**. SmartScreen shows "Unknown publisher"
  on first run: **More info → Run anyway**.
- **macOS:** not built by the fork at the moment.

## Build and release

1. Releases are built from public commits of `https://github.com/m4vik/ExileDesk-Trade` with
   [`Build-Exe.cmd`](Build-Exe.cmd) (backend smoke test included).
2. The maintainer (`m4vik`) uploads the installer, its `.blockmap` and `latest.yml` to a GitHub
   Release; installed apps auto-update from there.
3. Anyone who prefers not to run an unsigned binary can build it locally the same way.

## Third-party code

MIT ([`LICENSE`](LICENSE)); original Arbiter code © Shazambom. Vendored query-building code from
Exiled Exchange 2 keeps its MIT license and attribution in
[`desktop/src/vendor/ee2-query/`](desktop/src/vendor/ee2-query/).
