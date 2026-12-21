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
  | 'lose';

function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Prosedürel WebAudio ses motoru (dış dosya/CDN gerektirmez).
 * Ayrı müzik/efekt kanalları, dinamik kompresör, düğüm temizliği (node leak önleme),
 * stereo pan, mesafe sönümleme, iOS kilit açma ve temiz dispose() içerir.
 */
export class SoundEngine {
  private ac: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pendingTimeouts = new Set<ReturnType<typeof setTimeout>>();
  private nextNoteTime = 0;
  private step = 0;
  private intensity = 0;
  private enabled = true;
  private musicEnabled = true;
  private volume = 0.8;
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

    // Kompresör: üst üste binen silah ve patlama seslerinin bozulmasını / mobilde kesilmesini önler
    if (typeof this.ac.createDynamicsCompressor === 'function') {
      const comp = this.ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      comp.connect(this.ac.destination);
      this.compressor = comp;
    }

    this.master = this.ac.createGain();
    this.master.gain.value = this.targetGain();
    this.master.connect(this.compressor ?? this.ac.destination);

    this.sfxBus = this.ac.createGain();
    this.sfxBus.gain.value = 0.72;
    this.sfxBus.connect(this.master);

    this.musBus = this.ac.createGain();
    this.musBus.gain.value = 0;
    this.musBus.connect(this.master);

    const len = Math.floor(this.ac.sampleRate);
    const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noise = buf;
    this.ready = true;
    this.nextNoteTime = this.ac.currentTime + 0.08;
    this.timer = setInterval(() => this.sched(), 45);
    this.applyMusicGain();
  }

  unlock(): void {
    if (!this.ac) {
      this.init();
    }
    const ac = this.ac;
    if (!ac) return;
    const state = ac.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        void ac.resume();
      } catch {
        // ignore resume errors on restricted browsers
      }
    }
    // iOS Safari donanım ses hattını ilk dokunuşta açmak için sessiz 1 örnekli tampon çal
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
      this.nextNoteTime = ac.currentTime + 0.05;
    }
  }

  resume(): void {
    if (!this.ac) return;
    const state = this.ac.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      try {
        void this.ac.resume();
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
      this.nextNoteTime = this.ac.currentTime + 0.06;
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
    this.intensity = v;
    this.applyMusicGain();
  }

  private targetGain(): number {
    return this.enabled ? 0.92 * this.volume : 0;
  }

  private targetMusicGain(): number {
    if (!this.enabled || !this.musicEnabled) return 0;
    return this.intensity > 0.5 ? 0.14 : 0.06;
  }

  private applyGain(): void {
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(this.targetGain(), this.ac.currentTime, 0.04);
    }
  }

  private applyMusicGain(): void {
    if (this.musBus && this.ac) {
      const target = this.targetMusicGain();
      const tc = target === 0 ? 0.04 : 0.35;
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

  private connectToSfx(node: AudioNode, pan?: number): () => void {
    const ac = this.ac!;
    const sfx = this.sfxBus!;
    if (pan !== undefined && typeof ac.createStereoPanner === 'function') {
      const p = ac.createStereoPanner();
      p.pan.value = clampNum(pan, -1, 1);
      node.connect(p);
      p.connect(sfx);
      return () => {
        try {
          node.disconnect();
          p.disconnect();
        } catch {
          // ignore disconnect errors
        }
      };
    }
    node.connect(sfx);
    return () => {
      try {
        node.disconnect();
      } catch {
        // ignore disconnect errors
      }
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
    g.gain.exponentialRampToValueAtTime(safeVol, t + Math.min(0.008, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    const cleanupBus = this.connectToSfx(g, pan);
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
    g.gain.exponentialRampToValueAtTime(safeVol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq);
    bq.connect(g);
    const cleanupBus = this.connectToSfx(g, pan);
    s.onended = () => {
      try {
        s.disconnect();
        bq.disconnect();
      } catch {
        // ignore
      }
      cleanupBus();
    };
    // Rastgele başlangıç ofseti ile arka arkaya atışlarda aynı gürültü dokusu tekrarlanmaz
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.03);
  }

  play(name: SoundName, vol = 1, pan = 0, priority = false): void {
    if (!this.ready || !this.enabled || this.volume <= 0) return;
    if (this.ac) {
      const state = this.ac.state as string;
      if (state === 'suspended' || state === 'interrupted') {
        this.resume();
      }
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!priority) {
      const prev = this.lastPlayed.get(name) ?? 0;
      if (now - prev < 16) return;
    }
    this.lastPlayed.set(name, now);

    const v = clampNum(vol, 0, 1.25);
    if (v <= 0.02) return;

    const jit = 0.96 + Math.random() * 0.08;
    switch (name) {
      case 'pistol':
        // Keskin 9mm tabanca çatlağı + gövde vuruşu
        this.nz(0.11, 0.36 * v, 2800 * jit, 480, 'lowpass', pan);
        this.nz(0.035, 0.22 * v, 4200 * jit, 1800, 'highpass', pan);
        this.tone(320 * jit, 78, 0.085, 'triangle', 0.24 * v, pan);
        break;
      case 'uzi':
        // Kısa, seri makineli tabanca sesi
        this.nz(0.055, 0.24 * v, 2800 * jit, 920, 'bandpass', pan, 1.1);
        this.tone(520 * jit, 190, 0.042, 'square', 0.12 * v, pan);
        break;
      case 'shotgun':
        // Ağır pompalı patlaması + derin göğüs vuruşu
        this.nz(0.28, 0.48 * v, 1700 * jit, 190, 'lowpass', pan);
        this.tone(138 * jit, 38, 0.22, 'sine', 0.34 * v, pan);
        this.nz(0.06, 0.16 * v, 1400, 620, 'bandpass', pan, 1.8, 0.24);
        break;
      case 'rifle':
        // Tok tüfek sesi + keskin üst çatlak
        this.nz(0.14, 0.38 * v, 3200 * jit, 520, 'lowpass', pan);
        this.nz(0.04, 0.2 * v, 3800 * jit, 1400, 'highpass', pan);
        this.tone(240 * jit, 62, 0.11, 'sawtooth', 0.2 * v, pan);
        break;
      case 'sniper':
        // Güçlü süpersonik keskin nişancı çatlağı + yankılı kuyruk
        this.nz(0.36, 0.52 * v, 3600 * jit, 240, 'lowpass', pan);
        this.nz(0.05, 0.34 * v, 4800 * jit, 1600, 'highpass', pan);
        this.tone(190 * jit, 42, 0.28, 'sawtooth', 0.28 * v, pan);
        this.tone(92 * jit, 34, 0.32, 'sine', 0.3 * v, pan);
        break;
      case 'rocket':
        // Ateşleme patlaması + itki uğultusu
        this.nz(0.48, 0.38 * v, 1100 * jit, 190, 'bandpass', pan, 0.75);
        this.tone(185 * jit, 52, 0.38, 'sawtooth', 0.24 * v, pan);
        this.tone(90 * jit, 40, 0.24, 'sine', 0.22 * v, pan);
        break;
      case 'punch':
        this.nz(0.09, 0.34 * v, 700, 180, 'lowpass', pan);
        this.tone(170 * jit, 60, 0.1, 'sine', 0.22 * v, pan);
        break;
      case 'hit':
        this.tone(900 * jit, 320, 0.06, 'square', 0.16 * v, pan);
        this.nz(0.05, 0.18 * v, 2200, 900, 'highpass', pan);
        break;
      case 'boom':
        this.nz(0.8, 0.58 * v, 1250, 55, 'lowpass', pan);
        this.nz(0.28, 0.24 * v, 2600, 420, 'bandpass', pan, 0.9);
        this.tone(100, 26, 0.58, 'sine', 0.46 * v, pan);
        break;
      case 'death':
        this.tone(420, 70, 0.42, 'sawtooth', 0.22 * v, pan);
        this.nz(0.3, 0.18 * v, 900, 200, 'lowpass', pan);
        break;
      case 'pickup':
        this.tone(620, 980, 0.09, 'triangle', 0.2 * v, pan);
        this.scheduleDelayed(70, () => this.tone(980, 1320, 0.08, 'triangle', 0.16 * v, pan));
        break;
      case 'jump':
        this.tone(300 * jit, 640, 0.08, 'sine', 0.11 * v, pan);
        break;
      case 'land':
        this.nz(0.06, 0.13 * v, 420, 180, 'lowpass', pan);
        break;
      case 'roll':
        this.nz(0.2, 0.13 * v, 900, 400, 'bandpass', pan, 1.4);
        break;
      case 'throw':
        this.nz(0.12, 0.16 * v, 1400, 600, 'bandpass', pan, 1.1);
        break;
      case 'empty':
        // Kuru tetik sesi (iki kısa klik)
        this.tone(420, 240, 0.025, 'square', 0.13 * v, pan);
        this.tone(180, 120, 0.03, 'triangle', 0.1 * v, pan, 0.035);
        break;
      case 'ui':
        this.tone(720, 940, 0.04, 'square', 0.07, 0);
        break;
      case 'tick':
        this.tone(1150, 1150, 0.05, 'square', 0.1, 0);
        break;
      case 'round':
        [440, 660, 880].forEach((f, i) =>
          this.scheduleDelayed(i * 110, () => this.tone(f, f * 1.5, 0.16, 'triangle', 0.16, 0)),
        );
        break;
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, i) =>
          this.scheduleDelayed(i * 105, () => this.tone(f, f, 0.22, 'triangle', 0.18, 0)),
        );
        break;
      case 'lose':
        [440, 330, 220].forEach((f, i) =>
          this.scheduleDelayed(i * 150, () => this.tone(f, f * 0.8, 0.28, 'sawtooth', 0.14, 0)),
        );
        break;
    }
  }

  private sched(): void {
    if (!this.ready || !this.ac || typeof document === 'undefined' || document.hidden) return;
    if (!this.enabled || !this.musicEnabled || this.volume <= 0) return;
    const t = this.ac.currentTime;
    const spb = 60 / 112 / 2;
    if (this.nextNoteTime < t) this.nextNoteTime = t + 0.05;
    while (this.nextNoteTime < t + 0.25) {
      this.playBeat(this.step, this.nextNoteTime);
      this.step = (this.step + 1) % 16;
      this.nextNoteTime += spb;
    }
  }

  private playBeat(i: number, t: number): void {
    if (!this.ac || !this.musBus) return;
    const hot = this.intensity > 0.5;
    const seq = [0, 0, 7, 0, 3, 0, 5, 0, 0, 0, 7, 0, 3, 0, -2, 0];
    if (i % 2 === 0) {
      const semi = seq[i] ?? 0;
      const f = 55 * Math.pow(2, semi / 12);
      const o = this.ac.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'lowpass';
      bq.frequency.value = hot ? 520 : 300;
      bq.Q.value = 6;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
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
      o.stop(t + 0.3);
    }
    if (i % 8 === 0) {
      const o = this.ac.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      o.connect(g);
      g.connect(this.musBus);
      o.onended = () => {
        try {
          o.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      };
      o.start(t);
      o.stop(t + 0.2);
    }
    if (hot && i % 2 === 1 && this.noise) {
      const s = this.ac.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'highpass';
      bq.frequency.value = 7000;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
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
      s.start(t);
      s.stop(t + 0.07);
    }
    if (hot && i === 8 && this.noise) {
      const s = this.ac.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const bq = this.ac.createBiquadFilter();
      bq.type = 'bandpass';
      bq.frequency.value = 1900;
      const g = this.ac.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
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
      s.start(t);
      s.stop(t + 0.16);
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
    this.ready = false;
    this.lastPlayed.clear();
  }
}
