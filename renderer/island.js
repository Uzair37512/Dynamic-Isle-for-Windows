(() => {
  const api = window.islandAPI;
  const islandEl = document.getElementById('island');
  const ambientGlow = document.getElementById('ambientGlow');
  const miniArt = document.getElementById('miniArt');
  const miniTimer = document.getElementById('miniTimer');
  const miniTitle = document.getElementById('miniTitle');
  const vbars = Array.from(document.querySelectorAll('#visualizer .vbar'));

  let config = null;
  let expanded = false;
  let activeTab = 'music';
  let collapseTimer = null;
  let draggingControl = false;
  let draggingFileIn = false;
  let draggingFileTimer = null;
  let editingInput = false;
  let ignoreMouse = true;
  let focusModeOn = false;
  let nightLightLocal = false;
  let telemetry = null;
  let appsCache = [];
  let smtcOverride = null;

  const cpuHist = new Array(28).fill(8);
  const gpuHist = new Array(28).fill(4);
  const ramHist = new Array(28).fill(50);

  const audio = new window.IslandAudioEngine();

  // --- Artwork SVG generator matching video ---
  function getArtworkSvg(type) {
    if (type === 'eye') {
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bgEye" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#c80e2b"/><stop offset="100%" stop-color="#7c0519"/></linearGradient>
          <radialGradient id="iris" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#051937"/><stop offset="45%" stop-color="#008793"/><stop offset="100%" stop-color="#7ee8fa"/></radialGradient>
        </defs>
        <rect width="64" height="64" fill="url(#bgEye)"/>
        <path d="M10 32 Q32 14 54 32 Q32 50 10 32 Z" fill="#f8fafc" stroke="#60a5fa" stroke-width="2"/>
        <circle cx="32" cy="32" r="9.5" fill="url(#iris)"/>
        <circle cx="32" cy="32" r="4.5" fill="#090d16"/>
        <circle cx="35" cy="29" r="2" fill="#ffffff" opacity="0.9"/>
      </svg>`;
    }
    if (type === 'sunset') {
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="skyS" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ff512f"/><stop offset="50%" stop-color="#dd2476"/><stop offset="100%" stop-color="#4c1d95"/></linearGradient>
          <linearGradient id="sunG" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#f97316"/></linearGradient>
        </defs>
        <rect width="64" height="64" fill="url(#skyS)"/>
        <circle cx="32" cy="34" r="15" fill="url(#sunG)"/>
        <rect x="0" y="38" width="64" height="2" fill="#7c2d12" opacity="0.35"/>
        <rect x="0" y="42" width="64" height="2.5" fill="#581c87" opacity="0.5"/>
        <rect x="0" y="47" width="64" height="17" fill="#3b0764" opacity="0.72"/>
      </svg>`;
    }
    if (type === 'aurora') {
      return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="aur" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="55%" stop-color="#6366f1"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient></defs>
        <rect width="64" height="64" fill="url(#aur)"/>
        <path d="M0 44 Q18 22 36 36 T64 26 L64 64 L0 64 Z" fill="rgba(56,189,248,0.35)"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 64 64" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <rect width="64" height="64" fill="#181b24"/>
      <circle cx="32" cy="32" r="22" fill="#272b38" stroke="rgba(255,255,255,0.2)" stroke-width="2"/>
      <circle cx="32" cy="32" r="7" fill="var(--island-accent)"/>
    </svg>`;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  }

  function formatBytesRate(bps) {
    if (bps < 1024) return `${bps} B/s`;
    if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(1)} KB/s`;
    return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  }

  // --- Mouse Pass-through & Hover Expand ---
  function updateMouseIgnore(isInside) {
    if (isInside && ignoreMouse) {
      ignoreMouse = false;
      api.setIgnoreMouse(false);
    } else if (!isInside && !ignoreMouse && !draggingControl && !draggingFileIn) {
      ignoreMouse = true;
      api.setIgnoreMouse(true);
    }
  }

  let lastExpandedAt = 0;

  function setExpanded(val, tab = null) {
    if (val) hideMainBarNotifPopup();
    if (tab) switchTab(tab);
    if (expanded === val) return;
    expanded = val;
    if (val) lastExpandedAt = performance.now();
    islandEl.classList.toggle('expanded', val);
    islandEl.classList.toggle('collapsed', !val);
    if (api.setExpandedState) api.setExpandedState(val);
    if (val) {
      updateMouseIgnore(true);
    }
  }

  function scheduleCollapse() {
    clearTimeout(collapseTimer);
    if (config?.pinned || draggingControl || editingInput || draggingFileIn) return;
    const graceRemaining = Math.max(0, 320 - (performance.now() - lastExpandedAt));
    const waitMs = Math.max(graceRemaining, config?.collapseDelay ?? 350);
    collapseTimer = setTimeout(() => {
      if (!config?.pinned && !draggingControl && !editingInput && !draggingFileIn) {
        setExpanded(false);
      }
    }, waitMs);
  }

  window.addEventListener('mousemove', (e) => {
    const r = islandEl.getBoundingClientRect();
    const pad = expanded ? 12 : 8;
    const inside =
      e.clientX >= r.left - pad &&
      e.clientX <= r.right + pad &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom + pad;

    updateMouseIgnore(inside);
    if (inside) {
      clearTimeout(collapseTimer);
      if (!expanded) setExpanded(true, notifPopupActive ? 'notifications' : null);
    } else if (expanded) {
      scheduleCollapse();
    }
  });

  document.getElementById('collapsedView').addEventListener('click', () => {
    clearTimeout(collapseTimer);
    updateMouseIgnore(true);
    setExpanded(true, notifPopupActive ? 'notifications' : null);
  });

  islandEl.addEventListener('mouseenter', () => {
    clearTimeout(collapseTimer);
    updateMouseIgnore(true);
    if (!expanded) setExpanded(true, notifPopupActive ? 'notifications' : null);
  });

  islandEl.addEventListener('mouseleave', () => {
    scheduleCollapse();
  });

  // Drag files onto island from anywhere on desktop (skip internal drag-out)
  let internalDragOut = false;
  function hasDraggedFiles(e) {
    const dt = e?.dataTransfer;
    if (!dt) return false;
    if (dt.files && dt.files.length > 0) return true;
    const types = Array.from(dt.types || []);
    return types.includes('Files') || types.includes('application/x-moz-file');
  }

  window.addEventListener('dragenter', (e) => {
    if (internalDragOut || !hasDraggedFiles(e)) return;
    e.preventDefault();
    draggingFileIn = true;
    clearTimeout(draggingFileTimer);
    draggingFileTimer = setTimeout(() => { draggingFileIn = false; }, 5000);
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    updateMouseIgnore(true);
    setExpanded(true, 'files');
    document.getElementById('fileDropZone').classList.add('dragover');
  });
  window.addEventListener('dragover', (e) => {
    if (internalDragOut) return;
    if (hasDraggedFiles(e)) {
      e.preventDefault();
      draggingFileIn = true;
      clearTimeout(draggingFileTimer);
      draggingFileTimer = setTimeout(() => { draggingFileIn = false; }, 5000);
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    }
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) {
      draggingFileIn = false;
      clearTimeout(draggingFileTimer);
      document.getElementById('fileDropZone').classList.remove('dragover');
      scheduleCollapse();
    }
  });
  window.addEventListener('drop', (e) => {
    draggingFileIn = false;
    clearTimeout(draggingFileTimer);
    document.getElementById('fileDropZone').classList.remove('dragover');
    if (internalDragOut) {
      internalDragOut = false;
      return;
    }
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (dropped.length > 0) {
      const items = dropped.map((f) => ({
        name: f.name,
        path: api.getFilePath(f),
        size: f.size || 0,
        ext: (f.name.split('.').pop() || '').toLowerCase(),
      })).filter((x) => x.path);
      if (items.length > 0) addFilesToShelf(items);
    }
  });

  // Track input focus so typing doesn't auto-collapse
  document.addEventListener('focusin', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      editingInput = true;
      clearTimeout(collapseTimer);
    }
  });
  document.addEventListener('focusout', () => {
    editingInput = false;
  });

  // --- Tabs ---
  let hoverTabTimer = null;
  function switchTab(tab) {
    if (activeTab === tab) return;
    activeTab = tab;
    islandEl.dataset.tab = tab;
    if (tab !== 'widgets' && typeof setFullCalendar === 'function') {
      setFullCalendar(false);
    }
    document.querySelectorAll('#tabButtons .tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.panels .panel').forEach((p) => {
      p.classList.toggle('active', p.dataset.panel === tab);
    });
  }

  document.querySelectorAll('#tabButtons .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearTimeout(hoverTabTimer);
      switchTab(btn.dataset.tab);
    });
    btn.addEventListener('mouseenter', () => {
      clearTimeout(hoverTabTimer);
      hoverTabTimer = setTimeout(() => {
        switchTab(btn.dataset.tab);
      }, 65);
    });
    btn.addEventListener('mouseleave', () => {
      clearTimeout(hoverTabTimer);
    });
  });

  document.getElementById('btnSettings').addEventListener('click', () => api.openSettings('general'));
  document.getElementById('btnThemes').addEventListener('click', () => api.openSettings('appearance'));
  document.getElementById('btnPin').addEventListener('click', async () => {
    const nextPinned = !config.pinned;
    config = await api.updateConfig({ pinned: nextPinned });
    document.getElementById('btnPin').classList.toggle('pinned', nextPinned);
  });

  // --- Music Player ---
  const albumArt = document.getElementById('albumArt');
  const trackTitle = document.getElementById('trackTitle');
  const trackArtist = document.getElementById('trackArtist');
  const sourceBadge = document.getElementById('sourceBadge');
  const iconPlay = document.getElementById('iconPlay');
  const iconPause = document.getElementById('iconPause');
  const scrubFill = document.getElementById('scrubFill');
  const timeElapsed = document.getElementById('timeElapsed');
  const timeRemaining = document.getElementById('timeRemaining');
  const musicVol = document.getElementById('musicVol');

  function setSourceBadge(kind) {
    sourceBadge.className = 'source-badge ' + (kind || 'spotify');
    if (kind === 'youtube') {
      sourceBadge.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21.8 8.001a2.75 2.75 0 0 0-1.94-1.95C18.14 5.6 12 5.6 12 5.6s-6.14 0-7.86.45A2.75 2.75 0 0 0 2.2 8c-.45 1.72-.45 4-.45 4s0 2.28.45 4a2.75 2.75 0 0 0 1.94 1.95c1.72.45 7.86.45 7.86.45s6.14 0 7.86-.45A2.75 2.75 0 0 0 21.8 16c.45-1.72.45-4 .45-4s0-2.28-.45-4zM10 14.8V9.2l5.2 2.8-5.2 2.8z"/></svg>`;
    } else if (kind === 'audio' || kind === 'media') {
      sourceBadge.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
    } else {
      sourceBadge.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.62.62 0 0 1-.86.2c-2.35-1.44-5.31-1.76-8.8-.96a.62.62 0 0 1-.28-1.21c3.82-.87 7.1-.5 9.73 1.11.3.18.39.57.21.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.23 1.33.36.22.48.7.26 1.07zm.1-2.83C14.7 8.93 9.37 8.75 6.3 9.69a.94.94 0 1 1-.54-1.8c3.53-1.07 9.4-.86 13.11 1.34a.94.94 0 0 1-.95 1.62z"/></svg>`;
    }
  }

  let smtcAnchorPos = 0;
  let smtcAnchorMs = performance.now();
  let smtcLastKey = '';
  let smtcOptimisticUntil = 0;
  let soundHistory = [];
  let selectedSoundIndex = 0;
  let lastTopPlayingApp = '';

  const musicSlideStage = document.getElementById('musicSlideStage');

  function applyHistoryItem(item) {
    if (!item) return;
    const kind = item.kind || 'media';
    const key = `${item.app || ''}|${item.title}|${item.artist || ''}`;
    const reportedPlaying = item.status === 'Playing';
    const now = performance.now();
    const usePlaying =
      now < smtcOptimisticUntil && smtcOverride && smtcOverride.app === item.app
        ? smtcOverride.isPlaying
        : reportedPlaying;
    const reportedPos = Number(item.pos || 0);
    const curInterp =
      smtcOverride && key === smtcLastKey
        ? smtcAnchorPos + (smtcOverride.isPlaying ? (now - smtcAnchorMs) / 1000 : 0)
        : reportedPos;

    if (
      !smtcOverride ||
      key !== smtcLastKey ||
      Math.abs(reportedPos - curInterp) > 2.5 ||
      (!usePlaying && reportedPos !== smtcAnchorPos)
    ) {
      smtcAnchorPos = reportedPos;
      smtcAnchorMs = now;
      smtcLastKey = key;
    }

    smtcOverride = {
      app: item.app || '',
      title: item.title,
      artist: item.artist || 'System Media',
      isPlaying: usePlaying,
      currentTime: usePlaying ? smtcAnchorPos + (now - smtcAnchorMs) / 1000 : smtcAnchorPos,
      duration: Math.max(0, item.end || 0),
      thumb: item.thumb || '',
      peak: item.peak || 0.4,
      kind,
      artType: kind === 'spotify' ? 'aurora' : 'sunset',
      glow: window.resolveIslandGlow(config),
    };
    renderMusic(audio.getState());
  }

  function selectSoundIndex(nextIdx) {
    if (!soundHistory.length) return;
    const clamped = Math.max(0, Math.min(soundHistory.length - 1, nextIdx));
    if (clamped !== selectedSoundIndex) {
      selectedSoundIndex = clamped;
      smtcOptimisticUntil = 0;
      applyHistoryItem(soundHistory[selectedSoundIndex]);
    }
  }

  // Smooth continuous drag-to-slide gesture on the Music card (.music-top) & Collapsed Pill
  let isSwipingSound = false;
  function bindSwipeGestures(el) {
    let startX = 0;
    let active = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, input, .scrub-wrap')) return;
      startX = e.clientX;
      active = true;
      isSwipingSound = true;
      draggingControl = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
    });
    el.addEventListener('pointermove', (e) => {
      if (!active || soundHistory.length <= 1) return;
      const dx = e.clientX - startX;
      if (el === musicSlideStage) {
        musicSlideStage.classList.add('dragging');
        const clamped = Math.max(-46, Math.min(46, dx * 0.55));
        musicSlideStage.style.transform = `translateX(${clamped}px)`;
      }
      // Step continuously every 44px of drag in either direction
      if (dx <= -44) {
        selectSoundIndex(selectedSoundIndex + 1);
        startX = e.clientX;
      } else if (dx >= 44) {
        selectSoundIndex(selectedSoundIndex - 1);
        startX = e.clientX;
      }
    });
    const endSwipe = () => {
      if (!active) return;
      active = false;
      isSwipingSound = false;
      draggingControl = false;
      if (el === musicSlideStage) {
        musicSlideStage.classList.remove('dragging');
        musicSlideStage.style.transform = '';
      }
    };
    el.addEventListener('pointerup', endSwipe);
    el.addEventListener('pointercancel', endSwipe);
  }
  bindSwipeGestures(musicSlideStage);
  bindSwipeGestures(document.getElementById('collapsedView'));

  function renderMusic(state) {
    const active = smtcOverride && !state.isPlaying ? smtcOverride : state;
    const isExt = active === smtcOverride;

    trackTitle.textContent = active.title || 'Self Aware';
    trackArtist.textContent = active.artist || 'Temper City';
    miniTitle.textContent = active.title || '';
    islandEl.classList.toggle('paused', !active.isPlaying);
    setSourceBadge(active.kind || active.source || 'spotify');

    const artKey = active.thumb ? active.thumb.slice(-32) : (active.artType || 'eye');
    if (albumArt.dataset.art !== artKey) {
      albumArt.dataset.art = artKey;
      if (active.thumb) {
        const imgHtml = `<img src="${active.thumb}" alt="art" />`;
        albumArt.innerHTML = imgHtml;
        miniArt.innerHTML = imgHtml;
      } else {
        const artSvg = getArtworkSvg(active.artType || 'eye');
        albumArt.innerHTML = artSvg;
        miniArt.innerHTML = artSvg;
      }
    }

    ambientGlow.style.background = window.resolveIslandGlow(config);

    iconPlay.classList.toggle('hidden', Boolean(active.isPlaying));
    iconPause.classList.toggle('hidden', !active.isPlaying);

    const dur = Math.max(0, active.duration || 0);
    const cur = dur > 0 ? Math.min(dur, Math.max(0, active.currentTime || 0)) : Math.max(0, active.currentTime || 0);
    scrubFill.style.width = dur > 0 ? `${(cur / dur) * 100}%` : (active.isPlaying ? '100%' : '0%');
    timeElapsed.textContent = dur > 0 || cur > 0 ? formatTime(cur) : (active.isPlaying ? 'LIVE' : '0:00');
    timeRemaining.textContent = dur > 0 ? `-${formatTime(dur - cur)}` : (active.kind === 'youtube' ? 'YouTube' : 'Audio');
    musicVol.value = Math.round((telemetry?.volume ?? Math.round((state.volume ?? 0.7) * 100)));

    const showBars = config?.showVisualizer !== false;
    document.getElementById('visualizer').classList.toggle('hidden', !showBars);
    let bars = [0.22, 0.22, 0.22, 0.22];
    if (active.isPlaying) {
      if (isExt) {
        const t = performance.now() / 140;
        const p = Math.min(1, Math.max(0.35, (active.peak || 0.5) * 1.45));
        bars = [
          0.25 + p * 0.7 * Math.abs(Math.sin(t * 1.3)),
          0.3 + p * 0.65 * Math.abs(Math.sin(t * 1.9 + 1.1)),
          0.25 + p * 0.72 * Math.abs(Math.sin(t * 1.5 + 2.3)),
          0.2 + p * 0.6 * Math.abs(Math.sin(t * 2.2 + 0.6)),
        ];
      } else {
        bars = state.bars;
      }
    }
    vbars.forEach((b, i) => {
      const h = Math.round(3 + (bars[i] || 0.2) * 11);
      b.style.height = `${h}px`;
      b.style.opacity = active.isPlaying ? '1' : '0.45';
    });

    if (!isExt) {
      api.syncMusicState(state);
    } else {
      api.syncMusicState({
        title: active.title,
        artist: active.artist,
        currentTime: active.currentTime,
        duration: active.duration,
        isPlaying: active.isPlaying,
        kind: active.kind,
        artType: active.artType,
        glow: active.glow,
      });
    }
  }

  audio.onChange = renderMusic;

  // Real-time 100ms countdown bar & visualizer ticker for live SMTC / active audio
  let musicTickCount = 0;
  setInterval(() => {
    if (smtcOverride && smtcOverride.isPlaying && !audio.isPlaying) {
      const elapsed = (performance.now() - smtcAnchorMs) / 1000;
      const nextPos = smtcAnchorPos + Math.max(0, elapsed);
      smtcOverride.currentTime =
        smtcOverride.duration > 0 ? Math.min(smtcOverride.duration, nextPos) : nextPos;
      musicTickCount++;
      // Only sync IPC every 500ms while updating DOM bar smoothly every 100ms
      if (musicTickCount % 5 === 0) {
        renderMusic(audio.getState());
      } else {
        const dur = Math.max(0, smtcOverride.duration || 0);
        const cur = dur > 0 ? Math.min(dur, Math.max(0, smtcOverride.currentTime || 0)) : Math.max(0, smtcOverride.currentTime || 0);
        scrubFill.style.width = dur > 0 ? `${(cur / dur) * 100}%` : '100%';
        timeElapsed.textContent = formatTime(cur);
        if (dur > 0) timeRemaining.textContent = `-${formatTime(dur - cur)}`;
      }
    }
  }, 100);

  function toggleExternalPlayback() {
    smtcOptimisticUntil = performance.now() + 1400;
    smtcOverride.isPlaying = !smtcOverride.isPlaying;
    smtcAnchorPos = smtcOverride.currentTime || 0;
    smtcAnchorMs = performance.now();
    renderMusic(audio.getState());
    api.sendNative('smtc_action', { cmd: 'toggle', app: smtcOverride.app || '' });
  }

  document.getElementById('btnPlayPause').addEventListener('click', () => {
    if (smtcOverride && !audio.isPlaying) {
      toggleExternalPlayback();
    } else {
      audio.toggle();
    }
  });
  document.getElementById('btnNext').addEventListener('click', () => {
    if (smtcOverride && !audio.isPlaying) {
      api.sendNative('smtc_action', { cmd: 'next', app: smtcOverride.app || '' });
    } else {
      audio.next();
    }
  });
  document.getElementById('btnPrev').addEventListener('click', () => {
    if (smtcOverride && !audio.isPlaying) {
      api.sendNative('smtc_action', { cmd: 'prev', app: smtcOverride.app || '' });
    } else {
      audio.prev();
    }
  });
  document.getElementById('btnOpenSpotify').addEventListener('click', () => {
    api.sendNative('open_spotify', '');
  });
  document.getElementById('btnSwitchTrack').addEventListener('click', () => {
    smtcOverride = null;
    audio.next();
  });
  document.getElementById('btnPickAudio').addEventListener('click', async () => {
    const tracks = await api.pickAudioFiles();
    if (tracks && tracks.length > 0) {
      smtcOverride = null;
      audio.addLocalTracks(tracks);
    }
  });

  // Scrubbing
  const scrubWrap = document.getElementById('scrubWrap');
  function seekAtEvent(e, commit = false) {
    const rect = scrubWrap.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (smtcOverride && !audio.isPlaying) {
      const target = Math.round(ratio * (smtcOverride.duration || 180));
      smtcOverride.currentTime = target;
      smtcAnchorPos = target;
      smtcAnchorMs = performance.now();
      renderMusic(audio.getState());
      if (commit) api.sendNative('smtc_action', { cmd: 'seek', pos: target, app: smtcOverride.app || '' });
    } else {
      audio.seek(ratio * (audio.currentTrack().duration || 180));
    }
  }
  scrubWrap.addEventListener('pointerdown', (e) => {
    draggingControl = true;
    scrubWrap.setPointerCapture(e.pointerId);
    seekAtEvent(e, false);
  });
  scrubWrap.addEventListener('pointermove', (e) => {
    if (draggingControl) seekAtEvent(e, false);
  });
  scrubWrap.addEventListener('pointerup', (e) => {
    if (draggingControl) seekAtEvent(e, true);
    draggingControl = false;
  });

  musicVol.addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    if (smtcOverride && !audio.isPlaying) {
      api.sendNative('set_volume', pct);
    } else {
      audio.setVolume(pct / 100);
    }
  });

  api.onMusicAction(({ action, payload }) => {
    if (smtcOverride && !audio.isPlaying) {
      if (action === 'toggle') {
        toggleExternalPlayback();
      } else if (action === 'next') api.sendNative('smtc_action', { cmd: 'next', app: smtcOverride.app || '' });
      else if (action === 'prev') api.sendNative('smtc_action', { cmd: 'prev', app: smtcOverride.app || '' });
      else if (action === 'seek') {
        smtcOverride.currentTime = payload;
        smtcAnchorPos = payload;
        smtcAnchorMs = performance.now();
        renderMusic(audio.getState());
        api.sendNative('smtc_action', { cmd: 'seek', pos: Math.round(payload), app: smtcOverride.app || '' });
      } else if (action === 'open_spotify') {
        api.sendNative('open_spotify', '');
      }
      return;
    }
    if (action === 'toggle') audio.toggle();
    else if (action === 'next') audio.next();
    else if (action === 'prev') audio.prev();
    else if (action === 'seek') audio.seek(payload);
    else if (action === 'select') audio.selectTrack(payload);
    else if (action === 'open_spotify') api.sendNative('open_spotify', '');
  });

  // --- Quick Sites & Brave Search ---
  const sitesGrid = document.getElementById('sitesGrid');
  const addSiteForm = document.getElementById('addSiteForm');
  const siteNameInput = document.getElementById('siteNameInput');
  const siteUrlInput = document.getElementById('siteUrlInput');
  const braveSearchForm = document.getElementById('braveSearchForm');
  const braveSearchInput = document.getElementById('braveSearchInput');

  braveSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = braveSearchInput.value.trim();
    if (!q) return;
    api.searchBrave(q);
    braveSearchInput.value = '';
    braveSearchInput.blur();
    editingInput = false;
  });

  function getSiteSvg(site) {
    const u = (site.url || '').toLowerCase();
    const n = (site.name || '').toLowerCase();
    if (u.includes('spotify') || n.includes('spotify')) {
      return `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.6 15.8a.65.65 0 0 1-.9.21c-2.46-1.5-5.56-1.84-9.21-1a.65.65 0 1 1-.29-1.26c4-.91 7.42-.52 10.19 1.17.31.19.4.59.21.88zm1.28-2.85a.81.81 0 0 1-1.12.27c-2.82-1.73-7.12-2.23-10.45-1.22a.81.81 0 1 1-.47-1.55c3.8-1.15 8.54-.59 11.77 1.39.38.23.5.73.27 1.11zm.11-2.96C14.61 7.98 9.03 7.8 5.8 8.78a.98.98 0 1 1-.57-1.88c3.71-1.12 9.88-.9 13.77 1.41a.98.98 0 0 1-1 1.68z"/></svg>`;
    }
    if (u.includes('music.youtube') || n.includes('yt music')) {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8"/><polygon points="10.2,9 15.5,12 10.2,15" fill="currentColor" stroke="none"/></svg>`;
    }
    if (u.includes('youtube') || n.includes('youtube')) {
      return `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="9.5,7.5 17,12 9.5,16.5"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4a11 11 0 0 1 0 16M12 4a11 11 0 0 0 0 16"/></svg>`;
  }

  function renderSites() {
    const sites = config?.sites || [];
    sitesGrid.innerHTML = '';
    sites.forEach((site) => {
      const card = document.createElement('div');
      card.className = 'site-card';
      card.innerHTML = `
        <span class="site-ico" style="background:${site.color || '#3b82f6'}">${getSiteSvg(site)}</span>
        <div class="site-meta">
          <div class="site-name">${escapeHtml(site.name)}</div>
          <div class="site-sub">${escapeHtml(site.subtitle || cleanHost(site.url))}</div>
        </div>
        <button class="site-del" title="Remove site">×</button>
      `;
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('site-del')) return;
        api.openSite(site);
      });
      card.querySelector('.site-del').addEventListener('click', async (e) => {
        e.stopPropagation();
        const nextSites = (config.sites || []).filter((s) => s.id !== site.id);
        config = await api.updateConfig({ sites: nextSites });
        renderSites();
      });
      sitesGrid.appendChild(card);
    });

    const addBtn = document.createElement('button');
    addBtn.className = 'site-card add-card' + (sites.length === 0 ? ' empty-add' : '');
    addBtn.textContent = sites.length === 0 ? '+ Add your first website' : '+ Add a site';
    addBtn.addEventListener('click', () => {
      sitesGrid.classList.add('hidden');
      addSiteForm.classList.remove('hidden');
      siteNameInput.focus();
    });
    sitesGrid.appendChild(addBtn);
  }

  function cleanHost(u) {
    return (u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').slice(0, 13) + '...';
  }

  document.getElementById('btnCancelSite').addEventListener('click', () => {
    addSiteForm.classList.add('hidden');
    sitesGrid.classList.remove('hidden');
    addSiteForm.reset();
  });

  addSiteForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = siteNameInput.value.trim();
    let url = siteUrlInput.value.trim();
    if (!name || !url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    const palette = ['#228be6', '#e64980', '#40c057', '#7950f2', '#f59f00', '#15aabf'];
    const newSite = {
      id: 'site-' + Date.now(),
      name,
      url,
      subtitle: cleanHost(url),
      color: palette[(config.sites?.length || 0) % palette.length],
    };
    config = await api.updateConfig({ sites: [...(config.sites || []), newSite] });
    addSiteForm.classList.add('hidden');
    sitesGrid.classList.remove('hidden');
    addSiteForm.reset();
    renderSites();
  });

  // --- Notifications ---
  let notifPopupActive = false;
  let notifPopupTimer = null;

  function getAppBadgeColor(appName) {
    const s = String(appName || '').toLowerCase();
    if (s.includes('whatsapp')) return '#25d366';
    if (s.includes('discord')) return '#5865f2';
    if (s.includes('spotify')) return '#1db954';
    if (s.includes('youtube')) return '#ff0000';
    if (s.includes('brave')) return '#fb542b';
    if (s.includes('chrome')) return '#4285f4';
    if (s.includes('settings') || s.includes('windows') || s.includes('snipping')) return '#339af0';
    if (s.includes('dynamic isle')) return 'var(--island-accent)';
    const palette = ['#e64980', '#7950f2', '#228be6', '#12b886', '#fab005', '#fd7e14'];
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return palette[h % palette.length];
  }

  function hideMainBarNotifPopup() {
    clearTimeout(notifPopupTimer);
    notifPopupActive = false;
    islandEl.classList.remove('has-notif-popup');
    const pop = document.getElementById('miniNotifPopup');
    if (pop) pop.classList.add('hidden');
  }

  function showMainBarNotifPopup(item) {
    if (focusModeOn || !item) return;
    const pop = document.getElementById('miniNotifPopup');
    const iconEl = document.getElementById('miniNotifIcon');
    const appEl = document.getElementById('miniNotifApp');
    const txtEl = document.getElementById('miniNotifText');
    if (!pop || !iconEl || !appEl || !txtEl) return;

    const appName = item.app || 'Dynamic Isle';
    iconEl.textContent = appName.trim().slice(0, 1).toUpperCase() || '!';
    iconEl.style.background = getAppBadgeColor(appName);
    appEl.textContent = appName;
    const contentText = [item.title, item.body].filter(Boolean).join(' — ');
    txtEl.textContent = contentText || 'New notification';

    pop.classList.remove('hidden');
    notifPopupActive = true;
    if (!expanded) {
      islandEl.classList.add('has-notif-popup');
    }
    clearTimeout(notifPopupTimer);
    notifPopupTimer = setTimeout(hideMainBarNotifPopup, 4500);
  }

  function normalizeNotif(n) {
    const rawApp = n?.app ? String(n.app).trim() : 'Dynamic Isle';
    return {
      id: n?.id || ('local-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
      app: rawApp,
      title: String(n?.title || '').trim(),
      body: String(n?.body || '').trim(),
      tab: n?.tab || null,
      ts: n?.ts || Date.now(),
    };
  }

  function renderNotifications() {
    const list = config?.notifications || [];
    const emptyEl = document.getElementById('notifEmpty');
    const wrapEl = document.getElementById('notifListWrap');
    const listEl = document.getElementById('notifList');
    const badge = document.getElementById('notifBadge');

    badge.classList.toggle('hidden', list.length === 0);
    if (list.length === 0) {
      emptyEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');
    listEl.innerHTML = '';
    list.forEach((raw) => {
      const n = normalizeNotif(raw);
      const row = document.createElement('div');
      row.className = 'notif-card';
      const initial = n.app.slice(0, 1).toUpperCase() || '!';
      const hasTitle = Boolean(n.title && n.title.toLowerCase() !== n.app.toLowerCase());
      const contentHtml = n.body
        ? `<div class="notif-body">${escapeHtml(n.body)}</div>`
        : '';
      const titleHtml = hasTitle
        ? `<div class="${n.body ? 'notif-title' : 'notif-body'}">${escapeHtml(n.title)}</div>`
        : '';

      row.innerHTML = `
        <div class="notif-app-ico" style="background:${getAppBadgeColor(n.app)}">${escapeHtml(initial)}</div>
        <div class="notif-card-main">
          <div class="notif-meta-row">
            <span class="notif-app-name">${escapeHtml(n.app)}</span>
            <span class="notif-time">${formatClock(n.ts)}</span>
          </div>
          ${titleHtml}
          ${contentHtml}
        </div>
        <button class="notif-dismiss" title="Dismiss">${SVG_CLOSE}</button>
      `;
      row.querySelector('.notif-dismiss').addEventListener('click', async (e) => {
        e.stopPropagation();
        const remaining = (config?.notifications || []).filter((x) => x.id !== n.id);
        const dismissed = Array.from(new Set([...(config?.dismissedNotifIds || []), String(n.id)])).slice(-60);
        config = await api.updateConfig({ notifications: remaining, dismissedNotifIds: dismissed });
        renderNotifications();
      });
      row.addEventListener('click', () => {
        if (n.tab) switchTab(n.tab);
      });
      listEl.appendChild(row);
    });
  }

  async function addNotification(title, body, tab = null, extra = {}) {
    const item = normalizeNotif({ ...extra, title, body, tab });
    const dismissed = new Set(config?.dismissedNotifIds || []);
    if (dismissed.has(String(item.id))) return;
    if ((config?.notifications || []).some((x) => x.id === item.id)) return;
    if (focusModeOn) return;
    const next = [item, ...(config?.notifications || [])].slice(0, 25);
    config = await api.updateConfig({ notifications: next });
    renderNotifications();
    showMainBarNotifPopup(item);
  }

  async function syncSystemNotifications(items) {
    if (!Array.isArray(items) || items.length === 0) return;
    const dismissed = new Set(config?.dismissedNotifIds || []);
    const existing = config?.notifications || [];
    const seen = new Set(existing.map((x) => x.id));
    const additions = items
      .map(normalizeNotif)
      .filter((x) => !dismissed.has(String(x.id)) && !seen.has(x.id));
    if (additions.length === 0) return;
    const merged = [...existing, ...additions]
      .sort((a, b) => (b.ts || 0) - (a.ts || 0))
      .slice(0, 25);
    config = await api.updateConfig({ notifications: merged });
    renderNotifications();
  }

  document.getElementById('btnClearNotifs').addEventListener('click', async () => {
    const currentIds = (config?.notifications || []).map((x) => String(x.id));
    const dismissed = Array.from(new Set([...(config?.dismissedNotifIds || []), ...currentIds])).slice(-60);
    config = await api.updateConfig({ notifications: [], dismissedNotifIds: dismissed });
    hideMainBarNotifPopup();
    renderNotifications();
  });
  document.getElementById('btnCenterNotif').addEventListener('click', () => switchTab('notifications'));
  api.onNotification((n) => addNotification(n.title, n.body, n.tab || null, n));
  if (api.onNotifSync) api.onNotifSync((items) => syncSystemNotifications(items));

  const SVG_COPY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
  const SVG_CHECK = `<svg viewBox="0 0 24 24" fill="none" stroke="#40c057" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  const SVG_FOLDER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
  const SVG_CLOSE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

  // --- File Shelf ---
  let fileSelectMode = false;
  const selectedFilePaths = new Set();

  function updateFileSelectionUi() {
    const files = config?.files || [];
    const existingSet = new Set(files.map((x) => x.path));
    for (const p of Array.from(selectedFilePaths)) {
      if (!existingSet.has(p)) selectedFilePaths.delete(p);
    }
    const selBtn = document.getElementById('btnSelectFiles');
    const allBtn = document.getElementById('btnSelectAllFiles');
    const dragPill = document.getElementById('btnDragSelected');

    if (files.length === 0) {
      fileSelectMode = false;
      selectedFilePaths.clear();
    }
    selBtn.classList.toggle('active', fileSelectMode);
    selBtn.textContent = fileSelectMode ? 'Done' : 'Select';
    selBtn.classList.toggle('hidden', files.length === 0);
    allBtn.classList.toggle('hidden', !fileSelectMode || files.length === 0);
    allBtn.textContent = selectedFilePaths.size === files.length && files.length > 0 ? 'None' : 'All';

    if (selectedFilePaths.size > 0) {
      dragPill.textContent = `Drag ${selectedFilePaths.size} file${selectedFilePaths.size > 1 ? 's' : ''}`;
      dragPill.classList.remove('hidden');
    } else {
      dragPill.classList.add('hidden');
    }
  }

  function startDragPaths(paths) {
    if (!paths || paths.length === 0) return;
    internalDragOut = true;
    draggingControl = true;
    api.startFileDrag(paths.length === 1 ? paths[0] : paths);
    setTimeout(() => {
      internalDragOut = false;
      draggingControl = false;
    }, 1200);
  }

  function renderFiles() {
    const files = config?.files || [];
    if (api.cacheFileIcons && files.length > 0) {
      api.cacheFileIcons(files.map((x) => x.path));
    }
    const listEl = document.getElementById('fileList');
    const emptyEl = document.getElementById('fileEmpty');
    listEl.innerHTML = '';
    emptyEl.classList.toggle('hidden', files.length > 0);
    updateFileSelectionUi();

    files.forEach((f, idx) => {
      const isSelected = selectedFilePaths.has(f.path);
      const card = document.createElement('div');
      card.className = 'list-item file-card' + (fileSelectMode ? ' selecting' : '') + (isSelected ? ' selected' : '');
      card.draggable = true;
      card.innerHTML = `
        ${fileSelectMode ? `<span class="file-select-check">${isSelected ? '✓' : ''}</span>` : ''}
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(f.name)}</div>
          <div class="list-item-sub">${formatSize(f.size)} · ${fileSelectMode ? (isSelected ? 'Selected — drag out' : 'Click to select') : 'Drag out or click'}</div>
        </div>
        <div class="file-card-btns">
          <button class="ico-btn btn-copy-file" title="Copy file (Ctrl+V anywhere)">${SVG_COPY}</button>
          <button class="ico-btn btn-rev" title="Show in folder">${SVG_FOLDER}</button>
          <button class="ico-btn btn-rm" title="Remove">${SVG_CLOSE}</button>
        </div>
      `;
      card.addEventListener('dragstart', (e) => {
        e.preventDefault();
        if (selectedFilePaths.size > 0 && (selectedFilePaths.has(f.path) || fileSelectMode)) {
          if (!selectedFilePaths.has(f.path)) {
            selectedFilePaths.add(f.path);
            renderFiles();
          }
          startDragPaths(Array.from(selectedFilePaths));
        } else {
          startDragPaths([f.path]);
        }
      });
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-copy-file')) {
          const toCopy = selectedFilePaths.size > 0 && selectedFilePaths.has(f.path)
            ? Array.from(selectedFilePaths)
            : f.path;
          api.sendNative('copy_file_drop', toCopy);
          const b = e.target.closest('.btn-copy-file');
          b.innerHTML = SVG_CHECK;
          setTimeout(() => (b.innerHTML = SVG_COPY), 1200);
        } else if (e.target.closest('.btn-rev')) {
          api.showInFolder(f.path);
        } else if (e.target.closest('.btn-rm')) {
          selectedFilePaths.delete(f.path);
          const next = files.filter((_, i) => i !== idx);
          api.updateConfig({ files: next }).then((c) => {
            config = c;
            renderFiles();
          });
        } else if (fileSelectMode) {
          if (selectedFilePaths.has(f.path)) selectedFilePaths.delete(f.path);
          else selectedFilePaths.add(f.path);
          renderFiles();
        } else {
          api.openPath(f.path);
        }
      });
      listEl.appendChild(card);
    });
  }

  async function addFilesToShelf(items) {
    const existing = config?.files || [];
    const merged = [...items, ...existing.filter((e) => !items.some((i) => i.path === e.path))].slice(0, 16);
    config = await api.updateConfig({ files: merged });
    renderFiles();
    addNotification('Files staged', `${items.length} file(s) added to File Shelf`, 'files');
  }

  let pasteBusy = false;
  async function handlePasteToFiles(e) {
    if (pasteBusy) return;
    pasteBusy = true;
    try {
      if (e && e.clipboardData?.files?.length > 0) {
        const directItems = Array.from(e.clipboardData.files)
          .map((f) => ({
            name: f.name,
            path: api.getFilePath(f),
            size: f.size || 0,
            ext: (f.name.split('.').pop() || '').toLowerCase(),
          }))
          .filter((x) => x.path);
        if (directItems.length > 0) {
          await addFilesToShelf(directItems);
          return;
        }
      }
      const items = api.pasteClipboardFiles ? await api.pasteClipboardFiles() : [];
      const pasteBtn = document.getElementById('btnPasteFiles');
      if (items && items.length > 0) {
        await addFilesToShelf(items);
        if (pasteBtn) {
          pasteBtn.textContent = 'Pasted!';
          setTimeout(() => (pasteBtn.textContent = 'Paste'), 1200);
        }
      } else if (pasteBtn) {
        pasteBtn.textContent = 'Empty';
        setTimeout(() => (pasteBtn.textContent = 'Paste'), 1200);
      }
    } finally {
      setTimeout(() => { pasteBusy = false; }, 250);
    }
  }

  document.getElementById('btnPickFiles').addEventListener('click', async () => {
    const items = await api.pickFiles();
    if (items && items.length > 0) addFilesToShelf(items);
  });
  document.getElementById('btnPasteFiles').addEventListener('click', async () => {
    await handlePasteToFiles(null);
  });
  const fileDropZoneEl = document.getElementById('fileDropZone');
  if (fileDropZoneEl) {
    fileDropZoneEl.addEventListener('mousedown', () => {
      if (api.focusWindow) api.focusWindow();
      fileDropZoneEl.focus({ preventScroll: true });
    });
  }
  document.addEventListener('paste', async (e) => {
    if (activeTab !== 'files' || editingInput) return;
    e.preventDefault();
    await handlePasteToFiles(e);
  });
  document.addEventListener('keydown', async (e) => {
    if (activeTab !== 'files' || editingInput) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      await handlePasteToFiles(null);
    }
  });
  document.getElementById('btnSelectFiles').addEventListener('click', () => {
    fileSelectMode = !fileSelectMode;
    if (!fileSelectMode) selectedFilePaths.clear();
    renderFiles();
  });
  document.getElementById('btnSelectAllFiles').addEventListener('click', () => {
    const files = config?.files || [];
    if (selectedFilePaths.size === files.length) {
      selectedFilePaths.clear();
    } else {
      files.forEach((f) => selectedFilePaths.add(f.path));
    }
    renderFiles();
  });
  document.getElementById('btnDragSelected').addEventListener('dragstart', (e) => {
    e.preventDefault();
    if (selectedFilePaths.size > 0) {
      startDragPaths(Array.from(selectedFilePaths));
    }
  });
  document.getElementById('btnClearFiles').addEventListener('click', async () => {
    fileSelectMode = false;
    selectedFilePaths.clear();
    config = await api.updateConfig({ files: [] });
    renderFiles();
  });

  // --- Clipboard History ---
  function renderClipboard() {
    const clips = config?.clipboard || [];
    const listEl = document.getElementById('clipList');
    const emptyEl = document.getElementById('clipEmpty');
    listEl.innerHTML = '';
    emptyEl.classList.toggle('hidden', clips.length > 0);
    clips.forEach((c, idx) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(c.text.replace(/\s+/g, ' ').slice(0, 80))}</div>
          <div class="list-item-sub">${formatClock(c.ts)} · Click to copy</div>
        </div>
        <button class="link-btn">Copy</button>
      `;
      row.addEventListener('click', () => {
        api.sendNative('set_clipboard', c.text);
        row.querySelector('.link-btn').textContent = 'Copied!';
        setTimeout(() => (row.querySelector('.link-btn').textContent = 'Copy'), 1200);
      });
      listEl.appendChild(row);
    });
  }

  api.onClipboard(async (item) => {
    const current = config?.clipboard || [];
    if (current[0]?.text === item.text) return;
    const next = [item, ...current.filter((x) => x.text !== item.text)].slice(0, 20);
    config = await api.updateConfig({ clipboard: next });
    renderClipboard();
  });

  document.getElementById('btnClearClip').addEventListener('click', async () => {
    config = await api.updateConfig({ clipboard: [] });
    renderClipboard();
  });

  // --- Widgets: Calendar, Focus Timer, Weather, System Monitor ---
  function getIsoWeek(dateObj) {
    const tmp = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    return Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  }

  let fullCalOpen = false;
  let fullCalMonthOffset = 0;
  const widgetsGridEl = document.querySelector('.widgets-grid');
  const fullCalViewEl = document.getElementById('fullCalView');

  function setFullCalendar(open) {
    fullCalOpen = Boolean(open);
    islandEl.classList.toggle('full-cal', fullCalOpen);
    widgetsGridEl.classList.toggle('hidden', fullCalOpen);
    fullCalViewEl.classList.toggle('hidden', !fullCalOpen);
    if (fullCalOpen) renderFullCalendar();
  }

  function renderFullCalendar() {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() + fullCalMonthOffset, 1);
    const year = target.getFullYear();
    const month = target.getMonth();
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ];
    document.getElementById('fcalTitle').textContent = `${monthNames[month]} ${year}`;

    const grid = document.getElementById('fcalGrid');
    grid.innerHTML = '';

    // Header row: Wk + S M T W T F S
    ['Wk', 'S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((lbl) => {
      const hd = document.createElement('div');
      hd.className = 'fcal-hd';
      hd.textContent = lbl;
      grid.appendChild(hd);
    });

    const firstDow = target.getDay();
    const startDate = new Date(year, month, 1 - firstDow);

    for (let row = 0; row < 6; row++) {
      const rowMonday = new Date(startDate);
      rowMonday.setDate(startDate.getDate() + row * 7 + 1);
      const wkCell = document.createElement('div');
      wkCell.className = 'fcal-wk';
      wkCell.textContent = `W${getIsoWeek(rowMonday)}`;
      grid.appendChild(wkCell);

      for (let col = 0; col < 7; col++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + row * 7 + col);
        const cell = document.createElement('div');
        const isOther = d.getMonth() !== month;
        const isToday = d.toDateString() === now.toDateString();
        cell.className = 'fcal-cell' + (isOther ? ' other' : '') + (isToday ? ' today' : '');
        cell.textContent = d.getDate();
        grid.appendChild(cell);
      }
    }
  }

  document.getElementById('calWeek').addEventListener('click', () => {
    fullCalMonthOffset = 0;
    setFullCalendar(true);
  });
  document.getElementById('btnFcalPrev').addEventListener('click', () => {
    fullCalMonthOffset -= 1;
    renderFullCalendar();
  });
  document.getElementById('btnFcalNext').addEventListener('click', () => {
    fullCalMonthOffset += 1;
    renderFullCalendar();
  });
  document.getElementById('btnFcalToday').addEventListener('click', () => {
    fullCalMonthOffset = 0;
    renderFullCalendar();
  });
  document.getElementById('btnFcalClose').addEventListener('click', () => {
    setFullCalendar(false);
  });

  function renderCalendar() {
    const now = new Date();
    const dows = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    document.getElementById('calDate').textContent = now.getDate();
    document.getElementById('calDow').textContent = dows[now.getDay()];
    document.getElementById('calMonth').textContent = months[now.getMonth()];

    const weekNo = getIsoWeek(now);
    document.getElementById('calWeek').textContent = `Week ${weekNo}`;

    const strip = document.getElementById('calStrip');
    strip.innerHTML = '';
    const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const sunday = new Date(now);
    sunday.setDate(now.getDate() - now.getDay());
    for (let i = 0; i < 7; i++) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);
      const isToday = d.toDateString() === now.toDateString();
      const cell = document.createElement('div');
      cell.className = 'cal-cell' + (isToday ? ' today' : '');
      cell.innerHTML = `<span class="dow">${letters[i]}</span><span class="num">${d.getDate()}</span>`;
      strip.appendChild(cell);
    }
    if (fullCalOpen) renderFullCalendar();
  }

  // Focus Timer
  let focusMins = 25;
  let breakMins = 5;
  let focusRemaining = 25 * 60;
  let focusRunning = false;
  let focusHasStarted = false;
  let focusPhase = 'focus'; // 'focus' | 'break'
  let focusInterval = null;

  const focusBorderSvg = document.getElementById('focusBorderSvg');
  const focusBorderTrackL = document.getElementById('focusBorderTrackL');
  const focusBorderTrackR = document.getElementById('focusBorderTrackR');
  const focusBorderProgL = document.getElementById('focusBorderProgL');
  const focusBorderProgR = document.getElementById('focusBorderProgR');

  function updateFocusBorderProgress(ratio) {
    if (!focusBorderSvg || !focusBorderProgL || !focusBorderProgR) return;
    if (!focusHasStarted) {
      focusBorderSvg.classList.add('hidden');
      return;
    }
    focusBorderSvg.classList.remove('hidden');

    const w = islandEl.clientWidth;
    const h = islandEl.clientHeight;
    if (w <= 8 || h <= 8) return;

    const cs = getComputedStyle(islandEl);
    const rawR = parseFloat(cs.borderBottomLeftRadius) || 18;
    const p = 1.5;
    const r = Math.max(p + 1, Math.min(rawR, h - p - 1, w / 2 - p - 1));
    const rx = Math.max(1, r - p);
    const midX = w / 2;

    // U-shaped border paths from bottom-center outward to left-top and right-top (never along top edge)
    const dLeft = `M ${midX.toFixed(1)},${(h - p).toFixed(1)} L ${r.toFixed(1)},${(h - p).toFixed(1)} A ${rx.toFixed(1)},${rx.toFixed(1)} 0 0 1 ${p},${(h - r).toFixed(1)} L ${p},0`;
    const dRight = `M ${midX.toFixed(1)},${(h - p).toFixed(1)} L ${(w - r).toFixed(1)},${(h - p).toFixed(1)} A ${rx.toFixed(1)},${rx.toFixed(1)} 0 0 0 ${(w - p).toFixed(1)},${(h - r).toFixed(1)} L ${(w - p).toFixed(1)},0`;

    focusBorderTrackL.setAttribute('d', dLeft);
    focusBorderTrackR.setAttribute('d', dRight);
    focusBorderProgL.setAttribute('d', dLeft);
    focusBorderProgR.setAttribute('d', dRight);

    const lenL = focusBorderProgL.getTotalLength();
    const lenR = focusBorderProgR.getTotalLength();
    const clamped = Math.max(0, Math.min(1, ratio));
    focusBorderProgL.style.strokeDasharray = `${(lenL * clamped).toFixed(2)} ${(lenL + 4).toFixed(2)}`;
    focusBorderProgR.style.strokeDasharray = `${(lenR * clamped).toFixed(2)} ${(lenR + 4).toFixed(2)}`;
    focusBorderProgL.style.opacity = clamped > 0 ? '1' : '0';
    focusBorderProgR.style.opacity = clamped > 0 ? '1' : '0';
  }

  function getCurrentFocusRatio() {
    const total = (focusPhase === 'focus' ? focusMins : breakMins) * 60;
    return Math.max(0, Math.min(1, focusRemaining / Math.max(1, total)));
  }

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (focusHasStarted) updateFocusBorderProgress(getCurrentFocusRatio());
    });
    ro.observe(islandEl);
  }
  islandEl.addEventListener('transitionend', (e) => {
    if (focusHasStarted && (e.propertyName === 'width' || e.propertyName === 'height' || e.propertyName === 'border-radius')) {
      updateFocusBorderProgress(getCurrentFocusRatio());
    }
  });

  function renderFocusTimer() {
    const ratio = getCurrentFocusRatio();
    const circ = 113.1;
    const ringEl = document.getElementById('focusRingFg');
    ringEl.style.strokeDasharray = `${(circ * ratio).toFixed(2)} ${circ}`;
    ringEl.style.strokeDashoffset = '0';
    ringEl.style.opacity = ratio > 0 ? '1' : '0';

    const txt = formatTime(focusRemaining);
    document.getElementById('focusTimeTxt').textContent = txt;
    document.getElementById('focusPhaseLabel').textContent = focusPhase === 'focus' ? 'Focus timer' : 'Break timer';
    document.getElementById('focusSpecLabel').textContent = `${focusMins} + ${breakMins} min`;
    document.getElementById('focusPlayIcon').classList.toggle('hidden', focusRunning);
    document.getElementById('focusPauseIcon').classList.toggle('hidden', !focusRunning);
    miniTimer.textContent = txt;
    miniTimer.classList.toggle('hidden', !focusHasStarted);
    updateFocusBorderProgress(ratio);
  }

  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      [523.25, 659.25, 783.99].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.12 + 0.45);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.12);
        osc.stop(ctx.currentTime + idx * 0.12 + 0.5);
      });
    } catch {}
  }

  document.getElementById('btnFocusPlay').addEventListener('click', () => {
    focusRunning = !focusRunning;
    if (focusRunning) {
      focusHasStarted = true;
      clearInterval(focusInterval);
      focusInterval = setInterval(() => {
        if (!focusRunning) return;
        focusRemaining--;
        if (focusRemaining <= 0) {
          chime();
          if (focusPhase === 'focus') {
            addNotification('Focus session complete', `Time for a ${breakMins} min break!`, 'widgets');
            focusPhase = 'break';
            focusRemaining = breakMins * 60;
          } else {
            addNotification('Break complete', 'Ready for another focus sprint.', 'widgets');
            focusPhase = 'focus';
            focusRemaining = focusMins * 60;
            focusRunning = false;
            focusHasStarted = false;
            clearInterval(focusInterval);
          }
        }
        renderFocusTimer();
      }, 1000);
    } else {
      clearInterval(focusInterval);
    }
    renderFocusTimer();
  });

  document.getElementById('btnFocusMinus').addEventListener('click', () => {
    focusMins = Math.max(5, focusMins - 5);
    if (!focusRunning && !focusHasStarted && focusPhase === 'focus') focusRemaining = focusMins * 60;
    api.updateConfig({ focusMinutes: focusMins });
    renderFocusTimer();
  });
  document.getElementById('btnFocusPlus').addEventListener('click', () => {
    focusMins = Math.min(90, focusMins + 5);
    if (!focusRunning && !focusHasStarted && focusPhase === 'focus') focusRemaining = focusMins * 60;
    api.updateConfig({ focusMinutes: focusMins });
    renderFocusTimer();
  });
  document.getElementById('btnFocusReset').addEventListener('click', () => {
    focusRunning = false;
    focusHasStarted = false;
    clearInterval(focusInterval);
    focusPhase = 'focus';
    focusRemaining = focusMins * 60;
    renderFocusTimer();
  });

  // Weather
  async function refreshWeather() {
    const w = await api.getWeather(config?.weatherCity || '');
    const toUnit = (c) => (config?.tempUnit === 'F' ? Math.round((c * 9) / 5 + 32) : c);
    document.getElementById('weatherTemp').textContent = `${toUnit(w.temp)}°`;
    document.getElementById('weatherCond').textContent = w.condition;
    document.getElementById('weatherHL').textContent = `H ${toUnit(w.high)}°  L ${toUnit(w.low)}°`;
  }
  document.getElementById('weatherCard').addEventListener('click', refreshWeather);

  // Sparkline Drawing
  function drawSparkline(canvasId, data, color) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - 2 - (Math.max(0, Math.min(100, v)) / 100) * (h - 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // --- Quick Controls Sliders & Tiles ---
  function setupVerticalSlider(elId, fillId, pctId, onCommit) {
    const el = document.getElementById(elId);
    const fill = document.getElementById(fillId);
    const pctEl = document.getElementById(pctId);
    let lastSend = 0;

    function applyFromPointer(e) {
      const rect = el.getBoundingClientRect();
      const ratio = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const val = Math.round(ratio * 100);
      el.dataset.val = val;
      fill.style.height = `${val}%`;
      pctEl.textContent = `${val}%`;
      const now = performance.now();
      if (now - lastSend > 55) {
        lastSend = now;
        onCommit(val);
      }
    }

    el.addEventListener('pointerdown', (e) => {
      draggingControl = true;
      el.setPointerCapture(e.pointerId);
      applyFromPointer(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (draggingControl) applyFromPointer(e);
    });
    el.addEventListener('pointerup', (e) => {
      if (draggingControl) {
        applyFromPointer(e);
        onCommit(Number(el.dataset.val));
        draggingControl = false;
      }
    });
  }

  setupVerticalSlider('brightSlider', 'brightFill', 'brightPct', (v) =>
    api.sendNative('set_brightness', v)
  );
  setupVerticalSlider('volSlider', 'volFill', 'volPct', (v) =>
    api.sendNative('set_volume', v)
  );

  document.getElementById('tileWifi').addEventListener('click', () => {
    api.sendNative('open_ms_settings', 'ms-settings:network-wifi');
  });
  document.getElementById('tileBt').addEventListener('click', () => {
    api.sendNative('open_ms_settings', 'ms-settings:bluetooth');
  });
  document.getElementById('tileNight').addEventListener('click', () => {
    nightLightLocal = !nightLightLocal;
    api.sendNative('set_night_light', nightLightLocal);
    api.setDisplayWarmth(nightLightLocal);
    updateNightTile(nightLightLocal);
  });
  document.getElementById('tileFocus').addEventListener('click', () => {
    focusModeOn = !focusModeOn;
    const tile = document.getElementById('tileFocus');
    tile.classList.toggle('active-accent', focusModeOn);
    document.getElementById('focusSub').textContent = focusModeOn ? 'On' : 'Off';
  });
  document.getElementById('tileMute').addEventListener('click', () => {
    const nextMute = !(telemetry?.muted);
    api.sendNative('set_mute', nextMute);
    if (telemetry) telemetry.muted = nextMute;
    updateMuteTile(nextMute);
  });
  document.getElementById('tileBat').addEventListener('click', () => {
    api.sendNative('open_ms_settings', 'ms-settings:powersleep');
  });

  document.querySelectorAll('#powerSeg .pseg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll('#powerSeg .pseg-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.mode === mode)
      );
      api.sendNative('set_power_mode', mode);
    });
  });

  function updateNightTile(on) {
    document.getElementById('tileNight').classList.toggle('active-amber', on);
    document.getElementById('nightSub').textContent = on ? 'On' : 'Off';
  }

  function updateMuteTile(muted) {
    document.getElementById('tileMute').classList.toggle('active-accent', muted);
    document.getElementById('muteSub').textContent = muted ? 'Muted' : 'Sound on';
  }

  // --- Telemetry Stream ---
  api.onTelemetry((t) => {
    telemetry = t;
    cpuHist.push(t.cpu); cpuHist.shift();
    gpuHist.push(t.gpu); gpuHist.shift();
    ramHist.push(t.ram); ramHist.shift();

    document.getElementById('valCpu').textContent = `${t.cpu}%`;
    document.getElementById('valGpu').textContent = `${t.gpu}% ${t.gpu_temp}°`;
    document.getElementById('valRam').textContent = `${t.ram}%`;
    document.getElementById('valNetRx').textContent = `↓ ${formatBytesRate(t.net_rx)}`;
    document.getElementById('valNetTx').textContent = `↑ ${formatBytesRate(t.net_tx)}`;

    drawSparkline('sparkCpu', cpuHist, '#c084fc');
    drawSparkline('sparkGpu', gpuHist, '#60a5fa');
    drawSparkline('sparkRam', ramHist, '#fb923c');

    if (!draggingControl) {
      document.getElementById('brightFill').style.height = `${t.brightness}%`;
      document.getElementById('brightPct').textContent = `${t.brightness}%`;
      document.getElementById('volFill').style.height = `${t.volume}%`;
      document.getElementById('volPct').textContent = `${t.volume}%`;
    }

    const wifiOn = t.wifi?.on !== false;
    document.getElementById('tileWifi').classList.toggle('active-blue', wifiOn);
    document.getElementById('wifiSub').textContent = t.wifi?.connected
      ? (t.wifi.ssid || 'On')
      : wifiOn ? 'On' : 'Off';

    document.getElementById('tileBt').classList.toggle('active-blue', Boolean(t.bluetooth));
    document.getElementById('btSub').textContent = t.bluetooth ? 'On' : 'Off';

    nightLightLocal = Boolean(t.night_light);
    updateNightTile(nightLightLocal);
    updateMuteTile(Boolean(t.muted));

    document.getElementById('batPct').textContent = `${t.battery}%`;
    document.getElementById('batSub').textContent = t.plugged ? 'Plugged in' : 'On battery';

    document.querySelectorAll('#powerSeg .pseg-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.mode === t.power_mode)
    );

    renderAudioDevices(t.audio_devices || []);

    // External SMTC / Active System Audio History Stack sync
    const incomingHist =
      Array.isArray(t.smtc_history) && t.smtc_history.length > 0
        ? t.smtc_history
        : t.smtc && t.smtc.title
          ? [t.smtc]
          : [];

    if (config?.mediaSource !== 'builtin' && incomingHist.length > 0 && !audio.isPlaying) {
      soundHistory = incomingHist;
      const top = soundHistory[0];
      if (top && top.status === 'Playing' && top.app !== lastTopPlayingApp && !isSwipingSound) {
        lastTopPlayingApp = top.app || '';
        selectedSoundIndex = 0;
      }
      if (selectedSoundIndex >= soundHistory.length) {
        selectedSoundIndex = 0;
      }
      applyHistoryItem(soundHistory[selectedSoundIndex]);
    } else if (incomingHist.length === 0 && smtcOverride) {
      soundHistory = [];
      selectedSoundIndex = 0;
      smtcOverride = null;
      renderMusic(audio.getState());
    }
  });

  // --- App Launcher ---
  function getAppSvg(app) {
    const ic = app.icon || 'app';
    if (ic === 'folder') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
    if (ic === 'settings') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
    if (ic === 'terminal') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`;
    if (ic === 'calc') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><path d="M8 10h2M14 10h2M8 14h2M14 14h2M8 18h2M14 18h2"/></svg>`;
    if (ic === 'note') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
    if (ic === 'activity') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
    if (ic === 'palette') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="10" cy="9" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/><circle cx="9" cy="14" r="1" fill="currentColor"/></svg>`;
    if (ic === 'scissors') return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`;
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3"/></svg>`;
  }

  function renderApps(filter = '') {
    const grid = document.getElementById('appsGrid');
    const q = filter.trim().toLowerCase();
    const list = (appsCache || []).filter((a) => !q || a.name.toLowerCase().includes(q));
    grid.innerHTML = '';
    list.forEach((app) => {
      const btn = document.createElement('button');
      btn.className = 'app-card';
      btn.innerHTML = `
        <span class="app-dot" style="background:${app.color || '#5c7cfa'}">${getAppSvg(app)}</span>
        <span class="app-name">${escapeHtml(app.name)}</span>
      `;
      btn.addEventListener('click', () => {
        api.sendNative('launch_app', app.target);
      });
      grid.appendChild(btn);
    });
  }

  document.getElementById('appSearch').addEventListener('input', (e) => renderApps(e.target.value));
  api.onApps((apps) => {
    appsCache = apps || [];
    renderApps(document.getElementById('appSearch').value);
  });

  // --- Quick Notes ---
  const notesArea = document.getElementById('notesArea');
  let noteSaveTimer = null;
  notesArea.addEventListener('input', () => {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => api.updateConfig({ notes: notesArea.value }), 300);
  });
  document.getElementById('btnCopyNotes').addEventListener('click', () => {
    api.sendNative('set_clipboard', notesArea.value);
  });
  document.getElementById('btnClearNotes').addEventListener('click', () => {
    notesArea.value = '';
    api.updateConfig({ notes: '' });
  });

  // --- Audio Devices ---
  function renderAudioDevices(devices) {
    const listEl = document.getElementById('audioDevicesList');
    if (listEl.dataset.count === String(devices.length)) return;
    listEl.dataset.count = String(devices.length);
    listEl.innerHTML = '';
    devices.forEach((dev, i) => {
      const row = document.createElement('div');
      row.className = 'list-item';
      row.innerHTML = `
        <div class="list-item-main">
          <div class="list-item-title">${escapeHtml(dev)}</div>
          <div class="list-item-sub">${i === 0 ? 'Active endpoint' : 'Available output'}</div>
        </div>
        <span class="ico-btn" style="pointer-events:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></span>
      `;
      row.addEventListener('click', () => api.sendNative('open_ms_settings', 'ms-settings:sound'));
      listEl.appendChild(row);
    });
  }
  document.getElementById('btnSoundSettings').addEventListener('click', () =>
    api.sendNative('open_ms_settings', 'ms-settings:sound')
  );

  // --- Updates ---
  const GITHUB_REPO = 'https://github.com/Uzair37512/Dynamic-Isle-for-Windows';
  let currentUpdateState = {
    available: false,
    currentVersion: '1.0.0',
    latestVersion: '1.0.0',
    title: 'Update coming soon',
    notes: '',
    url: GITHUB_REPO,
    repoUrl: GITHUB_REPO,
  };

  function renderUpdateStatus(st) {
    if (!st) return;
    currentUpdateState = st;
    const card = document.getElementById('updateCard');
    const titleEl = document.getElementById('updateTitle');
    const subEl = document.getElementById('updateSub');
    const notesEl = document.getElementById('updateNotes');
    const btnPrimary = document.getElementById('btnOpenUpdate');
    const btnRepoSec = document.getElementById('btnOpenRepoSecondary');
    const badge = document.getElementById('updateBadge');

    if (badge) badge.classList.toggle('hidden', !st.available);
    if (card) card.classList.toggle('has-update', Boolean(st.available));

    if (st.available) {
      if (titleEl) titleEl.textContent = `Update available (${st.title || 'v' + st.latestVersion})`;
      if (subEl) subEl.textContent = `v${st.latestVersion} is ready on GitHub (installed v${st.currentVersion}).`;
      if (notesEl) {
        notesEl.textContent = st.notes || '';
        notesEl.classList.toggle('hidden', !st.notes);
      }
      if (btnPrimary) btnPrimary.textContent = 'Download Update on GitHub ↗';
      if (btnRepoSec) btnRepoSec.classList.toggle('hidden', (st.url || GITHUB_REPO) === (st.repoUrl || GITHUB_REPO));
    } else {
      if (titleEl) titleEl.textContent = 'Update coming soon';
      if (subEl) subEl.textContent = `Current version v${st.currentVersion || '1.0.0'} — up to date.`;
      if (notesEl) notesEl.classList.add('hidden');
      if (btnPrimary) btnPrimary.textContent = 'GitHub Repo ↗';
      if (btnRepoSec) btnRepoSec.classList.add('hidden');
    }
  }

  document.getElementById('btnOpenUpdate').addEventListener('click', () => {
    api.openSite({ url: currentUpdateState.url || GITHUB_REPO });
  });
  document.getElementById('btnOpenRepoSecondary').addEventListener('click', () => {
    api.openSite({ url: currentUpdateState.repoUrl || GITHUB_REPO });
  });
  document.getElementById('btnCheckUpdate').addEventListener('click', async () => {
    const btn = document.getElementById('btnCheckUpdate');
    btn.textContent = 'Checking...';
    try {
      const st = api.checkForUpdate ? await api.checkForUpdate() : null;
      if (st) renderUpdateStatus(st);
    } finally {
      btn.textContent = 'Check now';
    }
  });
  if (api.onUpdateStatus) {
    api.onUpdateStatus((st) => renderUpdateStatus(st));
  }

  // --- Config Apply & Init ---
  function applyConfig(cfg) {
    config = cfg;
    window.applyIslandTheme(document.documentElement, cfg);
    ambientGlow.style.background = window.resolveIslandGlow(cfg);
    document.getElementById('btnPin').classList.toggle('pinned', Boolean(cfg.pinned));
    if (cfg.pinned && !expanded) setExpanded(true);

    const browserNames = {
      brave: 'Brave',
      chrome: 'Chrome',
      edge: 'Edge',
      firefox: 'Firefox',
      opera: 'Opera',
      default: 'your browser',
    };
    const bLabel = browserNames[cfg.browser || 'default'] || 'your browser';
    if (braveSearchInput) {
      braveSearchInput.placeholder = `Search Google or enter URL in ${bLabel}...`;
    }
    const goBtn = document.querySelector('#braveSearchForm .brave-go-btn');
    if (goBtn) goBtn.title = `Open in ${bLabel}`;

    focusMins = cfg.focusMinutes || 25;
    breakMins = cfg.breakMinutes || 5;
    if (!focusRunning && !focusHasStarted) focusRemaining = focusMins * 60;
    notesArea.value = cfg.notes || '';

    renderSites();
    renderNotifications();
    renderFiles();
    renderClipboard();
    renderFocusTimer();
    renderMusic(audio.getState());
  }

  api.onConfigChanged((cfg) => applyConfig(cfg));
  api.onExpandRequest((tab) => {
    if (tab) {
      setExpanded(true, tab);
    } else {
      setExpanded(!expanded);
    }
  });

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatClock(ts) {
    const d = new Date(ts || Date.now());
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  (async () => {
    const cfg = await api.getConfig();
    applyConfig(cfg);
    renderCalendar();
    setInterval(renderCalendar, 60000);
    refreshWeather();
    setInterval(refreshWeather, 600000);
    const apps = await api.getCachedApps();
    if (apps && apps.length) {
      appsCache = apps;
      renderApps();
    }
    if (api.checkForUpdate) {
      api.checkForUpdate().then((st) => { if (st) renderUpdateStatus(st); }).catch(() => {});
    }
  })();
})();
