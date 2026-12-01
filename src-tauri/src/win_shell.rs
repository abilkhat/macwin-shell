use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use image::{ImageBuffer, Rgba};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::ffi::OsStr;
use std::io::Cursor;
use std::mem::{size_of, zeroed};
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};
use windows::core::{PCWSTR, PWSTR};
use windows::Win32::Foundation::{BOOL, HINSTANCE, HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, BITMAP, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::Networking::WinInet::{InternetGetConnectedState, INTERNET_CONNECTION};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_APARTMENTTHREADED,
};
use windows::Win32::System::Power::GetSystemPowerStatus;
use windows::Win32::System::Power::SYSTEM_POWER_STATUS;
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId, OpenProcess,
    QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP,
    VIRTUAL_KEY, VK_E, VK_LWIN, VK_RWIN, VK_SPACE,
};
use windows::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHGetFileInfoW, SHQueryRecycleBinW, ShellExecuteExW, ShellExecuteW,
    SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND, SHFILEINFOW, SHGFI_ICON,
    SHGFI_LARGEICON, SHGFI_USEFILEATTRIBUTES, SHQUERYRBINFO, SHELLEXECUTEINFOW,
    SEE_MASK_INVOKEIDLIST,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DestroyIcon, DispatchMessageW, EnumWindows, FindWindowExW, FindWindowW,
    GetClassLongPtrW, GetForegroundWindow, GetIconInfo, GetMessageW, GetWindowLongPtrW,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    PostMessageW, SendMessageTimeoutW, SetForegroundWindow, SetWindowsHookExW, ShowWindow,
    TranslateMessage, UnhookWindowsHookEx, GCLP_HICON, GCLP_HICONSM, GWL_EXSTYLE, HHOOK, HICON,
    ICONINFO, ICON_BIG, ICON_SMALL2, KBDLLHOOKSTRUCT, LLKHF_ALTDOWN, MSG, SMTO_ABORTIFHUNG,
    SW_HIDE, SW_MINIMIZE, SW_RESTORE, SW_SHOW, SW_SHOWNORMAL, WH_KEYBOARD_LL, WM_CLOSE,
    WM_GETICON, WM_KEYDOWN, WM_SYSKEYDOWN, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

static HOOK_WIN_E: AtomicBool = AtomicBool::new(true);
static HOOK_SPOTLIGHT: AtomicBool = AtomicBool::new(true);
static TASKBAR_HIDDEN: AtomicBool = AtomicBool::new(false);
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();
static ICON_CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
static LAST_ACTIVE_APP: OnceLock<Mutex<String>> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunningWindow {
    pub hwnd: isize,
    pub pid: u32,
    pub title: String,
    pub process_name: String,
    pub exe_path: String,
    pub icon_base64: Option<String>,
    pub is_minimized: bool,
    pub is_foreground: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemStatus {
    pub battery_percent: u8,
    pub is_charging: bool,
    pub has_battery: bool,
    pub wifi_connected: bool,
    pub volume_percent: u8,
    pub is_muted: bool,
    pub trash_items: u64,
    pub trash_bytes: u64,
    pub active_app: String,
}

pub fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

pub fn set_hook_flags(win_e: bool, spotlight: bool) {
    HOOK_WIN_E.store(win_e, Ordering::Relaxed);
    HOOK_SPOTLIGHT.store(spotlight, Ordering::Relaxed);
}

pub fn set_taskbar_hidden(hidden: bool) {
    TASKBAR_HIDDEN.store(hidden, Ordering::SeqCst);
    unsafe {
        let cmd = if hidden { SW_HIDE } else { SW_SHOW };
        let primary = to_wide("Shell_TrayWnd");
        if let Ok(hwnd) = FindWindowW(PCWSTR(primary.as_ptr()), PCWSTR::null()) {
            if !hwnd.0.is_null() {
                let _ = ShowWindow(hwnd, cmd);
            }
        }
        let secondary = to_wide("Shell_SecondaryTrayWnd");
        let mut prev = HWND::default();
        loop {
            match FindWindowExW(
                HWND::default(),
                prev,
                PCWSTR(secondary.as_ptr()),
                PCWSTR::null(),
            ) {
                Ok(hwnd) if !hwnd.0.is_null() => {
                    let _ = ShowWindow(hwnd, cmd);
                    prev = hwnd;
                }
                _ => break,
            }
        }
    }
}

pub fn restore_taskbar() {
    if TASKBAR_HIDDEN.load(Ordering::SeqCst) {
        set_taskbar_hidden(false);
    }
}

pub fn is_taskbar_hidden() -> bool {
    TASKBAR_HIDDEN.load(Ordering::Relaxed)
}

pub fn show_finder_window() {
    if let Some(app) = APP_HANDLE.get() {
        if let Some(win) = app.get_webview_window("finder") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
        }
        let _ = app.emit("shell://open-finder", ());
    }
}

pub fn toggle_spotlight_window() {
    if let Some(app) = APP_HANDLE.get() {
        if let Some(win) = app.get_webview_window("spotlight") {
            if win.is_visible().unwrap_or(false) {
                let _ = win.hide();
            } else {
                let _ = win.show();
                let _ = win.set_focus();
                let _ = app.emit("shell://spotlight-shown", ());
            }
        }
    }
}

unsafe fn send_mask_key() {
    let inputs = [
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(0xFF),
                    wScan: 0,
                    dwFlags: Default::default(),
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
        INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(0xFF),
                    wScan: 0,
                    dwFlags: KEYEVENTF_KEYUP,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        },
    ];
    let _ = SendInput(&inputs, size_of::<INPUT>() as i32);
}

unsafe extern "system" fn keyboard_hook_proc(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if code >= 0 {
        let msg = wparam.0 as u32;
        if msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN {
            let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);
            let vk = VIRTUAL_KEY(kb.vkCode as u16);

            let win_down =
                GetAsyncKeyState(VK_LWIN.0 as i32) < 0 || GetAsyncKeyState(VK_RWIN.0 as i32) < 0;
            let alt_down = (kb.flags.0 & LLKHF_ALTDOWN.0) != 0;

            if HOOK_WIN_E.load(Ordering::Relaxed) && win_down && vk == VK_E {
                send_mask_key();
                std::thread::spawn(|| {
                    show_finder_window();
                });
                return LRESULT(1);
            }

            if HOOK_SPOTLIGHT.load(Ordering::Relaxed) && alt_down && vk == VK_SPACE {
                std::thread::spawn(|| {
                    toggle_spotlight_window();
                });
                return LRESULT(1);
            }
        }
    }
    CallNextHookEx(HHOOK::default(), code, wparam, lparam)
}

pub fn init_hooks(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
    let _ = ICON_CACHE.set(Mutex::new(HashMap::new()));
    let _ = LAST_ACTIVE_APP.set(Mutex::new("Finder".to_string()));

    std::thread::spawn(|| unsafe {
        let hook = match SetWindowsHookExW(
            WH_KEYBOARD_LL,
            Some(keyboard_hook_proc),
            HINSTANCE::default(),
            0,
        ) {
            Ok(h) => h,
            Err(_) => return,
        };

        let mut msg: MSG = zeroed();
        while GetMessageW(&mut msg, HWND::default(), 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = UnhookWindowsHookEx(hook);
    });
}

fn hicon_to_png_base64(hicon: HICON) -> Option<String> {
    if hicon.0.is_null() {
        return None;
    }
    unsafe {
        let mut icon_info: ICONINFO = zeroed();
        if GetIconInfo(hicon, &mut icon_info).is_err() {
            return None;
        }

        let hbm = if !icon_info.hbmColor.0.is_null() {
            icon_info.hbmColor
        } else {
            icon_info.hbmMask
        };

        let mut bmp: BITMAP = zeroed();
        let obj_res = GetObjectW(
            hbm,
            size_of::<BITMAP>() as i32,
            Some(&mut bmp as *mut BITMAP as *mut _),
        );

        let result = if obj_res > 0 && bmp.bmWidth > 0 && bmp.bmHeight > 0 {
            let width = bmp.bmWidth;
            let height = bmp.bmHeight;

            let mut bi: BITMAPINFO = zeroed();
            bi.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            bi.bmiHeader.biWidth = width;
            bi.bmiHeader.biHeight = -height; // top-down
            bi.bmiHeader.biPlanes = 1;
            bi.bmiHeader.biBitCount = 32;
            bi.bmiHeader.biCompression = BI_RGB.0;

            let mut pixels = vec![0u8; (width * height * 4) as usize];
            let hdc = CreateCompatibleDC(None);
            let lines = GetDIBits(
                hdc,
                hbm,
                0,
                height as u32,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bi,
                DIB_RGB_COLORS,
            );
            let _ = DeleteDC(hdc);

            if lines > 0 {
                // Convert BGRA -> RGBA
                let mut any_alpha = false;
                for chunk in pixels.chunks_exact_mut(4) {
                    chunk.swap(0, 2);
                    if chunk[3] != 0 {
                        any_alpha = true;
                    }
                }
                if !any_alpha {
                    for chunk in pixels.chunks_exact_mut(4) {
                        chunk[3] = 255;
                    }
                }
                if let Some(img) = ImageBuffer::<Rgba<u8>, _>::from_raw(width as u32, height as u32, pixels) {
                    let mut buf = Cursor::new(Vec::new());
                    if img.write_to(&mut buf, image::ImageFormat::Png).is_ok() {
                        Some(format!("data:image/png;base64,{}", BASE64.encode(buf.into_inner())))
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        };

        if !icon_info.hbmColor.0.is_null() {
            let _ = DeleteObject(icon_info.hbmColor);
        }
        if !icon_info.hbmMask.0.is_null() {
            let _ = DeleteObject(icon_info.hbmMask);
        }

        result
    }
}

pub fn extract_icon_for_path(path: &str, is_dir_fallback: bool) -> Option<String> {
    let cache = ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some(cached) = guard.get(path) {
            return Some(cached.clone());
        }
    }

    unsafe {
        let wide = to_wide(path);
        let mut shfi: SHFILEINFOW = zeroed();
        let flags = if is_dir_fallback {
            SHGFI_ICON | SHGFI_LARGEICON | SHGFI_USEFILEATTRIBUTES
        } else {
            SHGFI_ICON | SHGFI_LARGEICON
        };
        let res = SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut shfi),
            size_of::<SHFILEINFOW>() as u32,
            flags,
        );
        if res != 0 && !shfi.hIcon.0.is_null() {
            let b64 = hicon_to_png_base64(shfi.hIcon);
            let _ = DestroyIcon(shfi.hIcon);
            if let Some(ref icon_str) = b64 {
                if let Ok(mut guard) = cache.lock() {
                    if guard.len() < 400 {
                        guard.insert(path.to_string(), icon_str.clone());
                    }
                }
            }
            return b64;
        }
    }
    None
}

fn get_process_exe_path(pid: u32) -> String {
    unsafe {
        if let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut buf = vec![0u16; 1024];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut size,
            );
            let _ = windows::Win32::Foundation::CloseHandle(handle);
            if ok.is_ok() && size > 0 {
                return String::from_utf16_lossy(&buf[..size as usize]);
            }
        }
    }
    String::new()
}

fn friendly_app_name(process_name: &str) -> String {
    let base = process_name
        .strip_suffix(".exe")
        .or_else(|| process_name.strip_suffix(".EXE"))
        .unwrap_or(process_name);
    match base.to_lowercase().as_str() {
        "explorer" => "Windows Explorer".to_string(),
        "msedge" => "Microsoft Edge".to_string(),
        "chrome" => "Google Chrome".to_string(),
        "firefox" => "Firefox".to_string(),
        "code" => "Visual Studio Code".to_string(),
        "windowsterminal" | "wt" => "Terminal".to_string(),
        "notepad" => "Notes".to_string(),
        "taskmgr" => "Activity Monitor".to_string(),
        "spotify" => "Spotify".to_string(),
        "discord" => "Discord".to_string(),
        "telegram" => "Telegram".to_string(),
        _ => {
            let mut chars = base.chars();
            match chars.next() {
                None => "App".to_string(),
                Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
            }
        }
    }
}

unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let list = &mut *(lparam.0 as *mut Vec<RunningWindow>);

    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }

    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 && (ex_style & WS_EX_APPWINDOW.0) == 0 {
        return BOOL(1);
    }

    let title_len = GetWindowTextLengthW(hwnd);
    if title_len <= 0 {
        return BOOL(1);
    }

    let mut title_buf = vec![0u16; (title_len + 1) as usize];
    let read_len = GetWindowTextW(hwnd, &mut title_buf);
    if read_len <= 0 {
        return BOOL(1);
    }
    let title = String::from_utf16_lossy(&title_buf[..read_len as usize]);

    if matches!(
        title.as_str(),
        "Program Manager"
            | "Windows Input Experience"
            | "Microsoft Text Input Application"
            | "Settings"
            | "NVIDIA GeForce Overlay"
    ) && title == "Program Manager"
    {
        return BOOL(1);
    }
    if title == "Windows Input Experience" || title == "Microsoft Text Input Application" {
        return BOOL(1);
    }

    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 || pid == GetCurrentProcessId() {
        return BOOL(1);
    }

    let exe_path = get_process_exe_path(pid);
    if exe_path.is_empty() {
        return BOOL(1);
    }
    let process_name = Path::new(&exe_path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("app.exe")
        .to_string();

    if process_name.eq_ignore_ascii_case("ApplicationFrameHost.exe")
        || process_name.eq_ignore_ascii_case("TextInputHost.exe")
    {
        return BOOL(1);
    }

    // Try extracting window icon first, fallback to exe icon
    let mut icon_b64 = None;
    let mut hicon_res: usize = 0;
    let _ = SendMessageTimeoutW(
        hwnd,
        WM_GETICON,
        WPARAM(ICON_BIG as usize),
        LPARAM(0),
        SMTO_ABORTIFHUNG,
        50,
        Some(&mut hicon_res),
    );
    if hicon_res == 0 {
        let _ = SendMessageTimeoutW(
            hwnd,
            WM_GETICON,
            WPARAM(ICON_SMALL2 as usize),
            LPARAM(0),
            SMTO_ABORTIFHUNG,
            50,
            Some(&mut hicon_res),
        );
    }
    if hicon_res == 0 {
        hicon_res = GetClassLongPtrW(hwnd, GCLP_HICON);
    }
    if hicon_res == 0 {
        hicon_res = GetClassLongPtrW(hwnd, GCLP_HICONSM);
    }
    if hicon_res != 0 {
        // Cache by exe_path for fast reuse
        let cache = ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
        if let Ok(guard) = cache.lock() {
            if let Some(c) = guard.get(&exe_path) {
                icon_b64 = Some(c.clone());
            }
        }
        if icon_b64.is_none() {
            icon_b64 = hicon_to_png_base64(HICON(hicon_res as *mut _));
            if let Some(ref b64) = icon_b64 {
                if let Ok(mut guard) = cache.lock() {
                    if guard.len() < 400 {
                        guard.insert(exe_path.clone(), b64.clone());
                    }
                }
            }
        }
    }
    if icon_b64.is_none() {
        icon_b64 = extract_icon_for_path(&exe_path, false);
    }

    let fg = GetForegroundWindow();
    let is_minimized = IsIconic(hwnd).as_bool();

    list.push(RunningWindow {
        hwnd: hwnd.0 as isize,
        pid,
        title,
        process_name: friendly_app_name(&process_name),
        exe_path,
        icon_base64: icon_b64,
        is_minimized,
        is_foreground: fg == hwnd,
    });

    BOOL(1)
}

pub fn get_running_windows() -> Vec<RunningWindow> {
    let mut windows: Vec<RunningWindow> = Vec::new();
    unsafe {
        let _ = EnumWindows(
            Some(enum_windows_cb),
            LPARAM(&mut windows as *mut Vec<RunningWindow> as isize),
        );
    }
    windows
}

pub fn focus_or_toggle_window(hwnd_val: isize) {
    unsafe {
        let hwnd = HWND(hwnd_val as *mut _);
        let fg = GetForegroundWindow();
        if fg == hwnd && !IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_MINIMIZE);
            return;
        }
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        } else {
            let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        }

        let fg_thread = GetWindowThreadProcessId(fg, None);
        let cur_thread = GetCurrentThreadId();
        if fg_thread != 0 && fg_thread != cur_thread {
            let _ = AttachThreadInput(cur_thread, fg_thread, true);
            let _ = SetForegroundWindow(hwnd);
            let _ = AttachThreadInput(cur_thread, fg_thread, false);
        } else {
            let _ = SetForegroundWindow(hwnd);
        }
    }
}

pub fn close_external_window(hwnd_val: isize) {
    unsafe {
        let hwnd = HWND(hwnd_val as *mut _);
        let _ = PostMessageW(hwnd, WM_CLOSE, WPARAM(0), LPARAM(0));
    }
}

pub fn get_active_app_name() -> String {
    let last_lock = LAST_ACTIVE_APP.get_or_init(|| Mutex::new("Finder".to_string()));
    unsafe {
        let fg = GetForegroundWindow();
        if !fg.0.is_null() {
            let mut pid = 0u32;
            GetWindowThreadProcessId(fg, Some(&mut pid));
            if pid == GetCurrentProcessId() {
                if let Some(app) = APP_HANDLE.get() {
                    if let Some(finder) = app.get_webview_window("finder") {
                        if finder.is_focused().unwrap_or(false) {
                            if let Ok(mut g) = last_lock.lock() {
                                *g = "Finder".to_string();
                            }
                            return "Finder".to_string();
                        }
                    }
                }
                if let Ok(g) = last_lock.lock() {
                    return g.clone();
                }
            } else if pid != 0 {
                let exe = get_process_exe_path(pid);
                if !exe.is_empty() {
                    let pname = Path::new(&exe)
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or("App");
                    let name = friendly_app_name(pname);
                    if let Ok(mut g) = last_lock.lock() {
                        *g = name.clone();
                    }
                    return name;
                }
            }
        }
    }
    last_lock.lock().map(|g| g.clone()).unwrap_or_else(|_| "Finder".to_string())
}

fn get_volume_endpoint() -> Option<IAudioEndpointVolume> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eMultimedia)
            .ok()?;
        let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
        Some(endpoint)
    }
}

pub fn get_system_status() -> SystemStatus {
    let mut battery_percent = 100u8;
    let mut is_charging = false;
    let mut has_battery = false;

    unsafe {
        let mut sps: SYSTEM_POWER_STATUS = zeroed();
        if GetSystemPowerStatus(&mut sps).is_ok() {
            has_battery = (sps.BatteryFlag & 128) == 0 && sps.BatteryLifePercent <= 100;
            if sps.BatteryLifePercent <= 100 {
                battery_percent = sps.BatteryLifePercent;
            }
            is_charging = sps.ACLineStatus == 1;
        }
    }

    let wifi_connected = unsafe {
        let mut flags = INTERNET_CONNECTION(0);
        InternetGetConnectedState(&mut flags, 0).is_ok()
    };

    let (volume_percent, is_muted) = if let Some(ep) = get_volume_endpoint() {
        unsafe {
            let level = ep.GetMasterVolumeLevelScalar().unwrap_or(0.5);
            let muted = ep.GetMute().map(|b| b.as_bool()).unwrap_or(false);
            ((level * 100.0).round().clamp(0.0, 100.0) as u8, muted)
        }
    } else {
        (50, false)
    };

    let (trash_items, trash_bytes) = unsafe {
        let mut rb: SHQUERYRBINFO = zeroed();
        rb.cbSize = size_of::<SHQUERYRBINFO>() as u32;
        if SHQueryRecycleBinW(PCWSTR::null(), &mut rb).is_ok() {
            (rb.i64NumItems.max(0) as u64, rb.i64Size.max(0) as u64)
        } else {
            (0, 0)
        }
    };

    SystemStatus {
        battery_percent,
        is_charging,
        has_battery,
        wifi_connected,
        volume_percent,
        is_muted,
        trash_items,
        trash_bytes,
        active_app: get_active_app_name(),
    }
}

pub fn set_system_volume(percent: u8) -> Result<(), String> {
    let ep = get_volume_endpoint().ok_or("Audio endpoint unavailable")?;
    let scalar = (percent as f32 / 100.0).clamp(0.0, 1.0);
    unsafe {
        ep.SetMasterVolumeLevelScalar(scalar, std::ptr::null())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn set_system_mute(muted: bool) -> Result<(), String> {
    let ep = get_volume_endpoint().ok_or("Audio endpoint unavailable")?;
    unsafe {
        ep.SetMute(muted, std::ptr::null())
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn launch_path(path: &str, args: Option<&str>) -> Result<(), String> {
    let wide_op = to_wide("open");
    let wide_path = to_wide(path);
    let wide_args = args.map(to_wide);
    unsafe {
        let res = ShellExecuteW(
            HWND::default(),
            PCWSTR(wide_op.as_ptr()),
            PCWSTR(wide_path.as_ptr()),
            wide_args
                .as_ref()
                .map(|v| PCWSTR(v.as_ptr()))
                .unwrap_or(PCWSTR::null()),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
        if (res.0 as isize) <= 32 {
            return Err(format!("Failed to launch: {}", path));
        }
    }
    Ok(())
}

pub fn open_recycle_bin() -> Result<(), String> {
    Command::new("explorer.exe")
        .arg("shell:RecycleBinFolder")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn empty_recycle_bin() -> Result<(), String> {
    unsafe {
        let _ = SHEmptyRecycleBinW(
            HWND::default(),
            PCWSTR::null(),
            SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
        );
    }
    Ok(())
}

pub fn show_file_properties(path: &str) -> Result<(), String> {
    let wide_verb = to_wide("properties");
    let wide_path = to_wide(path);
    unsafe {
        let mut sei: SHELLEXECUTEINFOW = zeroed();
        sei.cbSize = size_of::<SHELLEXECUTEINFOW>() as u32;
        sei.fMask = SEE_MASK_INVOKEIDLIST;
        sei.lpVerb = PCWSTR(wide_verb.as_ptr());
        sei.lpFile = PCWSTR(wide_path.as_ptr());
        sei.nShow = SW_SHOW.0;
        ShellExecuteExW(&mut sei).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn system_power_action(action: &str) -> Result<(), String> {
    match action {
        "sleep" => {
            Command::new("rundll32.exe")
                .args(["powrprof.dll,SetSuspendState", "0,1,0"])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        "lock" => {
            Command::new("rundll32.exe")
                .args(["user32.dll,LockWorkStation"])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        "restart" => {
            restore_taskbar();
            Command::new("shutdown")
                .args(["/r", "/t", "0"])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        "shutdown" => {
            restore_taskbar();
            Command::new("shutdown")
                .args(["/s", "/t", "0"])
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        _ => return Err("Unknown power action".to_string()),
    }
    Ok(())
}
