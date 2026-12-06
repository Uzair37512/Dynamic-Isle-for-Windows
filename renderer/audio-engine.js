class IslandAudioEngine {
  constructor() {
    this.tracks = [
      {
        id: 'self-aware',
        title: 'Self Aware',
        artist: 'Temper City',
        duration: 180, // 3:00 -> 0:22 / -2:38
        source: 'spotify',
        bpm: 108,
        chords: [
          [220.0, 261.63, 329.63, 392.0],
          [174.61, 220.0, 261.63, 349.23],
          [196.0, 246.94, 293.66, 392.0],
          [164.81, 196.0, 246.94, 329.63],
        ],
        artType: 'eye',
        glow: 'transparent',
      },
      {
        id: 'neon-harbor',
        title: 'Neon Harbor',
        artist: 'Kavi Rao',
        duration: 213, // 3:33 -> 1:38 / -1:55
        source: 'builtin',
        bpm: 96,
        chords: [
          [261.63, 329.63, 392.0, 493.88],
          [220.0, 261.63, 329.63, 440.0],
          [174.61, 220.0, 261.63, 392.0],
          [196.0, 246.94, 293.66, 349.23],
        ],
        artType: 'sunset',
        glow: 'linear-gradient(135deg, rgba(217,70,239,0.45), rgba(245,158,11,0.38))',
      },
      {
        id: 'midnight-glass',
        title: 'Midnight Glass',
        artist: 'Solis',
        duration: 168,
        source: 'builtin',
        bpm: 88,
        chords: [
          [196.0, 233.08, 293.66, 349.23],
          [174.61, 207.65, 261.63, 311.13],
          [155.56, 196.0, 233.08, 293.66],
          [146.83, 174.61, 220.0, 261.63],
        ],
        artType: 'aurora',
        glow: 'linear-gradient(135deg, rgba(56,189,248,0.42), rgba(139,92,246,0.42))',
      },
    ];

    this.index = 0;
    this.isPlaying = false;
    this.currentTime = 22;
    this.volume = 0.7;
    this.ctx = null;
    this.masterGain = null;
    this.audioEl = new Audio();
    this.audioEl.volume = this.volume;
    this.audioEl.addEventListener('ended', () => this.next());
    this.audioEl.addEventListener('timeupdate', () => {
      if (this.currentTrack().url) {
        this.currentTime = this.audioEl.currentTime || 0;
        if (this.audioEl.duration && isFinite(this.audioEl.duration)) {
          this.currentTrack().duration = Math.round(this.audioEl.duration);
        }
      }
    });

    this.synthTimer = null;
    this.stepIdx = 0;
    this.bars = [0.45, 0.78, 0.56, 0.32];
    this.onChange = null;
    this._tickHandle = null;
  }

  addLocalTracks(newTracks) {
    if (!Array.isArray(newTracks) || newTracks.length === 0) return;
    for (const t of newTracks) {
      if (!this.tracks.some((x) => x.id === t.id)) {
        this.tracks.push({
          ...t,
          duration: t.duration || 180,
          artType: 'disc',
          glow: 'linear-gradient(135deg, rgba(16,185,129,0.4), rgba(59,130,246,0.4))',
        });
      }
    }
    this.index = this.tracks.length - 1;
    this.currentTime = 0;
    this.play();
  }

  currentTrack() {
    return this.tracks[this.index] || this.tracks[0];
  }

  setVolume(val01) {
    this.volume = Math.max(0, Math.min(1, val01));
    this.audioEl.volume = this.volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.16, this.ctx.currentTime, 0.04);
    }
    this._notify();
  }

  _ensureSynth() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.16;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      this.masterGain.connect(filter);
      filter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _triggerChordStep() {
    if (!this.isPlaying || this.currentTrack().url) return;
    this._ensureSynth();
    const tr = this.currentTrack();
    const chords = tr.chords || [[220, 261.63, 329.63]];
    const chord = chords[this.stepIdx % chords.length];
    const now = this.ctx.currentTime;
    const dur = 60 / (tr.bpm || 100);

    chord.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(i === 0 ? 0.32 : 0.18, now + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur * 1.85);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur * 1.9);
    });

    this.stepIdx++;
  }

  play() {
    this.isPlaying = true;
    const tr = this.currentTrack();
    if (tr.url) {
      if (this.audioEl.src !== tr.url) {
        this.audioEl.src = tr.url;
        this.audioEl.currentTime = this.currentTime || 0;
      }
      this.audioEl.play().catch(() => {});
      this._stopSynthLoop();
    } else {
      this.audioEl.pause();
      this._startSynthLoop();
    }
    this._startTicker();
    this._notify();
  }

  pause() {
    this.isPlaying = false;
    this.audioEl.pause();
    this._stopSynthLoop();
    this._stopTicker();
    this.bars = [0.22, 0.22, 0.22, 0.22];
    this._notify();
  }

  toggle() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  next() {
    this.index = (this.index + 1) % this.tracks.length;
    this.currentTime = 0;
    this.stepIdx = 0;
    if (this.isPlaying) this.play();
    else this._notify();
  }

  prev() {
    if (this.currentTime > 4) {
      this.seek(0);
      return;
    }
    this.index = (this.index - 1 + this.tracks.length) % this.tracks.length;
    this.currentTime = 0;
    this.stepIdx = 0;
    if (this.isPlaying) this.play();
    else this._notify();
  }

  selectTrack(idx) {
    this.index = Math.max(0, Math.min(this.tracks.length - 1, idx));
    this.currentTime = idx === 0 ? 22 : idx === 1 ? 98 : 0;
    this.stepIdx = 0;
    if (this.isPlaying) this.play();
    else this._notify();
  }

  seek(sec) {
    const dur = this.currentTrack().duration || 180;
    this.currentTime = Math.max(0, Math.min(dur, sec));
    if (this.currentTrack().url && isFinite(this.audioEl.duration)) {
      this.audioEl.currentTime = this.currentTime;
    }
    this._notify();
  }

  _startSynthLoop() {
    this._stopSynthLoop();
    this._triggerChordStep();
    const intervalMs = Math.round((60 / (this.currentTrack().bpm || 100)) * 2000);
    this.synthTimer = setInterval(() => this._triggerChordStep(), intervalMs);
  }

  _stopSynthLoop() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  _startTicker() {
    this._stopTicker();
    let last = performance.now();
    this._tickHandle = setInterval(() => {
      if (!this.isPlaying) return;
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      if (!this.currentTrack().url) {
        this.currentTime += dt;
        if (this.currentTime >= this.currentTrack().duration) {
          this.next();
          return;
        }
      }
      const t = now / 180;
      this.bars = [
        0.3 + 0.65 * Math.abs(Math.sin(t * 1.3)),
        0.35 + 0.62 * Math.abs(Math.sin(t * 1.9 + 1.1)),
        0.28 + 0.68 * Math.abs(Math.sin(t * 1.5 + 2.3)),
        0.25 + 0.55 * Math.abs(Math.sin(t * 2.1 + 0.6)),
      ];
      this._notify();
    }, 140);
  }

  _stopTicker() {
    if (this._tickHandle) {
      clearInterval(this._tickHandle);
      this._tickHandle = null;
    }
  }

  getState() {
    const tr = this.currentTrack();
    return {
      index: this.index,
      id: tr.id,
      title: tr.title,
      artist: tr.artist,
      duration: tr.duration,
      currentTime: Math.floor(this.currentTime),
      isPlaying: this.isPlaying,
      source: tr.source,
      artType: tr.artType,
      glow: tr.glow,
      volume: this.volume,
      bars: this.bars,
    };
  }

  _notify() {
    if (typeof this.onChange === 'function') {
      this.onChange(this.getState());
    }
  }
}

window.IslandAudioEngine = IslandAudioEngine;
