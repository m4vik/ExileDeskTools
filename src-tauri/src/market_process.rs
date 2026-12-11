#[cfg(windows)]
mod windows {
    use serde::{Deserialize, Serialize};
    use std::{
        fs::{self, File},
        io,
        net::{SocketAddr, TcpStream},
        os::windows::{
            io::{AsRawHandle, FromRawHandle, OwnedHandle},
            process::CommandExt,
        },
        path::{Path, PathBuf},
        process::{Child, Command, Stdio},
        sync::Mutex,
        time::Duration,
    };
    use windows_sys::Win32::{
        Foundation::{FILETIME, HANDLE, WAIT_OBJECT_0},
        System::Threading::{
            GetProcessTimes, OpenProcess, TerminateProcess, WaitForSingleObject,
            BELOW_NORMAL_PRIORITY_CLASS, CREATE_NO_WINDOW,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
        },
    };

    #[derive(Serialize, Deserialize)]
    struct Receipt {
        pid: u32,
        started: u64,
        /// Build id of the server code that was started (see `runtime_build`). Older receipts have none.
        #[serde(default)]
        build: String,
    }

    /// Build id written by Build-Installer.ps1 into `market-runtime`. Every installer build gets a new one.
    /// Empty when the file is missing (development runs), which matches any receipt without a build id.
    fn runtime_build(runtime: &Path) -> String {
        fs::read_to_string(runtime.join("build-id.txt"))
            .map(|id| id.trim().to_owned())
            .unwrap_or_default()
    }

    enum Process {
        Child(Child),
        Existing(OwnedHandle),
    }

    impl Process {
        fn stop(&mut self) -> io::Result<()> {
            match self {
                Self::Child(child) => {
                    if child.try_wait()?.is_none() {
                        child.kill()?;
                        child.wait()?;
                    }
                }
                Self::Existing(process) => {
                    let handle = process.as_raw_handle();
                    if unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0 {
                        if unsafe { TerminateProcess(handle, 0) } == 0 {
                            return Err(io::Error::last_os_error());
                        }
                        if unsafe { WaitForSingleObject(handle, 5000) } != WAIT_OBJECT_0 {
                            return Err(io::Error::new(
                                io::ErrorKind::TimedOut,
                                "The server is still shutting down.",
                            ));
                        }
                    }
                }
            }
            Ok(())
        }
    }

    impl Process {
        fn alive(&mut self) -> bool {
            match self {
                Self::Child(child) => matches!(child.try_wait(), Ok(None)),
                Self::Existing(process) => {
                    let state = unsafe { WaitForSingleObject(process.as_raw_handle(), 0) };
                    state != WAIT_OBJECT_0
                }
            }
        }
    }

    pub struct LocalMarket {
        process: Mutex<Option<Process>>,
        resource_dir: PathBuf,
        data_dir: PathBuf,
        host: String,
    }

    impl LocalMarket {
        /// With `enabled == false` nothing is spawned, and a server left running in the background
        /// by an earlier session is stopped, so a disabled market costs no CPU or network.
        pub fn start(resource_dir: &Path, data_dir: &Path, host: &str, enabled: bool) -> Self {
            let market = Self {
                process: Mutex::new(None),
                resource_dir: resource_dir.to_path_buf(),
                data_dir: data_dir.to_path_buf(),
                host: host.to_owned(),
            };
            if enabled {
                let _ = market.ensure_running();
            } else {
                let build = runtime_build(&resource_dir.join("market-runtime"));
                if let Some(mut leftover) = reconnect(&data_dir.join("market-process.json"), &build) {
                    let _ = leftover.stop();
                }
            }
            market
        }

        pub fn ensure_running(&self) -> Result<(), String> {
            let mut process = self.process.lock().map_err(|error| error.to_string())?;
            if process.as_mut().is_some_and(Process::alive) {
                return Ok(());
            }
            *process = launch(&self.resource_dir, &self.data_dir, &self.host).map_err(|error| {
                eprintln!("Local market setup failed: {error}");
                format!("Could not start the market server: {error}")
            })?;
            Ok(())
        }

        /// True while the app owns a live market process (false if another server holds the port).
        pub fn running(&self) -> bool {
            self.process.lock().map(|mut process| process.as_mut().is_some_and(Process::alive)).unwrap_or(false)
        }

        pub fn stop(&self) -> Result<(), String> {
            let mut process = self.process.lock().map_err(|error| error.to_string())?;
            let receipt = self.data_dir.join("market-process.json");
            if process.is_none() {
                *process = open_recorded_process(&receipt).map(|(_, process)| process);
            }
            if let Some(active) = process.as_mut() {
                active.stop().map_err(|error| error.to_string())?;
            }
            process.take();
            let _ = fs::remove_file(receipt);
            Ok(())
        }
    }

    fn started(handle: HANDLE) -> io::Result<u64> {
        let [mut start, mut end, mut kernel, mut user] = [FILETIME::default(); 4];
        if unsafe { GetProcessTimes(handle, &mut start, &mut end, &mut kernel, &mut user) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok((u64::from(start.dwHighDateTime) << 32) | u64::from(start.dwLowDateTime))
    }

    fn open_recorded_process(receipt_path: &Path) -> Option<(Receipt, Process)> {
        let receipt: Receipt = serde_json::from_slice(&fs::read(receipt_path).ok()?).ok()?;
        let handle = unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE | PROCESS_TERMINATE,
                0,
                receipt.pid,
            )
        };
        if handle.is_null() {
            return None;
        }
        let process = unsafe { OwnedHandle::from_raw_handle(handle) };
        let same_process = started(handle).ok() == Some(receipt.started)
            && unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0;
        same_process.then_some((receipt, Process::Existing(process)))
    }

    /// Reuse an earlier server only when it belongs to the current installed runtime.
    fn reconnect(receipt_path: &Path, build: &str) -> Option<Process> {
        let (receipt, mut process) = open_recorded_process(receipt_path)?;
        if receipt.build == build {
            return Some(process);
        }
        match process.stop() {
            Ok(()) => { let _ = fs::remove_file(receipt_path); }
            Err(error) => eprintln!("Could not stop the outdated market server: {error}"),
        }
        None
    }

    fn launch(resource_dir: &Path, data_dir: &Path, host: &str) -> io::Result<Option<Process>> {
        let receipt_path = data_dir.join("market-process.json");
        let runtime = resource_dir.join("market-runtime");
        let build = runtime_build(&runtime);
        if let Some(existing) = reconnect(&receipt_path, &build) {
            return Ok(Some(existing));
        }
        let Ok(url) = tauri::Url::parse(host) else {
            return Ok(None);
        };
        if url.scheme() != "http" || !matches!(url.host_str(), Some("127.0.0.1" | "localhost")) {
            return Ok(None);
        }
        let Some(port) = url.port() else {
            return Ok(None);
        };
        let node = runtime.join("node.exe");
        if !node.is_file() || !runtime.join("server/main.ts").is_file() {
            return Ok(None);
        }
        let address = SocketAddr::from(([127, 0, 0, 1], port));
        if TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_ok() {
            return Ok(None);
        }
        let log = File::create(data_dir.join("market.log"))?;
        let child = Command::new(node)
            .arg("server/main.ts")
            .current_dir(runtime)
            .env("HOST", "127.0.0.1")
            .env("PORT", port.to_string())
            .env("DATA_DIR", data_dir.join("market-data"))
            .env_remove("MARKET_TOKEN")
            .env_remove("NODE_OPTIONS")
            .stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log)
            // Below-normal priority: the game always wins the CPU over sync/ingest work.
            .creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS)
            .spawn()?;
        let receipt_result = started(child.as_raw_handle()).and_then(|started| {
            fs::write(
                receipt_path,
                serde_json::to_vec(&Receipt {
                    pid: child.id(),
                    started,
                    build: build.clone(),
                })?,
            )
        });
        let mut process = Process::Child(child);
        if let Err(error) = receipt_result {
            process.stop()?;
            return Err(error);
        }
        Ok(Some(process))
    }

    #[test]
    fn reopens_a_detached_process_and_checks_its_creation_time() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let mut receipt = Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
            build: "build-a".into(),
        };
        let path = std::env::temp_dir().join(format!("exile-market-test-{}.json", receipt.pid));
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        drop(child);
        let mut owned = reconnect(&path, "build-a").expect("detached process is still alive");
        receipt.started -= 1;
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        let stale_rejected = reconnect(&path, "build-a").is_none();
        owned.stop().unwrap();
        fs::remove_file(path).unwrap();
        assert!(stale_rejected);
    }

    #[test]
    fn stop_recovers_a_detached_server_without_a_live_handle() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let mut child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let data = std::env::temp_dir().join(format!("exile-market-stop-{}-{}", std::process::id(), child.id()));
        fs::create_dir(&data).unwrap();
        let receipt = data.join("market-process.json");
        fs::write(&receipt, serde_json::to_vec(&Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
            build: "detached".into(),
        }).unwrap()).unwrap();
        let market = LocalMarket {
            process: Mutex::new(None),
            resource_dir: data.clone(),
            data_dir: data.clone(),
            host: "http://127.0.0.1:4178".into(),
        };
        let result = market.stop();
        let stopped = child.try_wait().unwrap().is_some();
        if !stopped {
            let _ = child.kill();
            let _ = child.wait();
        }
        result.unwrap();
        assert!(stopped);
        assert!(!receipt.exists());
        fs::remove_dir(data).unwrap();
    }


    #[test]
    fn a_server_from_another_build_is_stopped_and_not_reused() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let receipt = Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
            build: "old-install".into(),
        };
        let path = std::env::temp_dir().join(format!("exile-market-build-{}.json", receipt.pid));
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        drop(child);
        assert!(reconnect(&path, "new-install").is_none());
        assert!(!path.exists(), "receipt of the replaced server is removed");
    }
}

#[cfg(windows)]
pub use windows::LocalMarket;

/// Asks a market server on this PC that the app did not spawn (Start-ExileDesk.ps1, the dev checkout,
/// `npm run market`) to shut down via `POST /v1/shutdown`, then waits until its port is free.
/// Returns Ok(false) when the host is not local or nothing listens there.
pub fn request_local_shutdown(host: &str, token: &str) -> Result<bool, String> {
    use std::{
        io::{Read, Write},
        net::{SocketAddr, TcpStream},
        time::{Duration, Instant},
    };
    let Ok(url) = tauri::Url::parse(host.trim()) else {
        return Ok(false);
    };
    if url.scheme() != "http" || !matches!(url.host_str(), Some("127.0.0.1" | "localhost")) {
        return Ok(false);
    }
    let Some(port) = url.port_or_known_default() else {
        return Ok(false);
    };
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(300)) else {
        return Ok(false);
    };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(3)));
    let auth = if token.trim().is_empty() {
        String::new()
    } else {
        format!("Authorization: Bearer {}\r\n", token.trim())
    };
    let request = format!(
        "POST /v1/shutdown HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Exile-Desk-Shutdown: 1\r\n{auth}Content-Length: 0\r\nConnection: close\r\n\r\n"
    );
    stream.write_all(request.as_bytes()).map_err(|error| format!("Could not stop the market server: {error}"))?;
    let mut response = String::new();
    let _ = stream.read_to_string(&mut response);
    let status = response.split_whitespace().nth(1).unwrap_or("");
    if status == "404" {
        return Err("The market server on this PC is an older version without remote shutdown. Close its window or end the node.exe process.".into());
    }
    if !status.starts_with('2') && !response.is_empty() {
        return Err(format!("The market server refused to stop (HTTP {status})."));
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline {
        if TcpStream::connect_timeout(&address, Duration::from_millis(150)).is_err() {
            return Ok(true);
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    Err("The market server is still shutting down.".into())
}

#[cfg(not(windows))]
pub struct LocalMarket;

#[cfg(not(windows))]
impl LocalMarket {
    pub fn start(_: &std::path::Path, _: &std::path::Path, _: &str, _: bool) -> Self {
        Self
    }
    pub fn ensure_running(&self) -> Result<(), String> {
        Ok(())
    }
    pub fn running(&self) -> bool {
        false
    }
    pub fn stop(&self) -> Result<(), String> {
        Ok(())
    }
}

#[test]
fn asks_a_local_server_to_shut_down_and_waits_for_the_port() {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let server = std::thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut buffer = [0u8; 1024];
        let read = stream.read(&mut buffer).unwrap();
        let request = String::from_utf8_lossy(&buffer[..read]).to_string();
        stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}").unwrap();
        request
    });
    let host = format!("http://127.0.0.1:{port}");
    assert_eq!(request_local_shutdown(&host, "secret"), Ok(true));
    let request = server.join().unwrap();
    assert!(request.starts_with("POST /v1/shutdown "));
    assert!(request.contains("X-Exile-Desk-Shutdown: 1"));
    assert!(request.contains("Authorization: Bearer secret"));
    assert_eq!(request_local_shutdown(&host, ""), Ok(false), "nothing listens any more");
    assert_eq!(request_local_shutdown("http://example.com:4178", ""), Ok(false), "remote hosts are never stopped");
}
