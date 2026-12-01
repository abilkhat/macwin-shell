import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Calculator, FileText, Folder, Grid, Search, Sparkles } from "lucide-react";
import { FileEntry, InstalledApp, UserDirsInfo, formatBytes } from "../types";
import { MacFileSvg, MacFolderSvg } from "./MacIcons";

function tryEvalMath(expr: string): string | null {
  const clean = expr.trim();
  if (!clean || !/^[0-9+\-*/().\s%^]+$/.test(clean)) return null;
  if (!/[+\-*/%^]/.test(clean)) return null;
  try {
    const normalized = clean.replace(/\^/g, "**");
    const fn = new Function(`"use strict"; return (${normalized});`);
    const val = fn();
    if (typeof val === "number" && Number.isFinite(val)) {
      return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
    }
  } catch {
    return null;
  }
  return null;
}

export function Spotlight() {
  const [mode, setMode] = useState<"spotlight" | "launchpad">("spotlight");
  const [query, setQuery] = useState("");
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [dirs, setDirs] = useState<UserDirsInfo | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    invoke<InstalledApp[]>("get_installed_apps", { forceRefresh: false })
      .then(setApps)
      .catch(() => {});
    invoke<UserDirsInfo>("get_user_dirs")
      .then(setDirs)
      .catch(() => {});

    const unlisten = listen<string>("shell://spotlight-shown", (ev) => {
      setMode(ev.payload === "launchpad" ? "launchpad" : "spotlight");
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    });
    return () => {
      unlisten.then((u) => u());
    };
  }, []);

  useEffect(() => {
    if (mode !== "spotlight" || !dirs) return;
    const q = query.trim();
    if (q.length < 2) {
      setFiles([]);
      return;
    }
    const timer = setTimeout(() => {
      invoke<FileEntry[]>("search_files", {
        roots: [dirs.desktop, dirs.documents, dirs.downloads, dirs.pictures],
        query: q,
        limit: 18,
      })
        .then(setFiles)
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [query, mode, dirs]);

  const mathResult = useMemo(() => tryEvalMath(query), [query]);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
    );
  }, [apps, query]);

  const spotlightResults = useMemo(() => {
    const list: Array<
      | { kind: "math"; label: string; sub: string }
      | { kind: "app"; app: InstalledApp }
      | { kind: "file"; file: FileEntry }
    > = [];
    if (mathResult !== null) {
      list.push({ kind: "math", label: `= ${mathResult}`, sub: `Калькулятор · ${query}` });
    }
    const appSlice = query.trim() ? filteredApps.slice(0, 8) : filteredApps.slice(0, 6);
    for (const a of appSlice) {
      list.push({ kind: "app", app: a });
    }
    for (const f of files.slice(0, 12)) {
      list.push({ kind: "file", file: f });
    }
    return list;
  }, [mathResult, query, filteredApps, files]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, mode]);

  const launchResult = (item: (typeof spotlightResults)[number]) => {
    if (item.kind === "math") {
      navigator.clipboard?.writeText(mathResult ?? "").catch(() => {});
      invoke("hide_spotlight");
      return;
    }
    if (item.kind === "app") {
      invoke("open_item", { path: item.app.path }).catch(() => {});
      invoke("hide_spotlight");
      return;
    }
    if (item.file.is_dir) {
      invoke("open_finder", { path: item.file.path });
    } else {
      invoke("open_item", { path: item.file.path }).catch(() => {});
    }
    invoke("hide_spotlight");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        invoke("hide_spotlight");
        return;
      }
      if (mode === "spotlight") {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIndex((i) => Math.min(i + 1, Math.max(0, spotlightResults.length - 1)));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIndex((i) => Math.max(0, i - 1));
        } else if (e.key === "Enter" && spotlightResults[selectedIndex]) {
          e.preventDefault();
          launchResult(spotlightResults[selectedIndex]);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, spotlightResults, selectedIndex]);

  return (
    <div className="spotlight-shell">
      <div className="spotlight-input-row">
        <Search size={22} style={{ opacity: 0.65 }} />
        <input
          ref={inputRef}
          autoFocus
          className="spotlight-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            mode === "spotlight"
              ? "Поиск программ, файлов или вычисления..."
              : "Поиск приложений в Launchpad..."
          }
        />
        <div className="segmented">
          <button
            className={`seg-btn ${mode === "spotlight" ? "active" : ""}`}
            onClick={() => setMode("spotlight")}
            title="Spotlight"
          >
            <Sparkles size={14} />
          </button>
          <button
            className={`seg-btn ${mode === "launchpad" ? "active" : ""}`}
            onClick={() => setMode("launchpad")}
            title="Launchpad (Все программы)"
          >
            <Grid size={14} />
          </button>
        </div>
      </div>

      {mode === "spotlight" ? (
        <div style={{ flex: 1, overflowY: "auto", padding: 10, display: "flex", flexDirection: "column", gap: 3 }}>
          {spotlightResults.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              Введите название программы, файла или выражение (например, <code>240 * 1.5</code>)
            </div>
          ) : (
            spotlightResults.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={idx}
                  onClick={() => launchResult(item)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  style={{
                    width: "100%",
                    padding: "8px 12px",
                    borderRadius: 9,
                    border: "none",
                    background: active ? "var(--surface-selected)" : "transparent",
                    color: active ? "#fff" : "var(--text-primary)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                    {item.kind === "math" && <Calculator size={24} />}
                    {item.kind === "app" &&
                      (item.app.icon_base64 ? (
                        <img src={item.app.icon_base64} width={28} height={28} alt="" />
                      ) : (
                        <Grid size={24} />
                      ))}
                    {item.kind === "file" &&
                      (item.file.is_dir ? (
                        <Folder size={24} color={active ? "#fff" : "#399af7"} />
                      ) : (
                        <FileText size={24} />
                      ))}

                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.kind === "math"
                          ? item.label
                          : item.kind === "app"
                          ? item.app.name
                          : item.file.name}
                      </div>
                      <div style={{ fontSize: 11.5, opacity: 0.68, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item.kind === "math"
                          ? item.sub
                          : item.kind === "app"
                          ? `Программа · ${item.app.category}`
                          : item.file.path}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 11, opacity: 0.6, flexShrink: 0 }}>
                    {item.kind === "file" && !item.file.is_dir
                      ? formatBytes(item.file.size)
                      : item.kind === "app"
                      ? "Открыть"
                      : ""}
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <div className="launchpad-grid">
          {filteredApps.map((app) => (
            <button
              key={app.path}
              className="launchpad-item"
              onClick={() => {
                invoke("open_item", { path: app.path }).catch(() => {});
                invoke("hide_spotlight");
              }}
            >
              {app.icon_base64 ? (
                <img src={app.icon_base64} width={48} height={48} alt={app.name} />
              ) : (
                <MacFolderSvg size={48} />
              )}
              <span className="grid-name">{app.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
