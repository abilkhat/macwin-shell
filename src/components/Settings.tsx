import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Keyboard, Monitor, Palette, Power, Shield } from "lucide-react";
import { AppSettings } from "../types";
import { TrafficLights } from "./TrafficLights";

export function Settings({
  settings,
  onUpdate,
}: {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
}) {
  const win = getCurrentWindow();

  const toggle = (key: keyof AppSettings) => {
    onUpdate({ ...settings, [key]: !settings[key] });
  };

  return (
    <div className="finder-shell">
      <div
        className="finder-titlebar"
        data-tauri-drag-region
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <TrafficLights
            onClose={() => win.hide()}
            hideMinimize
            hideMaximize
          />
          <span style={{ fontSize: 13.5, fontWeight: 600 }} data-tauri-drag-region>
            Системные настройки MacWin Shell
          </span>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
        <section className="cc-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Palette size={16} color="var(--accent)" />
            <span>Внешний вид и размытие Windows 11</span>
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Тема оформления</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Переключение светлой и тёмной палитры macOS
              </div>
            </div>
            <div className="segmented">
              <button
                className={`seg-btn ${settings.theme === "dark" ? "active" : ""}`}
                onClick={() => onUpdate({ ...settings, theme: "dark" })}
              >
                Тёмная
              </button>
              <button
                className={`seg-btn ${settings.theme === "light" ? "active" : ""}`}
                onClick={() => onUpdate({ ...settings, theme: "light" })}
              >
                Светлая
              </button>
            </div>
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Эффект прозрачности окна</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Нативное аппаратное размытие DWM Windows 11
              </div>
            </div>
            <div className="segmented">
              <button
                className={`seg-btn ${settings.vibrancy === "acrylic" ? "active" : ""}`}
                onClick={() => onUpdate({ ...settings, vibrancy: "acrylic" })}
              >
                Acrylic
              </button>
              <button
                className={`seg-btn ${settings.vibrancy === "mica" ? "active" : ""}`}
                onClick={() => onUpdate({ ...settings, vibrancy: "mica" })}
              >
                Mica
              </button>
            </div>
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Увеличение иконок в Dock (Magnification)</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Плавное масштабирование значков при наведении курсора
              </div>
            </div>
            <button
              className={`mac-switch ${settings.dock_magnification ? "on" : ""}`}
              onClick={() => toggle("dock_magnification")}
            />
          </div>
        </section>

        <section className="cc-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Monitor size={16} color="var(--success)" />
            <span>Интеграция с Windows</span>
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Автоматически скрывать панель задач Windows</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                При выходе панель задач автоматически возвращается
              </div>
            </div>
            <button
              className={`mac-switch ${settings.hide_taskbar ? "on" : ""}`}
              onClick={() => toggle("hide_taskbar")}
            />
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Показывать скрытые файлы в Finder</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Файлы с атрибутом Hidden / точкой в начале
              </div>
            </div>
            <button
              className={`mac-switch ${settings.show_hidden_files ? "on" : ""}`}
              onClick={() => toggle("show_hidden_files")}
            />
          </div>
        </section>

        <section className="cc-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, fontSize: 13.5 }}>
            <Keyboard size={16} color="var(--warning)" />
            <span>Горячие клавиши (WH_KEYBOARD_LL)</span>
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Перехватывать Win + E вместо Проводника</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Открывает Finder вместо стандартного explorer.exe
              </div>
            </div>
            <button
              className={`mac-switch ${settings.intercept_win_e ? "on" : ""}`}
              onClick={() => toggle("intercept_win_e")}
            />
          </div>

          <div className="cc-row">
            <div>
              <div style={{ fontSize: 13 }}>Перехватывать Alt + Space для Spotlight</div>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Быстрый запуск поиска и калькулятора поверх всех окон
              </div>
            </div>
            <button
              className={`mac-switch ${settings.intercept_spotlight ? "on" : ""}`}
              onClick={() => toggle("intercept_spotlight")}
            />
          </div>
        </section>

        <section className="cc-card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Shield size={16} color="var(--danger)" />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Безопасный выход из оболочки</div>
                <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                  Закроет Dock, Menu Bar и гарантированно восстановит панель задач Windows
                </div>
              </div>
            </div>
            <button
              className="tb-btn"
              style={{ background: "var(--danger)", color: "#fff", padding: "6px 12px", height: 32 }}
              onClick={() => invoke("quit_shell")}
            >
              <Power size={14} />
              <span>Выйти</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
