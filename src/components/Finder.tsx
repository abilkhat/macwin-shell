import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronLeft,
  ChevronRight,
  Columns,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Monitor,
  Moon,
  Music,
  Plus,
  Search,
  Sun,
  Video,
  X,
} from "lucide-react";
import {
  AppSettings,
  FileEntry,
  FilePreview,
  TAG_COLORS,
  UserDirsInfo,
  formatBytes,
  formatDate,
} from "../types";
import { MacFileSvg, MacFolderSvg } from "./MacIcons";
import { QuickLookModal } from "./QuickLookModal";
import { TrafficLights } from "./TrafficLights";

type ViewMode = "grid" | "list" | "columns";
type SortField = "name" | "modified" | "size" | "kind";

interface TabState {
  id: string;
  path: string;
  history: string[];
  historyIndex: number;
}

interface ContextState {
  x: number;
  y: number;
  entry: FileEntry | null;
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);

function basename(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  if (!clean) return path;
  if (/^[A-Za-z]:$/.test(clean)) return `${clean}\\`;
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function renderEntryIcon(entry: FileEntry, size = 44) {
  if (entry.is_dir) return <MacFolderSvg size={size} />;
  if (IMAGE_EXTS.has(entry.extension.toLowerCase()) && size >= 36) {
    return (
      <img
        src={convertFileSrc(entry.path)}
        alt={entry.name}
        loading="lazy"
        style={{ width: size, height: size, objectFit: "cover", borderRadius: 6 }}
      />
    );
  }
  return <MacFileSvg ext={entry.extension} size={size} />;
}

export function Finder({
  settings,
  onUpdateSettings,
}: {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
}) {
  const win = getCurrentWindow();
  const [dirs, setDirs] = useState<UserDirsInfo | null>(null);
  const [tabs, setTabs] = useState<TabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortAsc, setSortAsc] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [clipboard, setClipboard] = useState<{ mode: "copy" | "cut"; paths: string[] } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextState | null>(null);
  const [quickLook, setQuickLook] = useState<FilePreview | null>(null);

  // Miller Columns state
  const [columnsData, setColumnsData] = useState<Array<{ path: string; items: FileEntry[]; selectedPath: string | null }>>([]);
  const [millerPreview, setMillerPreview] = useState<FilePreview | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  useEffect(() => {
    invoke<UserDirsInfo>("get_user_dirs").then((d) => {
      setDirs(d);
      const initialPath = d.home;
      const firstId = "tab-1";
      setTabs([
        {
          id: firstId,
          path: initialPath,
          history: [initialPath],
          historyIndex: 0,
        },
      ]);
      setActiveTabId(firstId);
    });
  }, []);

  const loadDirectory = useCallback(
    async (path: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await invoke<FileEntry[]>("list_directory", {
          path,
          showHidden: settings.show_hidden_files,
        });
        setEntries(list);
      } catch (e) {
        setErrorMsg(String(e));
        setEntries([]);
      } finally {
        setLoading(false);
      }
    },
    [settings.show_hidden_files]
  );

  useEffect(() => {
    if (!activeTab) return;
    if (activeTagFilter) {
      // Load tagged files directly via preview metadata or keep virtual view
      return;
    }
    loadDirectory(activeTab.path);
    setSelectedPaths(new Set());
    if (viewMode === "columns") {
      invoke<FileEntry[]>("list_directory", {
        path: activeTab.path,
        showHidden: settings.show_hidden_files,
      })
        .then((items) => {
          setColumnsData([{ path: activeTab.path, items, selectedPath: null }]);
          setMillerPreview(null);
        })
        .catch(() => {});
    }
  }, [activeTab?.path, activeTabId, settings.show_hidden_files, viewMode, activeTagFilter, loadDirectory]);

  const navigateTo = useCallback(
    (newPath: string) => {
      setActiveTagFilter(null);
      setSearchQuery("");
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab?.id) return t;
          if (t.path === newPath) return t;
          const nextHist = t.history.slice(0, t.historyIndex + 1);
          nextHist.push(newPath);
          return {
            ...t,
            path: newPath,
            history: nextHist,
            historyIndex: nextHist.length - 1,
          };
        })
      );
    },
    [activeTab?.id]
  );

  const goBack = () => {
    if (!activeTab || activeTab.historyIndex <= 0) return;
    setActiveTagFilter(null);
    const nextIdx = activeTab.historyIndex - 1;
    const nextPath = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id ? { ...t, path: nextPath, historyIndex: nextIdx } : t
      )
    );
  };

  const goForward = () => {
    if (!activeTab || activeTab.historyIndex >= activeTab.history.length - 1) return;
    setActiveTagFilter(null);
    const nextIdx = activeTab.historyIndex + 1;
    const nextPath = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id ? { ...t, path: nextPath, historyIndex: nextIdx } : t
      )
    );
  };

  const openNewTab = (path?: string) => {
    const p = path || dirs?.home || "C:\\";
    const id = `tab-${Date.now()}`;
    setTabs((prev) => [...prev, { id, path: p, history: [p], historyIndex: 0 }]);
    setActiveTabId(id);
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        const fallback = next[Math.max(0, idx - 1)];
        setActiveTabId(fallback.id);
      }
      return next;
    });
  };

  const refresh = useCallback(() => {
    if (activeTab) {
      loadDirectory(activeTab.path);
    }
  }, [activeTab, loadDirectory]);

  const displayedEntries = useMemo(() => {
    let list = entries;
    if (activeTagFilter) {
      const tagged = Object.entries(settings.file_tags)
        .filter(([, color]) => color === activeTagFilter)
        .map(([p]) => p);
      list = tagged.map((p) => ({
        name: basename(p),
        path: p,
        is_dir: false,
        size: 0,
        modified_ms: 0,
        created_ms: 0,
        extension: p.includes(".") ? p.split(".").pop() || "" : "",
        kind: "Файл с тегом",
        is_hidden: false,
      }));
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((e) => e.name.toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => {
      if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
      let cmp = 0;
      if (sortField === "name") cmp = a.name.localeCompare(b.name, "ru");
      else if (sortField === "modified") cmp = a.modified_ms - b.modified_ms;
      else if (sortField === "size") cmp = a.size - b.size;
      else if (sortField === "kind") cmp = a.kind.localeCompare(b.kind, "ru");
      return sortAsc ? cmp : -cmp;
    });
  }, [entries, activeTagFilter, settings.file_tags, searchQuery, sortField, sortAsc]);

  const openQuickLook = useCallback(
    async (path?: string) => {
      const target = path || Array.from(selectedPaths)[0];
      if (!target) return;
      try {
        const preview = await invoke<FilePreview>("read_file_preview", { path: target });
        setQuickLook(preview);
      } catch (e) {
        setErrorMsg(String(e));
      }
    },
    [selectedPaths]
  );

  const handleOpenEntry = (entry: FileEntry) => {
    if (entry.is_dir) {
      navigateTo(entry.path);
    } else {
      invoke("open_item", { path: entry.path }).catch((e) => setErrorMsg(String(e)));
    }
  };

  const handleCreateFolder = async () => {
    if (!activeTab) return;
    try {
      const created = await invoke<string>("create_folder", {
        parent: activeTab.path,
        name: "Новая папка",
      });
      await loadDirectory(activeTab.path);
      setSelectedPaths(new Set([created]));
      setRenamingPath(created);
      setRenameValue(basename(created));
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handleDeleteSelected = async () => {
    const paths = Array.from(selectedPaths);
    if (paths.length === 0) return;
    try {
      await invoke("delete_to_trash", { paths });
      setSelectedPaths(new Set());
      refresh();
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const handlePaste = async () => {
    if (!clipboard || !activeTab) return;
    try {
      if (clipboard.mode === "copy") {
        await invoke("copy_items", {
          sources: clipboard.paths,
          destDir: activeTab.path,
        });
      } else {
        await invoke("move_items", {
          sources: clipboard.paths,
          destDir: activeTab.path,
        });
        setClipboard(null);
      }
      refresh();
    } catch (e) {
      setErrorMsg(String(e));
    }
  };

  const commitRename = async () => {
    if (!renamingPath) return;
    const oldPath = renamingPath;
    setRenamingPath(null);
    if (renameValue.trim() && renameValue.trim() !== basename(oldPath)) {
      try {
        await invoke("rename_item", { path: oldPath, newName: renameValue.trim() });
        refresh();
      } catch (e) {
        setErrorMsg(String(e));
      }
    }
  };

  const setFileTag = (path: string, color: string | null) => {
    const nextTags = { ...settings.file_tags };
    if (color === null) delete nextTags[path];
    else nextTags[path] = color;
    onUpdateSettings({ ...settings, file_tags: nextTags });
  };

  // Listen to MenuBar and Win+E events
  const actionRef = useRef<(action: string) => void>(() => {});
  actionRef.current = (action: string) => {
    switch (action) {
      case "new-tab":
        openNewTab();
        break;
      case "new-folder":
        handleCreateFolder();
        break;
      case "quick-look":
        openQuickLook();
        break;
      case "trash":
        handleDeleteSelected();
        break;
      case "copy":
        if (selectedPaths.size > 0)
          setClipboard({ mode: "copy", paths: Array.from(selectedPaths) });
        break;
      case "cut":
        if (selectedPaths.size > 0)
          setClipboard({ mode: "cut", paths: Array.from(selectedPaths) });
        break;
      case "paste":
        handlePaste();
        break;
      case "select-all":
        setSelectedPaths(new Set(displayedEntries.map((e) => e.path)));
        break;
      case "view-grid":
        setViewMode("grid");
        break;
      case "view-list":
        setViewMode("list");
        break;
      case "view-columns":
        setViewMode("columns");
        break;
      case "toggle-hidden":
        onUpdateSettings({ ...settings, show_hidden_files: !settings.show_hidden_files });
        break;
      case "go-desktop":
        if (dirs) navigateTo(dirs.desktop);
        break;
      case "go-downloads":
        if (dirs) navigateTo(dirs.downloads);
        break;
      case "go-documents":
        if (dirs) navigateTo(dirs.documents);
        break;
      case "go-home":
        if (dirs) navigateTo(dirs.home);
        break;
    }
  };

  useEffect(() => {
    const u1 = listen<string>("shell://finder-action", (ev) => actionRef.current(ev.payload));
    const u2 = listen<string>("shell://navigate-finder", (ev) => {
      if (ev.payload) navigateTo(ev.payload);
    });
    return () => {
      u1.then((f) => f());
      u2.then((f) => f());
    };
  }, [navigateTo]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      if (e.key === " " && !quickLook) {
        if (selectedPaths.size > 0) {
          e.preventDefault();
          openQuickLook();
        }
      } else if (e.key === "F2" && selectedPaths.size === 1) {
        const p = Array.from(selectedPaths)[0];
        setRenamingPath(p);
        setRenameValue(basename(p));
      } else if (e.key === "Delete") {
        handleDeleteSelected();
      } else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleCreateFolder();
      } else if (e.ctrlKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        openNewTab();
      } else if (e.ctrlKey && e.key.toLowerCase() === "c") {
        if (selectedPaths.size > 0)
          setClipboard({ mode: "copy", paths: Array.from(selectedPaths) });
      } else if (e.ctrlKey && e.key.toLowerCase() === "x") {
        if (selectedPaths.size > 0)
          setClipboard({ mode: "cut", paths: Array.from(selectedPaths) });
      } else if (e.ctrlKey && e.key.toLowerCase() === "v") {
        handlePaste();
      } else if (e.ctrlKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedPaths(new Set(displayedEntries.map((x) => x.path)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedPaths, quickLook, displayedEntries, openQuickLook, clipboard, activeTab]);

  // Miller Column click handler
  const handleMillerSelect = async (colIdx: number, entry: FileEntry) => {
    setSelectedPaths(new Set([entry.path]));
    const prefix = columnsData.slice(0, colIdx + 1).map((c, idx) =>
      idx === colIdx ? { ...c, selectedPath: entry.path } : c
    );
    if (entry.is_dir) {
      setMillerPreview(null);
      try {
        const items = await invoke<FileEntry[]>("list_directory", {
          path: entry.path,
          showHidden: settings.show_hidden_files,
        });
        setColumnsData([...prefix, { path: entry.path, items, selectedPath: null }]);
      } catch {
        setColumnsData(prefix);
      }
    } else {
      setColumnsData(prefix);
      invoke<FilePreview>("read_file_preview", { path: entry.path })
        .then(setMillerPreview)
        .catch(() => {});
    }
  };

  const breadcrumbs = useMemo(() => {
    if (!activeTab) return [];
    const parts = activeTab.path.split("\\").filter(Boolean);
    const crumbs: Array<{ label: string; path: string }> = [];
    let acc = "";
    for (let i = 0; i < parts.length; i++) {
      acc = i === 0 ? `${parts[0]}\\` : `${acc.replace(/\\$/, "")}\\${parts[i]}`;
      crumbs.push({ label: i === 0 ? `${parts[0]}\\` : parts[i], path: acc });
    }
    return crumbs;
  }, [activeTab?.path]);

  return (
    <div
      className="finder-shell"
      onClick={() => setContextMenu(null)}
      onContextMenu={(e) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, entry: null });
      }}
    >
      {/* Titlebar & Toolbar */}
      <div className="finder-titlebar" data-tauri-drag-region>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <TrafficLights
            onClose={() => win.hide()}
            onMinimize={() => win.minimize()}
            onMaximize={() => win.toggleMaximize()}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
            <button
              className="tb-btn"
              disabled={!activeTab || activeTab.historyIndex <= 0}
              onClick={goBack}
              title="Назад"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="tb-btn"
              disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
              onClick={goForward}
              title="Вперёд"
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <span
            style={{ fontSize: 13.5, fontWeight: 600, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            data-tauri-drag-region
          >
            {activeTagFilter
              ? `Тег: ${TAG_COLORS[activeTagFilter]?.label}`
              : activeTab
              ? basename(activeTab.path)
              : "Finder"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="segmented">
            <button
              className={`seg-btn ${viewMode === "grid" ? "active" : ""}`}
              onClick={() => setViewMode("grid")}
              title="Значки"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              className={`seg-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => setViewMode("list")}
              title="Список"
            >
              <List size={14} />
            </button>
            <button
              className={`seg-btn ${viewMode === "columns" ? "active" : ""}`}
              onClick={() => setViewMode("columns")}
              title="Колонки (Miller Columns)"
            >
              <Columns size={14} />
            </button>
          </div>

          <button className="tb-btn" onClick={handleCreateFolder} title="Новая папка (Ctrl+Shift+N)">
            <FolderPlus size={15} />
          </button>

          <button
            className="tb-btn"
            disabled={selectedPaths.size === 0}
            onClick={() => openQuickLook()}
            title="Быстрый просмотр (Space)"
          >
            <Eye size={15} />
          </button>

          <button
            className="tb-btn"
            onClick={() =>
              onUpdateSettings({
                ...settings,
                theme: settings.theme === "dark" ? "light" : "dark",
              })
            }
            title="Сменить тему"
          >
            {settings.theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <div className="search-pill">
            <Search size={13} style={{ opacity: 0.55 }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Фильтр в папке"
            />
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="finder-tabs-bar">
        {tabs.map((tab) => {
          const isAct = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              className={`finder-tab ${isAct ? "active" : ""}`}
              onClick={() => {
                setActiveTagFilter(null);
                setActiveTabId(tab.id);
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {basename(tab.path)}
              </span>
              {tabs.length > 1 && (
                <X
                  size={12}
                  style={{ opacity: 0.6, flexShrink: 0 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                />
              )}
            </div>
          );
        })}
        <button className="tb-btn" style={{ height: 22, width: 22 }} onClick={() => openNewTab()} title="Новая вкладка">
          <Plus size={13} />
        </button>
      </div>

      {/* Body: Sidebar + Content */}
      <div className="finder-body">
        <aside className="finder-sidebar">
          {dirs && (
            <div>
              <div className="sidebar-section-title">Избранное</div>
              {[
                { label: "Рабочий стол", path: dirs.desktop, icon: <Monitor size={15} color="#0a84ff" /> },
                { label: "Загрузки", path: dirs.downloads, icon: <Download size={15} color="#0a84ff" /> },
                { label: "Документы", path: dirs.documents, icon: <FileText size={15} color="#0a84ff" /> },
                { label: "Изображения", path: dirs.pictures, icon: <ImageIcon size={15} color="#0a84ff" /> },
                { label: "Музыка", path: dirs.music, icon: <Music size={15} color="#ff375f" /> },
                { label: "Видео", path: dirs.videos, icon: <Video size={15} color="#bf5af2" /> },
                { label: "Домашняя папка", path: dirs.home, icon: <Home size={15} color="#0a84ff" /> },
              ].map((item) => (
                <button
                  key={item.path}
                  className={`sidebar-item ${!activeTagFilter && activeTab?.path === item.path ? "active" : ""}`}
                  onClick={() => navigateTo(item.path)}
                >
                  {item.icon}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          )}

          {dirs && dirs.drives.length > 0 && (
            <div>
              <div className="sidebar-section-title">Устройства</div>
              {dirs.drives.map((drv) => {
                const usedPct =
                  drv.total_bytes > 0
                    ? Math.round(((drv.total_bytes - drv.free_bytes) / drv.total_bytes) * 100)
                    : 0;
                return (
                  <button
                    key={drv.path}
                    className={`sidebar-item ${!activeTagFilter && activeTab?.path === drv.path ? "active" : ""}`}
                    onClick={() => navigateTo(drv.path)}
                  >
                    <HardDrive size={15} color="#8e8e93" style={{ flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12.5 }}>
                        {drv.name}
                      </div>
                      {drv.total_bytes > 0 && (
                        <div className="drive-bar">
                          <div className="drive-bar-fill" style={{ width: `${usedPct}%` }} />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div>
            <div className="sidebar-section-title">Теги</div>
            {Object.entries(TAG_COLORS).map(([key, info]) => (
              <button
                key={key}
                className={`sidebar-item ${activeTagFilter === key ? "active" : ""}`}
                onClick={() =>
                  setActiveTagFilter((cur) => (cur === key ? null : key))
                }
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: info.hex,
                    flexShrink: 0,
                  }}
                />
                <span>{info.label}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Main Content */}
        <main className="finder-main">
          {errorMsg && (
            <div style={{ padding: "8px 14px", background: "rgba(255,69,58,0.18)", color: "#ff6961", fontSize: 12.5 }}>
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)" }}>
              Загрузка…
            </div>
          ) : viewMode === "grid" ? (
            <div
              className="file-grid"
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedPaths(new Set());
              }}
            >
              {displayedEntries.map((entry) => {
                const selected = selectedPaths.has(entry.path);
                const tag = settings.file_tags[entry.path];
                return (
                  <div
                    key={entry.path}
                    className={`grid-card ${selected ? "selected" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (e.ctrlKey) {
                        setSelectedPaths((prev) => {
                          const n = new Set(prev);
                          if (n.has(entry.path)) n.delete(entry.path);
                          else n.add(entry.path);
                          return n;
                        });
                      } else {
                        setSelectedPaths(new Set([entry.path]));
                      }
                    }}
                    onDoubleClick={() => handleOpenEntry(entry)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedPaths(new Set([entry.path]));
                      setContextMenu({ x: e.clientX, y: e.clientY, entry });
                    }}
                  >
                    <div className="grid-thumb">{renderEntryIcon(entry, 52)}</div>
                    {renamingPath === entry.path ? (
                      <input
                        autoFocus
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename();
                          if (e.key === "Escape") setRenamingPath(null);
                        }}
                        style={{
                          width: "100%",
                          fontSize: 12,
                          textAlign: "center",
                          background: "var(--surface-elevated)",
                          border: "1px solid var(--accent)",
                          borderRadius: 4,
                          padding: "1px 3px",
                          outline: "none",
                        }}
                      />
                    ) : (
                      <div className="grid-name">
                        {tag && (
                          <span
                            style={{
                              display: "inline-block",
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              background: TAG_COLORS[tag]?.hex,
                              marginRight: 4,
                            }}
                          />
                        )}
                        {entry.name}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : viewMode === "list" ? (
            <div className="file-list">
              <div className="list-header">
                <span
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setSortField("name");
                    setSortAsc((a) => (sortField === "name" ? !a : true));
                  }}
                >
                  Имя
                </span>
                <span
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setSortField("modified");
                    setSortAsc((a) => (sortField === "modified" ? !a : false));
                  }}
                >
                  Дата изменения
                </span>
                <span
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setSortField("size");
                    setSortAsc((a) => (sortField === "size" ? !a : false));
                  }}
                >
                  Размер
                </span>
                <span
                  style={{ cursor: "pointer" }}
                  onClick={() => {
                    setSortField("kind");
                    setSortAsc((a) => (sortField === "kind" ? !a : true));
                  }}
                >
                  Тип
                </span>
              </div>
              {displayedEntries.map((entry) => {
                const selected = selectedPaths.has(entry.path);
                return (
                  <div
                    key={entry.path}
                    className={`list-row ${selected ? "selected" : ""}`}
                    onClick={() => setSelectedPaths(new Set([entry.path]))}
                    onDoubleClick={() => handleOpenEntry(entry)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSelectedPaths(new Set([entry.path]));
                      setContextMenu({ x: e.clientX, y: e.clientY, entry });
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      {entry.is_dir ? <MacFolderSvg size={18} /> : <MacFileSvg ext={entry.extension} size={18} />}
                      {renamingPath === entry.path ? (
                        <input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename();
                            if (e.key === "Escape") setRenamingPath(null);
                          }}
                          style={{
                            flex: 1,
                            fontSize: 12.5,
                            background: "var(--surface-elevated)",
                            color: "var(--text-primary)",
                            border: "1px solid var(--accent)",
                            borderRadius: 4,
                            padding: "1px 4px",
                          }}
                        />
                      ) : (
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {entry.name}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: 12, opacity: 0.78 }}>{formatDate(entry.modified_ms)}</span>
                    <span style={{ fontSize: 12, opacity: 0.78 }}>
                      {entry.is_dir ? "—" : formatBytes(entry.size)}
                    </span>
                    <span style={{ fontSize: 12, opacity: 0.78, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {entry.kind}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="miller-container">
              {columnsData.map((col, idx) => (
                <div key={`${col.path}-${idx}`} className="miller-column">
                  {col.items.map((item) => {
                    const isSel = col.selectedPath === item.path;
                    return (
                      <div
                        key={item.path}
                        className={`miller-row ${isSel ? "selected" : ""}`}
                        onClick={() => handleMillerSelect(idx, item)}
                        onDoubleClick={() => handleOpenEntry(item)}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                          {item.is_dir ? (
                            <Folder size={15} color={isSel ? "#fff" : "#399af7"} />
                          ) : (
                            <FileText size={15} />
                          )}
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {item.name}
                          </span>
                        </div>
                        {item.is_dir && <ChevronRight size={13} style={{ opacity: 0.6, flexShrink: 0 }} />}
                      </div>
                    );
                  })}
                </div>
              ))}

              {millerPreview && (
                <div className="miller-inspector">
                  {millerPreview.preview_type === "image" ? (
                    <img
                      src={convertFileSrc(millerPreview.path)}
                      alt={millerPreview.name}
                      style={{ maxWidth: 200, maxHeight: 160, borderRadius: 8, objectFit: "contain" }}
                    />
                  ) : (
                    <MacFileSvg ext={millerPreview.name.split(".").pop() || ""} size={72} />
                  )}
                  <div style={{ fontWeight: 600, textAlign: "center", wordBreak: "break-word" }}>
                    {millerPreview.name}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", textAlign: "center" }}>
                    <div>{millerPreview.kind} · {formatBytes(millerPreview.size)}</div>
                    <div style={{ marginTop: 4 }}>Изменён: {formatDate(millerPreview.modified_ms)}</div>
                  </div>
                  <button className="tb-btn" style={{ background: "var(--accent)", color: "#fff" }} onClick={() => setQuickLook(millerPreview)}>
                    <Eye size={14} />
                    <span>Quick Look (Space)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Path bar */}
          <div className="finder-pathbar">
            {breadcrumbs.map((c, idx) => (
              <span key={c.path} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                {idx > 0 && <ChevronRight size={12} style={{ opacity: 0.45 }} />}
                <button
                  className="tb-btn"
                  style={{ height: 20, padding: "0 5px", fontSize: 11.5 }}
                  onClick={() => navigateTo(c.path)}
                >
                  {c.label}
                </button>
              </span>
            ))}
          </div>

          {/* Status bar */}
          <div className="finder-statusbar">
            <span>
              Элементов: {displayedEntries.length}
              {selectedPaths.size > 0 ? ` · Выбрано: ${selectedPaths.size}` : ""}
            </span>
            {clipboard && (
              <span>
                Буфер ({clipboard.mode === "copy" ? "Копирование" : "Перемещение"}): {clipboard.paths.length}
              </span>
            )}
          </div>
        </main>
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <div
          className="context-menu"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 225),
            top: Math.min(contextMenu.y, window.innerHeight - 320),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.entry ? (
            <>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  handleOpenEntry(contextMenu.entry!);
                  setContextMenu(null);
                }}
              >
                <span>Открыть</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  openQuickLook(contextMenu.entry!.path);
                  setContextMenu(null);
                }}
              >
                <span>Быстрый просмотр</span>
                <span className="mac-kbd">Space</span>
              </button>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setClipboard({ mode: "copy", paths: Array.from(selectedPaths) });
                  setContextMenu(null);
                }}
              >
                <span>Копировать</span>
                <span className="mac-kbd">Ctrl+C</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setClipboard({ mode: "cut", paths: Array.from(selectedPaths) });
                  setContextMenu(null);
                }}
              >
                <span>Вырезать</span>
                <span className="mac-kbd">Ctrl+X</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setRenamingPath(contextMenu.entry!.path);
                  setRenameValue(contextMenu.entry!.name);
                  setContextMenu(null);
                }}
              >
                <span>Переименовать</span>
                <span className="mac-kbd">F2</span>
              </button>
              <div className="mac-menu-sep" />
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 10px" }}>
                {Object.entries(TAG_COLORS).map(([k, info]) => (
                  <button
                    key={k}
                    title={info.label}
                    onClick={() => {
                      const cur = settings.file_tags[contextMenu.entry!.path];
                      setFileTag(contextMenu.entry!.path, cur === k ? null : k);
                      setContextMenu(null);
                    }}
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: "50%",
                      border: "1px solid rgba(255,255,255,0.4)",
                      background: info.hex,
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn"
                onClick={() => {
                  invoke("open_in_terminal", { path: contextMenu.entry!.path });
                  setContextMenu(null);
                }}
              >
                <span>Открыть в Терминале</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(contextMenu.entry!.path).catch(() => {});
                  setContextMenu(null);
                }}
              >
                <span>Скопировать путь</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  invoke("show_file_properties", { path: contextMenu.entry!.path });
                  setContextMenu(null);
                }}
              >
                <span>Свойства (Windows)</span>
              </button>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn danger"
                onClick={() => {
                  handleDeleteSelected();
                  setContextMenu(null);
                }}
              >
                <span>Переместить в Корзину</span>
              </button>
            </>
          ) : (
            <>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  handleCreateFolder();
                  setContextMenu(null);
                }}
              >
                <span>Новая папка</span>
              </button>
              {clipboard && (
                <button
                  className="mac-menu-btn"
                  onClick={() => {
                    handlePaste();
                    setContextMenu(null);
                  }}
                >
                  <span>Вставить ({clipboard.paths.length})</span>
                </button>
              )}
              <button
                className="mac-menu-btn"
                onClick={() => {
                  if (activeTab) invoke("open_in_terminal", { path: activeTab.path });
                  setContextMenu(null);
                }}
              >
                <span>Открыть папку в Терминале</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  refresh();
                  setContextMenu(null);
                }}
              >
                <span>Обновить</span>
              </button>
            </>
          )}
        </div>
      )}

      {quickLook && (
        <QuickLookModal preview={quickLook} onClose={() => setQuickLook(null)} />
      )}
    </div>
  );
}
