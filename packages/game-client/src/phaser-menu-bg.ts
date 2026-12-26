import Phaser from 'phaser';

export interface PhaserMenuBgOptions {
  canvas: HTMLCanvasElement;
  mode?: 'splash' | 'menu' | 'subpage';
}

function detectExplicitRenderType(): number {
  if (typeof document === 'undefined') return Phaser.CANVAS;
  try {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const gl =
      probe.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      probe.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      probe.getContext('experimental-webgl');
    return gl ? Phaser.WEBGL : Phaser.CANVAS;
  } catch {
    return Phaser.CANVAS;
  }
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: number;
  side: 'amber' | 'cyan' | 'spark';
  sway: number;
  phase: number;
}

interface RainStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

/**
 * Hafif Phaser 4 atmosferik ana menü / splash arka plan kontrolcüsü.
 * Key-art görseli üzerinde sıcak amber dökümhane kıvılcımları, soğuk camgöbeği
 * yağmur/ışık izleri, süzülen duman parlamaları ve fare paralaksı çizer.
 */
export class PhaserMenuBgController {
  private readonly canvas: HTMLCanvasElement;
  private game: Phaser.Game | null = null;
  private scene: Phaser.Scene | null = null;
  private gfx: Phaser.GameObjects.Graphics | null = null;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;
  private viewW = 1280;
  private viewH = 720;
  private pointerX = 0;
  private pointerY = 0;
  private smoothPX = 0;
  private smoothPY = 0;
  private mode: 'splash' | 'menu' | 'subpage';
  private time = 0;
  private burstT = 0;
  private readonly embers: Ember[] = [];
  private readonly rain: RainStreak[] = [];

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.pointerX = (e.clientX / w - 0.5) * 2;
    this.pointerY = (e.clientY / h - 0.5) * 2;
  };

  constructor(options: PhaserMenuBgOptions) {
    this.canvas = options.canvas;
    this.mode = options.mode ?? 'menu';
    this.initSize();
    this.seedParticles();
    this.boot();
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      const target = this.canvas.parentElement ?? this.canvas;
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(target);
    }
  }

  private initSize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    this.viewW = Math.max(320, Math.round(rect.width || window.innerWidth));
    this.viewH = Math.max(240, Math.round(rect.height || window.innerHeight));
  }

  private handleResize(): void {
    if (this.destroyed || !this.game) return;
    this.initSize();
    this.game.scale.resize(this.viewW, this.viewH);
  }

  setMode(mode: 'splash' | 'menu' | 'subpage'): void {
    if (this.mode !== mode) {
      this.mode = mode;
      if (mode === 'menu') {
        this.triggerBurst();
      }
    }
  }

  triggerBurst(): void {
    this.burstT = 1.0;
    const cx = this.viewW * 0.5;
    const cy = this.viewH * 0.42;
    for (let i = 0; i < 28; i++) {
      const ang = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.25;
      const spd = 90 + Math.random() * 210;
      const isAmber = i % 2 === 0;
      this.embers.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 1.8 + Math.random() * 2.6,
        alpha: 0.95,
        life: 0.55 + Math.random() * 0.55,
        maxLife: 1.1,
        color: isAmber ? 0xffb020 : 0x22e0ff,
        side: 'spark',
        sway: 12,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private seedParticles(): void {
    this.embers.length = 0;
    this.rain.length = 0;
    for (let i = 0; i < 54; i++) {
      this.embers.push(this.spawnEmber(true));
    }
    for (let i = 0; i < 42; i++) {
      this.rain.push({
        x: this.viewW * (0.52 + Math.random() * 0.52),
        y: Math.random() * this.viewH,
        len: 18 + Math.random() * 34,
        speed: 420 + Math.random() * 280,
        alpha: 0.08 + Math.random() * 0.14,
      });
    }
  }

  private spawnEmber(randomY = false): Ember {
    const pickLeft = Math.random() < 0.62;
    const x = pickLeft
      ? this.viewW * (0.04 + Math.random() * 0.42)
      : this.viewW * (0.56 + Math.random() * 0.4);
    const y = randomY ? Math.random() * this.viewH : this.viewH + 10 + Math.random() * 40;
    const maxLife = 3.2 + Math.random() * 4.5;
    const colorPool = pickLeft ? [0xffb020, 0xff7a18, 0xffd27a] : [0x22e0ff, 0x8ef3ff, 0x3b82f6];
    const color = colorPool[Math.floor(Math.random() * colorPool.length)] ?? 0xffb020;
    return {
      x,
      y,
      vx: (pickLeft ? 10 : -8) + (Math.random() - 0.5) * 18,
      vy: -(24 + Math.random() * 48),
      size: 1.2 + Math.random() * 2.5,
      alpha: 0.35 + Math.random() * 0.55,
      life: randomY ? Math.random() * maxLife : maxLife,
      maxLife,
      color,
      side: pickLeft ? 'amber' : 'cyan',
      sway: 10 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
    };
  }

  private boot(): void {
    const renderType = detectExplicitRenderType();
    const onCreate = (scene: Phaser.Scene): void => {
      this.scene = scene;
      this.gfx = scene.add.graphics();
    };
    const onUpdate = (delta: number): void => {
      const dt = Math.min(0.05, Math.max(0.001, delta / 1000));
      this.stepAndDraw(dt);
    };

    class MenuBackdropScene extends Phaser.Scene {
      constructor() {
        super({ key: 'MenuBackdrop' });
      }
      create(): void {
        onCreate(this);
      }
      override update(_time: number, delta: number): void {
        onUpdate(delta);
      }
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.game = new Phaser.Game({
      type: renderType,
      canvas: this.canvas,
      width: this.viewW,
      height: this.viewH,
      transparent: true,
      banner: false,
      audio: { noAudio: true },
      scale: {
        mode: Phaser.Scale.NONE,
        width: this.viewW,
        height: this.viewH,
      },
      render: {
        antialias: true,
        powerPreference: 'default',
        pixelArt: false,
        roundPixels: false,
        transparent: true,
      },
      resolution: dpr,
      scene: [MenuBackdropScene],
    } as Phaser.Types.Core.GameConfig);
  }

  private stepAndDraw(dt: number): void {
    if (this.destroyed || !this.gfx) return;
    const g = this.gfx;
    const w = this.viewW;
    const h = this.viewH;
    this.time += dt;
    this.burstT = Math.max(0, this.burstT - dt * 1.4);

    const k = 1 - Math.pow(0.04, dt);
    this.smoothPX += (this.pointerX - this.smoothPX) * k;
    this.smoothPY += (this.pointerY - this.smoothPY) * k;

    g.clear();

    const alphaScale = this.mode === 'subpage' ? 0.52 : this.mode === 'splash' ? 0.9 : 1;

    // 1. Yumuşak ortam ışığı parlamaları (sol amber dökümhane, sağ cyan liman)
    const pulse = 0.88 + Math.sin(this.time * 1.35) * 0.12;
    const leftX = w * 0.18 - this.smoothPX * 22;
    const leftY = h * 0.58 - this.smoothPY * 12;
    const rightX = w * 0.84 - this.smoothPX * 22;
    const rightY = h * 0.3 - this.smoothPY * 12;

    g.fillStyle(0xff8c1a, 0.08 * pulse * alphaScale);
    g.fillCircle(leftX, leftY, Math.max(w, h) * 0.24);
    g.fillStyle(0xffb020, 0.055 * pulse * alphaScale);
    g.fillCircle(leftX, leftY, Math.max(w, h) * 0.14);

    g.fillStyle(0x22e0ff, 0.065 * pulse * alphaScale);
    g.fillCircle(rightX, rightY, Math.max(w, h) * 0.25);
    g.fillStyle(0x22e0ff, 0.045 * pulse * alphaScale);
    g.fillCircle(rightX, rightY, Math.max(w, h) * 0.13);

    // 2. Splash / menü geçiş patlama halkası
    if (this.burstT > 0.01) {
      const progress = 1 - this.burstT;
      g.lineStyle(2.5, 0xffb020, this.burstT * 0.55);
      g.strokeCircle(w * 0.5, h * 0.42, 40 + progress * Math.min(w, h) * 0.45);
      g.lineStyle(1.5, 0x22e0ff, this.burstT * 0.4);
      g.strokeCircle(w * 0.5, h * 0.42, 24 + progress * Math.min(w, h) * 0.34);
    }

    // 3. Sağ taraf yağmur çizgileri (harbor/metro atmosferi)
    if (this.mode !== 'splash') {
      g.lineStyle(1, 0x9beeff, 0.14 * alphaScale);
      for (const r of this.rain) {
        r.y += r.speed * dt;
        r.x -= r.speed * 0.18 * dt;
        if (r.y > h + 40 || r.x < w * 0.46) {
          r.x = w * (0.54 + Math.random() * 0.56);
          r.y = -30 - Math.random() * 80;
        }
        g.beginPath();
        g.moveTo(r.x - this.smoothPX * 10, r.y);
        g.lineTo(r.x - this.smoothPX * 10 - r.len * 0.18, r.y + r.len);
        g.strokePath();
      }
    }

    // 4. Yükselen amber / cyan kıvılcım ve kor parçacıkları
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i]!;
      e.life -= dt;
      if (e.life <= 0 || e.y < -30 || e.x < -30 || e.x > w + 30) {
        if (e.side === 'spark') {
          this.embers.splice(i, 1);
        } else {
          this.embers[i] = this.spawnEmber(false);
        }
        continue;
      }

      if (e.side === 'spark') {
        e.vx *= Math.pow(0.28, dt);
        e.vy += 120 * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
      } else {
        e.x += (e.vx + Math.sin(this.time * 1.4 + e.phase) * e.sway) * dt;
        e.y += e.vy * dt;
      }

      const lifeRatio = Math.max(0, Math.min(1, e.life / e.maxLife));
      const fade = e.side === 'spark' ? lifeRatio : Math.sin(lifeRatio * Math.PI);
      const drawAlpha = fade * e.alpha * alphaScale;
      if (drawAlpha <= 0.01) continue;

      const px = e.x - this.smoothPX * (e.size * 5);
      const py = e.y - this.smoothPY * (e.size * 3);

      // Halo glow + parlak çekirdek
      g.fillStyle(e.color, drawAlpha * 0.28);
      g.fillCircle(px, py, e.size * 3.1);
      g.fillStyle(e.color, drawAlpha);
      g.fillCircle(px, py, e.size);
    }

    // 5. İnce yatay enerji ufuk çizgisi (merkez üstü)
    const beamY = h * 0.5 + Math.sin(this.time * 0.9) * 3;
    g.lineStyle(1, 0xffb020, 0.08 * alphaScale);
    g.beginPath();
    g.moveTo(w * 0.05, beamY);
    g.lineTo(w * 0.45, beamY);
    g.strokePath();
    g.lineStyle(1, 0x22e0ff, 0.08 * alphaScale);
    g.beginPath();
    g.moveTo(w * 0.55, beamY);
    g.lineTo(w * 0.95, beamY);
    g.strokePath();
  }

  destroy(): void {
    this.destroyed = true;
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    try {
      this.scene = null;
      this.gfx = null;
      this.game?.destroy(false);
    } catch {
      // Safe teardown
    }
    this.game = null;
  }
}
