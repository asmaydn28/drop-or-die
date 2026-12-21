export type SoundName =
  | 'pistol'
  | 'uzi'
  | 'shotgun'
  | 'rifle'
  | 'rocket'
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
 * Stereo pan, mesafe sönümleme, iOS kilit açma ve temiz dispose() içerir.
 */
export class SoundEngine {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextNoteTime = 0;
  private step = 0;
  private intensity = 0;
  private enabled = true;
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

    this.master = this.ac.createGain();
    this.master.gain.value = this.targetGain();
    this.master.connect(this.ac.destination);

    this.sfxBus = this.ac.createGain();
    this.sfxBus.gain.value = 0.62;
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
    this.setIntensity(this.intensity);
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
  }

  isEnabled(): boolean {
    return this.enabled;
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
    if (this.musBus && this.ac) {
      this.musBus.gain.setTargetAtTime(v > 0.5 ? 0.16 : 0.07, this.ac.currentTime, 0.55);
    }
  }

  private targetGain(): number {
    return this.enabled ? 0.9 * this.volume : 0;
  }

  private applyGain(): void {
    if (this.master && this.ac) {
      this.master.gain.setTargetAtTime(this.targetGain(), this.ac.currentTime, 0.04);
    }
  }

  private createBus(vol: number, pan?: number): AudioNode {
    const ac = this.ac!;
    const g = ac.createGain();
    g.gain.value = vol;
    if (pan !== undefined && typeof ac.createStereoPanner === 'function') {
      const p = ac.createStereoPanner();
      p.pan.value = clampNum(pan, -1, 1);
      g.connect(p);
      p.connect(this.sfxBus!);
    } else {
      g.connect(this.sfxBus!);
    }
    return g;
  }

  private tone(
    f: number,
    f2: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    pan?: number,
  ): void {
    if (!this.ready || !this.ac) return;
    const t = this.ac.currentTime;
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2 > 0) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    }
    const g = this.ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.createBus(1, pan));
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
  ): void {
    if (!this.ready || !this.ac || !this.noise) return;
    const t = this.ac.currentTime;
    const s = this.ac.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const bq = this.ac.createBiquadFilter();
    bq.type = type;
    bq.frequency.setValueAtTime(f, t);
    if (f2 > 0) {
      bq.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t + dur);
    }
    bq.Q.value = q;
    const g = this.ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq);
    bq.connect(g);
    g.connect(this.createBus(1, pan));
    s.start(t);
    s.stop(t + dur + 0.03);
  }

  play(name: SoundName, vol = 1, pan = 0): void {
    if (!this.ready || !this.enabled || this.volume <= 0) return;
    if (this.ac) {
      const state = this.ac.state as string;
      if (state === 'suspended' || state === 'interrupted') {
        this.resume();
      }
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastPlayed.get(name) ?? 0;
    if (now - prev < 26) return;
    this.lastPlayed.set(name, now);

    const v = clampNum(vol, 0, 1.2);
    if (v <= 0.02) return;

    const jit = 0.96 + Math.random() * 0.08;
    switch (name) {
      case 'pistol':
        this.nz(0.09, 0.3 * v, 2200 * jit, 500, 'lowpass', pan);
        this.tone(340 * jit, 90, 0.07, 'square', 0.16 * v, pan);
        break;
      case 'uzi':
        this.nz(0.05, 0.2 * v, 2600 * jit, 900, 'bandpass', pan, 1.2);
        this.tone(520 * jit, 220, 0.04, 'square', 0.1 * v, pan);
        break;
      case 'shotgun':
        this.nz(0.24, 0.42 * v, 1500 * jit, 220, 'lowpass', pan);
        this.tone(130 * jit, 45, 0.18, 'sine', 0.28 * v, pan);
        break;
      case 'rifle':
        this.nz(0.13, 0.32 * v, 3000 * jit, 600, 'lowpass', pan);
        this.tone(240 * jit, 70, 0.1, 'sawtooth', 0.16 * v, pan);
        break;
      case 'rocket':
        this.nz(0.42, 0.3 * v, 900 * jit, 220, 'bandpass', pan, 0.8);
        this.tone(180 * jit, 60, 0.35, 'sawtooth', 0.2 * v, pan);
        break;
      case 'punch':
        this.nz(0.09, 0.34 * v, 700, 180, 'lowpass', pan);
        this.tone(170 * jit, 60, 0.1, 'sine', 0.22 * v, pan);
        break;
      case 'hit':
        this.tone(900 * jit, 320, 0.06, 'square', 0.15 * v, pan);
        this.nz(0.05, 0.16 * v, 2200, 900, 'highpass', pan);
        break;
      case 'boom':
        this.nz(0.75, 0.55 * v, 1100, 60, 'lowpass', pan);
        this.tone(95, 28, 0.55, 'sine', 0.42 * v, pan);
        break;
      case 'death':
        this.tone(420, 70, 0.42, 'sawtooth', 0.22 * v, pan);
        this.nz(0.3, 0.18 * v, 900, 200, 'lowpass', pan);
        break;
      case 'pickup':
        this.tone(620, 980, 0.09, 'triangle', 0.2 * v, pan);
        setTimeout(() => this.tone(980, 1320, 0.08, 'triangle', 0.16 * v, pan), 70);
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
        this.tone(200, 150, 0.03, 'square', 0.1 * v, pan);
        break;
      case 'ui':
        this.tone(720, 940, 0.04, 'square', 0.07, 0);
        break;
      case 'tick':
        this.tone(1150, 1150, 0.05, 'square', 0.1, 0);
        break;
      case 'round':
        [440, 660, 880].forEach((f, i) =>
          setTimeout(() => this.tone(f, f * 1.5, 0.16, 'triangle', 0.16, 0), i * 110),
        );
        break;
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, i) =>
          setTimeout(() => this.tone(f, f, 0.22, 'triangle', 0.18, 0), i * 105),
        );
        break;
      case 'lose':
        [440, 330, 220].forEach((f, i) =>
          setTimeout(() => this.tone(f, f * 0.8, 0.28, 'sawtooth', 0.14, 0), i * 150),
        );
        break;
    }
  }

  private sched(): void {
    if (!this.ready || !this.ac || typeof document === 'undefined' || document.hidden) return;
    if (!this.enabled || this.volume <= 0) return;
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
      s.start(t);
      s.stop(t + 0.16);
    }
  }

  destroy(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.ac) {
      void this.ac.close();
      this.ac = null;
    }
    this.ready = false;
    this.lastPlayed.clear();
  }
}
