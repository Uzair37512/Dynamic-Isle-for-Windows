# Dynamic Isle for Windows

A lightweight Dynamic Island-inspired desktop overlay for Windows 11 built with Electron, Win32/WinRT media, notification, and audio telemetry, and customizable themes.

## Features

- **Media & Music**: Live Windows SMTC integration (Spotify, YouTube, browser audio, and local files) with horizontal drag-to-switch between recent audio sessions, playback controls, and realtime timeline scrub.
- **Quick Sites & Web Search**: Built-in Google/URL search bar and user-added Quick Sites that open in your chosen browser (Brave, Chrome, Edge, Firefox, Opera, or System Default).
- **Notifications & Main-Bar Popup**: Real-time Windows app notifications plus a compact popup directly inside the main bar; clicking opens the Notifications tab showing each app and its message.
- **File Stash & Clipboard History**: Temporary drag-and-drop / drag-out file shelf and clipboard history.
- **Widgets**: Calendar with expandable full-month view, Pomodoro focus timer, weather widget, and live CPU / GPU / RAM / network monitors.
- **Quick Controls & Audio Devices**: Volume and brightness sliders, Wi-Fi / Bluetooth / Night Light toggles, power mode controls, and quick output device switching.
- **App Launcher & Quick Notes**: Installed app launcher and persistent scratchpad.
- **Themes, Glow & Settings**: Multiple glass, acrylic, dark, and light themes, custom accent and ambient glow colours, hover-to-switch tabs, pin toggle, and numerical collapse delay (`1–5000 ms`). User settings are stored locally per user in `%APPDATA%\dynamic-island-windows\island-config.json`.

## Prerequisites (Windows 11)

- [Node.js](https://nodejs.org/) (v18 or newer)
- [Python 3](https://www.python.org/) (on `PATH`)
- Optional: NVIDIA drivers (`nvidia-smi`) for GPU metrics

## Setup & Installation

1. Clone this repository:
   ```powershell
   git clone <your-repo-url>
   cd dynamic-island
   ```
2. Double-click **`Setup Dynamic Isle.bat`** (or run it from terminal).
   - It automatically checks/installs `npm` packages and Python requirements (`native/requirements.txt`).
   - It opens the interactive **Dynamic Isle Setup Wizard** where you choose your web browser, auto-collapse delay (ms), surface theme, glow colour, weather city, startup option, and creates icon-tagged shortcuts (`Dynamic Isle for Windows.lnk` and `Setup Dynamic Isle.lnk`).

*(Manual alternative: `npm install`, `pip install -r native/requirements.txt`, then `npm start` or `Start Dynamic Isle for Windows.bat`.)*

## Controls

- Hover or click the top pill (or press **`Alt+I`**) to expand Dynamic Isle.
- Right-click the system tray icon to pin open, adjust **Appearance & Settings**, or quit.
