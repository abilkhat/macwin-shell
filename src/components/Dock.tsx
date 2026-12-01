import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppSettings, PinnedApp, RunningWindow, SystemStatus } from "../types";
import { FinderSvg, LaunchpadSvg, SettingsSvg, TrashSvg } from "./MacIcons";

interface DockContext {
  x: number;
  y: number;
  running?: RunningWindow;
  isTrash?: boolean;
}

export function Dock({ settings }: { settings: AppSettings }) {
  const [running, setRunning] = useState<RunningWindow[]>([]);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [mouseX, setMouseX] = useState<number | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [bouncingKey, setBouncingKey] = useState<string | null>(null);
  const [ctx, setCtx] = useState<DockContext | null>(null);
  const pillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const poll = () => {
      invoke<RunningWindow[]>("get_running_windows")
        .then(setRunning)
        .catch(() => {});
      invoke<SystemStatus>("get_system_status")
        .then(setStatus)
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 800);
    return () => clearInterval(id);
  }, []);

  // Filter out running windows that duplicate already pinned exe paths? No, show running apps cleanly in the right section or match pinned!
  const pinnedExeSet = useMemo(() => {
    const s = new Set<string>();
    for (const p of settings.pinned_apps) {
      if (p.kind === "app") {
        s.add(p.path.toLowerCase());
      }
    }
    return s;
  }, [settings.pinned_apps]);

  const unpinnedRunning = useMemo(() => {
    return running.filter((w) => !pinnedExeSet.has(w.exe_path.toLowerCase()));
  }, [running, pinnedExeSet]);

  const totalItems = settings.pinned_apps.length + unpinnedRunning.length + 1;

  useEffect(() => {
    const estimatedWidth = totalItems * 58 + 70;
    invoke("set_dock_width", { width: estimatedWidth }).catch(() => {});
  }, [totalItems]);

  const triggerBounce = (key: string) => {
    setBouncingKey(key);
    setTimeout(() => setBouncingKey((cur) => (cur === key ? null : cur)), 680);
  };

  const handlePinnedClick = (app: PinnedApp) => {
    triggerBounce(app.id);
    if (app.kind === "finder") {
      invoke("open_finder", { path: null });
      return;
    }
    if (app.kind === "launchpad") {
      invoke("open_spotlight", { mode: "launchpad" });
      return;
    }
    if (app.kind === "settings") {
      invoke("open_settings");
      return;
    }
    const existing = running.find(
      (r) => r.exe_path.toLowerCase() === app.path.toLowerCase()
    );
    if (existing) {
      invoke("focus_window", { hwnd: existing.hwnd });
    } else {
      invoke("open_item", { path: app.path }).catch(() => {});
    }
  };

  const getScaleForEl = (el: HTMLElement | null): number => {
    if (!settings.dock_magnification || mouseX === null || !el) return 1;
    const rect = el.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const dist = Math.abs(mouseX - center);
    const radius = 115;
    if (dist > radius) return 1;
    const factor = Math.cos((dist / radius) * (Math.PI / 2));
    return 1 + 0.45 * factor * factor;
  };

  return (
    <div
      className="dock-viewport"
      onClick={() => setCtx(null)}
      onMouseMove={(e) => setMouseX(e.clientX)}
      onMouseLeave={() => {
        setMouseX(null);
        setHoveredKey(null);
      }}
    >
      <div className="dock-pill" ref={pillRef}>
        {settings.pinned_apps.map((app) => {
          const matchingRunning = running.find(
            (r) => r.exe_path.toLowerCase() === app.path.toLowerCase()
          );
          const isOpen = app.kind === "finder" || Boolean(matchingRunning);
          return (
            <DockIconItem
              key={app.id}
              itemKey={app.id}
              label={app.name}
              isOpen={isOpen}
              isMinimized={matchingRunning?.is_minimized ?? false}
              bouncing={bouncingKey === app.id}
              hovered={hoveredKey === app.id}
              getScale={getScaleForEl}
              mouseX={mouseX}
              onHover={setHoveredKey}
              onClick={() => handlePinnedClick(app)}
            >
              {app.kind === "finder" ? (
                <FinderSvg size={44} />
              ) : app.kind === "launchpad" ? (
                <LaunchpadSvg size={44} />
              ) : app.kind === "settings" ? (
                <SettingsSvg size={44} />
              ) : app.icon_base64 ? (
                <img src={app.icon_base64} alt={app.name} draggable={false} />
              ) : (
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "linear-gradient(135deg,#5e5ce6,#0a84ff)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    color: "#fff",
                  }}
                >
                  {app.name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </DockIconItem>
          );
        })}

        {unpinnedRunning.length > 0 && <div className="dock-divider" />}

        {unpinnedRunning.map((win) => {
          const key = `win-${win.hwnd}`;
          return (
            <DockIconItem
              key={key}
              itemKey={key}
              label={`${win.process_name} — ${win.title}`}
              isOpen={true}
              isMinimized={win.is_minimized}
              bouncing={bouncingKey === key}
              hovered={hoveredKey === key}
              getScale={getScaleForEl}
              mouseX={mouseX}
              onHover={setHoveredKey}
              onClick={() => {
                triggerBounce(key);
                invoke("focus_window", { hwnd: win.hwnd });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setCtx({ x: e.clientX, y: e.clientY, running: win });
              }}
            >
              {win.icon_base64 ? (
                <img src={win.icon_base64} alt={win.process_name} draggable={false} />
              ) : (
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: "linear-gradient(135deg,#30d158,#0a84ff)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    color: "#fff",
                  }}
                >
                  {win.process_name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </DockIconItem>
          );
        })}

        <div className="dock-divider" />

        <DockIconItem
          itemKey="trash"
          label={`Корзина${status && status.trash_items > 0 ? ` (${status.trash_items})` : ""}`}
          isOpen={false}
          isMinimized={false}
          bouncing={bouncingKey === "trash"}
          hovered={hoveredKey === "trash"}
          getScale={getScaleForEl}
          mouseX={mouseX}
          onHover={setHoveredKey}
          onClick={() => {
            triggerBounce("trash");
            invoke("open_recycle_bin").catch(() => {});
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setCtx({ x: e.clientX, y: e.clientY, isTrash: true });
          }}
        >
          <TrashSvg size={44} full={(status?.trash_items ?? 0) > 0} />
        </DockIconItem>
      </div>

      {ctx && (
        <div
          className="context-menu"
          style={{
            left: Math.min(ctx.x, window.innerWidth - 200),
            bottom: 84,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {ctx.running && (
            <>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  invoke("focus_window", { hwnd: ctx.running!.hwnd });
                  setCtx(null);
                }}
              >
                <span>Показать / Свернуть</span>
              </button>
              <button
                className="mac-menu-btn danger"
                onClick={() => {
                  invoke("close_external_window", { hwnd: ctx.running!.hwnd });
                  setCtx(null);
                }}
              >
                <span>Закрыть окно</span>
              </button>
            </>
          )}
          {ctx.isTrash && (
            <>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  invoke("open_recycle_bin");
                  setCtx(null);
                }}
              >
                <span>Открыть Корзину</span>
              </button>
              <button
                className="mac-menu-btn danger"
                onClick={() => {
                  invoke("empty_recycle_bin");
                  setCtx(null);
                }}
              >
                <span>Очистить Корзину</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function DockIconItem({
  itemKey,
  label,
  isOpen,
  isMinimized,
  bouncing,
  hovered,
  getScale,
  mouseX,
  onHover,
  onClick,
  onContextMenu,
  children,
}: {
  itemKey: string;
  label: string;
  isOpen: boolean;
  isMinimized: boolean;
  bouncing: boolean;
  hovered: boolean;
  getScale: (el: HTMLElement | null) => number;
  mouseX: number | null;
  onHover: (key: string | null) => void;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scale = useMemo(() => getScale(ref.current), [mouseX, ref.current]);
  const baseSize = 46;
  const size = Math.round(baseSize * scale);

  return (
    <div
      ref={ref}
      className={`dock-item-wrap ${bouncing ? "bouncing" : ""}`}
      style={{
        width: size,
        height: size + 7,
      }}
      onMouseEnter={() => onHover(itemKey)}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      {hovered && <div className="dock-tooltip">{label}</div>}
      <div className="dock-icon-box" style={{ width: size, height: size }}>
        {children}
      </div>
      {isOpen && <div className={`dock-dot ${isMinimized ? "minimized" : ""}`} />}
    </div>
  );
}
