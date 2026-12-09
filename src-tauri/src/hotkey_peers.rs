//! Hotkeys other tools on this PC listen for, so Settings → Hotkeys can say when an Exile Desk shortcut
//! also fires something there:
//! - ExileDesk Trade's travel hotkey (a real RegisterHotKey: whichever app starts first owns the combo,
//!   the other one fails to register it);
//! - Exiled Exchange 2's shortcuts (a passive keyboard hook: both apps react to the same press, e.g.
//!   Ctrl+D opens EE2's price check and Exile Desk's).
//! Read-only: nothing here changes another app's settings.
use std::path::PathBuf;

/// One shortcut another app uses: the normalized combo and who uses it, for the UI.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Peer {
    pub combo: String,
    pub owner: String,
}

const TRADE_DEFAULT: &str = "CommandOrControl+G";
const EE2_DEFAULTS: [(&str, &str); 3] = [("Ctrl + D", "price check"), ("Ctrl + Alt + D", "price check (locked)"), ("Shift + Space", "overlay")];

/// "Control+Shift+D", "Ctrl + Shift + D", "CommandOrControl+shift+d" → "ctrl+shift+D". None if it has no key.
pub(crate) fn normalize(combo: &str) -> Option<String> {
    let (mut ctrl, mut alt, mut shift, mut meta, mut key) = (false, false, false, false, None);
    for part in combo.split('+').map(str::trim).filter(|part| !part.is_empty()) {
        match part.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "commandorcontrol" | "cmdorctrl" | "cmdorcontrol" | "commandorctrl" => ctrl = true,
            "alt" | "option" => alt = true,
            "shift" => shift = true,
            "meta" | "super" | "win" | "windows" | "cmd" | "command" => meta = true,
            other => key = Some(if other.len() == 1 { other.to_ascii_uppercase() } else { other.to_owned() }),
        }
    }
    let key = key?;
    let mut out = String::new();
    for (on, name) in [(ctrl, "ctrl+"), (alt, "alt+"), (shift, "shift+"), (meta, "meta+")] {
        if on {
            out.push_str(name);
        }
    }
    out.push_str(&key);
    Some(out)
}

fn appdata() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(PathBuf::from)
}

fn read_json(path: PathBuf) -> Option<serde_json::Value> {
    serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
}

/// ExileDesk Trade's travel hotkey: `focusHotkey` in its desktop settings, else its default.
pub(crate) fn trade_peers(settings: Option<serde_json::Value>) -> Vec<Peer> {
    let combo = settings
        .as_ref()
        .and_then(|value| value.get("focusHotkey"))
        .and_then(|value| value.as_str())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(TRADE_DEFAULT);
    normalize(combo).map(|combo| Peer { combo, owner: "ExileDesk Trade — travel to hideout".into() }).into_iter().collect()
}

/// Exiled Exchange 2's shortcuts from its config (price check = hotkeyHold + hotkey, hotkeyLocked, and
/// every "…Key" field), or EE2's defaults when it is installed but has no saved config yet.
pub(crate) fn ee2_peers(config: Option<serde_json::Value>) -> Vec<Peer> {
    fn label(node: &serde_json::Map<String, serde_json::Value>) -> String {
        node.get("wtype").and_then(|value| value.as_str()).map(|value| value.replace('-', " ")).unwrap_or_else(|| "hotkey".into())
    }
    fn walk(value: &serde_json::Value, out: &mut Vec<Peer>) {
        match value {
            serde_json::Value::Array(items) => items.iter().for_each(|item| walk(item, out)),
            serde_json::Value::Object(node) => {
                let mut push = |combo: &str, what: String| {
                    if let Some(combo) = normalize(combo) {
                        out.push(Peer { combo, owner: format!("Exiled Exchange 2 — {what}") });
                    }
                };
                if let Some(key) = node.get("hotkey").and_then(|value| value.as_str()).filter(|key| !key.is_empty()) {
                    let hold = node.get("hotkeyHold").and_then(|value| value.as_str()).filter(|hold| !hold.is_empty());
                    push(&hold.map(|hold| format!("{hold} + {key}")).unwrap_or_else(|| key.into()), label(node));
                }
                if let Some(locked) = node.get("hotkeyLocked").and_then(|value| value.as_str()) {
                    push(locked, format!("{} (locked)", label(node)));
                }
                for (name, field) in node {
                    if name.ends_with("Key") && name != "hotkey" {
                        if let Some(combo) = field.as_str() {
                            push(combo, name.trim_end_matches("Key").to_owned());
                        }
                    }
                }
                node.values().for_each(|child| walk(child, out));
            }
            _ => {}
        }
    }
    let mut out = Vec::new();
    match config {
        Some(config) => walk(&config, &mut out),
        None => {
            for (combo, what) in EE2_DEFAULTS {
                if let Some(combo) = normalize(combo) {
                    out.push(Peer { combo, owner: format!("Exiled Exchange 2 — {what}") });
                }
            }
        }
    }
    out
}

/// Every known peer shortcut on this PC. Trade always counts (it ships inside Exile Desk); EE2 only
/// when its folder exists.
pub(crate) fn peers() -> Vec<Peer> {
    let Some(appdata) = appdata() else { return trade_peers(None) };
    let mut out = trade_peers(read_json(appdata.join("ExileDesk Trade").join("desktop-settings.json")));
    let ee2 = appdata.join("exiled-exchange-2");
    if ee2.is_dir() {
        out.extend(ee2_peers(read_json(ee2.join("apt-data").join("config.json"))));
    }
    out
}

/// Who else uses this Exile Desk shortcut ("Control+D"), joined for one line of UI.
pub(crate) fn shared_with(key: &str, peers: &[Peer]) -> Option<String> {
    let combo = normalize(key)?;
    let mut owners: Vec<&str> = peers.iter().filter(|peer| peer.combo == combo).map(|peer| peer.owner.as_str()).collect();
    owners.dedup();
    (!owners.is_empty()).then(|| owners.join("; "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_every_spelling() {
        assert_eq!(normalize("Control+Shift+d").as_deref(), Some("ctrl+shift+D"));
        assert_eq!(normalize("Ctrl + Shift + D").as_deref(), Some("ctrl+shift+D"));
        assert_eq!(normalize("CommandOrControl+G").as_deref(), Some("ctrl+G"));
        assert_eq!(normalize("Shift + Space").as_deref(), Some("shift+space"));
        assert_eq!(normalize("Ctrl"), None);
    }

    #[test]
    fn trade_travel_hotkey_saved_or_default() {
        assert_eq!(trade_peers(None)[0].combo, "ctrl+G");
        let saved = serde_json::json!({"focusHotkey": "CommandOrControl+Shift+T"});
        assert_eq!(trade_peers(Some(saved))[0].combo, "ctrl+shift+T");
    }

    #[test]
    fn ee2_config_and_defaults() {
        let config = serde_json::json!({"widgets": [
            {"wtype": "price-check", "hotkey": "D", "hotkeyHold": "Ctrl", "hotkeyLocked": "Ctrl + Alt + D"},
            {"wtype": "stash-search", "stashSearchKey": "Ctrl + F"}
        ], "overlayKey": "Shift + Space"});
        let peers = ee2_peers(Some(config));
        assert_eq!(shared_with("Control+D", &peers).as_deref(), Some("Exiled Exchange 2 — price check"));
        assert!(shared_with("Control+Alt+D", &peers).is_some());
        assert!(shared_with("Control+F", &peers).is_some());
        assert!(shared_with("Control+Shift+E", &peers).is_none());
        assert!(shared_with("Control+D", &ee2_peers(None)).is_some());
    }
}
