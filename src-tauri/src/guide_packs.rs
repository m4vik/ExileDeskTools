//! Guide packs folder: `<app data>\packs\*.json` (shared/guide/pack.ts).
//!
//! Anything dropped there is read by the Builds tab and the info bars as a pack: a file the user copied
//! in, or one the MCP server (mcp/server.ts, tool `add_pack`) wrote for an AI client. The app data dir is
//! `%APPDATA%\work.exiledesk.personal`, or `EXILE_DESK_PROFILE` for an isolated profile, as in main.rs.

use serde::Serialize;
use std::{fs, path::PathBuf, time::UNIX_EPOCH};
use tauri::Manager;

const MAX_FILE: u64 = 4 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackFile {
    name: String,
    text: String,
    modified: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PacksFolder {
    dir: String,
    files: Vec<PackFile>,
    /// Files skipped (too large, unreadable), with the reason.
    skipped: Vec<String>,
}

fn packs_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = match std::env::var_os("EXILE_DESK_PROFILE") {
        Some(dir) => PathBuf::from(dir),
        None => app.path().app_data_dir().map_err(|e| e.to_string())?,
    };
    let dir = base.join("packs");
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
    Ok(dir)
}

/// A plain file name in the folder: no separators, no `..`, ends in .json.
fn safe_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 120 && name.to_ascii_lowercase().ends_with(".json")
        && !name.contains(['/', '\\', ':']) && !name.contains("..")
}

#[tauri::command]
pub fn guide_packs_list(app: tauri::AppHandle) -> Result<PacksFolder, String> {
    let dir = packs_dir(&app)?;
    let mut files = Vec::new();
    let mut skipped = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !safe_name(&name) {
            continue;
        }
        let Ok(meta) = entry.metadata() else { continue };
        if !meta.is_file() {
            continue;
        }
        if meta.len() > MAX_FILE {
            skipped.push(format!("{name}: larger than 4 MB"));
            continue;
        }
        let modified = meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
        match fs::read_to_string(entry.path()) {
            Ok(text) => files.push(PackFile { name, text, modified }),
            Err(e) => skipped.push(format!("{name}: {e}")),
        }
    }
    files.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(PacksFolder { dir: dir.display().to_string(), files, skipped })
}

#[tauri::command]
pub fn guide_packs_delete(app: tauri::AppHandle, name: String) -> Result<(), String> {
    if !safe_name(&name) {
        return Err("Not a pack file name.".into());
    }
    let path = packs_dir(&app)?.join(&name);
    fs::remove_file(&path).map_err(|e| format!("Could not delete {name}: {e}"))
}

/// Opens the folder in Explorer so the user can drop files in.
#[tauri::command]
pub fn guide_packs_open(app: tauri::AppHandle) -> Result<String, String> {
    let dir = packs_dir(&app)?;
    #[cfg(windows)]
    std::process::Command::new("explorer.exe").arg(&dir).spawn().map_err(|e| e.to_string())?;
    Ok(dir.display().to_string())
}

#[test]
fn only_plain_json_names_are_accepted() {
    assert!(safe_name("my-pack.json"));
    assert!(safe_name("Pohx Build.JSON"));
    assert!(!safe_name("../desk.sqlite"));
    assert!(!safe_name("..\\x.json"));
    assert!(!safe_name("C:x.json"));
    assert!(!safe_name("notes.txt"));
}
