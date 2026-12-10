//! Exile Desk's MCP server for AI chats (server/mcp.ts), as Settings → AI (MCP) runs it.
//!
//! - Codex runs the server itself over stdio: `mcp_codex_connect` writes the
//!   `[mcp_servers.exile-desk]` block into ~/.codex/config.toml (or $CODEX_HOME).
//! - ChatGPT only talks to a public HTTPS address. "Remote access" starts the server in HTTP mode on
//!   127.0.0.1 and a Cloudflare quick tunnel (cloudflared, downloaded once into the profile) in front
//!   of it. The address ChatGPT gets is `<tunnel>/mcp/<secret>`: without the secret the server
//!   answers 404. The secret is kept in the profile and can be replaced at any time, which cuts off
//!   every chat that had the old address. Nothing listens beyond 127.0.0.1 unless the tunnel is on.
//!
//! The tunnel address changes every time it starts (quick tunnels have no fixed name), so the
//! connector in ChatGPT needs the new address after each start. A fixed address needs a named
//! Cloudflare tunnel or similar pointed at the local port shown in Settings.
use serde::Serialize;
use std::{
    io::{BufRead, BufReader},
    net::TcpListener,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{mpsc, Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

const TOKEN_KEY: &str = "mcp-http-token";
const CLOUDFLARED_URL: &str = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
struct Inner {
    server: Option<Child>,
    tunnel: Option<Child>,
    port: u16,
    tunnel_url: Option<String>,
    error: Option<String>,
    busy: bool,
}

#[derive(Default, Clone)]
pub struct McpBridge(Arc<Mutex<Inner>>);

impl McpBridge {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }
    /// Stops the server and the tunnel (app exit, update install).
    pub fn stop(&self) {
        let mut inner = self.lock();
        for child in [inner.server.take(), inner.tunnel.take()].into_iter().flatten() {
            let mut child = child;
            let _ = child.kill();
            let _ = child.wait();
        }
        inner.tunnel_url = None;
        inner.port = 0;
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpState {
    running: bool,
    busy: bool,
    port: u16,
    local_url: Option<String>,
    /// The address to paste into ChatGPT (tunnel + secret path).
    public_url: Option<String>,
    tunnel: bool,
    error: Option<String>,
    /// Command and arguments an MCP client runs for stdio.
    command: String,
    args: Vec<String>,
    codex_config: String,
    codex_connected: bool,
    cloudflared_installed: bool,
}

fn alive(child: &mut Option<Child>) -> bool {
    match child {
        Some(process) => matches!(process.try_wait(), Ok(None)),
        None => false,
    }
}

fn profile_dir(app: &AppHandle) -> PathBuf {
    std::env::var_os("EXILE_DESK_PROFILE").map(PathBuf::from)
        .or_else(|| app.path().app_data_dir().ok())
        .unwrap_or_else(|| PathBuf::from("."))
}

/// Node's entry-point resolver expects ordinary drive or UNC paths on Windows.
fn launcher_path(path: PathBuf) -> PathBuf {
    #[cfg(windows)]
    if let Some(text) = path.to_str() {
        if let Some(unc) = text.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{unc}"));
        }
        if matches!(path.components().next(), Some(std::path::Component::Prefix(prefix))
            if matches!(prefix.kind(), std::path::Prefix::VerbatimDisk(_)))
        {
            return PathBuf::from(&text[4..]);
        }
    }
    path
}

/// node and server/mcp.ts: the installed runtime, else a source checkout with node on PATH.
fn launcher(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    if let Ok(resources) = app.path().resource_dir() {
        let runtime = resources.join("market-runtime");
        let (node, script) = (runtime.join("node.exe"), runtime.join("server").join("mcp.ts"));
        if node.is_file() && script.is_file() {
            return Ok((launcher_path(node), launcher_path(script)));
        }
    }
    let starts = [std::env::current_exe().ok(), std::env::current_dir().ok()];
    for start in starts.into_iter().flatten() {
        for dir in start.ancestors() {
            let script = dir.join("server").join("mcp.ts");
            if script.is_file() && dir.join("package.json").is_file() {
                return Ok((PathBuf::from("node"), launcher_path(script)));
            }
        }
    }
    Err("The MCP server was not found. Reinstall Exile Desk.".into())
}

fn token(app: &AppHandle, renew: bool) -> Result<String, String> {
    let state = app.state::<crate::Shared>();
    let engine = state.lock().map_err(|e| e.to_string())?;
    if !renew {
        if let Some(saved) = crate::get(&engine.db, TOKEN_KEY)?.and_then(|raw| serde_json::from_str::<String>(&raw).ok()) {
            if saved.len() >= 32 {
                return Ok(saved);
            }
        }
    }
    let mut bytes = [0u8; 24];
    getrandom(&mut bytes)?;
    let fresh: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    crate::put(&engine.db, TOKEN_KEY, &serde_json::to_string(&fresh).map_err(|e| e.to_string())?)?;
    Ok(fresh)
}

/// 192 bits from the OS (RtlGenRandom via BCryptGenRandom is not in our windows-sys features; the
/// system RNG behind std's HashMap keys is, through RandomState, but that is not a CSPRNG contract).
#[cfg(windows)]
fn getrandom(out: &mut [u8]) -> Result<(), String> {
    #[link(name = "advapi32")]
    extern "system" {
        #[link_name = "SystemFunction036"]
        fn rtl_gen_random(buffer: *mut u8, length: u32) -> u8;
    }
    if unsafe { rtl_gen_random(out.as_mut_ptr(), out.len() as u32) } == 0 {
        return Err("The system random generator failed.".into());
    }
    Ok(())
}
#[cfg(not(windows))]
fn getrandom(out: &mut [u8]) -> Result<(), String> {
    use std::io::Read;
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(out)).map_err(|e| e.to_string())
}

fn hide(command: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn codex_config_path() -> Option<PathBuf> {
    std::env::var_os("CODEX_HOME").map(PathBuf::from)
        .or_else(|| std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(|home| PathBuf::from(home).join(".codex")))
        .map(|dir| dir.join("config.toml"))
}

/// TOML literal strings keep Windows paths readable; a path with a quote falls back to an escaped string.
fn toml_string(value: &str) -> String {
    if value.contains('\'') || value.contains('\n') {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    } else {
        format!("'{value}'")
    }
}

fn codex_block(node: &Path, script: &Path) -> String {
    format!("[mcp_servers.exile-desk]\ncommand = {}\nargs = [{}]\nstartup_timeout_sec = 20\n",
        toml_string(&node.to_string_lossy()), toml_string(&script.to_string_lossy()))
}

/// The config with our block replaced (or added at the end); every other table is left as it was.
fn with_codex_block(existing: &str, block: &str) -> String {
    let mut out = String::new();
    let mut skipping = false;
    for line in existing.lines() {
        let header = line.trim_start().starts_with('[');
        if header {
            skipping = line.trim() == "[mcp_servers.exile-desk]" || line.trim().starts_with("[mcp_servers.exile-desk.");
        }
        if !skipping {
            out.push_str(line);
            out.push('\n');
        }
    }
    let mut out = out.trim_end().to_string();
    if !out.is_empty() {
        out.push_str("\n\n");
    }
    out.push_str(block);
    out
}

fn cloudflared_path(app: &AppHandle) -> PathBuf {
    profile_dir(app).join("tools").join("cloudflared.exe")
}

fn snapshot(app: &AppHandle, bridge: &McpBridge) -> McpState {
    let launch = launcher(app);
    let (command, args) = match &launch {
        Ok((node, script)) => (node.to_string_lossy().into_owned(), vec![script.to_string_lossy().into_owned()]),
        Err(_) => (String::new(), vec![]),
    };
    let codex_config = codex_config_path().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let codex_connected = codex_config_path().and_then(|p| std::fs::read_to_string(p).ok())
        .is_some_and(|text| text.lines().any(|line| line.trim() == "[mcp_servers.exile-desk]"));
    let secret = token(app, false).ok();
    let mut inner = bridge.lock();
    let running = alive(&mut inner.server);
    if !running && inner.server.is_some() {
        inner.server = None;
        inner.error.get_or_insert_with(|| "The MCP server stopped. See mcp.log in the profile folder.".into());
    }
    let tunnel = alive(&mut inner.tunnel);
    if !tunnel {
        inner.tunnel_url = None;
    }
    let path = |base: &str| secret.as_ref().map(|s| format!("{}/mcp/{s}", base.trim_end_matches('/')));
    McpState {
        running, busy: inner.busy, port: inner.port,
        local_url: running.then(|| format!("http://127.0.0.1:{}", inner.port)).and_then(|base| path(&base)),
        public_url: inner.tunnel_url.as_deref().and_then(path),
        tunnel, error: inner.error.clone(), command, args, codex_config, codex_connected,
        cloudflared_installed: cloudflared_path(app).is_file(),
    }
}

/// Spawns the HTTP server and waits for it to listen. Called without the lock held.
fn spawn_server(app: &AppHandle) -> Result<(Child, u16), String> {
    let (node, script) = launcher(app)?;
    let secret = token(app, false)?;
    let port = TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map_err(|e| e.to_string())?.port();
    let profile = profile_dir(app);
    let log = std::fs::File::create(profile.join("mcp.log")).map_err(|e| e.to_string())?;
    let mut command = Command::new(&node);
    command.arg(&script).arg("--http").arg(port.to_string())
        .current_dir(script.parent().and_then(Path::parent).unwrap_or(Path::new(".")))
        .env("EXILE_DESK_MCP_TOKEN", &secret)
        .env("EXILE_DESK_PROFILE", &profile)
        .env_remove("NODE_OPTIONS")
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(log);
    let mut child = hide(&mut command).spawn().map_err(|e| format!("Could not start the MCP server: {e}"))?;
    // Wait for its "listening" line (or its exit) for up to ten seconds.
    let stdout = child.stdout.take().ok_or("No output from the MCP server.")?;
    let (sender, receiver) = mpsc::channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.starts_with("EXILE_DESK_MCP_LISTENING") {
                let _ = sender.send(());
            }
        }
    });
    if receiver.recv_timeout(Duration::from_secs(10)).is_err() {
        let _ = child.kill();
        return Err("The MCP server did not start. See mcp.log in the profile folder.".into());
    }
    Ok((child, port))
}

/// The running server's port, starting one when none runs.
fn ensure_server(app: &AppHandle, bridge: &McpBridge) -> Result<u16, String> {
    {
        let mut inner = bridge.lock();
        if alive(&mut inner.server) {
            return Ok(inner.port);
        }
    }
    let (child, port) = spawn_server(app)?;
    let mut inner = bridge.lock();
    inner.server = Some(child);
    inner.port = port;
    Ok(port)
}

fn ensure_cloudflared(app: &AppHandle) -> Result<PathBuf, String> {
    let path = cloudflared_path(app);
    if path.is_file() {
        return Ok(path);
    }
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let partial = path.with_extension("download");
    let system = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
    let mut command = Command::new(Path::new(&system).join("System32").join("curl.exe"));
    command.args(["-fsSL", "--retry", "2", "-o"]).arg(&partial).arg(CLOUDFLARED_URL);
    let status = hide(&mut command).status().map_err(|e| format!("Could not download cloudflared: {e}"))?;
    if !status.success() {
        let _ = std::fs::remove_file(&partial);
        return Err("Could not download cloudflared from GitHub.".into());
    }
    let mut check = Command::new(&partial);
    check.arg("--version");
    if !hide(&mut check).status().is_ok_and(|s| s.success()) {
        let _ = std::fs::remove_file(&partial);
        return Err("The downloaded cloudflared does not run.".into());
    }
    std::fs::rename(&partial, &path).map_err(|e| e.to_string())?;
    Ok(path)
}

/// The public address in a cloudflared log line: https://<name>.trycloudflare.com, never its API host.
fn tunnel_address(line: &str) -> Option<String> {
    let start = line.find("https://")?;
    let url: String = line[start..].chars().take_while(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '/' | '.' | '-')).collect();
    let host = url.trim_start_matches("https://").trim_end_matches('/');
    (host.ends_with(".trycloudflare.com") && host != "api.trycloudflare.com" && !host.contains('/')).then(|| format!("https://{host}"))
}

/// Starts a quick tunnel to the local port and waits up to 40 s for its https address.
fn start_tunnel(app: &AppHandle, bridge: &McpBridge, port: u16) -> Result<(), String> {
    let cloudflared = ensure_cloudflared(app)?;
    let mut command = Command::new(cloudflared);
    command.args(["tunnel", "--no-autoupdate", "--url"]).arg(format!("http://127.0.0.1:{port}"))
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    let mut child = hide(&mut command).spawn().map_err(|e| format!("Could not start the tunnel: {e}"))?;
    let stderr = child.stderr.take().ok_or("No output from cloudflared.")?;
    bridge.lock().tunnel = Some(child);
    let (sender, receiver) = mpsc::channel::<Result<(), String>>();
    let shared = bridge.clone();
    std::thread::spawn(move || {
        let mut sent = false;
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if sent {
                continue;
            }
            if let Some(url) = tunnel_address(&line) {
                shared.lock().tunnel_url = Some(url);
                let _ = sender.send(Ok(()));
                sent = true;
            } else if line.contains("failed to request quick Tunnel") {
                let _ = sender.send(Err("Cloudflare did not hand out a tunnel (api.trycloudflare.com is unreachable from this network or busy). Try again later, or put your own tunnel in front of the local address.".into()));
                sent = true;
            }
        }
    });
    receiver.recv_timeout(Duration::from_secs(45))
        .unwrap_or_else(|_| Err("The tunnel did not get an address. Check the internet connection and try again.".to_string()))
}

#[tauri::command]
pub fn mcp_state(app: AppHandle, bridge: State<'_, McpBridge>) -> McpState {
    snapshot(&app, &bridge)
}

/// Starts the HTTP server, and the tunnel when `remote`.
#[tauri::command]
pub async fn mcp_start(app: AppHandle, bridge: State<'_, McpBridge>, remote: bool) -> Result<McpState, String> {
    let bridge = bridge.inner().clone();
    {
        let mut inner = bridge.lock();
        if inner.busy {
            return Err("Already starting.".into());
        }
        inner.busy = true;
        inner.error = None;
    }
    let worker = bridge.clone();
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let port = ensure_server(&handle, &worker)?;
        if remote && !alive(&mut worker.lock().tunnel) {
            start_tunnel(&handle, &worker, port)?;
        }
        Ok(())
    }).await.map_err(|e| e.to_string())?;
    {
        let mut inner = bridge.lock();
        inner.busy = false;
        if let Err(error) = &result {
            inner.error = Some(error.clone());
        }
    }
    if result.is_err() && remote {
        // A half-started remote session should not leave a tunnel without a server or the reverse.
        bridge.stop();
    }
    result.map(|_| snapshot(&app, &bridge))
}

#[tauri::command]
pub fn mcp_stop(app: AppHandle, bridge: State<'_, McpBridge>) -> McpState {
    bridge.stop();
    bridge.lock().error = None;
    snapshot(&app, &bridge)
}

/// A new secret: every address given out before stops working. A running server is restarted with it.
#[tauri::command]
pub async fn mcp_rotate_token(app: AppHandle, bridge: State<'_, McpBridge>) -> Result<McpState, String> {
    token(&app, true)?;
    let bridge = bridge.inner().clone();
    let (server, tunnel) = {
        let mut inner = bridge.lock();
        (alive(&mut inner.server), alive(&mut inner.tunnel))
    };
    if server {
        // The server checks the secret, so it restarts; the tunnel follows it to the new port.
        bridge.stop();
        let worker = bridge.clone();
        let handle = app.clone();
        tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
            let port = ensure_server(&handle, &worker)?;
            if tunnel {
                start_tunnel(&handle, &worker, port)?;
            }
            Ok(())
        }).await.map_err(|e| e.to_string())??;
    }
    Ok(snapshot(&app, &bridge))
}

/// Writes the Exile Desk server into Codex's config (replacing an older entry of ours).
#[tauri::command]
pub fn mcp_codex_connect(app: AppHandle, bridge: State<'_, McpBridge>) -> Result<McpState, String> {
    let (node, script) = launcher(&app)?;
    let path = codex_config_path().ok_or("Could not find the home folder for Codex.")?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let existing = std::fs::read_to_string(&path).unwrap_or_default();
    if !existing.is_empty() {
        let _ = std::fs::write(path.with_extension("toml.bak"), &existing);
    }
    std::fs::write(&path, with_codex_block(&existing, &codex_block(&node, &script))).map_err(|e| e.to_string())?;
    Ok(snapshot(&app, &bridge))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(windows)]
    #[test]
    fn launcher_paths_work_with_node_on_windows() {
        let cases = [
            (r"\\?\C:\Exile Desk\server\mcp.ts", r"C:\Exile Desk\server\mcp.ts"),
            (r"\\?\UNC\pc\share\server\mcp.ts", r"\\pc\share\server\mcp.ts"),
            (r"C:\Exile Desk\server\mcp.ts", r"C:\Exile Desk\server\mcp.ts"),
        ];
        for (input, expected) in cases {
            assert_eq!(launcher_path(PathBuf::from(input)).as_os_str(), Path::new(expected).as_os_str());
        }
    }

    #[test]
    fn codex_block_replaces_only_our_table() {
        let existing = "model = \"gpt-5\"\n\n[mcp_servers.exile-desk]\ncommand = 'old'\nargs = []\n\n[mcp_servers.other]\ncommand = 'x'\n";
        let block = codex_block(Path::new("C:\\A\\node.exe"), Path::new("C:\\A\\server\\mcp.ts"));
        let next = with_codex_block(existing, &block);
        assert!(next.contains("model = \"gpt-5\""));
        assert!(next.contains("[mcp_servers.other]\ncommand = 'x'"));
        assert!(!next.contains("'old'"));
        assert_eq!(next.matches("[mcp_servers.exile-desk]").count(), 1);
        assert!(next.contains("command = 'C:\\A\\node.exe'"));
        assert_eq!(with_codex_block("", &block), block);
    }

    #[test]
    fn tunnel_address_skips_the_api_host() {
        assert_eq!(tunnel_address(r#"failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": timeout"#), None);
        assert_eq!(tunnel_address("2026 INF |  https://brave-otter-12.trycloudflare.com                    |").as_deref(), Some("https://brave-otter-12.trycloudflare.com"));
    }
}
