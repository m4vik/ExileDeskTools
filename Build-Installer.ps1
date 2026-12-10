param([switch]$SkipTrade, [switch]$Release)
$ErrorActionPreference = 'Stop'

$protectedKey = Join-Path $env:USERPROFILE '.tauri/exile-desk-signing/exile-desk-updater.key.dpapi'
$legacyKey = Join-Path $env:USERPROFILE '.tauri/exile-desk-updater.key'
if ($Release -and !$env:TAURI_SIGNING_PRIVATE_KEY -and !(Test-Path -LiteralPath $protectedKey) -and !(Test-Path -LiteralPath $legacyKey)) {
    throw 'Updater signing key missing. See docs/RELEASING.md or omit -Release for a local installer.'
}

$runtimeVersion = '24.14.1'
$archiveName = "node-v$runtimeVersion-win-x64.zip"
$upstream = "https://nodejs.org/dist/v$runtimeVersion"
$assets = Join-Path $PSScriptRoot 'src-tauri/target/installer-assets'
$runtime = Join-Path $assets 'market-runtime'
$archive = Join-Path $assets $archiveName

New-Item -ItemType Directory -Force -Path $runtime | Out-Null
$checksumFile = Join-Path $assets 'SHASUMS256.txt'
if (!(Test-Path -LiteralPath $checksumFile)) {
    Invoke-WebRequest "$upstream/SHASUMS256.txt" -OutFile $checksumFile
}
$escapedArchiveName = [regex]::Escape($archiveName)
$hashLine = Select-String -LiteralPath $checksumFile -Pattern "^([a-f0-9]{64})\s+$escapedArchiveName$"
if (!$hashLine) { throw "No checksum found for $archiveName." }
$expectedHash = $hashLine.Matches[0].Groups[1].Value
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $expectedHash) {
    $download = "$archive.download"
    Invoke-WebRequest "$upstream/$archiveName" -OutFile $download
    if ((Get-FileHash -LiteralPath $download).Hash -ne $expectedHash) { throw "Invalid checksum for $archiveName." }
    Move-Item -LiteralPath $download -Destination $archive -Force
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    foreach ($asset in @{ 'node.exe' = 'node.exe'; 'LICENSE' = 'NODE-LICENSE.txt' }.GetEnumerator()) {
        $entry = $zip.GetEntry("node-v$runtimeVersion-win-x64/$($asset.Key)")
        if (!$entry) { throw "Missing $($asset.Key) in Node.js distribution." }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $runtime $asset.Value), $true)
    }
} finally {
    $zip.Dispose()
}

New-Item -ItemType Directory -Force -Path (Join-Path $runtime 'server') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $runtime 'shared') | Out-Null
foreach ($file in 'package.json','package-lock.json','server/main.ts','server/store.ts','shared/market.ts','shared/marketBar.ts','shared/exchangePlanner.ts','shared/investments.ts','shared/flipIdeas.ts','shared/itemInfo.ts','shared/trade2Leagues.json','shared/tradeRateLimit.ts','shared/tradeFeed.ts') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $runtime $file) -Force
}
# The guide-pack MCP server (server/mcp.ts) and what it imports: an AI client runs it with the bundled
# node.exe (docs/PACK-AUTHORING.md). Pure TypeScript run by Node's type stripping, no npm packages.
New-Item -ItemType Directory -Force -Path (Join-Path $runtime 'shared/guide'), (Join-Path $runtime 'shared/guideData'), (Join-Path $runtime 'server/mcpTools'), (Join-Path $runtime 'tradeData') | Out-Null
foreach ($file in 'server/mcp.ts','server/mcpTools/market.ts','server/mcpTools/searchImport.ts','shared/shortArbitrage.ts','shared/tradeFilters.json','shared/guide/pack.ts','shared/guide/packGuidelines.ts','shared/guide/buildAdvice.ts','shared/guide/campaignGemSources.ts','shared/guide/tokens.ts','shared/campaignAreaLevels.json','shared/guide/importers.ts','shared/guide/resolve.ts','shared/guide/schema.ts','shared/guide/position.ts','shared/gemProgress.ts','shared/campaignTracker.ts','shared/campaignZoneMatch.ts','shared/campaignZones.json','shared/guideData/genericRoute.json') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $runtime $file) -Force
}
# Trade site item and stat lists: find_trade_entries and build_search_import use them offline.
foreach ($name in 'items.json','stats.json') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "trade/desktop/src/vendor/ee2-query/data/trade/$name") -Destination (Join-Path $runtime "tradeData/$name") -Force
}
Push-Location $runtime
try {
    & (Join-Path $runtime 'node.exe') --input-type=module -e "import './server/mcp.ts'"
    if ($LASTEXITCODE) { throw "Packaged MCP runtime failed to load ($LASTEXITCODE)." }
} finally {
    Pop-Location
}
# New id for every build. The app stops a market server left running by an older install when the id differs.
[guid]::NewGuid().ToString() | Set-Content -LiteralPath (Join-Path $runtime 'build-id.txt') -Encoding ascii -NoNewline
npm.cmd ci --prefix $runtime --omit=dev --ignore-scripts --no-audit --no-fund --prefer-offline
if ($LASTEXITCODE) { throw "Failed to prepare runtime dependencies ($LASTEXITCODE)." }

# ExileDesk Trade (trade/): Electron app + its PyInstaller backend, built unpacked and shipped as the
# `trade/` resource. Exile Desk docks it into the Trade page (src-tauri/src/trade_app.rs).
# Needs Python 3.12 and Git for Windows (see trade/Build-Exe.cmd). -SkipTrade keeps the last build.
$tradeAssets = Join-Path $assets 'trade'
if (!$SkipTrade) {
    & cmd.exe /c "`"$(Join-Path $PSScriptRoot 'trade/Build-Exe.cmd')`" --dir"
    if ($LASTEXITCODE) { throw "ExileDesk Trade build failed ($LASTEXITCODE)." }
    $unpacked = Join-Path $PSScriptRoot 'trade/desktop/release/win-unpacked'
    if (!(Test-Path -LiteralPath (Join-Path $unpacked 'ExileDeskTrade.exe'))) { throw "ExileDeskTrade.exe missing in $unpacked." }
    if (Test-Path -LiteralPath $tradeAssets) { Remove-Item -LiteralPath $tradeAssets -Recurse -Force }
    Copy-Item -LiteralPath $unpacked -Destination $tradeAssets -Recurse
    # Tells Trade it ships inside Exile Desk: its own updater stays off (Exile Desk updates carry it).
    Set-Content -LiteralPath (Join-Path $tradeAssets 'resources/exiledesk-bundled') -Value 'exile-desk' -Encoding ascii -NoNewline
}
if (!(Test-Path -LiteralPath (Join-Path $tradeAssets 'ExileDeskTrade.exe'))) { throw "No ExileDesk Trade build in $tradeAssets; run without -SkipTrade." }
if ($Release) {
    $marketSeed = Join-Path $tradeAssets 'resources/market-seed'
    if ((Test-Path -LiteralPath $marketSeed) -and (Get-ChildItem -LiteralPath $marketSeed -Force -File -Recurse | Select-Object -First 1)) {
        throw 'Release staging contains market seed data. Rebuild Trade with an empty market-seed directory.'
    }
}

$targetDir = 'src-tauri/target/installer'
if ($Release) {
    $targetDir = 'src-tauri/target/installer-release'
}
$env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot $targetDir
Push-Location $PSScriptRoot
try {
    $previousRustFlags = $env:CARGO_ENCODED_RUSTFLAGS
    try {
        if ($Release) {
            # Rust embeds source locations and MSVC can embed an absolute PDB path.
            $separator = [char]0x1f
            $rustFlags = @($previousRustFlags -split $separator | Where-Object { $_ })
            if (!$previousRustFlags -and $env:RUSTFLAGS) {
                $rustFlags = @($env:RUSTFLAGS -split '\s+' | Where-Object { $_ })
            }
            $rustFlags += @("--remap-path-prefix=$env:USERPROFILE=/build",
                "--remap-path-prefix=$PSScriptRoot=/workspace", '-C', 'link-arg=/PDBALTPATH:%_PDB%')
            $env:CARGO_ENCODED_RUSTFLAGS = $rustFlags -join $separator
        }
        npm.cmd run desktop -- build --target x86_64-pc-windows-msvc --config src-tauri/tauri.installer.conf.json --bundles nsis
        if ($LASTEXITCODE) { throw "NSIS build failed ($LASTEXITCODE)." }
    } finally {
        $env:CARGO_ENCODED_RUSTFLAGS = $previousRustFlags
    }
    if ($Release) {
        $version = (Get-Content -LiteralPath 'src-tauri/tauri.conf.json' -Raw | ConvertFrom-Json).version
        $bundle = Join-Path $env:CARGO_TARGET_DIR 'x86_64-pc-windows-msvc/release/bundle/nsis'
        $setups = @(Get-ChildItem -LiteralPath $bundle -File -Filter "*_${version}_x64-setup.exe")
        if ($setups.Count -ne 1) { throw "Expected one NSIS setup for $version in $bundle." }
        $key = $env:TAURI_SIGNING_PRIVATE_KEY
        $password = $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD
        if (!$key) {
            # Load the local key after the build so npm, Cargo and NSIS do not inherit it.
            if (Test-Path -LiteralPath $protectedKey) {
                Add-Type -AssemblyName System.Security
                $bytes = [Security.Cryptography.ProtectedData]::Unprotect(
                    [IO.File]::ReadAllBytes($protectedKey), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
                try { $key = [Text.Encoding]::UTF8.GetString($bytes).Trim() }
                finally { [Array]::Clear($bytes, 0, $bytes.Length) }
            } else {
                $key = Get-Content -LiteralPath $legacyKey -Raw
            }
        }
        $signer = [Diagnostics.ProcessStartInfo]::new()
        $signer.FileName = (Get-Command node.exe).Source
        $signer.Arguments = "node_modules/@tauri-apps/cli/tauri.js signer sign --app-version $version `"$($setups[0].FullName)`""
        $signer.WorkingDirectory = $PSScriptRoot
        $signer.UseShellExecute = $false
        $signer.EnvironmentVariables['TAURI_SIGNING_PRIVATE_KEY'] = $key
        $signer.EnvironmentVariables['TAURI_SIGNING_PRIVATE_KEY_PASSWORD'] = [string]$password
        try {
            $process = [Diagnostics.Process]::Start($signer)
            try {
                $process.WaitForExit()
                if ($process.ExitCode) { throw "Updater signing failed ($($process.ExitCode))." }
            } finally { $process.Dispose() }
        } finally {
            [void]$signer.EnvironmentVariables.Remove('TAURI_SIGNING_PRIVATE_KEY')
            [void]$signer.EnvironmentVariables.Remove('TAURI_SIGNING_PRIVATE_KEY_PASSWORD')
            $key = $null
            $password = $null
        }
        node scripts/release-manifest.mjs
        if ($LASTEXITCODE) { throw "Release manifest failed ($LASTEXITCODE)." }
    }
} finally {
    Pop-Location
}
