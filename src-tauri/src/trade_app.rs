//! ExileDesk Trade inside Exile Desk.
//!
//! Trade is its own Electron app (embedded trade site, live search on the browser session, Merchant,
//! the bundled Python backend). Rewriting that on Tauri would lose features, so Exile Desk runs the
//! Electron app as is and docks its main window into the Trade page: the window becomes a Win32
//! child of the Exile Desk window and follows the page's content rect. "Unpin" turns it back into a
//! normal top-level window; "Pin" docks it again.
//!
//! Where Trade comes from, first hit wins:
//! 1. bundled with Exile Desk: `<resources>/trade/ExileDeskTrade.exe`;
//! 2. an installed ExileDesk Trade: `%LOCALAPPDATA%\Programs\exiledesk-trade\ExileDeskTrade.exe`;
//! 3. a source checkout: `trade/desktop` run with its own `node_modules/electron`.
//!
//! An already running Trade (single-instance app) is docked as found; Exile Desk then leaves it
//! running on exit. A Trade that Exile Desk started is closed gracefully (WM_CLOSE) when Exile Desk quits.

use serde::Serialize;

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct TradeState {
    /// A Trade executable or checkout was found.
    pub available: bool,
    /// Its main window exists.
    pub running: bool,
    /// Started, window not found yet.
    pub starting: bool,
    /// Docked inside Exile Desk (false = its own window).
    pub pinned: bool,
    pub source: String,
    pub error: Option<String>,
}

#[cfg(windows)]
mod imp {
    use super::TradeState;
    use std::{
        os::windows::process::CommandExt,
        path::{Path, PathBuf},
        process::{Child, Command},
        sync::Mutex,
        time::{Duration, Instant},
    };
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use tauri::Manager;
    use windows_sys::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, RECT, WPARAM},
        UI::{
            Input::KeyboardAndMouse::{GetFocus, SetFocus},
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{
                BringWindowToTop, EnumWindows, GetClassNameW, GetCursorPos, GetWindowLongPtrW, GetWindowRect, GetWindowTextW, IsChild,
                IsIconic, IsWindow, IsWindowVisible, PostMessageW, SetForegroundWindow, SetParent, SetWindowLongPtrW, SetWindowPos,
                ShowWindow, GWL_EXSTYLE, GWL_STYLE, HWND_TOP, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOZORDER, SW_HIDE,
                SW_RESTORE, SW_SHOWNA, SW_SHOWNOACTIVATE, WM_CLOSE, WM_LBUTTONDOWN, WM_MBUTTONDOWN, WM_PARENTNOTIFY,
                WM_RBUTTONDOWN, WM_XBUTTONDOWN, WS_CAPTION, WS_CHILD, WS_EX_APPWINDOW, WS_EX_NOPARENTNOTIFY, WS_MAXIMIZEBOX,
                WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME,
            },
        },
    };

    /// The docked Trade window, for the focus hand-off below (0 = not docked).
    static DOCKED: AtomicIsize = AtomicIsize::new(0);
    static SUBCLASSED: AtomicBool = AtomicBool::new(false);
    const WM_POINTERDOWN: u32 = 0x0246;
    const SUBCLASS_ID: usize = 0x7EAD;

    /// A docked window from another process never gets keyboard focus from a click: Windows activates
    /// only the top-level window (Exile Desk), and Chromium waits for an activation a child never
    /// receives, so nothing typed reached Trade's fields. The parent hears of every click in a child
    /// (WM_PARENTNOTIFY) and hands the keyboard over when the click lands on Trade.
    unsafe extern "system" fn focus_on_click(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM, _: usize, _: usize) -> LRESULT {
        if msg == WM_PARENTNOTIFY {
            let event = (wparam & 0xFFFF) as u32;
            if matches!(event, WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN | WM_XBUTTONDOWN | WM_POINTERDOWN) {
                let trade = DOCKED.load(Ordering::SeqCst) as HWND;
                if !trade.is_null() && IsWindowVisible(trade) != 0 {
                    let mut cursor = POINT { x: 0, y: 0 };
                    let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
                    GetCursorPos(&mut cursor);
                    GetWindowRect(trade, &mut rect);
                    let inside = cursor.x >= rect.left && cursor.x < rect.right && cursor.y >= rect.top && cursor.y < rect.bottom;
                    let focus = GetFocus();
                    if inside && focus != trade && IsChild(trade, focus) == 0 {
                        SetFocus(trade);
                    }
                }
            }
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    /// Subclassing has to happen on the thread that owns Exile Desk's window.
    fn watch_clicks(app: &tauri::AppHandle, parent: isize) {
        if parent == 0 || SUBCLASSED.swap(true, Ordering::SeqCst) {
            return;
        }
        let installed = app.run_on_main_thread(move || unsafe {
            if SetWindowSubclass(parent as HWND, Some(focus_on_click), SUBCLASS_ID, 0) == 0 {
                SUBCLASSED.store(false, Ordering::SeqCst);
            }
        });
        if installed.is_err() {
            SUBCLASSED.store(false, Ordering::SeqCst);
        }
    }

    const TITLE: &str = "ExileDesk Trade";
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const FIND_TIMEOUT: Duration = Duration::from_secs(120);

    #[derive(Clone)]
    enum Launch {
        Exe(PathBuf),
        Dev { electron: PathBuf, app: PathBuf },
    }

    impl Launch {
        fn describe(&self) -> String {
            match self {
                Launch::Exe(p) => p.display().to_string(),
                Launch::Dev { app, .. } => format!("{} (source)", app.display()),
            }
        }
    }

    struct Inner {
        launch: Option<Launch>,
        child: Option<Child>,
        started_at: Option<Instant>,
        hwnd: isize,
        /// Window style before docking, restored on unpin.
        saved_style: isize,
        saved_exstyle: isize,
        pinned: bool,
        /// Exile Desk's own main window (the dock parent).
        parent: isize,
        /// Last content rect from the page, in physical pixels of the parent's client area.
        rect: Option<(i32, i32, i32, i32)>,
        visible: bool,
        /// The docked window is on screen (we showed it last time); a change to shown tells Trade.
        shown: bool,
        error: Option<String>,
    }

    pub struct TradeApp(Mutex<Inner>);

    fn locate(resource_dir: &Path) -> Option<Launch> {
        if cfg!(debug_assertions) && std::env::var_os("EXILE_DESK_TRADE_PROFILE").is_some() {
            return locate_source();
        }
        let bundled = resource_dir.join("trade").join("ExileDeskTrade.exe");
        if bundled.is_file() {
            return Some(Launch::Exe(bundled));
        }
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let installed = PathBuf::from(local).join("Programs").join("exiledesk-trade").join("ExileDeskTrade.exe");
            if installed.is_file() {
                return Some(Launch::Exe(installed));
            }
        }
        locate_source()
    }

    fn locate_source() -> Option<Launch> {
        // Source checkout: walk up from the executable and the working dir to the repo root.
        let starts = [std::env::current_exe().ok(), std::env::current_dir().ok()];
        for start in starts.into_iter().flatten() {
            for dir in start.ancestors() {
                let app = dir.join("trade").join("desktop");
                let electron = app.join("node_modules").join("electron").join("dist").join("electron.exe");
                if app.join("package.json").is_file() && electron.is_file() {
                    return Some(Launch::Dev { electron, app });
                }
            }
        }
        None
    }

    fn wide_to_string(buf: &[u16], len: i32) -> String {
        String::from_utf16_lossy(&buf[..len.max(0) as usize])
    }

    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> i32 {
        let found = &mut *(lparam as *mut Vec<isize>);
        let mut class = [0u16; 64];
        let n = GetClassNameW(hwnd, class.as_mut_ptr(), class.len() as i32);
        if wide_to_string(&class, n) != "Chrome_WidgetWin_1" {
            return 1;
        }
        let mut title = [0u16; 128];
        let n = GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32);
        if wide_to_string(&title, n) == TITLE {
            found.push(hwnd as isize);
        }
        1
    }

    /// Trade's main window: top-level (or already docked under `parent`) Chromium window titled "ExileDesk Trade".
    fn find_window(parent: isize) -> Option<isize> {
        let mut found: Vec<isize> = Vec::new();
        unsafe { EnumWindows(Some(collect), &mut found as *mut _ as LPARAM) };
        if let Some(h) = found.first() {
            return Some(*h);
        }
        if parent != 0 {
            // A docked window is a child, so EnumWindows no longer lists it.
            let mut kids: Vec<isize> = Vec::new();
            unsafe {
                windows_sys::Win32::UI::WindowsAndMessaging::EnumChildWindows(
                    parent as HWND,
                    Some(collect),
                    &mut kids as *mut _ as LPARAM,
                )
            };
            return kids.first().copied();
        }
        None
    }

    fn alive(hwnd: isize) -> bool {
        hwnd != 0 && unsafe { IsWindow(hwnd as HWND) } != 0
    }

    impl TradeApp {
        pub fn new(resource_dir: &Path) -> Self {
            TradeApp(Mutex::new(Inner {
                launch: locate(resource_dir),
                child: None,
                started_at: None,
                hwnd: 0,
                saved_style: 0,
                saved_exstyle: 0,
                pinned: true,
                parent: 0,
                rect: None,
                visible: false,
                shown: false,
                error: None,
            }))
        }

        fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
            self.0.lock().unwrap_or_else(|p| p.into_inner())
        }

        pub fn state(&self) -> TradeState {
            let mut s = self.lock();
            refresh(&mut s);
            snapshot(&s)
        }

        /// Starts Trade if it isn't running. Returns at once; the page polls `state` until `running`.
        pub fn start(&self, app: &tauri::AppHandle) -> Result<TradeState, String> {
            let mut s = self.lock();
            if s.parent == 0 {
                if let Some(main) = app.get_webview_window("main") {
                    s.parent = main.hwnd().map_err(|e| e.to_string())?.0 as isize;
                }
            }
            watch_clicks(app, s.parent);
            refresh(&mut s);
            if s.hwnd == 0 && s.child.is_none() {
                let launch = s.launch.clone().ok_or("ExileDesk Trade was not found. Install it or build it with Build-Exe.cmd.")?;
                let mut cmd = match &launch {
                    Launch::Exe(exe) => Command::new(exe),
                    Launch::Dev { electron, app } => {
                        let mut c = Command::new(electron);
                        c.arg(app);
                        c
                    }
                };
                cmd.arg("--exiledesk-embedded").arg(format!("--exiledesk-host={}", std::process::id())).creation_flags(CREATE_NO_WINDOW);
                // ELECTRON_RUN_AS_NODE in the parent env would turn electron.exe into plain node.
                cmd.env_remove("ELECTRON_RUN_AS_NODE");
                match cmd.spawn() {
                    Ok(child) => {
                        s.child = Some(child);
                        s.started_at = Some(Instant::now());
                        s.error = None;
                    }
                    Err(e) => {
                        s.error = Some(format!("Could not start ExileDesk Trade: {e}"));
                    }
                }
            }
            refresh(&mut s);
            Ok(snapshot(&s))
        }

        /// The page's content rect (physical px, parent client coords) and whether the page shows it.
        pub fn place(&self, rect: Option<(i32, i32, i32, i32)>, visible: bool) -> TradeState {
            let mut s = self.lock();
            if rect.is_some() {
                s.rect = rect;
            }
            s.visible = visible;
            refresh(&mut s);
            apply(&mut s);
            snapshot(&s)
        }

        /// Cheap check for the watcher thread: an unpinned Trade that hid itself (its close button)
        /// is docked back even while the Trade page isn't open. Returns true when it was.
        pub fn poll_return(&self) -> bool {
            let mut s = self.lock();
            if s.hwnd == 0 || s.pinned {
                return false;
            }
            refresh(&mut s);
            s.pinned
        }

        pub fn set_pinned(&self, pinned: bool) -> TradeState {
            let mut s = self.lock();
            refresh(&mut s);
            if s.pinned != pinned {
                s.pinned = pinned;
                if s.hwnd != 0 {
                    if pinned {
                        dock(&mut s);
                    } else {
                        undock(&mut s, true);
                    }
                }
            }
            apply(&mut s);
            snapshot(&s)
        }

        /// Exile Desk is quitting: hand the window back to the desktop first (a child is destroyed
        /// with its parent, which would skip Trade's own save-before-quit), then close what we started.
        pub fn shutdown(&self) {
            let mut s = self.lock();
            refresh(&mut s);
            let ours = s.child.is_some();
            if s.hwnd != 0 {
                if s.pinned {
                    undock(&mut s, ours == false);
                }
                // From now on its close button closes it again (unpinned, it hides to come back to us).
                unsafe { tell(s.hwnd as HWND, DOCK_RELEASE) };
                if ours {
                    unsafe { PostMessageW(s.hwnd as HWND, WM_CLOSE, 0, 0) };
                }
            }
        }
    }

    fn snapshot(s: &Inner) -> TradeState {
        let starting = s.hwnd == 0 && s.child.is_some();
        TradeState {
            available: s.launch.is_some() || s.hwnd != 0,
            running: s.hwnd != 0,
            starting,
            pinned: s.pinned,
            source: s.launch.as_ref().map(|l| l.describe()).unwrap_or_default(),
            error: s.error.clone(),
        }
    }

    /// Re-reads the world: did the window appear, did Trade exit.
    fn refresh(s: &mut Inner) {
        if s.hwnd != 0 && !alive(s.hwnd) {
            s.hwnd = 0;
            DOCKED.store(0, Ordering::SeqCst);
        }
        // Unpinned Trade hides itself when its close button is pressed (window-chrome.js): that means
        // "back into Exile Desk", so dock it again. The page reads `pinned` from the state and follows.
        if s.hwnd != 0 && !s.pinned && s.parent != 0 && unsafe { IsWindowVisible(s.hwnd as HWND) } == 0 {
            s.pinned = true;
            dock(s);
            apply(s);
        }
        if let Some(child) = s.child.as_mut() {
            if let Ok(Some(status)) = child.try_wait() {
                // A second launch exits at once when Trade is already running (single instance):
                // that's fine, the running window is docked instead.
                if s.hwnd == 0 && find_window(s.parent).is_none() && !status.success() {
                    s.error = Some(format!("ExileDesk Trade exited ({status})"));
                }
                s.child = None;
            }
        }
        if s.hwnd == 0 {
            if let Some(h) = find_window(s.parent) {
                s.hwnd = h;
                s.saved_style = unsafe { GetWindowLongPtrW(h as HWND, GWL_STYLE) };
                s.saved_exstyle = unsafe { GetWindowLongPtrW(h as HWND, GWL_EXSTYLE) };
                if s.saved_style & WS_CHILD as isize != 0 {
                    // Found already docked (after an Exile Desk reload): restore a sane top-level style later.
                    s.saved_style = (WS_CAPTION | WS_SYSMENU | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX) as isize;
                }
                s.error = None;
                if s.pinned {
                    dock(s);
                    // Docked but the Trade page isn't showing it (started in the background): hide
                    // it now instead of leaving it drawn over whatever page is open.
                    apply(s);
                } else {
                    // Unpinned: a normal window — on screen, with its own title bar.
                    undock(s, false);
                }
            } else if s.started_at.map_or(false, |t| t.elapsed() > FIND_TIMEOUT) && s.child.is_some() {
                s.error = Some("ExileDesk Trade started but its window did not appear.".into());
                s.started_at = None;
            }
        }
    }

    fn dock(s: &mut Inner) {
        if s.parent == 0 || s.hwnd == 0 {
            return;
        }
        let h = s.hwnd as HWND;
        unsafe {
            if IsIconic(h) != 0 {
                ShowWindow(h, SW_SHOWNOACTIVATE);
            }
            s.shown = false;
            let style = s.saved_style & !((WS_POPUP | WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX) as isize);
            SetWindowLongPtrW(h, GWL_STYLE, style | WS_CHILD as isize);
            // WM_PARENTNOTIFY carries Trade's clicks to Exile Desk (focus_on_click).
            SetWindowLongPtrW(h, GWL_EXSTYLE, s.saved_exstyle & !((WS_EX_APPWINDOW | WS_EX_NOPARENTNOTIFY) as isize));
            SetParent(h, s.parent as HWND);
            DOCKED.store(s.hwnd, Ordering::SeqCst);
            SetWindowPos(h, HWND_TOP, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOACTIVATE);
            tell_docked(h, true);
        }
    }

    /// Trade draws its own title bar (window buttons, drag area); docked it must not. A private
    /// message tells it which it is (trade/desktop/src/window-chrome.js, WM_DOCK_STATE).
    const WM_DOCK_STATE: u32 = 0x8000 + 0x2D1;
    /// wParam of WM_DOCK_STATE: Exile Desk is going away, so close really closes from now on.
    const DOCK_RELEASE: usize = 2;
    /// wParam: the docked window was just shown on the page; Electron must show and paint it too.
    const DOCK_SHOWN: usize = 3;
    unsafe fn tell_docked(h: HWND, docked: bool) {
        tell(h, docked as usize);
    }
    unsafe fn tell(h: HWND, value: usize) {
        PostMessageW(h, WM_DOCK_STATE, value, 0);
    }

    fn undock(s: &mut Inner, show: bool) {
        if s.hwnd == 0 {
            return;
        }
        let h = s.hwnd as HWND;
        unsafe {
            // Screen position of the docked rect, so the window pops out where it was.
            let mut r = RECT { left: 0, top: 0, right: 0, bottom: 0 };
            GetWindowRect(h, &mut r);
            DOCKED.store(0, Ordering::SeqCst);
            SetParent(h, std::ptr::null_mut());
            SetWindowLongPtrW(h, GWL_STYLE, s.saved_style & !(WS_CHILD as isize));
            SetWindowLongPtrW(h, GWL_EXSTYLE, s.saved_exstyle);
            let (w, hgt) = ((r.right - r.left).max(900), (r.bottom - r.top).max(600));
            // Never pop out where Trade waited to be docked (it opens off-screen at -32000).
            let (x, y) = if r.left <= -30000 || r.top <= -30000 { (120, 80) } else { (r.left, r.top) };
            SetWindowPos(h, HWND_TOP, x, y, w, hgt, SWP_FRAMECHANGED);
            s.shown = false;
            tell_docked(h, false);
            if show {
                ShowWindow(h, SW_RESTORE);
                BringWindowToTop(h);
                SetForegroundWindow(h);
            }
        }
    }

    fn apply(s: &mut Inner) {
        if s.hwnd == 0 || !s.pinned {
            return;
        }
        let h = s.hwnd as HWND;
        unsafe {
            match (s.visible, s.rect) {
                (true, Some((x, y, w, hgt))) if w > 0 && hgt > 0 => {
                    SetWindowPos(h, HWND_TOP, x, y, w, hgt, SWP_NOACTIVATE);
                    ShowWindow(h, SW_SHOWNA);
                    if !s.shown {
                        s.shown = true;
                        tell(h, DOCK_SHOWN);
                    }
                }
                _ => {
                    ShowWindow(h, SW_HIDE);
                    s.shown = false;
                }
            }
        }
        let _ = SWP_NOZORDER;
    }
}

#[cfg(windows)]
pub use imp::TradeApp;

#[cfg(not(windows))]
pub struct TradeApp;
#[cfg(not(windows))]
impl TradeApp {
    pub fn new(_: &std::path::Path) -> Self { TradeApp }
    pub fn state(&self) -> TradeState { TradeState { error: Some("ExileDesk Trade docking is Windows-only".into()), ..Default::default() } }
    pub fn start(&self, _: &tauri::AppHandle) -> Result<TradeState, String> { Ok(self.state()) }
    pub fn place(&self, _: Option<(i32, i32, i32, i32)>, _: bool) -> TradeState { self.state() }
    pub fn set_pinned(&self, _: bool) -> TradeState { self.state() }
    pub fn poll_return(&self) -> bool { false }
    pub fn shutdown(&self) {}
}

/// Watches for an unpinned Trade window being closed (it hides instead, see window-chrome.js) and
/// docks it back, then tells the main window so an open Trade page shows it again.
pub fn watch(app: tauri::AppHandle) {
    use tauri::{Emitter, Manager};
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(350));
        if app.state::<TradeApp>().poll_return() {
            // Back where it lives: bring Exile Desk forward on its Trade page (main.tsx listens).
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.unminimize();
                let _ = main.show();
                let _ = main.set_focus();
            }
            let _ = app.emit_to("main", "trade-returned", ());
        }
    });
}

/// Starts ExileDesk Trade in the background when Exile Desk opens: its backend is the market source
/// for the info bars, Vaal Street and flip ideas (server/main.ts reads it), and the Trade page then
/// opens instantly. Polls until the window shows up so it is docked and hidden right away.
pub fn autostart(app: tauri::AppHandle) {
    use tauri::Manager;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        let trade = app.state::<TradeApp>();
        if trade.start(&app).is_err() {
            return;
        }
        for _ in 0..240 {
            let s = trade.state();
            if s.running || (!s.starting && s.error.is_some()) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(500));
        }
    });
}

#[tauri::command]
pub fn trade_state(app: tauri::State<'_, TradeApp>) -> TradeState {
    app.state()
}

#[tauri::command]
pub fn trade_start(handle: tauri::AppHandle, app: tauri::State<'_, TradeApp>) -> Result<TradeState, String> {
    app.start(&handle)
}

/// `rect` = [x, y, width, height] in physical pixels of the main window's client area.
#[tauri::command]
pub fn trade_place(app: tauri::State<'_, TradeApp>, rect: Option<[i32; 4]>, visible: bool) -> TradeState {
    app.place(rect.map(|r| (r[0], r[1], r[2], r[3])), visible)
}

#[tauri::command]
pub fn trade_pin(app: tauri::State<'_, TradeApp>, pinned: bool) -> TradeState {
    app.set_pinned(pinned)
}
