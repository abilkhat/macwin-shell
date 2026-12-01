import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Dock } from "./components/Dock";
import { Finder } from "./components/Finder";
import { MenuBar } from "./components/MenuBar";
import { Settings } from "./components/Settings";
import { Spotlight } from "./components/Spotlight";
import { AppSettings } from "./types";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  vibrancy: "acrylic",
  hide_taskbar: true,
  intercept_win_e: true,
  intercept_spotlight: true,
  show_hidden_files: false,
  dock_magnification: true,
  pinned_apps: [],
  file_tags: {},
};

export function App() {
  const view = new URLSearchParams(window.location.search).get("view") || "finder";
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    invoke<AppSettings>("get_settings")
      .then(setSettings)
      .catch(() => {});

    const unlisten = listen<AppSettings>("shell://settings-changed", (ev) => {
      setSettings(ev.payload);
    });
    return () => {
      unlisten.then((u) => u());
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.theme);
  }, [settings.theme]);

  const updateSettings = (next: AppSettings) => {
    setSettings(next);
    invoke<AppSettings>("update_settings", { newSettings: next }).catch(() => {});
  };

  if (view === "menubar") {
    return (
      <MenuBar
        settings={settings}
        onToggleTheme={() =>
          updateSettings({
            ...settings,
            theme: settings.theme === "dark" ? "light" : "dark",
          })
        }
      />
    );
  }

  if (view === "dock") {
    return <Dock settings={settings} />;
  }

  if (view === "spotlight") {
    return <Spotlight />;
  }

  if (view === "settings") {
    return <Settings settings={settings} onUpdate={updateSettings} />;
  }

  return <Finder settings={settings} onUpdateSettings={updateSettings} />;
}
