//! Updates from GitHub releases (tauri-plugin-updater).
//!
//! The app reads `latest.json` from the newest release of m4vik/ExileDeskTools
//! (tauri.conf.json → plugins.updater). Build-Installer.ps1 signs the release installer and version.
//! The app checks the signature against the public key in its config before it runs anything. The installer also carries
//! ExileDesk Trade and the market runtime, so one update moves all three.
//!
//! Installing: our helper processes (Trade, market server, MCP and its tunnel) are stopped first,
//! because the NSIS installer replaces their files; then the installer runs in passive mode and the
//! app exits, and the installer starts the new version.
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    current: String,
    /// None: this is the newest version.
    version: Option<String>,
    notes: Option<String>,
    date: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

/// Errors as a player reads them: the release feed is missing (private repo, no release yet) or offline.
fn friendly(error: tauri_plugin_updater::Error) -> String {
    let text = error.to_string();
    let lower = text.to_lowercase();
    if lower.contains("404") || lower.contains("valid release json") || lower.contains("not found") {
        "No published update was found. Releases appear here once they are published on GitHub.".into()
    } else if lower.contains("signature") {
        format!("The update is not signed with this app's key, so it was not installed. ({text})")
    } else if lower.contains("dns") || lower.contains("connect") || lower.contains("timed out") || lower.contains("network") {
        "Could not reach GitHub. Check the internet connection and try again.".into()
    } else {
        format!("Update check failed: {text}")
    }
}

#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    let update = app.updater().map_err(friendly)?.check().await.map_err(friendly)?;
    let info = UpdateInfo {
        current,
        version: update.as_ref().map(|u| u.version.clone()),
        notes: update.as_ref().and_then(|u| u.body.clone()),
        date: update.as_ref().and_then(|u| u.date.map(|d| d.to_string())),
    };
    *pending.0.lock().map_err(|e| e.to_string())? = update;
    Ok(info)
}

/// Downloads the update found by `update_check` (progress as `update-progress` events), stops the
/// helper processes and starts the installer. The app exits when the installer starts.
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<(), String> {
    let update = pending.0.lock().map_err(|e| e.to_string())?.take()
        .ok_or("Check for updates first.")?;
    let mut downloaded = 0u64;
    let events = app.clone();
    let bytes = update.download(move |chunk, total| {
        downloaded += chunk as u64;
        let _ = events.emit("update-progress", Progress { downloaded, total });
    }, || {}).await.map_err(friendly)?;
    // The installer replaces Trade, the market runtime and the MCP files: stop them first.
    {
        let state = app.state::<crate::Shared>();
        state.lock().map_err(|error| error.to_string())?.save()?;
    }
    crate::stop_local_market(&app).await.map_err(|error| {
        format!("Could not stop the local market server before installing the update: {error}")
    })?;
    app.state::<crate::trade_app::TradeApp>().shutdown();
    app.state::<crate::mcp_bridge::McpBridge>().stop();
    update.install(bytes).map_err(friendly)?;
    #[cfg(not(windows))]
    app.restart();
    #[cfg(windows)]
    Ok(())
}
