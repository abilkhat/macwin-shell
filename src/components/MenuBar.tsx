import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  Battery,
  BatteryCharging,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { AppSettings, SystemStatus } from "../types";

type ActiveMenu = null | "apple" | "file" | "edit" | "view" | "go" | "control";

export function MenuBar({
  settings,
  onToggleTheme,
}: {
  settings: AppSettings;
  onToggleTheme: () => void;
}) {
  const [status, setStatus] = useState<SystemStatus>({
    battery_percent: 100,
    is_charging: true,
    has_battery: false,
    wifi_connected: true,
    volume_percent: 60,
    is_muted: false,
    trash_items: 0,
    trash_bytes: 0,
    active_app: "Finder",
  });
  const [activeMenu, setActiveMenu] = useState<ActiveMenu>(null);
  const [clock, setClock] = useState("");

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const str = now.toLocaleString("ru-RU", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
      setClock(str.replace(",", ""));
    };
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const poll = () => {
      invoke<SystemStatus>("get_system_status")
        .then(setStatus)
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 1400);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    invoke("set_menubar_height", { height: activeMenu ? 440 : 32 }).catch(() => {});
  }, [activeMenu]);

  useEffect(() => {
    const unlisten = listen("shell://settings-changed", () => {
      invoke<SystemStatus>("get_system_status").then(setStatus).catch(() => {});
    });
    return () => {
      unlisten.then((u) => u());
    };
  }, []);

  const openMenu = (m: ActiveMenu) => {
    setActiveMenu((prev) => (prev === m ? null : m));
  };

  const triggerFinder = (action: string) => {
    setActiveMenu(null);
    invoke("finder_menu_action", { action }).catch(() => {});
  };

  const handleVolumeChange = (val: number) => {
    setStatus((prev) => ({ ...prev, volume_percent: val, is_muted: val === 0 }));
    invoke("set_system_volume", { percent: val }).catch(() => {});
  };

  const handleMuteToggle = () => {
    const next = !status.is_muted;
    setStatus((prev) => ({ ...prev, is_muted: next }));
    invoke("set_system_mute", { muted: next }).catch(() => {});
  };

  return (
    <div className="menubar-root">
      <div className="menubar-strip">
        <div className="menubar-left">
          <button
            className={`menubar-item ${activeMenu === "apple" ? "active" : ""}`}
            onClick={() => openMenu("apple")}
            title="Системное меню"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.78-.96 2.84 1.04.08 2.08-.52 2.72-1.3z" />
            </svg>
          </button>

          <button
            className="menubar-item menubar-app-name"
            onClick={() => invoke("open_finder", { path: null })}
          >
            {status.active_app || "Finder"}
          </button>

          <button
            className={`menubar-item ${activeMenu === "file" ? "active" : ""}`}
            onClick={() => openMenu("file")}
          >
            Файл
          </button>
          <button
            className={`menubar-item ${activeMenu === "edit" ? "active" : ""}`}
            onClick={() => openMenu("edit")}
          >
            Правка
          </button>
          <button
            className={`menubar-item ${activeMenu === "view" ? "active" : ""}`}
            onClick={() => openMenu("view")}
          >
            Вид
          </button>
          <button
            className={`menubar-item ${activeMenu === "go" ? "active" : ""}`}
            onClick={() => openMenu("go")}
          >
            Переход
          </button>
        </div>

        <div className="menubar-right">
          {status.has_battery && (
            <button
              className="menubar-item"
              onClick={() => openMenu("control")}
              title={`Батарея: ${status.battery_percent}%`}
            >
              {status.is_charging ? <BatteryCharging size={14} /> : <Battery size={14} />}
              <span style={{ fontSize: 12 }}>{status.battery_percent}%</span>
            </button>
          )}

          <button
            className="menubar-item"
            onClick={() => openMenu("control")}
            title={status.wifi_connected ? "Сеть подключена" : "Нет подключения"}
          >
            {status.wifi_connected ? <Wifi size={14} /> : <WifiOff size={14} />}
          </button>

          <button
            className="menubar-item"
            onClick={() => openMenu("control")}
            title={`Громкость: ${status.volume_percent}%`}
          >
            {status.is_muted || status.volume_percent === 0 ? (
              <VolumeX size={14} />
            ) : (
              <Volume2 size={14} />
            )}
          </button>

          <button
            className="menubar-item"
            onClick={() => {
              setActiveMenu(null);
              invoke("open_spotlight", { mode: "spotlight" });
            }}
            title="Spotlight (Alt+Space)"
          >
            <Search size={13} />
          </button>

          <button
            className={`menubar-item ${activeMenu === "control" ? "active" : ""}`}
            onClick={() => openMenu("control")}
            title="Пункт управления"
          >
            <SlidersHorizontal size={13} />
          </button>

          <button className="menubar-item" onClick={() => setActiveMenu(null)}>
            <span style={{ fontSize: 12.5, fontWeight: 500 }}>{clock}</span>
          </button>
        </div>
      </div>

      {activeMenu && (
        <div
          className="menubar-dropdown-backdrop"
          onClick={() => setActiveMenu(null)}
        >
          {activeMenu === "apple" && (
            <div
              className="mac-popover"
              style={{ left: 10 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("open_settings");
                }}
              >
                <span>Системные настройки...</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("open_spotlight", { mode: "launchpad" });
                }}
              >
                <span>Launchpad (Программы)</span>
              </button>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("toggle_taskbar");
                }}
              >
                <span>
                  {settings.hide_taskbar
                    ? "Показать панель задач Windows"
                    : "Скрыть панель задач Windows"}
                </span>
              </button>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("system_power_action", { action: "lock" });
                }}
              >
                <span>Блокировка экрана</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("system_power_action", { action: "sleep" });
                }}
              >
                <span>Режим сна</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("system_power_action", { action: "restart" });
                }}
              >
                <span>Перезагрузить...</span>
              </button>
              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("system_power_action", { action: "shutdown" });
                }}
              >
                <span>Выключить...</span>
              </button>
              <div className="mac-menu-sep" />
              <button
                className="mac-menu-btn danger"
                onClick={() => invoke("quit_shell")}
              >
                <span>Выйти и вернуть панель Windows</span>
              </button>
            </div>
          )}

          {activeMenu === "file" && (
            <div
              className="mac-popover"
              style={{ left: 100 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button className="mac-menu-btn" onClick={() => triggerFinder("new-tab")}>
                <span>Новая вкладка Finder</span>
                <span className="mac-kbd">Ctrl+T</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("new-folder")}>
                <span>Новая папка</span>
                <span className="mac-kbd">Ctrl+Shift+N</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("quick-look")}>
                <span>Быстрый просмотр</span>
                <span className="mac-kbd">Space</span>
              </button>
              <div className="mac-menu-sep" />
              <button className="mac-menu-btn" onClick={() => triggerFinder("trash")}>
                <span>Переместить в Корзину</span>
                <span className="mac-kbd">Del</span>
              </button>
            </div>
          )}

          {activeMenu === "edit" && (
            <div
              className="mac-popover"
              style={{ left: 150 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button className="mac-menu-btn" onClick={() => triggerFinder("copy")}>
                <span>Копировать</span>
                <span className="mac-kbd">Ctrl+C</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("cut")}>
                <span>Вырезать</span>
                <span className="mac-kbd">Ctrl+X</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("paste")}>
                <span>Вставить</span>
                <span className="mac-kbd">Ctrl+V</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("select-all")}>
                <span>Выделить всё</span>
                <span className="mac-kbd">Ctrl+A</span>
              </button>
            </div>
          )}

          {activeMenu === "view" && (
            <div
              className="mac-popover"
              style={{ left: 205 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button className="mac-menu-btn" onClick={() => triggerFinder("view-grid")}>
                <span>Значки (Сетка)</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("view-list")}>
                <span>Список</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("view-columns")}>
                <span>Колонки (Miller)</span>
              </button>
              <div className="mac-menu-sep" />
              <button className="mac-menu-btn" onClick={() => triggerFinder("toggle-hidden")}>
                <span>Показать/скрыть скрытые файлы</span>
              </button>
            </div>
          )}

          {activeMenu === "go" && (
            <div
              className="mac-popover"
              style={{ left: 250 }}
              onClick={(e) => e.stopPropagation()}
            >
              <button className="mac-menu-btn" onClick={() => triggerFinder("go-desktop")}>
                <span>Рабочий стол</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("go-downloads")}>
                <span>Загрузки</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("go-documents")}>
                <span>Документы</span>
              </button>
              <button className="mac-menu-btn" onClick={() => triggerFinder("go-home")}>
                <span>Домашняя папка</span>
              </button>
            </div>
          )}

          {activeMenu === "control" && (
            <div
              className="mac-popover control-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="cc-card">
                <div className="cc-row">
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>Звук</span>
                  <button
                    className="tb-btn"
                    onClick={handleMuteToggle}
                    title={status.is_muted ? "Включить звук" : "Выключить звук"}
                  >
                    {status.is_muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    <span>{status.is_muted ? "Выкл" : `${status.volume_percent}%`}</span>
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={status.is_muted ? 0 : status.volume_percent}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="cc-slider"
                />
              </div>

              <div className="cc-card">
                <div className="cc-row">
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>Тема оформления</span>
                  <button className="tb-btn" onClick={onToggleTheme}>
                    {settings.theme === "dark" ? <Moon size={14} /> : <Sun size={14} />}
                    <span>{settings.theme === "dark" ? "Тёмная" : "Светлая"}</span>
                  </button>
                </div>
              </div>

              <div className="cc-card">
                <div className="cc-row">
                  <span style={{ fontSize: 12.5 }}>Скрывать панель Windows</span>
                  <button
                    className={`mac-switch ${settings.hide_taskbar ? "on" : ""}`}
                    onClick={() => invoke("toggle_taskbar")}
                  />
                </div>
              </div>

              <button
                className="mac-menu-btn"
                onClick={() => {
                  setActiveMenu(null);
                  invoke("open_settings");
                }}
              >
                <span>Все системные настройки...</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
