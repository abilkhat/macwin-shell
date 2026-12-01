export interface PinnedApp {
  id: string;
  name: string;
  path: string;
  kind: "finder" | "launchpad" | "settings" | "app";
  icon_base64: string | null;
}

export interface AppSettings {
  theme: "dark" | "light";
  vibrancy: "acrylic" | "mica";
  hide_taskbar: boolean;
  intercept_win_e: boolean;
  intercept_spotlight: boolean;
  show_hidden_files: boolean;
  dock_magnification: boolean;
  pinned_apps: PinnedApp[];
  file_tags: Record<string, string>;
}

export interface DriveInfo {
  name: string;
  path: string;
  total_bytes: number;
  free_bytes: number;
}

export interface UserDirsInfo {
  home: string;
  desktop: string;
  downloads: string;
  documents: string;
  pictures: string;
  music: string;
  videos: string;
  drives: DriveInfo[];
}

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  modified_ms: number;
  created_ms: number;
  extension: string;
  kind: string;
  is_hidden: boolean;
}

export interface FilePreview {
  path: string;
  name: string;
  preview_type: "image" | "text" | "pdf" | "audio" | "video" | "dir" | "binary";
  text_content: string | null;
  truncated: boolean;
  size: number;
  modified_ms: number;
  created_ms: number;
  kind: string;
}

export interface InstalledApp {
  name: string;
  path: string;
  icon_base64: string | null;
  category: string;
}

export interface RunningWindow {
  hwnd: number;
  pid: number;
  title: string;
  process_name: string;
  exe_path: string;
  icon_base64: string | null;
  is_minimized: boolean;
  is_foreground: boolean;
}

export interface SystemStatus {
  battery_percent: number;
  is_charging: boolean;
  has_battery: boolean;
  wifi_connected: boolean;
  volume_percent: number;
  is_muted: boolean;
  trash_items: number;
  trash_bytes: number;
  active_app: string;
}

export const TAG_COLORS: Record<string, { label: string; hex: string }> = {
  red: { label: "Красный", hex: "#ff453a" },
  orange: { label: "Оранжевый", hex: "#ff9f0a" },
  yellow: { label: "Жёлтый", hex: "#ffd60a" },
  green: { label: "Зелёный", hex: "#30d158" },
  blue: { label: "Синий", hex: "#0a84ff" },
  purple: { label: "Фиолетовый", hex: "#bf5af2" },
};

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 Б";
  const units = ["Б", "КБ", "МБ", "ГБ", "ТБ"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatDate(ms: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
