mod fs_ops;
mod win_shell;

use fs_ops::{DriveInfo, FileEntry, FilePreview, InstalledApp, UserDirsInfo};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, State, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};
use window_vibrancy::{apply_acrylic, apply_mica, clear_acrylic, clear_mica};
use win_shell::{RunningWindow, SystemStatus};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinnedApp {
    pub id: String,
    pub name: String,
    pub path: String,
    pub kind: String, // "finder" | "launchpad" | "settings" | "app"
    pub icon_base64: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub theme: String,        // "dark" | "light"
    pub vibrancy: String,     // "acrylic" | "mica"
    pub hide_taskbar: bool,
    pub intercept_win_e: bool,
    pub intercept_spotlight: bool,
    pub show_hidden_files: bool,
    pub dock_magnification: bool,
    pub pinned_apps: Vec<PinnedApp>,
    pub file_tags: HashMap<String, String>,
}

fn default_pinned_apps() -> Vec<PinnedApp> {
    let mut apps = vec![
        PinnedApp {
            id: "finder".into(),
            name: "Finder".into(),
            path: "internal://finder".into(),
            kind: "finder".into(),
            icon_base64: None,
        },
        PinnedApp {
            id: "launchpad".into(),
            name: "Launchpad".into(),
            path: "internal://launchpad".into(),
            kind: "launchpad".into(),
            icon_base64: None,
        },
    ];

    let candidates = [
        ("edge", "Safari / Edge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        ("chrome", "Google Chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
        ("vscode", "VS Code", r"C:\Users\Public\noop"),
        ("terminal", "Terminal", r"C:\Windows\System32\cmd.exe"),
        ("notepad", "Notes", r"C:\Windows\System32\notepad.exe"),
    ];

    // Check Windows Terminal & VS Code in LocalAppData
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let wt = PathBuf::from(&local).join(r"Microsoft\WindowsApps\wt.exe");
        if wt.exists() {
            let p = wt.to_string_lossy().to_string();
            apps.push(PinnedApp {
                id: "wt".into(),
                name: "Terminal".into(),
                icon_base64: win_shell::extract_icon_for_path(&p, false),
                path: p,
                kind: "app".into(),
            });
        }
        let code = PathBuf::from(&local).join(r"Programs\Microsoft VS Code\Code.exe");
        if code.exists() {
            let p = code.to_string_lossy().to_string();
            apps.push(PinnedApp {
                id: "vscode".into(),
                name: "VS Code".into(),
                icon_base64: win_shell::extract_icon_for_path(&p, false),
                path: p,
                kind: "app".into(),
            });
        }
    }

    for (id, name, path) in candidates {
        if id == "vscode" || (id == "terminal" && apps.iter().any(|a| a.id == "wt")) {
            continue;
        }
        if Path::new(path).exists() {
            apps.push(PinnedApp {
                id: id.into(),
                name: name.into(),
                icon_base64: win_shell::extract_icon_for_path(path, false),
                path: path.into(),
                kind: "app".into(),
            });
        }
    }

    apps.push(PinnedApp {
        id: "settings".into(),
        name: "Настройки".into(),
        path: "internal://settings".into(),
        kind: "settings".into(),
        icon_base64: None,
    });

    apps
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".into(),
            vibrancy: "acrylic".into(),
            hide_taskbar: true,
            intercept_win_e: true,
            intercept_spotlight: true,
            show_hidden_files: false,
            dock_magnification: true,
            pinned_apps: default_pinned_apps(),
            file_tags: HashMap::new(),
        }
    }
}

pub struct AppState {
    settings: Mutex<AppSettings>,
    settings_path: PathBuf,
    cached_apps: Mutex<Option<Vec<InstalledApp>>>,
}

impl AppState {
    fn load() -> Self {
        let config_dir = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("MacWinShell");
        let _ = fs::create_dir_all(&config_dir);
        let settings_path = config_dir.join("settings.json");

        let settings = fs::read_to_string(&settings_path)
            .ok()
            .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
            .unwrap_or_default();

        Self {
            settings: Mutex::new(settings),
            settings_path,
            cached_apps: Mutex::new(None),
        }
    }

    fn save(&self, s: &AppSettings) {
        if let Ok(json) = serde_json::to_string_pretty(s) {
            let _ = fs::write(&self.settings_path, json);
        }
    }
}

fn apply_window_vibrancy(win: &tauri::WebviewWindow, vibrancy: &str, theme: &str) {
    let _ = clear_acrylic(win);
    let _ = clear_mica(win);
    let is_dark = theme == "dark";
    match vibrancy {
        "mica" => {
            let _ = apply_mica(win, Some(is_dark));
        }
        _ => {
            let tint = if is_dark {
                Some((24, 24, 28, 175))
            } else {
                Some((245, 245, 250, 185))
            };
            let _ = apply_acrylic(win, tint);
        }
    }
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> AppSettings {
    state.settings.lock().unwrap().clone()
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<AppState>,
    new_settings: AppSettings,
) -> Result<AppSettings, String> {
    {
        let mut guard = state.settings.lock().unwrap();
        *guard = new_settings.clone();
        state.save(&guard);
    }

    win_shell::set_hook_flags(new_settings.intercept_win_e, new_settings.intercept_spotlight);
    win_shell::set_taskbar_hidden(new_settings.hide_taskbar);

    for label in ["finder", "spotlight", "settings"] {
        if let Some(win) = app.get_webview_window(label) {
            apply_window_vibrancy(&win, &new_settings.vibrancy, &new_settings.theme);
        }
    }

    let _ = app.emit("shell://settings-changed", &new_settings);
    Ok(new_settings)
}

#[tauri::command]
fn get_user_dirs() -> UserDirsInfo {
    fs_ops::get_user_dirs()
}

#[tauri::command]
fn get_drives() -> Vec<DriveInfo> {
    fs_ops::get_drives()
}

#[tauri::command]
fn list_directory(path: String, show_hidden: bool) -> Result<Vec<FileEntry>, String> {
    fs_ops::list_directory(&path, show_hidden)
}

#[tauri::command]
fn read_file_preview(path: String) -> Result<FilePreview, String> {
    fs_ops::read_file_preview(&path)
}

#[tauri::command]
fn search_files(roots: Vec<String>, query: String, limit: Option<usize>) -> Vec<FileEntry> {
    fs_ops::search_files(roots, &query, limit.unwrap_or(60))
}

#[tauri::command]
fn create_folder(parent: String, name: String) -> Result<String, String> {
    fs_ops::create_folder(&parent, &name)
}

#[tauri::command]
fn rename_item(path: String, new_name: String) -> Result<String, String> {
    fs_ops::rename_item(&path, &new_name)
}

#[tauri::command]
fn delete_to_trash(paths: Vec<String>) -> Result<(), String> {
    fs_ops::delete_to_trash(paths)
}

#[tauri::command]
fn copy_items(sources: Vec<String>, dest_dir: String) -> Result<(), String> {
    fs_ops::copy_items(sources, &dest_dir)
}

#[tauri::command]
fn move_items(sources: Vec<String>, dest_dir: String) -> Result<(), String> {
    fs_ops::move_items(sources, &dest_dir)
}

#[tauri::command]
fn open_item(path: String) -> Result<(), String> {
    win_shell::launch_path(&path, None)
}

#[tauri::command]
fn open_in_terminal(path: String) -> Result<(), String> {
    fs_ops::open_in_terminal(&path)
}

#[tauri::command]
fn show_file_properties(path: String) -> Result<(), String> {
    win_shell::show_file_properties(&path)
}

#[tauri::command]
fn get_running_windows() -> Vec<RunningWindow> {
    win_shell::get_running_windows()
}

#[tauri::command]
fn focus_window(hwnd: isize) {
    win_shell::focus_or_toggle_window(hwnd);
}

#[tauri::command]
fn close_external_window(hwnd: isize) {
    win_shell::close_external_window(hwnd);
}

#[tauri::command]
fn get_system_status() -> SystemStatus {
    win_shell::get_system_status()
}

#[tauri::command]
fn set_system_volume(percent: u8) -> Result<(), String> {
    win_shell::set_system_volume(percent)
}

#[tauri::command]
fn set_system_mute(muted: bool) -> Result<(), String> {
    win_shell::set_system_mute(muted)
}

#[tauri::command]
fn get_installed_apps(state: State<AppState>, force_refresh: Option<bool>) -> Vec<InstalledApp> {
    let mut guard = state.cached_apps.lock().unwrap();
    if force_refresh.unwrap_or(false) || guard.is_none() {
        *guard = Some(fs_ops::get_installed_apps());
    }
    guard.clone().unwrap_or_default()
}

#[tauri::command]
fn open_recycle_bin() -> Result<(), String> {
    win_shell::open_recycle_bin()
}

#[tauri::command]
fn empty_recycle_bin() -> Result<(), String> {
    win_shell::empty_recycle_bin()
}

#[tauri::command]
fn system_power_action(action: String) -> Result<(), String> {
    win_shell::system_power_action(&action)
}

#[tauri::command]
fn open_finder(app: AppHandle, path: Option<String>) {
    if let Some(win) = app.get_webview_window("finder") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
    if let Some(p) = path {
        let _ = app.emit("shell://navigate-finder", p);
    } else {
        let _ = app.emit("shell://open-finder", ());
    }
}

#[tauri::command]
fn open_spotlight(app: AppHandle, mode: Option<String>) {
    if let Some(win) = app.get_webview_window("spotlight") {
        let _ = win.show();
        let _ = win.set_focus();
        let _ = app.emit("shell://spotlight-shown", mode.unwrap_or_else(|| "spotlight".into()));
    }
}

#[tauri::command]
fn hide_spotlight(app: AppHandle) {
    if let Some(win) = app.get_webview_window("spotlight") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn toggle_taskbar(state: State<AppState>, app: AppHandle) -> bool {
    let new_val = !win_shell::is_taskbar_hidden();
    win_shell::set_taskbar_hidden(new_val);
    {
        let mut guard = state.settings.lock().unwrap();
        guard.hide_taskbar = new_val;
        state.save(&guard);
        let _ = app.emit("shell://settings-changed", guard.clone());
    }
    new_val
}

#[tauri::command]
fn quit_shell(app: AppHandle) {
    win_shell::restore_taskbar();
    app.exit(0);
}

#[tauri::command]
fn finder_menu_action(app: AppHandle, action: String) {
    if let Some(win) = app.get_webview_window("finder") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
    let _ = app.emit("shell://finder-action", action);
}

#[tauri::command]
fn set_menubar_height(app: AppHandle, height: f64) {
    if let Some(win) = app.get_webview_window("menubar") {
        if let Ok(Some(mon)) = win.current_monitor() {
            let sw = mon.size().width as f64 / mon.scale_factor();
            let _ = win.set_size(LogicalSize::new(sw, height.clamp(32.0, 520.0)));
        }
    }
}

#[tauri::command]
fn set_dock_width(app: AppHandle, width: f64) {
    if let Some(win) = app.get_webview_window("dock") {
        if let Ok(Some(mon)) = win.current_monitor() {
            let sf = mon.scale_factor();
            let sw = mon.size().width as f64 / sf;
            let sh = mon.size().height as f64 / sf;
            let w = width.clamp(220.0, sw - 24.0);
            let h = 98.0;
            let _ = win.set_size(LogicalSize::new(w, h));
            let _ = win.set_position(LogicalPosition::new((sw - w) / 2.0, (sh - h - 4.0).max(0.0)));
        }
    }
}

pub fn run() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        win_shell::restore_taskbar();
        default_hook(info);
    }));

    let app = tauri::Builder::default()
        .manage(AppState::load())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            get_user_dirs,
            get_drives,
            list_directory,
            read_file_preview,
            search_files,
            create_folder,
            rename_item,
            delete_to_trash,
            copy_items,
            move_items,
            open_item,
            open_in_terminal,
            show_file_properties,
            get_running_windows,
            focus_window,
            close_external_window,
            get_system_status,
            set_system_volume,
            set_system_mute,
            get_installed_apps,
            open_recycle_bin,
            empty_recycle_bin,
            system_power_action,
            open_finder,
            open_spotlight,
            hide_spotlight,
            open_settings,
            toggle_taskbar,
            quit_shell,
            finder_menu_action,
            set_menubar_height,
            set_dock_width,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            win_shell::init_hooks(handle.clone());

            let settings = app.state::<AppState>().settings.lock().unwrap().clone();
            win_shell::set_hook_flags(settings.intercept_win_e, settings.intercept_spotlight);
            win_shell::set_taskbar_hidden(settings.hide_taskbar);

            // Screen dimensions
            let (sw, sh) = app
                .primary_monitor()
                .ok()
                .flatten()
                .map(|m| {
                    let s = m.size();
                    let sf = m.scale_factor();
                    ((s.width as f64 / sf), (s.height as f64 / sf))
                })
                .unwrap_or((1920.0, 1080.0));

            // 1. Top Menu Bar
            let _menubar = WebviewWindowBuilder::new(
                app,
                "menubar",
                WebviewUrl::App("index.html?view=menubar".into()),
            )
            .title("MacWin Menu Bar")
            .position(0.0, 0.0)
            .inner_size(sw, 32.0)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .build()?;

            // 2. Bottom Dock
            let dock_w = (sw - 48.0).min(1100.0);
            let dock_h = 94.0;
            let _dock = WebviewWindowBuilder::new(
                app,
                "dock",
                WebviewUrl::App("index.html?view=dock".into()),
            )
            .title("MacWin Dock")
            .position((sw - dock_w) / 2.0, (sh - dock_h - 4.0).max(0.0))
            .inner_size(dock_w, dock_h)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .build()?;

            // 3. Finder Window
            let fw = 1080.0_f64.min(sw - 80.0);
            let fh = 680.0_f64.min(sh - 160.0);
            let finder = WebviewWindowBuilder::new(
                app,
                "finder",
                WebviewUrl::App("index.html?view=finder".into()),
            )
            .title("Finder")
            .position((sw - fw) / 2.0, ((sh - fh) / 2.0).max(42.0))
            .inner_size(fw, fh)
            .min_inner_size(740.0, 460.0)
            .decorations(false)
            .transparent(true)
            .resizable(true)
            .build()?;
            apply_window_vibrancy(&finder, &settings.vibrancy, &settings.theme);

            // Hide instead of destroying Finder when closed (macOS behavior)
            let finder_clone = finder.clone();
            finder.on_window_event(move |ev| {
                if let WindowEvent::CloseRequested { api, .. } = ev {
                    api.prevent_close();
                    let _ = finder_clone.hide();
                }
            });

            // 4. Spotlight & Launchpad Window
            let sp_w = 720.0_f64.min(sw - 60.0);
            let sp_h = 520.0_f64.min(sh - 140.0);
            let spotlight = WebviewWindowBuilder::new(
                app,
                "spotlight",
                WebviewUrl::App("index.html?view=spotlight".into()),
            )
            .title("Spotlight")
            .position((sw - sp_w) / 2.0, (sh * 0.16).max(52.0))
            .inner_size(sp_w, sp_h)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .build()?;
            apply_window_vibrancy(&spotlight, &settings.vibrancy, &settings.theme);

            let sp_clone = spotlight.clone();
            spotlight.on_window_event(move |ev| {
                if let WindowEvent::Focused(false) = ev {
                    let _ = sp_clone.hide();
                }
            });

            // 5. Settings Window
            let st_w = 680.0;
            let st_h = 540.0;
            let settings_win = WebviewWindowBuilder::new(
                app,
                "settings",
                WebviewUrl::App("index.html?view=settings".into()),
            )
            .title("Системные настройки")
            .position((sw - st_w) / 2.0, ((sh - st_h) / 2.0).max(48.0))
            .inner_size(st_w, st_h)
            .decorations(false)
            .transparent(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .build()?;
            apply_window_vibrancy(&settings_win, &settings.vibrancy, &settings.theme);

            let st_clone = settings_win.clone();
            settings_win.on_window_event(move |ev| {
                if let WindowEvent::CloseRequested { api, .. } = ev {
                    api.prevent_close();
                    let _ = st_clone.hide();
                }
            });

            // System Tray safety menu
            let open_finder_i = MenuItem::with_id(app, "open_finder", "Открыть Finder (Win+E)", true, None::<&str>)?;
            let open_spot_i = MenuItem::with_id(app, "open_spotlight", "Spotlight (Alt+Space)", true, None::<&str>)?;
            let toggle_tb_i = MenuItem::with_id(app, "toggle_tb", "Показать/скрыть панель Windows", true, None::<&str>)?;
            let settings_i = MenuItem::with_id(app, "open_settings", "Настройки", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Выйти и вернуть панель Windows", true, None::<&str>)?;
            let tray_menu = Menu::with_items(
                app,
                &[&open_finder_i, &open_spot_i, &toggle_tb_i, &settings_i, &quit_i],
            )?;

            if let Some(icon) = app.default_window_icon().cloned() {
                let _tray = TrayIconBuilder::new()
                    .icon(icon)
                    .tooltip("MacWin Shell")
                    .menu(&tray_menu)
                    .on_menu_event(|app, event| match event.id.as_ref() {
                        "open_finder" => open_finder(app.clone(), None),
                        "open_spotlight" => open_spotlight(app.clone(), Some("spotlight".into())),
                        "toggle_tb" => {
                            let st = app.state::<AppState>();
                            let _ = toggle_taskbar(st, app.clone());
                        }
                        "open_settings" => open_settings(app.clone()),
                        "quit" => {
                            win_shell::restore_taskbar();
                            app.exit(0);
                        }
                        _ => {}
                    })
                    .build(app)?;
            }

            // Re-position helper on startup just in case
            let _ = _menubar.set_position(LogicalPosition::new(0.0, 0.0));
            let _ = _menubar.set_size(LogicalSize::new(sw, 32.0));

            // Pre-warm installed apps cache in background
            let bg_handle = app.handle().clone();
            std::thread::spawn(move || {
                let apps = fs_ops::get_installed_apps();
                if let Some(st) = bg_handle.try_state::<AppState>() {
                    *st.cached_apps.lock().unwrap() = Some(apps);
                }
            });

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|_, event| match event {
        RunEvent::ExitRequested { .. } | RunEvent::Exit => {
            win_shell::restore_taskbar();
        }
        _ => {}
    });
}
