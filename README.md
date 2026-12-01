# MacWin Shell

macOS-style Desktop Shell, Dock, Menu Bar, Spotlight, Launchpad, and Finder for Windows 11 built with **Rust**, **Tauri v2**, **React**, and **TypeScript**.

## Features

- **Menu Bar**: System menu (settings, Launchpad, Taskbar toggle, lock/sleep/restart/shutdown, safe exit), active Windows app name, Finder menus, live battery/network/volume indicators, Control Center, and clock.
- **Dock**: Magnification hover effect, pinned apps, live running Windows apps with `.exe` icon extraction, and Recycle Bin status.
- **Finder**: Tabs, Grid / List / Miller Columns views, Windows drives & favorites sidebar, color tags, file operations (copy, cut, paste, rename, delete to Recycle Bin, terminal, native properties), and **Quick Look** (`Space`).
- **Spotlight & Launchpad** (`Alt + Space`): Installed Start Menu apps search, file search, calculator, and Launchpad grid.
- **Windows Integration**:
  - Low-level keyboard hook (`WH_KEYBOARD_LL`) intercepting `Win + E` (opens Finder) and `Alt + Space` (opens Spotlight).
  - Auto-hides the Windows Taskbar with automatic restoration on exit.
  - Windows 11 Acrylic / Mica window vibrancy.

## Development & Build

### Prerequisites
- [Node.js (LTS)](https://nodejs.org/)
- [Rust](https://rustup.rs/)
- Visual Studio 2022 C++ Build Tools (Desktop development with C++)
- WebView2 Runtime (pre-installed on Windows 11)

### Run in dev mode
```powershell
npm install
npm run tauri dev
```

### Build release executable
```powershell
npm run tauri build
```
