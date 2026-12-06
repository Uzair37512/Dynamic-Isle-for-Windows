<p align="center">
  <img src="assets/icon.png" width="96" alt="Dynamic Isle for Windows" />
</p>

<h1 align="center">Dynamic Isle for Windows</h1>

<p align="center">
  A lightweight Dynamic Island-inspired desktop overlay for Windows 11 built with Electron, Win32/WinRT media, notification, and audio telemetry, plus customizable themes and glow.
</p>

---

## Features

- **Media & Music**: Live Windows SMTC integration (Spotify, YouTube, browser audio, and local files) with horizontal drag-to-switch between recent audio sessions, playback controls, and realtime timeline scrub.
- **Quick Sites & Web Search**: Built-in Google/URL search bar and user-added Quick Sites (starts clean so you add your own) that open in your chosen browser (Brave, Chrome, Edge, Firefox, Opera, or System Default).
- **Notifications & Main-Bar Popup**: Real-time Windows app notifications with a compact popup directly in the main bar; clicking or hovering expands the **Notifications** tab showing each app and its message.
- **File Stash & Clipboard History**: Drag-and-drop / drag-out temporary file shelf and clipboard history.
- **Widgets**: Calendar with expandable full-month view (`Week` toggle), Pomodoro focus timer, weather widget, and live CPU / GPU / RAM / network monitors.
- **Quick Controls & Audio Devices**: Volume and brightness sliders, Wi-Fi / Bluetooth / Night Light toggles, power mode switcher, and audio output device list.
- **App Launcher & Quick Notes**: Searchable Windows app launcher and persistent scratchpad.
- **Themes, Custom Glow & Clean Desktop Presence**: Glass, acrylic, OLED dark, light, and pastel themes; custom accent & ambient glow colour picker (disabled by default); hover-to-switch tabs; numerical auto-collapse delay (`1–5000 ms`); hidden from the taskbar and corner tray by default while remaining visible in Task Manager. Per-user settings are saved locally in `%APPDATA%\dynamic-island-windows\island-config.json`.

## Prerequisites (Windows 11)

- [Node.js](https://nodejs.org/) (v18 or newer)
- [Python 3](https://www.python.org/) (on `PATH`)
- Optional: NVIDIA drivers (`nvidia-smi`) for GPU metrics

## Setup & Installation

1. Clone this repository:
   ```powershell
   git clone https://github.com/Uzair37512/Dynamic-Isle-for-Windows.git
   cd Dynamic-Isle-for-Windows
   ```
2. Double-click **`Setup Dynamic Isle.bat`** (or run it from terminal).
   - Automatically checks/installs `npm` dependencies and Python requirements (`native/requirements.txt`).
   - Opens the interactive **Setup Wizard** where you choose your web browser, auto-collapse delay (`ms`), surface theme, glow colour, weather city, startup preference, and creates icon-tagged shortcuts (`Dynamic Isle for Windows.lnk` and `Setup Dynamic Isle.lnk`).

*(Manual alternative: `npm install`, `pip install -r native/requirements.txt`, then `npm start` or `Start Dynamic Isle for Windows.bat`.)*

## Controls

- **Expand / Collapse**: Hover or click the top pill, or press **`Alt+I`**.
- **Switch Tabs**: Hover or click any tab icon along the top bar.
- **Settings, Themes & Quit**: Click the **Gear** (Settings) or **Palette** (Themes) button in the top bar; use **Quit Dynamic Isle** at the bottom of Settings (or enable the optional system tray icon in Settings).
