use crate::win_shell::{extract_icon_for_path, to_wide};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::UNIX_EPOCH;
use windows::core::PCWSTR;
use windows::Win32::Storage::FileSystem::{
    GetDiskFreeSpaceExW, GetLogicalDrives, GetVolumeInformationW,
};

const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DriveInfo {
    pub name: String,
    pub path: String,
    pub total_bytes: u64,
    pub free_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserDirsInfo {
    pub home: String,
    pub desktop: String,
    pub downloads: String,
    pub documents: String,
    pub pictures: String,
    pub music: String,
    pub videos: String,
    pub drives: Vec<DriveInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified_ms: u64,
    pub created_ms: u64,
    pub extension: String,
    pub kind: String,
    pub is_hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FilePreview {
    pub path: String,
    pub name: String,
    pub preview_type: String, // "image" | "text" | "pdf" | "audio" | "video" | "dir" | "binary"
    pub text_content: Option<String>,
    pub truncated: bool,
    pub size: u64,
    pub modified_ms: u64,
    pub created_ms: u64,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledApp {
    pub name: String,
    pub path: String,
    pub icon_base64: Option<String>,
    pub category: String,
}

fn system_time_to_ms(t: std::io::Result<std::time::SystemTime>) -> u64 {
    t.ok()
        .and_then(|st| st.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn classify_kind(is_dir: bool, ext: &str) -> String {
    if is_dir {
        return "Папка".to_string();
    }
    match ext.to_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" => "Изображение",
        "mp4" | "mkv" | "mov" | "avi" | "webm" => "Видео",
        "mp3" | "wav" | "flac" | "ogg" | "m4a" | "aac" => "Аудио",
        "pdf" => "Документ PDF",
        "txt" | "md" | "rtf" => "Текстовый документ",
        "doc" | "docx" => "Документ Word",
        "xls" | "xlsx" | "csv" => "Таблица",
        "ppt" | "pptx" => "Презентация",
        "zip" | "rar" | "7z" | "tar" | "gz" => "Архив",
        "exe" | "msi" | "bat" | "cmd" => "Программа",
        "lnk" => "Ярлык",
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "json" | "toml" | "yaml" | "yml" | "html"
        | "css" | "c" | "cpp" | "h" | "go" | "java" | "sh" | "ps1" => "Исходный код",
        "" => "Файл",
        _ => "Документ",
    }
    .to_string()
}

pub fn get_drives() -> Vec<DriveInfo> {
    let mut drives = Vec::new();
    unsafe {
        let mask = GetLogicalDrives();
        for i in 0..26 {
            if (mask & (1 << i)) != 0 {
                let letter = (b'A' + i) as char;
                let root = format!("{}:\\", letter);
                let wide_root = to_wide(&root);

                let mut vol_name_buf = [0u16; 260];
                let ok_vol = GetVolumeInformationW(
                    PCWSTR(wide_root.as_ptr()),
                    Some(&mut vol_name_buf),
                    None,
                    None,
                    None,
                    None,
                )
                .is_ok();

                let label = if ok_vol {
                    let end = vol_name_buf
                        .iter()
                        .position(|&c| c == 0)
                        .unwrap_or(vol_name_buf.len());
                    let s = String::from_utf16_lossy(&vol_name_buf[..end]);
                    if s.trim().is_empty() {
                        format!("Локальный диск ({}:)", letter)
                    } else {
                        format!("{} ({}:)", s, letter)
                    }
                } else {
                    format!("Диск ({}:)", letter)
                };

                let mut total_bytes = 0u64;
                let mut free_bytes = 0u64;
                let _ = GetDiskFreeSpaceExW(
                    PCWSTR(wide_root.as_ptr()),
                    None,
                    Some(&mut total_bytes),
                    Some(&mut free_bytes),
                );

                drives.push(DriveInfo {
                    name: label,
                    path: root,
                    total_bytes,
                    free_bytes,
                });
            }
        }
    }
    drives
}

pub fn get_user_dirs() -> UserDirsInfo {
    let home = dirs::home_dir()
        .unwrap_or_else(|| PathBuf::from("C:\\Users"))
        .to_string_lossy()
        .to_string();
    let desktop = dirs::desktop_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Desktop"))
        .to_string_lossy()
        .to_string();
    let downloads = dirs::download_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Downloads"))
        .to_string_lossy()
        .to_string();
    let documents = dirs::document_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Documents"))
        .to_string_lossy()
        .to_string();
    let pictures = dirs::picture_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Pictures"))
        .to_string_lossy()
        .to_string();
    let music = dirs::audio_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Music"))
        .to_string_lossy()
        .to_string();
    let videos = dirs::video_dir()
        .unwrap_or_else(|| PathBuf::from(&home).join("Videos"))
        .to_string_lossy()
        .to_string();

    UserDirsInfo {
        home,
        desktop,
        downloads,
        documents,
        pictures,
        music,
        videos,
        drives: get_drives(),
    }
}

pub fn list_directory(path: &str, show_hidden: bool) -> Result<Vec<FileEntry>, String> {
    let dir_path = Path::new(path);
    if !dir_path.exists() {
        return Err(format!("Путь не найден: {}", path));
    }
    let entries = fs::read_dir(dir_path).map_err(|e| format!("Ошибка чтения папки: {}", e))?;
    let mut result = Vec::new();

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let full_path = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };

        let attrs = meta.file_attributes();
        let is_hidden =
            (attrs & FILE_ATTRIBUTE_HIDDEN) != 0 || (attrs & FILE_ATTRIBUTE_SYSTEM) != 0 || name.starts_with('.');

        if !show_hidden && is_hidden {
            continue;
        }

        let is_dir = meta.is_dir();
        let extension = if is_dir {
            String::new()
        } else {
            full_path
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string()
        };

        result.push(FileEntry {
            name,
            path: full_path.to_string_lossy().to_string(),
            is_dir,
            size: if is_dir { 0 } else { meta.len() },
            modified_ms: system_time_to_ms(meta.modified()),
            created_ms: system_time_to_ms(meta.created()),
            kind: classify_kind(is_dir, &extension),
            extension,
            is_hidden,
        });
    }

    result.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(result)
}

pub fn read_file_preview(path: &str) -> Result<FilePreview, String> {
    let p = Path::new(path);
    let meta = fs::metadata(p).map_err(|e| e.to_string())?;
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(path)
        .to_string();

    if meta.is_dir() {
        return Ok(FilePreview {
            path: path.to_string(),
            name,
            preview_type: "dir".to_string(),
            text_content: None,
            truncated: false,
            size: 0,
            modified_ms: system_time_to_ms(meta.modified()),
            created_ms: system_time_to_ms(meta.created()),
            kind: "Папка".to_string(),
        });
    }

    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let kind = classify_kind(false, &ext);

    let preview_type = match ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "ico" => "image",
        "pdf" => "pdf",
        "mp3" | "wav" | "ogg" | "m4a" | "flac" | "aac" => "audio",
        "mp4" | "webm" | "mov" => "video",
        "txt" | "md" | "rs" | "ts" | "tsx" | "js" | "jsx" | "json" | "toml" | "yaml" | "yml"
        | "html" | "css" | "scss" | "py" | "c" | "cpp" | "h" | "hpp" | "go" | "java" | "sh"
        | "ps1" | "bat" | "cmd" | "log" | "xml" | "ini" | "conf" | "env" | "csv" | "sql"
        | "gitignore" => "text",
        _ => "binary",
    }
    .to_string();

    let mut text_content = None;
    let mut truncated = false;

    if preview_type == "text" {
        const MAX_BYTES: usize = 256 * 1024;
        if let Ok(bytes) = fs::read(p) {
            let slice = if bytes.len() > MAX_BYTES {
                truncated = true;
                &bytes[..MAX_BYTES]
            } else {
                &bytes[..]
            };
            text_content = Some(String::from_utf8_lossy(slice).to_string());
        }
    }

    Ok(FilePreview {
        path: path.to_string(),
        name,
        preview_type,
        text_content,
        truncated,
        size: meta.len(),
        modified_ms: system_time_to_ms(meta.modified()),
        created_ms: system_time_to_ms(meta.created()),
        kind,
    })
}

pub fn search_files(roots: Vec<String>, query: &str, limit: usize) -> Vec<FileEntry> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Vec::new();
    }
    let mut results = Vec::new();
    let skip_dirs = ["node_modules", ".git", "target", "$Recycle.Bin", "AppData"];

    fn walk(
        dir: &Path,
        q: &str,
        depth: usize,
        limit: usize,
        skip_dirs: &[&str],
        results: &mut Vec<FileEntry>,
    ) {
        if depth > 4 || results.len() >= limit {
            return;
        }
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            if results.len() >= limit {
                break;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if skip_dirs.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let is_dir = meta.is_dir();
            let path = entry.path();
            if name.to_lowercase().contains(q) {
                let ext = if is_dir {
                    String::new()
                } else {
                    path.extension()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_string()
                };
                results.push(FileEntry {
                    name: name.clone(),
                    path: path.to_string_lossy().to_string(),
                    is_dir,
                    size: if is_dir { 0 } else { meta.len() },
                    modified_ms: system_time_to_ms(meta.modified()),
                    created_ms: system_time_to_ms(meta.created()),
                    kind: classify_kind(is_dir, &ext),
                    extension: ext,
                    is_hidden: false,
                });
            }
            if is_dir && results.len() < limit {
                walk(&path, q, depth + 1, limit, skip_dirs, results);
            }
        }
    }

    for r in roots {
        let p = Path::new(&r);
        if p.exists() {
            walk(p, &q, 0, limit, &skip_dirs, &mut results);
        }
    }
    results
}

pub fn get_installed_apps() -> Vec<InstalledApp> {
    let mut apps = Vec::new();
    let mut seen = HashSet::new();

    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(pd) = std::env::var("ProgramData") {
        roots.push(PathBuf::from(pd).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Ok(ad) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(ad).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }

    fn scan_lnk(
        dir: &Path,
        category: &str,
        apps: &mut Vec<InstalledApp>,
        seen: &mut HashSet<String>,
    ) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let sub_cat = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(category)
                    .to_string();
                scan_lnk(&p, &sub_cat, apps, seen);
            } else if p
                .extension()
                .and_then(|s| s.to_str())
                .map(|e| e.eq_ignore_ascii_case("lnk"))
                .unwrap_or(false)
            {
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .to_string();
                let low = stem.to_lowercase();
                if stem.is_empty()
                    || low.contains("uninstall")
                    || low.contains("удалить")
                    || low.contains("readme")
                    || low.contains("help")
                    || !seen.insert(low)
                {
                    continue;
                }
                let path_str = p.to_string_lossy().to_string();
                let icon_base64 = extract_icon_for_path(&path_str, false);
                apps.push(InstalledApp {
                    name: stem,
                    path: path_str,
                    icon_base64,
                    category: category.to_string(),
                });
            }
        }
    }

    for r in roots {
        if r.exists() {
            scan_lnk(&r, "Программы", &mut apps, &mut seen);
        }
    }

    apps.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    apps
}

pub fn create_folder(parent: &str, name: &str) -> Result<String, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("Пустое имя папки".to_string());
    }
    let mut target = PathBuf::from(parent).join(clean);
    let mut counter = 2;
    while target.exists() {
        target = PathBuf::from(parent).join(format!("{} {}", clean, counter));
        counter += 1;
    }
    fs::create_dir(&target).map_err(|e| format!("Не удалось создать папку: {}", e))?;
    Ok(target.to_string_lossy().to_string())
}

pub fn rename_item(path: &str, new_name: &str) -> Result<String, String> {
    let clean = new_name.trim();
    if clean.is_empty() {
        return Err("Имя не может быть пустым".to_string());
    }
    let src = Path::new(path);
    let parent = src.parent().ok_or("Невозможно определить родительскую папку")?;
    let dst = parent.join(clean);
    if dst.exists() {
        return Err("Элемент с таким именем уже существует".to_string());
    }
    fs::rename(src, &dst).map_err(|e| format!("Ошибка переименования: {}", e))?;
    Ok(dst.to_string_lossy().to_string())
}

pub fn delete_to_trash(paths: Vec<String>) -> Result<(), String> {
    trash::delete_all(&paths).map_err(|e| format!("Ошибка удаления в Корзину: {}", e))
}

fn unique_dest_path(dest_dir: &Path, src_name: &str) -> PathBuf {
    let mut candidate = dest_dir.join(src_name);
    if !candidate.exists() {
        return candidate;
    }
    let p = Path::new(src_name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or(src_name);
    let ext = p.extension().and_then(|s| s.to_str());
    let mut idx = 2;
    loop {
        let next_name = match ext {
            Some(e) if !e.is_empty() => format!("{} ({}).{}", stem, idx, e),
            _ => format!("{} ({})", stem, idx),
        };
        candidate = dest_dir.join(next_name);
        if !candidate.exists() {
            return candidate;
        }
        idx += 1;
    }
}

fn copy_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    if src.is_dir() {
        fs::create_dir_all(dst)?;
        for entry in fs::read_dir(src)? {
            let entry = entry?;
            let ty = entry.file_type()?;
            let target = dst.join(entry.file_name());
            if ty.is_dir() {
                copy_recursive(&entry.path(), &target)?;
            } else {
                fs::copy(entry.path(), target)?;
            }
        }
    } else {
        fs::copy(src, dst)?;
    }
    Ok(())
}

pub fn copy_items(sources: Vec<String>, dest_dir: &str) -> Result<(), String> {
    let dest = Path::new(dest_dir);
    if !dest.is_dir() {
        return Err("Целевая папка не найдена".to_string());
    }
    for s in sources {
        let src = Path::new(&s);
        let name = src
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("Некорректный путь")?;
        let target = unique_dest_path(dest, name);
        copy_recursive(src, &target).map_err(|e| format!("Ошибка копирования: {}", e))?;
    }
    Ok(())
}

pub fn move_items(sources: Vec<String>, dest_dir: &str) -> Result<(), String> {
    let dest = Path::new(dest_dir);
    if !dest.is_dir() {
        return Err("Целевая папка не найдена".to_string());
    }
    for s in sources {
        let src = Path::new(&s);
        let name = src
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or("Некорректный путь")?;
        if src.parent() == Some(dest) {
            continue;
        }
        let target = unique_dest_path(dest, name);
        if fs::rename(src, &target).is_err() {
            copy_recursive(src, &target).map_err(|e| format!("Ошибка переноса: {}", e))?;
            if src.is_dir() {
                fs::remove_dir_all(src).map_err(|e| format!("Ошибка удаления исходной папки: {}", e))?;
            } else {
                fs::remove_file(src).map_err(|e| format!("Ошибка удаления исходного файла: {}", e))?;
            }
        }
    }
    Ok(())
}

pub fn open_in_terminal(path: &str) -> Result<(), String> {
    let dir = if Path::new(path).is_dir() {
        path.to_string()
    } else {
        Path::new(path)
            .parent()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| "C:\\".to_string())
    };
    if Command::new("wt.exe").args(["-d", &dir]).spawn().is_err() {
        Command::new("powershell.exe")
            .args(["-NoExit", "-Command", &format!("Set-Location -LiteralPath '{}'", dir.replace('\'', "''"))])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
