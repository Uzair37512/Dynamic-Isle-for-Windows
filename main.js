const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  shell,
  dialog,
  globalShortcut,
  powerMonitor,
  session,
  clipboard,
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const zlib = require('zlib');

// Preserve existing userData folder regardless of productName
app.setPath('userData', path.join(app.getPath('appData'), 'dynamic-island-windows'));

// Single instance lock
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// Low-RAM Chromium flags (stable GPU process; avoid tiny V8 heap cap that can crash renderer)
app.commandLine.appendSwitch('js-flags', '--optimize-for-size');
app.commandLine.appendSwitch('disable-features', 'SpellCheck,AutofillServerCommunication,CalculateNativeWinOcclusion,MediaRouter,OptimizationHints,Translate,BackForwardCache');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disk-cache-size', '1048576');
app.commandLine.appendSwitch('media-cache-size', '1048576');

const DEFAULT_CONFIG = {
  theme: 'acrylic',
  accent: '#b565a7',
  position: 'center',
  pinned: false,
  collapseDelay: 350,
  showAlbumGlow: true,
  glowColor: 'none',
  showVisualizer: true,
  mediaSource: 'auto',
  browser: 'default',
  openSitesInApp: true,
  focusMinutes: 25,
  breakMinutes: 5,
  weatherCity: '',
  tempUnit: 'C',
  launchOnStartup: true,
  showTrayIcon: false,
  startupInitialized: false,
  sites: [],
  notes: '',
  files: [],
  clipboard: [],
  notifications: [],
  dismissedNotifIds: [],
  customTracks: [],
};

const bootLogPath = path.join(app.getPath('userData'), 'boot.log');
function bootLog(msg) {
  try {
    fs.appendFileSync(bootLogPath, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
}
process.on('uncaughtException', (err) => bootLog('UNCAUGHT: ' + (err?.stack || err)));
const configPath = path.join(app.getPath('userData'), 'island-config.json');
let config = { ...DEFAULT_CONFIG };
let islandWindow = null;
let settingsWindow = null;
let warmthWindow = null;
let siteWindows = new Map();
let tray = null;
let pyBridge = null;
let cachedApps = [];
let lastMusicState = null;
const clipFileWaiters = new Map();
const fileIconCache = new Map();
let dragFallbackIcon = null;
let islandExpandedState = false;
let mouseIgnoredState = true;

function loadConfig() {
  try {
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      config = { ...DEFAULT_CONFIG, ...parsed };
      if (!Array.isArray(config.sites)) {
        config.sites = [];
      }
      if (!parsed.startupInitialized) {
        config.launchOnStartup = true;
        config.startupInitialized = true;
        saveConfig();
      }
    } else {
      config.startupInitialized = true;
      saveConfig();
    }
  } catch {
    config = { ...DEFAULT_CONFIG };
  }
}

function applyStartupSetting(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
      args: [app.getAppPath()],
    });
  } catch {}
}

function reassertIsland() {
  setTimeout(() => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.setBounds(getIslandPositionBounds());
      islandWindow.setSkipTaskbar(true);
      islandWindow.setAlwaysOnTop(true, 'screen-saver');
      islandWindow.showInactive();
    } else {
      createIslandWindow();
    }
  }, 600);
}

function saveConfig() {
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
  } catch {}
}

function broadcastConfig() {
  if (islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.webContents.send('config:changed', config);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('config:changed', config);
  }
}

// Load bundled PNG icon with crisp procedural fallback
function createTrayIcon() {
  const iconFile = path.join(__dirname, 'assets', 'icon.png');
  if (fs.existsSync(iconFile)) {
    try {
      const img = nativeImage.createFromPath(iconFile);
      if (img && !img.isEmpty()) return img;
    } catch {}
  }
  const size = 32;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Dark pill with vibrant ring
      if (dist <= 14 && dist >= 10) {
        raw[idx] = 199;     // R
        raw[idx + 1] = 125; // G
        raw[idx + 2] = 255; // B
        raw[idx + 3] = 255;
      } else if (dist < 10) {
        raw[idx] = 14;
        raw[idx + 1] = 15;
        raw[idx + 2] = 20;
        raw[idx + 3] = 255;
      } else {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      }
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const compressed = zlib.deflateSync(raw);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

function getIslandPositionBounds() {
  const display = screen.getPrimaryDisplay();
  const { x, y, width } = display.bounds;
  const winW = 680;
  const winH = 360;
  let winX = Math.round(x + (width - winW) / 2);
  if (config.position === 'left') winX = x + 24;
  else if (config.position === 'right') winX = x + width - winW - 24;
  return { x: winX, y, width: winW, height: winH };
}

function createIslandWindow() {
  const bounds = getIslandPositionBounds();
  bootLog('createIslandWindow bounds=' + JSON.stringify(bounds));
  islandWindow = new BrowserWindow({
    ...bounds,
    title: 'Dynamic Isle for Windows',
    icon: createTrayIcon(),
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  islandWindow.setSkipTaskbar(true);
  islandWindow.setAlwaysOnTop(true, 'screen-saver');
  islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mouseIgnoredState = true;
  islandWindow.setIgnoreMouseEvents(true, { forward: true });
  islandWindow.loadFile(path.join(__dirname, 'renderer', 'island.html'));

  // Poll cursor globally at low frequency so OLE file drags from Explorer work even when collapsed pill is click-through
  const dragHoverTimer = setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed() || islandExpandedState) return;
    try {
      const pt = screen.getCursorScreenPoint();
      const b = islandWindow.getBounds();
      const pillW = 360;
      const pillLeft = b.x + Math.round((b.width - pillW) / 2);
      const pillRight = pillLeft + pillW;
      const inPill = pt.x >= pillLeft && pt.x <= pillRight && pt.y >= b.y && pt.y <= b.y + 52;
      if (inPill && mouseIgnoredState) {
        mouseIgnoredState = false;
        islandWindow.setIgnoreMouseEvents(false);
      } else if (!inPill && !mouseIgnoredState) {
        mouseIgnoredState = true;
        islandWindow.setIgnoreMouseEvents(true, { forward: true });
      }
    } catch {}
  }, 75);

  islandWindow.webContents.on('console-message', (ev) => {
    if (ev.level >= 2) bootLog('ISLAND_CONSOLE: ' + ev.message);
  });
  islandWindow.webContents.on('did-fail-load', (_, code, desc) => {
    bootLog(`FAIL_LOAD: ${code} ${desc}`);
  });
  islandWindow.webContents.on('render-process-gone', (_, details) => {
    bootLog('RENDER_GONE: ' + JSON.stringify(details));
  });
  islandWindow.on('hide', () => bootLog('ISLAND_HIDE'));
  islandWindow.on('close', () => bootLog('ISLAND_CLOSE'));
  islandWindow.webContents.on('did-finish-load', () => {
    bootLog('did-finish-load visible=' + islandWindow.isVisible() + ' bounds=' + JSON.stringify(islandWindow.getBounds()));
    islandWindow.setSkipTaskbar(true);
    islandWindow.show();
    islandWindow.setAlwaysOnTop(true, 'screen-saver');
    islandWindow.moveTop();
    setTimeout(() => {
      if (islandWindow && !islandWindow.isDestroyed()) {
        islandWindow.webContents.send('island:expand-req', 'music');
      }
    }, 350);
  });

  islandWindow.on('closed', () => {
    clearInterval(dragHoverTimer);
    bootLog('ISLAND_CLOSED');
    islandWindow = null;
  });
}

function createSettingsWindow(initialTab = 'appearance') {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    if (initialTab) settingsWindow.webContents.send('settings:tab', initialTab);
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 780,
    height: 700,
    minWidth: 660,
    minHeight: 560,
    title: 'Dynamic Isle for Windows — Settings',
    frame: false,
    skipTaskbar: true,
    backgroundColor: '#090a0f',
    show: false,
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  settingsWindow.loadFile(path.join(__dirname, 'renderer', 'settings.html'), {
    query: { tab: initialTab || 'appearance' },
  });

  settingsWindow.once('ready-to-show', () => {
    settingsWindow.setSkipTaskbar(true);
    settingsWindow.show();
    if (lastMusicState) {
      settingsWindow.webContents.send('music:state', lastMusicState);
    }
  });

  settingsWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) openInSelectedBrowser(url);
    return { action: 'deny' };
  });
  settingsWindow.webContents.on('will-navigate', (e, url) => {
    if (/^https?:\/\//i.test(url)) {
      e.preventDefault();
      openInSelectedBrowser(url);
    }
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function findBrowserExe(choice) {
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const la = process.env.LOCALAPPDATA || '';
  const map = {
    brave: [
      path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(pf86, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
      path.join(la, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
    ],
    chrome: [
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(la, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ],
    edge: [
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ],
    firefox: [
      path.join(pf, 'Mozilla Firefox', 'firefox.exe'),
      path.join(pf86, 'Mozilla Firefox', 'firefox.exe'),
    ],
    opera: [
      path.join(la, 'Programs', 'Opera', 'opera.exe'),
      path.join(la, 'Programs', 'Opera GX', 'opera.exe'),
      path.join(pf, 'Opera', 'opera.exe'),
    ],
  };
  const candidates = map[choice] || [];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function openInSelectedBrowser(targetUrl) {
  const choice = String(config.browser || 'default').toLowerCase();
  if (choice !== 'default') {
    const exePath = findBrowserExe(choice);
    if (exePath) {
      try {
        const args =
          choice === 'firefox'
            ? ['-new-tab', targetUrl]
            : choice === 'opera'
              ? [targetUrl]
              : ['--new-tab', '--start-maximized', targetUrl];
        const child = spawn(exePath, args, {
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        const procName = choice === 'edge' ? 'msedge' : choice;
        setTimeout(() => sendBridgeCommand('maximize_browser', procName), 260);
        setTimeout(() => sendBridgeCommand('maximize_browser', procName), 700);
        return;
      } catch {}
    }
  }
  shell.openExternal(targetUrl);
}

function openQuickSite(site) {
  if (!site || !site.url) return;
  let targetUrl = site.url.trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = 'https://' + targetUrl;
  }
  openInSelectedBrowser(targetUrl);
}

function setWarmthOverlay(enabled) {
  if (!enabled) {
    if (warmthWindow && !warmthWindow.isDestroyed()) {
      warmthWindow.close();
      warmthWindow = null;
    }
    return;
  }
  if (warmthWindow && !warmthWindow.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  warmthWindow = new BrowserWindow({
    ...display.bounds,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    resizable: false,
    webPreferences: { contextIsolation: true },
  });
  warmthWindow.setAlwaysOnTop(true, 'screen-saver');
  warmthWindow.setIgnoreMouseEvents(true);
  warmthWindow.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<html><body style="margin:0;width:100vw;height:100vh;background:rgba(255,148,54,0.12);pointer-events:none;"></body></html>'
      )
  );
}

function startNativeBridge() {
  const scriptPath = path.join(__dirname, 'native', 'bridge.py');
  pyBridge = spawn('python', ['-u', scriptPath], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let buffer = '';
  pyBridge.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf-8');
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'apps') {
          cachedApps = msg.data || [];
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('native:apps', cachedApps);
          }
        } else if (msg.type === 'telemetry') {
          if (msg.data?.smtc?.title && (!lastMusicState || !lastMusicState.isPlaying)) {
            lastMusicState = {
              title: msg.data.smtc.title,
              artist: msg.data.smtc.artist || 'System Media',
              isPlaying: msg.data.smtc.status === 'Playing',
              currentTime: msg.data.smtc.pos || 0,
              duration: msg.data.smtc.end || 0,
              thumb: msg.data.smtc.thumb || '',
              kind: msg.data.smtc.kind || 'media',
            };
          }
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('native:telemetry', msg.data);
          }
        } else if (msg.type === 'clipboard') {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('native:clipboard', msg.data);
          }
        } else if (msg.type === 'notif_sync') {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('notif:sync', msg.data);
          }
        } else if (msg.type === 'notif') {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('notif:new', msg.data);
          }
        } else if (msg.type === 'clip_files') {
          const reqId = msg.data?.reqId;
          const resolver = clipFileWaiters.get(reqId);
          if (resolver) {
            clipFileWaiters.delete(reqId);
            resolver(Array.isArray(msg.data?.paths) ? msg.data.paths : []);
          }
        }
      } catch {}
    }
  });

  pyBridge.on('exit', (code, sig) => {
    bootLog(`PY_EXIT: code=${code} sig=${sig}`);
    pyBridge = null;
  });
}

function sendBridgeCommand(action, value) {
  if (pyBridge && pyBridge.stdin && !pyBridge.stdin.destroyed) {
    try {
      pyBridge.stdin.write(JSON.stringify({ action, value }) + '\n');
    } catch {}
  }
}

function setupTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Dynamic Isle for Windows');
  const buildMenu = () =>
    Menu.buildFromTemplate([
      {
        label: 'Show / Expand Dynamic Isle',
        click: () => {
          if (islandWindow && !islandWindow.isDestroyed()) {
            islandWindow.webContents.send('island:expand-req', null);
          }
        },
      },
      {
        label: config.pinned ? 'Unpin Dynamic Isle' : 'Pin Dynamic Isle Open',
        click: () => {
          config.pinned = !config.pinned;
          saveConfig();
          broadcastConfig();
          tray.setContextMenu(buildMenu());
        },
      },
      { type: 'separator' },
      {
        label: 'Appearance & Settings',
        click: () => createSettingsWindow('appearance'),
      },
      { type: 'separator' },
      {
        label: 'Quit Dynamic Isle for Windows',
        click: () => app.quit(),
      },
    ]);
  tray.setContextMenu(buildMenu());
  tray.on('click', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.webContents.send('island:expand-req', null);
    }
  });
  tray.on('double-click', () => createSettingsWindow('appearance'));
}

async function fetchWeather(city) {
  const fallback = {
    temp: 26,
    high: 26,
    low: 17,
    condition: 'Sunny',
    code: 0,
    city: city || 'Local',
  };
  try {
    let lat = null;
    let lon = null;
    let resolvedCity = city || 'Local';

    if (city && city.trim()) {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.trim())}&count=1&language=en&format=json`,
        { signal: AbortSignal.timeout(4000) }
      );
      const geo = await geoRes.json();
      if (geo && geo.results && geo.results.length > 0) {
        lat = geo.results[0].latitude;
        lon = geo.results[0].longitude;
        resolvedCity = geo.results[0].name;
      }
    }

    if (lat === null || lon === null) {
      const ipRes = await fetch('http://ip-api.com/json/?fields=city,lat,lon', {
        signal: AbortSignal.timeout(3500),
      });
      const ip = await ipRes.json();
      if (ip && typeof ip.lat === 'number' && typeof ip.lon === 'number') {
        lat = ip.lat;
        lon = ip.lon;
        resolvedCity = ip.city || resolvedCity;
      }
    }

    if (lat === null || lon === null) return fallback;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`,
      { signal: AbortSignal.timeout(4500) }
    );
    const w = await wRes.json();
    const code = w?.current?.weather_code ?? 0;
    const condMap = {
      0: 'Sunny',
      1: 'Mainly clear',
      2: 'Partly cloudy',
      3: 'Cloudy',
      45: 'Foggy',
      48: 'Rime fog',
      51: 'Drizzle',
      53: 'Drizzle',
      55: 'Heavy drizzle',
      61: 'Light rain',
      63: 'Rain',
      65: 'Heavy rain',
      71: 'Light snow',
      73: 'Snow',
      75: 'Heavy snow',
      80: 'Showers',
      95: 'Thunderstorm',
    };
    return {
      temp: Math.round(w?.current?.temperature_2m ?? 26),
      high: Math.round(w?.daily?.temperature_2m_max?.[0] ?? 26),
      low: Math.round(w?.daily?.temperature_2m_min?.[0] ?? 17),
      condition: condMap[code] || 'Clear',
      code,
      city: resolvedCity,
    };
  } catch {
    return fallback;
  }
}

const GITHUB_REPO_URL = 'https://github.com/Uzair37512/Dynamic-Isle-for-Windows';
let localAppVersion = '1.0.0';
try {
  localAppVersion = require('./package.json').version || '1.0.0';
} catch {}

function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function checkGithubUpdate() {
  const base = {
    available: false,
    currentVersion: localAppVersion,
    latestVersion: localAppVersion,
    title: 'Update coming soon',
    notes: '',
    url: GITHUB_REPO_URL,
    repoUrl: GITHUB_REPO_URL,
    checkedAt: Date.now(),
  };
  try {
    const relRes = await fetch('https://api.github.com/repos/Uzair37512/Dynamic-Isle-for-Windows/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Dynamic-Isle-for-Windows' },
      signal: AbortSignal.timeout(4500),
    });
    if (relRes.ok) {
      const rel = await relRes.json();
      const tag = String(rel.tag_name || rel.name || '').trim();
      if (tag && compareSemver(tag, localAppVersion) > 0) {
        const res = {
          ...base,
          available: true,
          latestVersion: tag.replace(/^v/i, ''),
          title: rel.name || tag,
          notes: String(rel.body || '').trim().slice(0, 180),
          url: rel.html_url || GITHUB_REPO_URL,
        };
        if (islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send('app:update-status', res);
        return res;
      }
    }
  } catch {}

  try {
    const rawRes = await fetch(
      `https://raw.githubusercontent.com/Uzair37512/Dynamic-Isle-for-Windows/main/package.json?t=${Date.now()}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (rawRes.ok) {
      const pkg = await rawRes.json();
      const remoteVer = String(pkg?.version || '').trim();
      if (remoteVer && compareSemver(remoteVer, localAppVersion) > 0) {
        const res = {
          ...base,
          available: true,
          latestVersion: remoteVer.replace(/^v/i, ''),
          title: `v${remoteVer.replace(/^v/i, '')}`,
          notes: 'A newer version is live on GitHub.',
          url: GITHUB_REPO_URL,
        };
        if (islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send('app:update-status', res);
        return res;
      }
    }
  } catch {}

  if (islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send('app:update-status', base);
  return base;
}

function syncTrayIcon() {
  if (config.showTrayIcon) {
    if (!tray) {
      try { setupTray(); } catch (e) { bootLog('tray err: ' + e); }
    }
  } else if (tray) {
    try { tray.destroy(); } catch {}
    tray = null;
  }
}

app.whenReady().then(() => {
  app.setAppUserModelId('Dynamic Isle for Windows');
  try { fs.writeFileSync(bootLogPath, ''); } catch {}
  bootLog('whenReady start');
  loadConfig();
  applyStartupSetting(config.launchOnStartup);
  createIslandWindow();
  syncTrayIcon();
  startNativeBridge();

  const trimAppMemory = () => {
    try {
      session.defaultSession.clearCache().catch(() => {});
      const pids = app.getAppMetrics().map((m) => m.pid).filter(Boolean);
      if (pids.length > 0) sendBridgeCommand('trim_pids', pids);
    } catch {}
  };
  setTimeout(trimAppMemory, 5000);
  setInterval(trimAppMemory, 90000);
  setTimeout(() => { checkGithubUpdate().catch(() => {}); }, 7000);
  setInterval(() => { checkGithubUpdate().catch(() => {}); }, 6 * 60 * 60 * 1000);

  powerMonitor.on('resume', reassertIsland);
  powerMonitor.on('unlock-screen', reassertIsland);
  screen.on('display-metrics-changed', reassertIsland);
  screen.on('display-added', reassertIsland);
  screen.on('display-removed', reassertIsland);

  globalShortcut.register('Alt+I', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.webContents.send('island:expand-req', null);
    }
  });

  // IPC handlers
  ipcMain.on('island:ignore-mouse', (_, ignore) => {
    mouseIgnoredState = Boolean(ignore);
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.setIgnoreMouseEvents(mouseIgnoredState, { forward: true });
    }
  });
  ipcMain.on('island:expanded-state', (_, isExp) => {
    islandExpandedState = Boolean(isExp);
  });

  ipcMain.on('app:open-settings', (_, tab) => createSettingsWindow(tab || 'appearance'));
  ipcMain.on('app:quit', () => app.quit());
  ipcMain.on('settings:close', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.close();
  });
  ipcMain.on('settings:minimize', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) settingsWindow.hide();
  });

  ipcMain.on('island:expand', (_, tab) => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.webContents.send('island:expand-req', tab || null);
    }
  });
  ipcMain.on('island:focus', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.focus();
    }
  });

  ipcMain.handle('config:get', () => config);
  ipcMain.handle('config:update', (_, patch) => {
    const prevPos = config.position;
    const prevStartup = config.launchOnStartup;
    const prevTray = Boolean(config.showTrayIcon);
    config = { ...config, ...patch };
    saveConfig();
    if (config.position !== prevPos && islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.setBounds(getIslandPositionBounds());
    }
    if (config.launchOnStartup !== prevStartup) {
      applyStartupSetting(config.launchOnStartup);
    }
    if (Boolean(config.showTrayIcon) !== prevTray) {
      syncTrayIcon();
    }
    broadcastConfig();
    return config;
  });

  ipcMain.handle('config:reset', () => {
    config = { ...DEFAULT_CONFIG };
    saveConfig();
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.setBounds(getIslandPositionBounds());
    }
    syncTrayIcon();
    broadcastConfig();
    return config;
  });

  ipcMain.on('native:cmd', (_, { action, value }) => sendBridgeCommand(action, value));
  ipcMain.handle('native:get-apps', () => cachedApps);
  ipcMain.on('site:open', (_, site) => openQuickSite(site));
  ipcMain.on('site:search-brave', (_, rawQuery) => {
    const q = String(rawQuery || '').trim();
    if (!q) return;
    const isUrl = /^https?:\/\//i.test(q) || (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(q) && !q.includes(' '));
    const url = isUrl
      ? (/^https?:\/\//i.test(q) ? q : 'https://' + q)
      : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
    openInSelectedBrowser(url);
  });

  ipcMain.handle('file:open', async (_, filePath) => {
    if (!filePath) return 'No path';
    return await shell.openPath(filePath);
  });
  ipcMain.on('file:reveal', (_, filePath) => {
    if (filePath) shell.showItemInFolder(filePath);
  });
  function cacheFileIcon(fp) {
    if (!fp || fileIconCache.has(fp) || !fs.existsSync(fp)) return;
    app.getFileIcon(fp, { size: 'normal' })
      .then((ico) => {
        if (ico && !ico.isEmpty()) fileIconCache.set(fp, ico);
        if (fileIconCache.size > 32) {
          const firstKey = fileIconCache.keys().next().value;
          fileIconCache.delete(firstKey);
        }
      })
      .catch(() => {});
  }

  ipcMain.on('file:cache-icons', (_, paths) => {
    if (Array.isArray(paths)) paths.forEach(cacheFileIcon);
  });

  ipcMain.on('file:start-drag', (event, fileInput) => {
    const rawList = Array.isArray(fileInput) ? fileInput : [fileInput];
    const valid = rawList.filter((p) => typeof p === 'string' && p && fs.existsSync(p));
    if (valid.length === 0) return;
    try {
      if (!dragFallbackIcon) {
        dragFallbackIcon = createTrayIcon().resize({ width: 32, height: 32 });
      }
      const icon = fileIconCache.get(valid[0]) || dragFallbackIcon;
      // Electron's Item always requires `file` even when `files` array is provided
      const dragItem = valid.length > 1
        ? { file: valid[0], files: valid, icon }
        : { file: valid[0], icon };
      event.sender.startDrag(dragItem);
      cacheFileIcon(valid[0]);
    } catch (err) {
      bootLog('START_DRAG_ERR: ' + (err?.message || err));
    }
  });
  ipcMain.handle('file:pick', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
    });
    if (res.canceled) return [];
    return res.filePaths.map((fp) => {
      let size = 0;
      try {
        size = fs.statSync(fp).size;
      } catch {}
      return {
        name: path.basename(fp),
        path: fp,
        size,
        ext: path.extname(fp).toLowerCase(),
      };
    });
  });

  ipcMain.handle('file:paste-clipboard', async () => {
    const bridgePaths = await new Promise((resolve) => {
      if (!pyBridge || !pyBridge.stdin || pyBridge.stdin.destroyed) return resolve([]);
      const reqId = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
      const timer = setTimeout(() => {
        if (clipFileWaiters.has(reqId)) {
          clipFileWaiters.delete(reqId);
          resolve([]);
        }
      }, 1500);
      clipFileWaiters.set(reqId, (paths) => {
        clearTimeout(timer);
        resolve(paths || []);
      });
      sendBridgeCommand('get_clip_files', reqId);
    });

    let foundPaths = Array.isArray(bridgePaths) ? bridgePaths.filter((p) => p && fs.existsSync(p)) : [];

    // Fallback 1: Electron FileNameW / CF_HDROP buffer
    if (foundPaths.length === 0) {
      try {
        const dropBuf = clipboard.readBuffer('CF_HDROP');
        if (dropBuf && dropBuf.length > 22) {
          const offset = dropBuf.readUInt32LE(0);
          const wide = dropBuf.readUInt32LE(16) !== 0;
          const body = dropBuf.slice(offset);
          const raw = wide ? body.toString('utf16le') : body.toString('latin1');
          foundPaths = raw.split('\0').map((s) => s.trim()).filter((p) => p && fs.existsSync(p));
        }
      } catch {}
    }
    if (foundPaths.length === 0) {
      try {
        const fnBuf = clipboard.readBuffer('FileNameW');
        if (fnBuf && fnBuf.length >= 4) {
          const single = fnBuf.toString('utf16le').replace(/\0+$/, '').trim();
          if (single && fs.existsSync(single)) foundPaths = [single];
        }
      } catch {}
    }

    // Fallback 2: File paths copied as plain text
    if (foundPaths.length === 0) {
      try {
        const txt = (clipboard.readText() || '').trim();
        if (txt) {
          const candidates = txt
            .split(/\r?\n/)
            .map((line) => line.trim().replace(/^"(.*)"$/, '$1'))
            .filter((p) => /^[a-zA-Z]:\\/.test(p) && fs.existsSync(p));
          if (candidates.length > 0) foundPaths = candidates;
        }
      } catch {}
    }

    // Fallback 3: Clipboard image / screenshot -> stage as PNG file
    if (foundPaths.length === 0) {
      try {
        const img = clipboard.readImage();
        if (img && !img.isEmpty()) {
          const pasteDir = path.join(os.tmpdir(), 'dynamic-isle-paste');
          fs.mkdirSync(pasteDir, { recursive: true });
          const outFile = path.join(pasteDir, `clipboard-image-${Date.now()}.png`);
          fs.writeFileSync(outFile, img.toPNG());
          foundPaths = [outFile];
        }
      } catch {}
    }

    return foundPaths.map((fp) => {
      let size = 0;
      try {
        size = fs.statSync(fp).size;
      } catch {}
      return {
        name: path.basename(fp),
        path: fp,
        size,
        ext: path.extname(fp).toLowerCase(),
      };
    });
  });

  ipcMain.handle('file:pick-audio', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] }],
    });
    if (res.canceled) return [];
    return res.filePaths.map((fp) => ({
      id: 'local-' + Buffer.from(fp).toString('base64').slice(0, 12),
      title: path.basename(fp, path.extname(fp)),
      artist: 'Local Track',
      url: 'file:///' + fp.replace(/\\/g, '/'),
      localPath: fp,
      source: 'local',
    }));
  });

  ipcMain.handle('weather:get', (_, city) => fetchWeather(city));
  ipcMain.handle('app:check-update', () => checkGithubUpdate());

  ipcMain.on('music:sync', (_, state) => {
    lastMusicState = state;
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('music:state', state);
    }
  });
  ipcMain.on('music:action', (_, msg) => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.webContents.send('music:action', msg);
    }
  });

  ipcMain.on('notif:push', (_, notif) => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.webContents.send('notif:new', notif);
    }
  });

  ipcMain.on('display:warmth', (_, on) => setWarmthOverlay(Boolean(on)));
});

app.on('child-process-gone', (_, details) => {
  bootLog('CHILD_GONE: ' + JSON.stringify(details));
});

app.on('second-instance', () => {
  bootLog('SECOND_INSTANCE');
  if (islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.setSkipTaskbar(true);
    islandWindow.show();
    islandWindow.setAlwaysOnTop(true, 'screen-saver');
    islandWindow.moveTop();
    islandWindow.webContents.send('island:expand-req', 'music');
  }
});

app.on('will-quit', () => {
  bootLog('WILL_QUIT');
  globalShortcut.unregisterAll();
  if (pyBridge) {
    try {
      pyBridge.kill();
    } catch {}
  }
});

app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
