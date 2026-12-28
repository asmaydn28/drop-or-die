export type SoundName =
  | 'pistol'
  | 'uzi'
  | 'shotgun'
  | 'rifle'
  | 'rocket'
  | 'sniper'
  | 'punch'
  | 'hit'
  | 'boom'
  | 'death'
  | 'pickup'
  | 'jump'
  | 'land'
  | 'roll'
  | 'throw'
  | 'empty'
  | 'ui'
  | 'tick'
  | 'round'
  | 'win'
  | 'lose'
  | 'lock';

function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Procedural WebAudio arena sound & music engine (zero external files or CDN required).
 * - Stereo arena slapback echo send bus
 * - Layered weapon synthesis (transient crack + sub punch + mechanical bolt/pump foley)
 * - Dynamic 136 BPM D-Phrygian soundtrack (taiko drums, snare rolls, Drop-D bass, brass hits)
 * - Safe master limiter so overlapping explosions never clip
 */
export class SoundEngine {
  private ac: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musBus: GainNode | null = null;
  private revSend: GainNode | null = null;
  private revDelayL: DelayNode | null = null;
  private revDelayR: DelayNode | null = null;
  private revFbL: GainNode | null = null;
  private revFbR: GainNode | null = null;
  private revFilter: BiquadFilterNode | null = null;
  private revMerge: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pendingTimeouts = new Set<ReturnType<typeof setTimeout>>();
  private nextNoteTime = 0;
  private step = 0;
  private bar = 0;
  private intensity = 0.4;
  private enabled = true;
  private musicEnabled = true;
  private volume = 0.9;
  private ready = false;
  private lastPlayed = new Map<SoundName, number>();

  init(): void {
    if (this.ac || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ac = new AudioCtx();
    } catch {
      return;
    }

    // Master limiter / glue compressor
    if (typeof this.ac.createDynamicsCompressor === 'function') {
      const comp = this.ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      comp.connect(this.ac.destination);
      this.compressor = comp;
    }

    this.master = this.ac.createGain();
    this.master.gain.value = this.targetGain();
    this.master.connect(this.compressor ?? this.ac.destination);

    this.sfxBus = this.ac.createGain();
    this.sfxBus.gain.value = 0.95;
    this.sfxBus.connect(this.master);

    this.musBus = this.ac.createGain();
    this.musBus.gain.value = this.targetMusicGain();
    this.musBus.connect(this.master);

    // Lightweight stereo slapback / arena tail bus
    if (
      typeof this.ac.createDelay === 'function' &&
      typeof this.ac.createBiquadFilter === 'function'
    ) {
      const revSend = this.ac.createGain();
      revSend.gain.value = 0.28;

      const revFilter = this.ac.createBiquadFilter();
      revFilter.type = 'lowpass';
      revFilter.frequency.value = 2200;

      const dL = this.ac.createDelay(0.5);
      dL.delayTime.value = 0.078;
      const dR = this.ac.createDelay(0.5);
      dR.delayTime.value = 0.124;

      const fbL = this.ac.createGain();
      fbL.gain.value = 0.3;
      const fbR = this.ac.createGain();
      fbR.gain.value = 0.26;

      const revMerge = this.ac.createGain();
      revMerge.gain.value = 0.48;

      revSend.connect(revFilter);
      revFilter.connect(dL);
      revFilter.connect(dR);

      dL.connect(fbL);
      fbL.connect(dR);
      dR.connect(fbR);
      fbR.connect(dL);

      dL.connect(revMerge);
      dR.connect(revMerge);
      revMerge.connect(this.master);

      this.revSend = revSend;
      this.revFilter = revFilter;
      this.revDelayL = dL;
      this.revDelayR = dR;
      this.revFbL = fbL;
      this.revFbR = fbR;
      this.revMerge = revMerge;
    }

    // Pink-weighted noise buffer for fat punchy gunfire & drums
    const len = Math.floor(this.ac.sampleRate * 1.4);
    const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = clampNum(white * 0.72 + (b0 + b1 + b2) * 0.95, -1, 1);
    }
    this.noise = buf;
    this.ready = true;
    this.nextNoteTime = this.ac.currentTime + 0.04;
    this.timer = setInterval(() => this.sched(), 32);
    this.applyGain();
    this.applyMusicGain();
  }

  isUnlocked(): boolean {
    return Boolean(this.ac && (this.ac.state as string) === 'running');
  }

  unlock(): void {
    if (!this.ac) {
      this.init();
    }
    const ac = this.ac;
    if (!ac) return;
    const state = ac.state as string;
    if (state !== 'running') {
      try {
        void ac
          .resume()
          .then(() => {
            if (this.nextNoteTime < ac.currentTime) {
              this.nextNoteTime = ac.currentTime + 0.04;
            }
            this.applyGain();
            this.applyMusicGain();
          })
          .catch(() => {});
      } catch {
        // ignore resume errors
      }
    }
    try {
      const buf = ac.createBuffer(1, 1, 22050);
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(ac.destination);
      src.onended = () => {
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };
      src.start(0);
    } catch {
      // ignore unlock buffer failure
    }
    if (this.nextNoteTime < ac.currentTime) {
      this.nextNoteTime = ac.currentTime + 0.04;
    }
    this.applyGain();
    this.applyMusicGain();
  }

  resume(): void {
    if (!this.ac) {
      this.init();
      return;
    }
    const state = this.ac.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        void this.ac.resume().catch(() => {});
      } catch {
        // ignore
      }
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.applyGain();
    this.applyMusicGain();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setMusicEnabled(on: boolean): void {
    this.musicEnabled = on;
    if (on && this.ac) {
      this.nextNoteTime = this.ac.currentTime + 0.04;
    }
    this.applyMusicGain();
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  setVolume(vol: number): void {
    this.volume = clampNum(vol, 0, 1);
    this.applyGain();
  }

  getVolume(): number {
    return this.volume;
  }

  setIntensity(v: number): void {
    this.intensity = clampNum(v, 0, 1);
    this.applyMusicGain();
  }

  private targetGain(): number {
    return this.enabled ? 0.96 * this.volume : 0;
  }

  private targetMusicGain(): number {
    if (!this.enabled || !this.musicEnabled || this.intensity <= 0.01) return 0;
    return this.intensity > 0.5 ? 0.28 : 0.14;
  }

  private applyGain(): void {
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(this.targetGain(), this.ac.currentTime, 0.02);
    }
  }

  private applyMusicGain(): void {
    if (this.musBus && this.ac) {
      const target = this.targetMusicGain();
      const tc = target === 0 ? 0.05 : 0.18;
      this.musBus.gain.setTargetAtTime(target, this.ac.currentTime, tc);
    }
  }

  private scheduleDelayed(ms: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.pendingTimeouts.delete(id);
      if (!this.ready || !this.enabled || !this.ac || this.volume <= 0) return;
      fn();
    }, ms);
    this.pendingTimeouts.add(id);
  }

  private connectToSfx(node: AudioNode, pan?: number, reverbSend = 0): () => void {
    const ac = this.ac!;
    const sfx = this.sfxBus!;
    const cleanups: Array<() => void> = [];

    let out: AudioNode = node;
    if (pan !== undefined && typeof ac.createStereoPanner === 'function') {
      const p = ac.createStereoPanner();
      p.pan.value = clampNum(pan, -1, 1);
      node.connect(p);
      out = p;
      cleanups.push(() => {
        try {
          node.disconnect();
          p.disconnect();
        } catch {
          // ignore
        }
      });
    } else {
      cleanups.push(() => {
        try {
          node.disconnect();
        } catch {
          // ignore
        }
      });
    }

    out.connect(sfx);

    if (reverbSend > 0 && this.revSend) {
      const rg = ac.createGain();
      rg.gain.value = clampNum(reverbSend, 0, 1);
      out.connect(rg);
      rg.connect(this.revSend);
      cleanups.push(() => {
        try {
          rg.disconnect();
        } catch {
          // ignore
        }
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }

  private tone(
    f: number,
    f2: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    pan?: number,
    delaySec = 0,
    reverb = 0,
  ): void {
    if (!this.ready || !this.ac || !this.sfxBus) return;
    const t = this.ac.currentTime + delaySec;
    const safeVol = Math.max(0.001, vol);
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f), t);
    if (f2 > 0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    }
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(safeVol, t + Math.min(0.005, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    const cleanupBus = this.connectToSfx(g, pan, reverb);
    o.onended = () => {
      try {
        o.disconnect();
      } catch {
        // ignore
      }
      cleanupBus();
    };
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  private nz(
    dur: number,
    vol: number,
    f: number,
    f2: number,
    type: BiquadFilterType,
    pan?: number,
    q = 1,
    delaySec = 0,
    reverb = 0,
  ): void {
    if (!this.ready || !this.ac || !this.noise || !this.sfxBus) return;
    const t = this.ac.currentTime + delaySec;
    const safeVol = Math.max(0.001, vol);
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const bq = this.ac.createBiquadFilter();
    bq.type = type;
    bq.frequency.setValueAtTime(Math.max(30, f), t);
    if (f2 > 0) {
      bq.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    }
    bq.Q.value = q;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(safeVol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq);
    bq.connect(g);
    const cleanupBus = this.connectToSfx(g, pan, reverb);
    s.onended = () => {
      try {
        s.disconnect();
        bq.disconnect();
      } catch {
        // ignore
      }
      cleanupBus();
    };
    s.start(t, Math.random() * 0.7);
    s.stop(t + dur + 0.03);
  }

  play(name: SoundName, vol = 1, pan = 0, priority = false): void {
    if (!this.enabled || this.volume <= 0) return;
    if (!this.ac) {
      this.init();
    }
    if (!this.ready || !this.ac) return;
    const state = this.ac.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      this.resume();
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!priority) {
      const prev = this.lastPlayed.get(name) ?? 0;
      const minGapMs = name === 'boom' ? 45 : 18;
      if (now - prev < minGapMs) return;
    }
    this.lastPlayed.set(name, now);

    const v = clampNum(vol, 0, name === 'boom' ? 1.0 : 1.25);
    if (v <= 0.02) return;

    const jit = 0.94 + Math.random() * 0.12;
    switch (name) {
      case 'pistol':
        this.nz(0.13, 0.48 * v, 3400 * jit, 480, 'lowpass', pan, 0.9, 0, 0.28);
        this.nz(0.035, 0.34 * v, 5400 * jit, 2100, 'highpass', pan, 1.1);
        this.tone(390 * jit, 72, 0.095, 'triangle', 0.36 * v, pan);
        this.tone(1850 * jit, 1120, 0.028, 'square', 0.06 * v, pan, 0.042);
        break;

      case 'uzi':
        this.nz(0.06, 0.34 * v, 3400 * jit, 920, 'bandpass', pan, 1.1, 0, 0.16);
        this.tone(540 * jit, 160, 0.045, 'sawtooth', 0.2 * v, pan);
        this.tone(2400 * jit, 1600, 0.02, 'triangle', 0.06 * v, pan, 0.018);
        break;

      case 'shotgun':
        this.nz(0.36, 0.68 * v, 2200 * jit, 160, 'lowpass', pan, 0.85, 0, 0.5);
        this.nz(0.07, 0.38 * v, 4400 * jit, 1200, 'highpass', pan, 1.0, 0, 0.24);
        this.tone(152 * jit, 32, 0.28, 'sine', 0.55 * v, pan);
        this.tone(265 * jit, 52, 0.14, 'sawtooth', 0.24 * v, pan);
        // Pump-action "chk-chk"
        this.nz(0.06, 0.24 * v, 1700, 720, 'bandpass', pan, 2.2, 0.22);
        this.nz(0.055, 0.21 * v, 2250, 960, 'bandpass', pan, 2.4, 0.31);
        break;

      case 'rifle':
        this.nz(0.16, 0.52 * v, 3800 * jit, 500, 'lowpass', pan, 0.9, 0, 0.32);
        this.nz(0.042, 0.34 * v, 4900 * jit, 1550, 'highpass', pan, 1.0);
        this.tone(265 * jit, 54, 0.125, 'sawtooth', 0.3 * v, pan);
        this.tone(116 * jit, 40, 0.095, 'sine', 0.28 * v, pan);
        this.tone(1750 * jit, 920, 0.025, 'square', 0.05 * v, pan, 0.046);
        break;

      case 'sniper':
        this.nz(0.5, 0.72 * v, 4800 * jit, 210, 'lowpass', pan, 0.8, 0, 0.78);
        this.nz(0.065, 0.52 * v, 6400 * jit, 1800, 'highpass', pan, 1.2, 0, 0.34);
        this.tone(260 * jit, 36, 0.36, 'sawtooth', 0.38 * v, pan, 0, 0.48);
        this.tone(108 * jit, 26, 0.46, 'sine', 0.5 * v, pan);
        this.nz(0.055, 0.18 * v, 2800, 1100, 'bandpass', pan, 2.8, 0.34);
        break;

      case 'rocket':
        this.nz(0.62, 0.56 * v, 1400 * jit, 170, 'bandpass', pan, 0.7, 0, 0.6);
        this.nz(0.42, 0.3 * v, 320, 1750 * jit, 'bandpass', pan, 1.4, 0.04, 0.4);
        this.tone(195 * jit, 46, 0.46, 'sawtooth', 0.34 * v, pan, 0, 0.32);
        this.tone(98 * jit, 32, 0.34, 'sine', 0.38 * v, pan);
        break;

      case 'punch':
        this.nz(0.11, 0.46 * v, 900, 180, 'lowpass', pan, 1.0, 0, 0.16);
        this.tone(205 * jit, 48, 0.12, 'sine', 0.38 * v, pan);
        this.tone(720 * jit, 220, 0.035, 'triangle', 0.14 * v, pan);
        break;

      case 'hit':
        // Crisp hitmarker ping + meaty thud
        this.tone(1320 * jit, 520, 0.052, 'triangle', 0.28 * v, pan);
        this.tone(390 * jit, 130, 0.062, 'sine', 0.2 * v, pan);
        this.nz(0.04, 0.22 * v, 3400, 1200, 'highpass', pan);
        break;

      case 'boom':
        this.nz(1.05, 0.75 * v, 1600, 44, 'lowpass', pan, 0.85, 0, 0.86);
        this.nz(0.4, 0.38 * v, 3400, 420, 'bandpass', pan, 0.9, 0, 0.54);
        this.tone(118, 22, 0.7, 'sine', 0.65 * v, pan, 0, 0.45);
        this.tone(72, 20, 0.52, 'sawtooth', 0.26 * v, pan);
        break;

      case 'death':
        this.tone(480, 62, 0.48, 'sawtooth', 0.3 * v, pan, 0, 0.42);
        this.tone(240, 48, 0.4, 'triangle', 0.24 * v, pan, 0.03, 0.32);
        this.nz(0.36, 0.28 * v, 1200, 180, 'lowpass', pan, 1.0, 0, 0.28);
        // Satisfying elimination confirmation chime
        this.scheduleDelayed(55, () =>
          this.tone(880, 1318, 0.12, 'triangle', 0.18 * v, 0, 0, 0.35),
        );
        break;

      case 'pickup':
        this.tone(587, 880, 0.08, 'triangle', 0.28 * v, pan, 0, 0.24);
        this.scheduleDelayed(60, () =>
          this.tone(880, 1175, 0.1, 'triangle', 0.25 * v, pan, 0, 0.28),
        );
        this.scheduleDelayed(115, () =>
          this.tone(1175, 1568, 0.1, 'sine', 0.18 * v, pan, 0, 0.3),
        );
        break;

      case 'jump':
        this.tone(250 * jit, 620, 0.09, 'sine', 0.2 * v, pan);
        this.nz(0.045, 0.1 * v, 1500, 620, 'bandpass', pan);
        break;

      case 'land':
        this.nz(0.08, 0.22 * v, 480, 130, 'lowpass', pan);
        this.tone(108 * jit, 45, 0.065, 'sine', 0.18 * v, pan);
        break;

      case 'roll':
        this.nz(0.24, 0.24 * v, 1350, 380, 'bandpass', pan, 1.35, 0, 0.12);
        this.tone(170 * jit, 86, 0.14, 'sine', 0.14 * v, pan);
        break;

      case 'throw':
        this.nz(0.15, 0.26 * v, 1850, 520, 'bandpass', pan, 1.2);
        this.tone(440, 180, 0.09, 'triangle', 0.13 * v, pan);
        break;

      case 'empty':
        this.tone(490, 260, 0.028, 'square', 0.22 * v, pan);
        this.tone(220, 130, 0.032, 'triangle', 0.18 * v, pan, 0.036);
        break;

      case 'ui':
        this.tone(660, 990, 0.05, 'triangle', 0.16, 0, 0, 0.14);
        break;

      case 'tick':
        this.tone(1046, 1318, 0.06, 'triangle', 0.2, 0, 0, 0.22);
        break;

      case 'round':
        [392, 523.25, 659.25, 783.99].forEach((f, i) =>
          this.scheduleDelayed(i * 80, () =>
            this.tone(f, f * 1.08, 0.22, 'triangle', 0.24, 0, 0, 0.36),
          ),
        );
        break;

      case 'win':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
          this.scheduleDelayed(i * 90, () =>
            this.tone(f, f, 0.32, 'triangle', 0.28, 0, 0, 0.45),
          ),
        );
        break;

      case 'lose':
        [392, 311.13, 261.63, 196].forEach((f, i) =>
          this.scheduleDelayed(i * 130, () =>
            this.tone(f, f * 0.92, 0.32, 'sawtooth', 0.2, 0, 0, 0.3),
          ),
        );
        break;

      case 'lock':
        this.tone(1180, 1420, 0.055, 'square', 0.14 * v, pan);
        this.tone(1520, 1760, 0.06, 'triangle', 0.16 * v, pan, 0.07);
        break;
    }
  }

  private sched(): void {
    if (!this.ready || !this.ac || typeof document === 'undefined' || document.hidden) return;
    if (!this.enabled || !this.musicEnabled || this.volume <= 0 || this.intensity <= 0.01) return;
    if ((this.ac.state as string) !== 'running') return;
    const t = this.ac.currentTime;
    const spb = 60 / 136 / 4; // 136 BPM tight 16th-note tactical combat grid
    if (this.nextNoteTime < t) this.nextNoteTime = t + 0.04;
    while (this.nextNoteTime < t + 0.2) {
      this.playBeat(this.step, this.bar, this.nextNoteTime);
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % 4;
      this.nextNoteTime += spb;
    }
  }

  private playBeat(i: number, bar: number, t: number): void {
    if (!this.ac || !this.musBus) return;
    const hot = this.intensity > 0.5;
    // D Phrygian war progression: D -> D -> Eb -> C (tense cinematic military feel)
    const rootSemi = bar === 2 ? 1 : bar === 3 ? -2 : 0;
    const d1Freq = 36.71; // Low Drop-D1

    // 1. Heavy syncopated war-drum / taiko kick
    const kickHit = hot
      ? i === 0 || i === 6 || i === 8 || i === 14 || (bar === 3 && i === 11)
      : i === 0 || i === 8;
    if (kickHit) {
      const o = this.ac.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(hot ? 148 : 118, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.14);
      const bq = this.ac.createBiquadFilter();
      bq.type = 'lowpass';
      bq.frequency.value = hot ? 220 : 155;
      const g = this.ac.createGain();
      const accent = i === 0 || i === 8 ? 1.0 : 0.72;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime((hot ? 0.62 : 0.42) * accent, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(bq);
      bq.connect(g);
      g.connect(this.musBus);
      o.onended = () => {
        try {
          o.disconnect();
          bq.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      o.start(t);
      o.stop(t + 0.25);

      // Subtle low taiko skin thump
      if (this.noise) {
        const ns = this.ac.createBufferSource();
        ns.buffer = this.noise;
        ns.loop = true;
        const nb = this.ac.createBiquadFilter();
        nb.type = 'bandpass';
        nb.frequency.value = hot ? 260 : 190;
        nb.Q.value = 1.4;
        const ng = this.ac.createGain();
        ng.gain.setValueAtTime((hot ? 0.18 : 0.1) * accent, t);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
        ns.connect(nb);
        nb.connect(ng);
        ng.connect(this.musBus);
        ns.onended = () => {
          try {
            ns.disconnect();
            nb.disconnect();
            ng.disconnect();
          } catch {
            // ignore
          }
        };
        ns.start(t, Math.random() * 0.4);
        ns.stop(t + 0.09);
      }
    }

    // 2. Crisp military field snare + ghost roll fills at end of bar 4
    const snareMain = hot && (i === 4 || i === 12);
    const snareGhost =
      hot &&
      ((bar === 1 && (i === 11 || i === 15)) ||
        (bar === 3 && (i === 10 || i === 11 || i === 13 || i === 14 || i === 15)));
    if ((snareMain || snareGhost) && this.noise) {
      const s = this.ac.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'bandpass';
      bq.frequency.value = snareMain ? 1650 : 2100;
      bq.Q.value = snareMain ? 0.9 : 1.6;
      const g = this.ac.createGain();
      const amp = snareMain ? 0.28 : 0.09 + (bar === 3 ? (i - 10) * 0.025 : 0);
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (snareMain ? 0.145 : 0.055));
      s.connect(bq);
      bq.connect(g);
      g.connect(this.musBus);
      s.onended = () => {
        try {
          s.disconnect();
          bq.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      s.start(t, Math.random() * 0.5);
      s.stop(t + (snareMain ? 0.17 : 0.07));
    }

    // 3. Driving 16th-note tactical metallic hi-hat / shrapnel pulse
    if (this.noise && (hot ? i % 2 === 0 || i === 7 || i === 15 : i % 4 === 2)) {
      const s = this.ac.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'highpass';
      bq.frequency.value = i % 4 === 2 ? 7200 : 8800;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(hot ? (i % 4 === 2 ? 0.12 : 0.065) : 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      s.connect(bq);
      bq.connect(g);
      g.connect(this.musBus);
      s.onended = () => {
        try {
          s.disconnect();
          bq.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      s.start(t, Math.random() * 0.5);
      s.stop(t + 0.05);
    }

    // 4. Gritty chugging Drop-D war bass riff
    const bassPattern = hot
      ? [0, -1, 0, 0, 7, -1, 0, 1, 0, -1, 0, 0, 3, -1, 1, 0]
      : [0, -1, -1, -1, 0, -1, -1, -1, 0, -1, -1, -1, 1, -1, -1, -1];
    const bassNote = bassPattern[i] ?? -1;
    if (bassNote >= 0) {
      const f = d1Freq * Math.pow(2, (bassNote + rootSemi) / 12);
      const o = this.ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'lowpass';
      bq.frequency.setValueAtTime(hot ? 680 : 320, t);
      bq.frequency.exponentialRampToValueAtTime(hot ? 160 : 95, t + 0.14);
      bq.Q.value = 3.2;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(hot ? 0.28 : 0.2, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (hot ? 0.13 : 0.34));
      o.connect(bq);
      bq.connect(g);
      g.connect(this.musBus);
      o.onended = () => {
        try {
          o.disconnect();
          bq.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      o.start(t);
      o.stop(t + (hot ? 0.16 : 0.38));
    }

    // 5. Cinematic low brass / horn war stabs on downbeats (bars 0 & 2)
    if (i === 0 && (bar === 0 || bar === 2)) {
      const chordRoot = d1Freq * 2 * Math.pow(2, rootSemi / 12);
      const ratios = [1, 1.498]; // Dark power fifth (D2 + A2 / Eb2 + Bb2)
      for (const ratio of ratios) {
        const o1 = this.ac.createOscillator();
        const o2 = this.ac.createOscillator();
        o1.type = 'sawtooth';
        o2.type = 'sawtooth';
        o1.frequency.value = chordRoot * ratio;
        o2.frequency.value = chordRoot * ratio * 1.007; // Subtle brass chorus detune
        const bq = this.ac.createBiquadFilter();
        bq.type = 'lowpass';
        bq.frequency.setValueAtTime(hot ? 980 : 520, t);
        bq.frequency.exponentialRampToValueAtTime(hot ? 290 : 180, t + 0.78);
        bq.Q.value = 1.8;
        const g = this.ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(hot ? 0.095 : 0.06, t + 0.055);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.88);
        o1.connect(bq);
        o2.connect(bq);
        bq.connect(g);
        g.connect(this.musBus);
        o1.onended = () => {
          try {
            o1.disconnect();
            o2.disconnect();
            bq.disconnect();
            g.disconnect();
          } catch {
            // ignore
          }
        };
        o1.start(t);
        o2.start(t);
        o1.stop(t + 0.92);
        o2.stop(t + 0.92);
      }
    }

    // 6. Tense combat string/synth ostinato during active firefights
    if (hot && (i % 2 === 0 || (bar === 2 && i === 15))) {
      const ostinato = [0, 0, 7, 8, 7, 0, 1, 0, 0, 0, 10, 8, 7, 3, 1, 0];
      const semi = (ostinato[i] ?? 0) + rootSemi;
      const f = 146.83 * Math.pow(2, semi / 12); // D3 tactical ostinato
      const o = this.ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'bandpass';
      bq.frequency.setValueAtTime(1150, t);
      bq.frequency.exponentialRampToValueAtTime(520, t + 0.085);
      bq.Q.value = 2.0;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.085, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      o.connect(bq);
      bq.connect(g);
      g.connect(this.musBus);
      o.onended = () => {
        try {
          o.disconnect();
          bq.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      o.start(t);
      o.stop(t + 0.11);
    }
  }

  destroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const id of this.pendingTimeouts) {
      clearTimeout(id);
    }
    this.pendingTimeouts.clear();
    if (this.ac) {
      void this.ac.close();
      this.ac = null;
    }
    this.compressor = null;
    this.master = null;
    this.sfxBus = null;
    this.musBus = null;
    this.revSend = null;
    this.revDelayL = null;
    this.revDelayR = null;
    this.revFbL = null;
    this.revFbR = null;
    this.revFilter = null;
    this.revMerge = null;
    this.ready = false;
    this.lastPlayed.clear();
  }
}

let sharedSoundEngine: SoundEngine | null = null;

/**
 * Returns the app-wide SoundEngine singleton so audio can be unlocked synchronously
 * inside a React button click BEFORE the Phaser bundle finishes lazy-loading.
 */
export function getSharedSoundEngine(): SoundEngine {
  if (!sharedSoundEngine) {
    sharedSoundEngine = new SoundEngine();
  }
  return sharedSoundEngine;
}

export function unlockSharedAudio(soundEnabled = true, musicEnabled = true): void {
  const s = getSharedSoundEngine();
  s.setEnabled(soundEnabled);
  s.setMusicEnabled(musicEnabled);
  s.unlock();
}
