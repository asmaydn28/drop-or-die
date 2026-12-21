export type FxQualityMode = 'auto' | 'high' | 'low';

export interface PerfMetrics {
  fps: number;
  frameMs: number;
  resolutionScale: number;
  lowFx: boolean;
  resolutionChanged: boolean;
}

const SCALE_STEPS: readonly number[] = [0.6, 0.72, 0.85, 1.0];
const SAMPLE_SIZE = 45;

/**
 * Dinamik çözünürlük ve otomatik "düşük efekt" geçiş yöneticisi.
 * Hedef: 60 FPS; alt sınır: 30 FPS. Sabit halka tampon kullanır (GC baskısı sıfır).
 */
export class PerfMonitor {
  private readonly samples = new Float32Array(SAMPLE_SIZE);
  private sampleIdx = 0;
  private sampleCount = 0;
  private sampleSum = 0;

  private scaleStep = SCALE_STEPS.length - 1;
  private lowFxAuto = false;
  private mode: FxQualityMode = 'auto';

  private lowFpsTime = 0;
  private criticalFpsTime = 0;
  private highFpsTime = 0;
  private currentFps = 60;
  private currentFrameMs = 16.67;

  constructor(initialMode: FxQualityMode = 'auto') {
    this.mode = initialMode;
  }

  setMode(mode: FxQualityMode): void {
    this.mode = mode;
    if (mode === 'high') {
      this.lowFxAuto = false;
      this.scaleStep = SCALE_STEPS.length - 1;
    } else if (mode === 'low') {
      this.lowFxAuto = true;
    }
  }

  getMode(): FxQualityMode {
    return this.mode;
  }

  get resolutionScale(): number {
    return SCALE_STEPS[this.scaleStep] ?? 1.0;
  }

  get lowFx(): boolean {
    if (this.mode === 'high') return false;
    if (this.mode === 'low') return true;
    return this.lowFxAuto;
  }

  get fps(): number {
    return this.currentFps;
  }

  get frameMs(): number {
    return this.currentFrameMs;
  }

  reset(): void {
    this.samples.fill(0);
    this.sampleIdx = 0;
    this.sampleCount = 0;
    this.sampleSum = 0;
    this.lowFpsTime = 0;
    this.criticalFpsTime = 0;
    this.highFpsTime = 0;
    this.scaleStep = SCALE_STEPS.length - 1;
    this.lowFxAuto = this.mode === 'low';
    this.currentFps = 60;
    this.currentFrameMs = 16.67;
  }

  recordFrame(dtSec: number): PerfMetrics {
    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? Math.min(dtSec, 0.25) : 1 / 60;
    const ms = safeDt * 1000;

    if (this.sampleCount < SAMPLE_SIZE) {
      this.samples[this.sampleIdx] = ms;
      this.sampleSum += ms;
      this.sampleCount += 1;
    } else {
      const old = this.samples[this.sampleIdx] ?? 0;
      this.samples[this.sampleIdx] = ms;
      this.sampleSum += ms - old;
    }
    this.sampleIdx = (this.sampleIdx + 1) % SAMPLE_SIZE;

    const avgMs = this.sampleSum / Math.max(1, this.sampleCount);
    const avgFps = 1000 / Math.max(1, avgMs);
    this.currentFrameMs = Math.round(avgMs * 10) / 10;
    this.currentFps = Math.round(avgFps);

    let resolutionChanged = false;

    if (this.mode === 'auto' && this.sampleCount >= 20) {
      if (avgFps < 44) {
        this.lowFpsTime += safeDt;
        this.highFpsTime = 0;
        if (this.lowFpsTime >= 1.2 && this.scaleStep > 0) {
          this.scaleStep -= 1;
          this.lowFpsTime = 0;
          resolutionChanged = true;
        }
      } else {
        this.lowFpsTime = Math.max(0, this.lowFpsTime - safeDt * 0.5);
      }

      if (avgFps < 34) {
        this.criticalFpsTime += safeDt;
        if (this.criticalFpsTime >= 1.6 && !this.lowFxAuto) {
          this.lowFxAuto = true;
          this.criticalFpsTime = 0;
        }
      } else {
        this.criticalFpsTime = Math.max(0, this.criticalFpsTime - safeDt * 0.5);
      }

      if (avgFps >= 54) {
        this.highFpsTime += safeDt;
        if (this.highFpsTime >= 2.8) {
          this.highFpsTime = 0;
          if (this.scaleStep < SCALE_STEPS.length - 1) {
            this.scaleStep += 1;
            resolutionChanged = true;
          } else if (this.lowFxAuto) {
            this.lowFxAuto = false;
          }
        }
      } else {
        this.highFpsTime = Math.max(0, this.highFpsTime - safeDt * 0.5);
      }
    }

    return {
      fps: this.currentFps,
      frameMs: this.currentFrameMs,
      resolutionScale: this.resolutionScale,
      lowFx: this.lowFx,
      resolutionChanged,
    };
  }
}
