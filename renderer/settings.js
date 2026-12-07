(() => {
  const api = window.islandAPI;
  let config = null;
  let lastMusic = {
    title: 'Spotify & Live Audio',
    artist: 'Play Spotify, YouTube, or any audio',
    currentTime: 0,
    duration: 0,
    isPlaying: false,
    kind: 'spotify',
    thumb: '',
    artType: 'aurora',
    glow: 'linear-gradient(135deg, rgba(29,185,84,0.42), rgba(20,83,45,0.42))',
  };

  function getArtSvg(type) {
    if (type === 'eye') {
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#a80a24"/><path d="M10 32 Q32 14 54 32 Q32 50 10 32 Z" fill="#f8fafc" stroke="#60a5fa" stroke-width="2"/><circle cx="32" cy="32" r="9.5" fill="#008793"/><circle cx="32" cy="32" r="4.5" fill="#090d16"/></svg>`;
    }
    if (type === 'aurora') {
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" fill="#1db954"/><circle cx="32" cy="32" r="18" fill="#121212" opacity="0.22"/><path d="M21 26c7-2 15-1 22 2M22 33c6-1.5 13-1 18 1.5M23 39c5-1 10-.6 14 1" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none"/></svg>`;
    }
    return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="skyS" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff512f"/><stop offset="50%" stop-color="#dd2476"/><stop offset="100%" stop-color="#4c1d95"/></linearGradient>
        <linearGradient id="sunG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#f97316"/></linearGradient>
      </defs>
      <rect width="64" height="64" fill="url(#skyS)"/>
      <circle cx="32" cy="34" r="15" fill="url(#sunG)"/>
      <rect x="0" y="42" width="64" height="22" fill="#3b0764" opacity="0.68"/>
    </svg>`;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  }

  document.getElementById('btnMin').addEventListener('click', () => api.minimizeSettings());
  document.getElementById('btnClose').addEventListener('click', () => api.closeSettings());
  document.getElementById('btnOpenIsland').addEventListener('click', () => api.expandIsland('music'));
  document.getElementById('btnConnectSpotify').addEventListener('click', () =>
    api.sendMusicAction('open_spotify')
  );

  // Live Preview Controls
  document.getElementById('pvPlay').addEventListener('click', () => api.sendMusicAction('toggle'));
  document.getElementById('pvPrev').addEventListener('click', () => api.sendMusicAction('prev'));
  document.getElementById('pvNext').addEventListener('click', () => api.sendMusicAction('next'));
  document.getElementById('pvScrub').addEventListener('click', (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    api.sendMusicAction('seek', ratio * (lastMusic.duration || 180));
  });

  function renderPreview(st) {
    lastMusic = st || lastMusic;
    document.getElementById('previewTitle').textContent = lastMusic.title || 'Spotify & Live Audio';
    document.getElementById('previewArtist').textContent = lastMusic.artist || 'Play Spotify, YouTube, or any audio';
    const artEl = document.getElementById('previewArt');
    if (lastMusic.thumb) {
      artEl.innerHTML = `<img src="${lastMusic.thumb}" alt="art" />`;
    } else {
      artEl.innerHTML = getArtSvg(lastMusic.artType || 'aurora');
    }
    const spBtn = document.getElementById('btnConnectSpotify');
    if (lastMusic.kind === 'spotify') {
      spBtn.textContent = 'Spotify Connected';
      spBtn.classList.add('connected');
    } else if (lastMusic.kind === 'youtube') {
      spBtn.textContent = 'YouTube Active';
      spBtn.classList.remove('connected');
    } else {
      spBtn.textContent = 'Open Spotify';
      spBtn.classList.remove('connected');
    }
    document.getElementById('previewGlow').style.background = window.resolveIslandGlow(config);
    document.getElementById('pvPlay').textContent = lastMusic.isPlaying ? '⏸' : '▶';
    const dur = Math.max(0, lastMusic.duration || 0);
    const cur = dur > 0 ? Math.min(dur, Math.max(0, lastMusic.currentTime || 0)) : 0;
    document.getElementById('pvScrubFill').style.width = dur > 0 ? `${(cur / dur) * 100}%` : (lastMusic.isPlaying ? '100%' : '0%');
    document.getElementById('pvElapsed').textContent = dur > 0 ? formatTime(cur) : (lastMusic.isPlaying ? 'LIVE' : '0:00');
    document.getElementById('pvRemain').textContent = dur > 0 ? `-${formatTime(dur - cur)}` : (lastMusic.kind === 'youtube' ? 'YouTube' : 'Audio');
  }

  api.onMusicState(renderPreview);

  // Build Theme Pills
  const themeOrder = [
    'black', 'pure_black', 'pure_white', 'graphite', 'glass', 'acrylic',
    'rose', 'lavender', 'peach', 'sakura', 'candy_glass',
  ];

  function renderThemes() {
    const wrap = document.getElementById('themePills');
    wrap.innerHTML = '';
    themeOrder.forEach((id, idx) => {
      if (idx === 6) {
        const br = document.createElement('div');
        br.style.flexBasis = '100%';
        br.style.height = '0';
        wrap.appendChild(br);
      }
      const t = window.ISLAND_THEMES[id];
      const btn = document.createElement('button');
      btn.className = 'theme-pill' + (config?.theme === id ? ' active' : '');
      btn.textContent = t.label;
      btn.addEventListener('click', async () => {
        const patch = { theme: id };
        if (t.defaultAccent) patch.accent = t.defaultAccent;
        config = await api.updateConfig(patch);
        applyAll();
      });
      wrap.appendChild(btn);
    });
  }

  function renderAccents() {
    const wrap = document.getElementById('accentSwatches');
    wrap.innerHTML = '';
    window.ISLAND_ACCENTS.forEach((sw) => {
      const btn = document.createElement('button');
      btn.className = 'swatch' + (config?.accent?.toLowerCase() === sw.color.toLowerCase() ? ' active' : '');
      btn.style.background = sw.color;
      btn.title = sw.name;
      btn.addEventListener('click', async () => {
        config = await api.updateConfig({ accent: sw.color });
        applyAll();
      });
      wrap.appendChild(btn);
    });
  }

  function renderGlowSwatches() {
    const wrap = document.getElementById('glowSwatches');
    if (!wrap) return;
    wrap.innerHTML = '';
    const activeGlow = String(config?.glowColor || 'none').toLowerCase();
    (window.ISLAND_GLOWS || []).forEach((sw) => {
      const btn = document.createElement('button');
      const isActive = activeGlow === sw.color.toLowerCase();
      btn.className =
        'swatch' +
        (sw.id === 'none' ? ' swatch-none' : sw.id === 'accent' ? ' swatch-accent' : '') +
        (isActive ? ' active' : '');
      if (sw.id === 'none') {
        btn.textContent = '×';
      } else if (sw.id !== 'accent') {
        btn.style.background = sw.color;
      }
      btn.title = sw.name;
      btn.addEventListener('click', async () => {
        config = await api.updateConfig({
          glowColor: sw.color,
          showAlbumGlow: sw.color !== 'none',
        });
        applyAll();
      });
      wrap.appendChild(btn);
    });
    const picker = document.getElementById('glowColorPicker');
    if (picker && /^#[0-9a-f]{6}$/i.test(activeGlow)) {
      picker.value = activeGlow;
    }
  }

  function applyAll() {
    if (!config) return;
    window.applyIslandTheme(document.documentElement, config);
    renderThemes();
    renderAccents();
    renderGlowSwatches();
    document.getElementById('previewGlow').style.background = window.resolveIslandGlow(config);

    document.getElementById('chkGlow').checked = config.showAlbumGlow !== false && (config.glowColor || 'none') !== 'none';
    document.getElementById('chkVisualizer').checked = config.showVisualizer !== false;
    document.getElementById('chkPinned').checked = Boolean(config.pinned);
    document.getElementById('chkStartup').checked = Boolean(config.launchOnStartup);
    const chkTray = document.getElementById('chkTray');
    if (chkTray) chkTray.checked = Boolean(config.showTrayIcon);
    const selBrowser = document.getElementById('selBrowser');
    if (selBrowser) selBrowser.value = config.browser || 'default';
    const delayVal = Math.max(1, Math.min(5000, Number(config.collapseDelay ?? 350)));
    document.getElementById('numDelay').value = delayVal;
    document.getElementById('delayLbl').textContent = `${delayVal} ms after cursor leaves the island (1 – 5000 ms)`;
    document.getElementById('txtCity').value = config.weatherCity || '';

    document.querySelectorAll('#mediaSourceSeg .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (config.mediaSource || 'auto'))
    );
    document.querySelectorAll('#posSeg .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (config.position || 'center'))
    );
    document.querySelectorAll('#unitSeg .seg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.val === (config.tempUnit || 'C'))
    );
  }

  // Bind controls
  document.getElementById('chkGlow').addEventListener('change', async (e) => {
    const patch = { showAlbumGlow: e.target.checked };
    if (e.target.checked && (!config?.glowColor || config.glowColor === 'none')) {
      patch.glowColor = 'accent';
    }
    config = await api.updateConfig(patch);
    applyAll();
  });
  const glowPicker = document.getElementById('glowColorPicker');
  if (glowPicker) {
    glowPicker.addEventListener('input', async (e) => {
      config = await api.updateConfig({ glowColor: e.target.value, showAlbumGlow: true });
      applyAll();
    });
  }
  const selBrowserEl = document.getElementById('selBrowser');
  if (selBrowserEl) {
    selBrowserEl.addEventListener('change', async (e) => {
      config = await api.updateConfig({ browser: e.target.value });
      applyAll();
    });
  }
  document.getElementById('chkVisualizer').addEventListener('change', async (e) => {
    config = await api.updateConfig({ showVisualizer: e.target.checked });
  });
  document.getElementById('chkPinned').addEventListener('change', async (e) => {
    config = await api.updateConfig({ pinned: e.target.checked });
  });
  document.getElementById('chkStartup').addEventListener('change', async (e) => {
    config = await api.updateConfig({ launchOnStartup: e.target.checked });
  });
  const chkTrayEl = document.getElementById('chkTray');
  if (chkTrayEl) {
    chkTrayEl.addEventListener('change', async (e) => {
      config = await api.updateConfig({ showTrayIcon: e.target.checked });
    });
  }
  const numDelayEl = document.getElementById('numDelay');
  async function commitCollapseDelay() {
    const raw = parseInt(numDelayEl.value, 10);
    const clamped = Number.isFinite(raw) ? Math.max(1, Math.min(5000, raw)) : 350;
    numDelayEl.value = clamped;
    document.getElementById('delayLbl').textContent = `${clamped} ms after cursor leaves the island (1 – 5000 ms)`;
    config = await api.updateConfig({ collapseDelay: clamped });
  }
  document.getElementById('btnSaveDelay').addEventListener('click', commitCollapseDelay);
  numDelayEl.addEventListener('change', commitCollapseDelay);
  numDelayEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitCollapseDelay();
  });

  document.querySelectorAll('#mediaSourceSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', async () => {
      config = await api.updateConfig({ mediaSource: b.dataset.val });
      applyAll();
    });
  });
  document.querySelectorAll('#posSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', async () => {
      config = await api.updateConfig({ position: b.dataset.val });
      applyAll();
    });
  });
  document.querySelectorAll('#unitSeg .seg-btn').forEach((b) => {
    b.addEventListener('click', async () => {
      config = await api.updateConfig({ tempUnit: b.dataset.val });
      applyAll();
    });
  });

  document.getElementById('btnSaveCity').addEventListener('click', async () => {
    config = await api.updateConfig({ weatherCity: document.getElementById('txtCity').value.trim() });
  });

  document.getElementById('btnTestNotif').addEventListener('click', () => {
    api.pushNotification({
      app: 'Dynamic Isle for Windows',
      title: 'Test notification',
      body: 'Click the main bar popup or open Notifications to view.',
      tab: 'widgets',
    });
  });

  document.getElementById('btnReset').addEventListener('click', async () => {
    config = await api.resetConfig();
    applyAll();
  });
  const btnQuit = document.getElementById('btnQuitApp');
  if (btnQuit && api.quitApp) {
    btnQuit.addEventListener('click', () => api.quitApp());
  }

  const instaProfileUrl = 'https://www.instagram.com/m.uzairx.3?hvrq=amM1MWdjcGNmeDA3&utm_source=qr';
  const openInstaProfile = (e) => {
    if (e) e.preventDefault();
    api.openSite({ url: instaProfileUrl });
  };
  const creatorCard = document.getElementById('creatorLinkCard');
  const lnkCreator = document.getElementById('lnkCreatorInsta');
  if (creatorCard) {
    creatorCard.addEventListener('click', openInstaProfile);
    creatorCard.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') openInstaProfile(e);
    });
  }
  if (lnkCreator) {
    lnkCreator.addEventListener('click', (e) => {
      e.stopPropagation();
      openInstaProfile(e);
    });
  }

  api.onConfigChanged((cfg) => {
    config = cfg;
    applyAll();
  });

  (async () => {
    config = await api.getConfig();
    applyAll();
    renderPreview(lastMusic);
  })();
})();
