import Phaser from 'phaser';
import {
  AIM_Y,
  FIXED_STEP,
  Match,
  WEAPONS,
  WH,
  WW,
  clamp,
  lerp,
  type GameEvent,
  type PlayerState,
} from '@drop-or-die/game-core';
import {
  BOTNAMES,
  PCOLORS,
  createDefaultInput,
  getTeamWinnerKey,
  type BotLevel,
  type InputState,
  type MatchSettings,
  type MatchSnapshot,
  type NetSnapshotMessage,
  type RosterEntry,
  type ServerMessage,
  type TeamId,
} from '@drop-or-die/shared';
import type { HudSnapshot, KillFeedEntry } from './index';
import type { Transport } from './net/transport';
import { PredictionBuffer, RemoteInterpolator } from './net/reconciliation';
import { PerfMonitor, type FxQualityMode } from './perf-monitor';
import { getSharedSoundEngine, type SoundEngine } from './sound';
import {
  DEFAULT_CONTROL_SETTINGS,
  detectTouchDevice,
  resetTouchInputSource,
  triggerHaptic,
  type ControlSettings,
  type TouchInputSource,
} from './controls';
import { computeArenaCameraTarget } from './arena/camera';
import { clearTouchSourceEdges, resolveLocalInput } from './arena/input';
import {
  computeAttackerAngle,
  computeLowHpPulse,
  darkenColor,
  drawDirectionalHitIndicator,
  drawLowHpEdgeVignette,
  drawOffscreenEnemyArrows,
  hexToNum,
} from './arena/fx';
import {
  renderBarrelsLayer,
  renderBulletsSightsAndCrosshair,
  renderHitboxesOverlay,
  renderPickupsLayer,
  type BarrelNode,
  type PickupNode,
  type RocketNode,
} from './arena/entities';
import {
  renderFighterRigs,
  syncFighterRigs,
  type FighterRig,
} from './arena/fighters';
import {
  buildMapVisuals,
  createEmptyMapVisuals,
  destroyMapVisuals,
  type ArenaMapVisuals,
} from './arena/map-view';
import { buildHudSnapshot } from './arena/hud';
import { applyAuthoritativeSnapshot, extrapolateProjectiles } from './arena/net';
import {
  TEXTURE_KEYS,
  buildCorePhaserTextures,
  getMapPalette,
} from './phaser-textures';
export { PhaserMenuBgController, type PhaserMenuBgOptions } from './phaser-menu-bg';

/**
 * Phaser 4 throws "Must set explicit renderType in custom environment" if a custom
 * `canvas` is supplied alongside `Phaser.AUTO`. Probe WebGL safely on a disposable
 * 1x1 canvas so we pass an explicit `Phaser.WEBGL` or `Phaser.CANVAS`.
 */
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

export interface OnlineSessionConfig {
  transport: Transport;
  roomCode: string;
  localId: string;
  roster: RosterEntry[];
  settings: MatchSettings;
  initialSnapshot: NetSnapshotMessage;
}

export interface PhaserArenaOptions {
  canvas: HTMLCanvasElement;
  settings: MatchSettings;
  nick: string;
  colorIndex: number;
  playerTeam?: TeamId;
  allyBotCount?: number;
  botLevel?: BotLevel;
  fxQuality?: FxQualityMode;
  soundEnabled?: boolean;
  musicEnabled?: boolean;
  controlSettings?: ControlSettings;
  touchInput?: TouchInputSource;
  online?: OnlineSessionConfig;
  onHudUpdate: (hud: HudSnapshot) => void;
  onEvent?: (ev: GameEvent) => void;
  onFatalRenderError?: (err: unknown) => void;
}

interface FloatingTextObj {
  node: Phaser.GameObjects.Text;
  vy: number;
  life: number;
  maxLife: number;
}

interface RagdollChunk {
  gfx: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  maxLife: number;
  grounded: boolean;
}

interface RollGhost {
  sprite: Phaser.GameObjects.Image;
  life: number;
  maxLife: number;
}

/**
 * Phaser 4.3.0 WebGL Arena Controller (explicit renderType detection + Canvas fallback).
 *
 * - High-DPI 2x cel-shaded articulated fighter sprites (backpack, plate carrier, helmet/visor, knee-padded boots)
 * - Lazy single-map textured arenas (75% less GPU memory, zero FBO vignette black-screen risk)
 * - Shared WebAudio singleton with guaranteed user-gesture unlock & dynamic 128 BPM synth soundtrack
 * - Dynamic weather (foundry embers, rooftop rain, metro dust, storm citadel rain + lightning)
 * - Juicy game feel: mouse look-ahead camera, squash & stretch, recoil, hitmarker X, zoom punch, [E] badge
 * - Full 60 Hz offline simulation + online WebSocket prediction/reconciliation parity
 */
export class PhaserArenaController {
  private readonly canvas: HTMLCanvasElement;
  private readonly onHudUpdate: (hud: HudSnapshot) => void;
  private readonly onEvent?: (ev: GameEvent) => void;
  private readonly onFatalRenderError?: (err: unknown) => void;

  private localId = 'me';
  private onlineTransport: Transport | null = null;
  private onlineRoomCode: string | null = null;
  private onlineUnsub: (() => void) | null = null;
  private lastNetSnap: MatchSnapshot | null = null;
  private readonly predictor = new PredictionBuffer();
  private readonly interpolator = new RemoteInterpolator();
  private netInputAcc = 0;

  private game: Phaser.Game | null = null;
  private scene: Phaser.Scene | null = null;
  private readonly sound: SoundEngine = getSharedSoundEngine();
  private readonly perf: PerfMonitor;

  private match: Match;
  private destroyed = false;
  private fatalTriggered = false;
  private paused = false;
  private showHitboxes = false;
  private resizeObserver: ResizeObserver | null = null;
  private isWebGL = false;
  private readonly textRes: number;

  // Scene objects
  private mapVisuals: ArenaMapVisuals = createEmptyMapVisuals();
  private sparkEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private smokeEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private ringEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private flashEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private shellEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private dustEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private healEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;

  private bulletGfx: Phaser.GameObjects.Graphics | null = null;
  private sightGfx: Phaser.GameObjects.Graphics | null = null;
  private hitboxGfx: Phaser.GameObjects.Graphics | null = null;
  private hitmarkerGfx: Phaser.GameObjects.Graphics | null = null;
  private lockWarnGfx: Phaser.GameObjects.Graphics | null = null;
  private hudFxGfx: Phaser.GameObjects.Graphics | null = null;
  private pickupBadge: Phaser.GameObjects.Text | null = null;
  private vignetteImg: Phaser.GameObjects.Image | null = null;
  private lightningOverlay: Phaser.GameObjects.Rectangle | null = null;
  private hurtOverlay: Phaser.GameObjects.Rectangle | null = null;
  private flashOverlay: Phaser.GameObjects.Rectangle | null = null;
  private crosshairImg: Phaser.GameObjects.Image | null = null;

  private worldLayer: Phaser.GameObjects.Layer | null = null;
  private barrelLayer: Phaser.GameObjects.Layer | null = null;
  private pickupLayer: Phaser.GameObjects.Layer | null = null;
  private ghostLayer: Phaser.GameObjects.Layer | null = null;
  private playerLayer: Phaser.GameObjects.Layer | null = null;
  private fxLayer: Phaser.GameObjects.Layer | null = null;
  private uiLayer: Phaser.GameObjects.Layer | null = null;

  private readonly fighters = new Map<string, FighterRig>();
  private readonly barrels = new Map<number, BarrelNode>();
  private readonly pickups = new Map<number, PickupNode>();
  private readonly rockets: RocketNode[] = [];
  private readonly floats: FloatingTextObj[] = [];
  private readonly chunks: RagdollChunk[] = [];
  private readonly ghosts: RollGhost[] = [];

  // Input state
  private keys = new Set<string>();
  private codes = new Set<string>();
  private edges = { jump: false, punch: false, pick: false, roll: false };
  private mouseDown = false;
  private mouseRightDown = false;
  private mouseActive = false;
  private mouseX = 0;
  private mouseY = 0;
  private controlSettings: ControlSettings;
  private touchInput: TouchInputSource | null = null;

  // Camera & juice
  private viewW = 1;
  private viewH = 1;
  private camX = WW / 2;
  private camY = WH / 2;
  private camScale = 0.8;
  private shake = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private zoomPunch = 0;
  private crosshairBloom = 0;
  private hitmarkerT = 0;
  private hitmarkerKill = false;
  private hurtFlash = 0;
  private screenFlash = 0;
  private hitIndicatorT = 0;
  private hitIndicatorAngle = 0;
  private lastLockBeepAt = 0;
  private lightningT = 0;
  private nextLightning = 8;
  private hitstopT = 0;
  private acc = 0;
  private hudAcc = 0;
  private clockT = 0;
  private lastMapIdx = -1;
  private activeParticleCount = 0;

  // Streak / kill feed
  private killFeed: KillFeedEntry[] = [];
  private killFeedSeq = 1;
  private streakCount = 0;
  private streakTimer = 0;
  private bannerText: string | null = null;
  private bannerT = 0;

  // Bound DOM listeners
  private readonly handleUserGesture = (): void => {
    if (!this.sound.isUnlocked()) {
      this.sound.unlock();
    } else {
      this.sound.resume();
    }
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.triggerFatalRenderError(new Error('WebGL context lost'));
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.ensureAudioUnlocked();
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    const k = e.key.toLowerCase();
    const c = e.code || '';
    if (
      ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k) ||
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)
    ) {
      e.preventDefault();
    }
    this.keys.add(k);
    if (c) this.codes.add(c);
    if (e.repeat) return;
    if (k === 'h' || c === 'KeyH') this.showHitboxes = !this.showHitboxes;
    if (k === 'escape' || c === 'Escape') this.togglePause();
    if (this.match.phase !== 'playing' || this.paused) return;
    if (k === 'w' || k === ' ' || c === 'Space' || k === 'arrowup' || c === 'KeyW' || c === 'ArrowUp') {
      this.edges.jump = true;
    }
    if (k === 'f' || c === 'KeyF') this.edges.punch = true;
    if (k === 'e' || c === 'KeyE') this.edges.pick = true;
    if (k === 'shift' || c === 'ShiftLeft' || c === 'ShiftRight') this.edges.roll = true;
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
    if (e.code) this.codes.delete(e.code);
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    if (this.touchInput && performance.now() - this.touchInput.lastTouchAt < 800) {
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - r.left;
    this.mouseY = e.clientY - r.top;
    this.mouseActive = true;
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    this.ensureAudioUnlocked();
    if (this.touchInput && performance.now() - this.touchInput.lastTouchAt < 800) {
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - r.left;
    this.mouseY = e.clientY - r.top;
    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseActive = true;
    } else if (e.button === 2) {
      // Right-click = auto-aim toward nearest enemy in weapon range & fire (unarmed = punch!)
      this.mouseRightDown = true;
    }
  };

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 2) this.mouseRightDown = false;
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.codes.clear();
    this.mouseDown = false;
    this.mouseRightDown = false;
    this.edges = { jump: false, punch: false, pick: false, roll: false };
    if (this.touchInput) resetTouchInputSource(this.touchInput);
  };

  constructor(options: PhaserArenaOptions) {
    this.canvas = options.canvas;
    this.onHudUpdate = options.onHudUpdate;
    this.onEvent = options.onEvent;
    this.onFatalRenderError = options.onFatalRenderError;
    this.controlSettings = options.controlSettings ?? { ...DEFAULT_CONTROL_SETTINGS };
    this.touchInput = options.touchInput ?? null;
    this.perf = new PerfMonitor(options.fxQuality ?? 'auto');
    this.textRes =
      typeof window !== 'undefined' ? clamp(Math.ceil(window.devicePixelRatio || 2), 2, 3) : 2;
    this.sound.setEnabled(options.soundEnabled ?? true);
    this.sound.setMusicEnabled(options.musicEnabled ?? true);
    this.sound.setIntensity(0.45);

    if (options.online) {
      const { transport, roomCode, localId, roster, settings, initialSnapshot } = options.online;
      this.onlineTransport = transport;
      this.onlineRoomCode = roomCode;
      this.localId = localId || 'me';
      this.match = new Match(settings.map, settings, roster);
      this.match.localId = this.localId;
      this.applyServerSnapshot(initialSnapshot, true);

      this.onlineUnsub = transport.onMessage((msg: ServerMessage) => {
        if (this.destroyed) return;
        if (msg.t === 'snapshot') {
          this.applyServerSnapshot(msg, false);
          if (msg.ev && msg.ev.length > 0 && this.scene) {
            this.processEventsList(msg.ev as GameEvent[]);
          }
        } else if (msg.t === 'match:start') {
          this.handleOnlineMatchRestart(msg.settings, msg.roster, msg.snapshot);
        }
      });
    } else {
      const mergedSettings: MatchSettings = {
        ...options.settings,
        botLevel: options.botLevel ?? options.settings.botLevel,
      };
      const roster = this.buildRoster(
        options.nick,
        options.colorIndex,
        mergedSettings.botCount,
        Boolean(mergedSettings.teamMode),
        options.playerTeam ?? 0,
        options.allyBotCount ?? 0,
      );
      this.match = new Match(mergedSettings.map, mergedSettings, roster);
      this.match.localId = this.localId;
    }
  }

  private ensureAudioUnlocked(): void {
    if (!this.sound.isUnlocked()) {
      this.sound.unlock();
    } else {
      this.sound.resume();
    }
  }

  private triggerFatalRenderError(err: unknown): void {
    if (this.fatalTriggered || this.destroyed) return;
    this.fatalTriggered = true;
    this.onFatalRenderError?.(err);
  }

  private buildRoster(
    nick: string,
    colorIndex: number,
    botCount: number,
    teamMode = false,
    playerTeam: TeamId = 0,
    allyBotCount = 0,
  ): RosterEntry[] {
    const safeCi = Math.abs(Math.trunc(colorIndex)) % PCOLORS.length;
    const meColor = PCOLORS[safeCi] ?? PCOLORS[0]!;
    const roster: RosterEntry[] = [
      {
        id: this.localId,
        name: nick.trim() || 'Oyuncu',
        color: meColor.c,
        ci: safeCi,
        bot: false,
        host: true,
        ready: true,
        ...(teamMode ? { team: playerTeam } : {}),
      },
    ];
    if (teamMode) {
      const enemyTeam: TeamId = playerTeam === 0 ? 1 : 0;
      const allies = clamp(Math.trunc(allyBotCount), 0, 2);
      const enemies = clamp(Math.trunc(botCount), 1, 5 - allies);
      let bIdx = 0;
      for (let i = 0; i < allies; i++) {
        const ci = (safeCi + bIdx + 1) % PCOLORS.length;
        const col = PCOLORS[ci] ?? PCOLORS[0]!;
        roster.push({
          id: `b${bIdx}`,
          name: BOTNAMES[bIdx % BOTNAMES.length] ?? `Bot${bIdx + 1}`,
          color: col.c,
          ci,
          bot: true,
          host: false,
          ready: true,
          team: playerTeam,
        });
        bIdx += 1;
      }
      for (let i = 0; i < enemies; i++) {
        const ci = (safeCi + bIdx + 1) % PCOLORS.length;
        const col = PCOLORS[ci] ?? PCOLORS[0]!;
        roster.push({
          id: `b${bIdx}`,
          name: BOTNAMES[bIdx % BOTNAMES.length] ?? `Bot${bIdx + 1}`,
          color: col.c,
          ci,
          bot: true,
          host: false,
          ready: true,
          team: enemyTeam,
        });
        bIdx += 1;
      }
      return roster;
    }
    const count = clamp(botCount, 1, 5);
    for (let i = 0; i < count; i++) {
      const ci = (safeCi + i + 1) % PCOLORS.length;
      const col = PCOLORS[ci] ?? PCOLORS[0]!;
      const name = BOTNAMES[i % BOTNAMES.length] ?? `Bot${i + 1}`;
      roster.push({
        id: `b${i}`,
        name,
        color: col.c,
        ci,
        bot: true,
        host: false,
        ready: true,
      });
    }
    return roster;
  }

  async start(): Promise<void> {
    if (this.destroyed || this.game) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    this.viewW = w;
    this.viewH = h;

    class ArenaScene extends Phaser.Scene {
      private readonly controller: PhaserArenaController;

      constructor(controller: PhaserArenaController) {
        super('ArenaScene');
        this.controller = controller;
      }

      create(): void {
        try {
          this.controller.onSceneCreate(this);
          this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            this.controller.onSceneShutdown();
          });
        } catch (err) {
          this.controller.triggerFatalRenderError(err);
        }
      }

      override update(_time: number, deltaMs: number): void {
        try {
          this.controller.onSceneUpdate(deltaMs);
        } catch (err) {
          this.controller.triggerFatalRenderError(err);
        }
      }
    }

    try {
      const renderType = detectExplicitRenderType();
      const config: Phaser.Types.Core.GameConfig = {
        type: renderType,
        canvas: this.canvas,
        width: w,
        height: h,
        backgroundColor: '#080b11',
        antialias: true,
        roundPixels: false,
        powerPreference: 'high-performance',
        banner: false,
        audio: { noAudio: true },
        scale: {
          mode: Phaser.Scale.NONE,
          width: w,
          height: h,
        },
        scene: [new ArenaScene(this)],
      };

      this.game = new Phaser.Game(config);
      this.bindDomEvents();
      this.ensureAudioUnlocked();
      this.emitHud();

      if (typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
        this.resizeObserver = new ResizeObserver(() => {
          this.handleResize();
        });
        this.resizeObserver.observe(this.canvas.parentElement);
      }
    } catch (err) {
      this.triggerFatalRenderError(err);
      throw err;
    }
  }

  private onSceneCreate(scene: Phaser.Scene): void {
    this.scene = scene;
    this.isWebGL = scene.renderer.type === Phaser.WEBGL;

    // Build shared core textures only once (tiny GPU footprint)
    buildCorePhaserTextures(scene);

    // Layers ordered cleanly back-to-front
    this.worldLayer = scene.add.layer().setDepth(10);
    this.barrelLayer = scene.add.layer().setDepth(20);
    this.pickupLayer = scene.add.layer().setDepth(22);
    this.ghostLayer = scene.add.layer().setDepth(28);
    this.playerLayer = scene.add.layer().setDepth(30);
    this.fxLayer = scene.add.layer().setDepth(40);
    this.uiLayer = scene.add.layer().setDepth(60);

    // World graphics helpers
    this.sightGfx = scene.add.graphics();
    this.worldLayer.add(this.sightGfx);

    this.bulletGfx = scene.add.graphics();
    this.fxLayer.add(this.bulletGfx);

    this.hitboxGfx = scene.add.graphics();
    this.fxLayer.add(this.hitboxGfx);

    this.hitmarkerGfx = scene.add.graphics().setDepth(92);
    this.lockWarnGfx = scene.add.graphics().setDepth(93);
    this.fxLayer.add([this.hitmarkerGfx, this.lockWarnGfx]);

    // World-space floating pickup action badge (high-DPI crisp text)
    this.pickupBadge = scene.add
      .text(0, 0, '', {
        fontFamily: '"Chakra Petch", sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: 'rgba(6, 9, 15, 0.94)',
        stroke: '#05070c',
        strokeThickness: 4,
        resolution: this.textRes,
        padding: { left: 9, right: 9, top: 4, bottom: 4 },
      })
      .setOrigin(0.5, 1)
      .setVisible(false)
      .setDepth(55);
    this.fxLayer.add(this.pickupBadge);

    // Phaser 4 ParticleEmitters (zero per-frame allocations)
    this.sparkEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.spark, {
      emitting: false,
      lifespan: { min: 140, max: 360 },
      speed: { min: 150, max: 480 },
      scaleX: { start: 0.95, end: 0.1 },
      scaleY: { start: 0.72, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravityY: 560,
      rotate: (p?: Phaser.GameObjects.Particles.Particle) =>
        p ? Math.atan2(p.velocityY, p.velocityX) * (180 / Math.PI) : 0,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 240,
    });
    this.fxLayer.add(this.sparkEmitter);

    this.smokeEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.smoke, {
      emitting: false,
      lifespan: { min: 320, max: 760 },
      speed: { min: 25, max: 145 },
      scale: { start: 0.42, end: 1.5 },
      alpha: { start: 0.56, end: 0 },
      gravityY: -95,
      maxAliveParticles: 160,
    });
    this.fxLayer.add(this.smokeEmitter);

    this.ringEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.ring, {
      emitting: false,
      lifespan: 340,
      scale: { start: 0.25, end: 2.35 },
      alpha: { start: 0.85, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 32,
    });
    this.fxLayer.add(this.ringEmitter);

    this.flashEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.flash, {
      emitting: false,
      lifespan: 110,
      scale: { start: 0.58, end: 1.35 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 40,
    });
    this.fxLayer.add(this.flashEmitter);

    this.shellEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.shell, {
      emitting: false,
      lifespan: { min: 520, max: 850 },
      speedX: { min: -165, max: 165 },
      speedY: { min: -270, max: -130 },
      gravityY: 1120,
      rotate: { start: 0, end: 720 },
      alpha: { start: 1, end: 0 },
      scale: 0.72,
      maxAliveParticles: 90,
    });
    this.fxLayer.add(this.shellEmitter);

    this.dustEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
      emitting: false,
      lifespan: { min: 220, max: 460 },
      speedX: { min: -75, max: 75 },
      speedY: { min: -70, max: -15 },
      scale: { start: 0.34, end: 0.88 },
      alpha: { start: 0.48, end: 0 },
      tint: 0xdbeafe,
      maxAliveParticles: 110,
    });
    this.fxLayer.add(this.dustEmitter);

    this.healEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
      emitting: false,
      lifespan: { min: 380, max: 680 },
      speedY: { min: -150, max: -60 },
      speedX: { min: -60, max: 60 },
      scale: { start: 0.58, end: 0 },
      alpha: { start: 0.95, end: 0 },
      tint: 0x9dff3c,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: 50,
    });
    this.fxLayer.add(this.healEmitter);

    // Zero-FBO screen-space vignette & feedback overlays (sized dynamically for camera zoom!)
    this.vignetteImg = scene.add
      .image(this.viewW / 2, this.viewH / 2, TEXTURE_KEYS.vignette)
      .setScrollFactor(0)
      .setAlpha(0.86)
      .setDepth(75);
    this.lightningOverlay = scene.add
      .rectangle(this.viewW / 2, this.viewH / 2, this.viewW, this.viewH, 0xdbeafe, 0)
      .setScrollFactor(0)
      .setDepth(78);
    this.hurtOverlay = scene.add
      .rectangle(this.viewW / 2, this.viewH / 2, this.viewW, this.viewH, 0xff2a2a, 0)
      .setScrollFactor(0)
      .setDepth(80);
    this.flashOverlay = scene.add
      .rectangle(this.viewW / 2, this.viewH / 2, this.viewW, this.viewH, 0xffffff, 0)
      .setScrollFactor(0)
      .setDepth(81);
    this.hudFxGfx = scene.add.graphics().setScrollFactor(0).setDepth(82);
    this.uiLayer.add([
      this.vignetteImg,
      this.lightningOverlay,
      this.hurtOverlay,
      this.flashOverlay,
      this.hudFxGfx,
    ]);

    // Crosshair reticle (world space)
    this.crosshairImg = scene.add
      .image(WW / 2, WH / 2, TEXTURE_KEYS.crosshair)
      .setScale(0.75)
      .setVisible(false)
      .setDepth(90);
    this.fxLayer.add(this.crosshairImg);

    this.loadMapVisuals(this.match.mapIdx);
    this.syncFighters();
    this.updateCamera(1);
    this.emitHud();
  }

  private syncViewportOverlays(): void {
    // In Phaser 3/4, camera zoom also scales scrollFactor(0) objects around the camera center.
    // Compensating display size by 1/zoom keeps sky, vignette & flashes 100% edge-to-edge.
    const z = Math.max(0.2, this.camScale);
    const cw = Math.ceil(this.viewW / z) + 24;
    const ch = Math.ceil(this.viewH / z) + 24;
    const cx = this.viewW / 2;
    const cy = this.viewH / 2;

    if (this.mapVisuals.bgSkyImg) {
      this.mapVisuals.bgSkyImg.setPosition(cx, cy).setDisplaySize(cw, ch);
    }
    if (this.vignetteImg) {
      this.vignetteImg.setPosition(cx, cy).setDisplaySize(cw, ch);
    }
    if (this.lightningOverlay) {
      this.lightningOverlay.setPosition(cx, cy).setSize(cw, ch);
    }
    if (this.hurtOverlay) {
      this.hurtOverlay.setPosition(cx, cy).setSize(cw, ch);
    }
    if (this.flashOverlay) {
      this.flashOverlay.setPosition(cx, cy).setSize(cw, ch);
    }
  }

  private loadMapVisuals(mapIdx: number): void {
    const scene = this.scene;
    if (!scene || !this.worldLayer) return;
    if (this.lastMapIdx === mapIdx) return;
    this.lastMapIdx = mapIdx;

    const mapW = this.match.mapW;
    const mapH = this.match.mapH;
    this.mapVisuals = buildMapVisuals({
      scene,
      worldLayer: this.worldLayer,
      prev: this.mapVisuals,
      mapIdx,
      mapW,
      mapH,
      viewW: this.viewW,
      viewH: this.viewH,
      lowFx: this.perf.lowFx,
    });

    this.camX = mapW / 2;
    this.camY = mapH / 2;
    this.nextLightning = 6 + Math.random() * 7;
    this.syncViewportOverlays();
  }

  private onSceneShutdown(): void {
    destroyMapVisuals(this.mapVisuals);
    this.clearVisualPools();
    this.scene = null;
  }

  private clearVisualPools(): void {
    for (const f of this.fighters.values()) f.root.destroy();
    this.fighters.clear();
    for (const b of this.barrels.values()) b.container.destroy();
    this.barrels.clear();
    for (const k of this.pickups.values()) k.container.destroy();
    this.pickups.clear();
    for (const r of this.rockets) {
      r.sprite.destroy();
      r.glow.destroy();
    }
    this.rockets.length = 0;
    for (const fl of this.floats) fl.node.destroy();
    this.floats.length = 0;
    for (const ch of this.chunks) ch.gfx.destroy();
    this.chunks.length = 0;
    for (const gh of this.ghosts) gh.sprite.destroy();
    this.ghosts.length = 0;
  }

  private bindDomEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('pointerdown', this.handleUserGesture, { passive: true });
    window.addEventListener('touchstart', this.handleUserGesture, { passive: true });
    window.addEventListener('mousedown', this.handleUserGesture, { passive: true });
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
  }

  private handleResize(): void {
    if (!this.game || this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(240, Math.round(rect.height || window.innerHeight));
    if (w === this.viewW && h === this.viewH) return;
    this.viewW = w;
    this.viewH = h;
    this.game.scale.resize(w, h);
    if (this.scene) {
      this.scene.cameras.main.setSize(w, h);
    }
    this.syncViewportOverlays();
  }

  private onSceneUpdate(deltaMs: number): void {
    if (this.destroyed || !this.scene) return;
    let dt = deltaMs / 1000;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.1) dt = 0.1;

    this.perf.recordFrame(dt);
    this.clockT += dt;

    const isOnline = Boolean(this.onlineTransport && this.onlineRoomCode);
    // Hitstop: offline pauses sim briefly; online NEVER blocks input, prediction, interpolation, or bullets
    let fxPaused = false;
    if (this.hitstopT > 0) {
      this.hitstopT = Math.max(0, this.hitstopT - dt);
      if (!isOnline) {
        this.updateCamera(dt * 0.25);
        return;
      }
      fxPaused = true;
    }

    if (!this.paused) {
      const prevPhase = this.match.phase;
      const isPlayingNow = prevPhase === 'playing';
      if (!isPlayingNow) {
        this.edges = { jump: false, punch: false, pick: false, roll: false };
        this.clearTouchEdges();
        this.mouseDown = false;
        this.mouseRightDown = false;
        const meIdle = this.match.byId(this.localId);
        if (meIdle) meIdle.jbuf = 0;
      }
      const inp = isPlayingNow ? this.buildLocalInput() : createDefaultInput();

      if (isOnline && this.onlineTransport && this.onlineRoomCode) {
        this.netInputAcc += dt;
        const me = this.match.byId(this.localId);
        if (this.match.phase === 'playing' && me && me.alive) {
          this.acc += dt;
          let steps = 0;
          while (this.acc >= FIXED_STEP && steps < 4) {
            const stepEdge = inp.jump || inp.punch || inp.pick || inp.roll;
            // Keep prediction timers in sync with authoritative server Match.step()
            me.fireCd -= FIXED_STEP;
            me.punchCd -= FIXED_STEP;
            me.rollCd -= FIXED_STEP;
            me.invT -= FIXED_STEP;
            me.hurtT -= FIXED_STEP;
            me.dropT -= FIXED_STEP;
            me.punchT -= FIXED_STEP;
            me.regrabT -= FIXED_STEP;
            if (me.rollT > 0) me.rollT -= FIXED_STEP;

            const seq = this.predictor.record(inp, FIXED_STEP);
            this.match.control(me, inp, FIXED_STEP);
            this.match.physics(me, FIXED_STEP);
            // Send edge actions (jump/roll/punch/pick) immediately so the throttle never drops them
            if (stepEdge || this.netInputAcc >= 0.033) {
              this.netInputAcc = 0;
              this.onlineTransport.send({ t: 'input', seq, input: { ...inp } });
            }
            inp.jump = false;
            inp.punch = false;
            inp.pick = false;
            inp.roll = false;
            this.acc -= FIXED_STEP;
            steps += 1;
          }
          if (steps > 0) {
            this.edges = { jump: false, punch: false, pick: false, roll: false };
            this.clearTouchEdges();
          }
          this.predictor.decay(dt);
        } else if (this.netInputAcc >= 0.08) {
          this.netInputAcc = 0;
          this.onlineTransport.send({ t: 'input', seq: 0, input: createDefaultInput() });
        }

        // Smooth remote players using adaptive interval + jitter delay (~100ms target at 30 Hz)
        const nowMs = performance.now();
        const delayMs = this.interpolator.getAdaptiveDelayMs();
        for (const p of this.match.players) {
          if (p.id === this.localId || !p.alive) continue;
          const pose = this.interpolator.sample(p.id, nowMs, delayMs);
          if (pose) {
            p.x = pose.x;
            p.y = pose.y;
            p.aim = pose.aim;
          }
        }
        // Smooth projectile extrapolation (locked rockets turn smoothly without jitter)
        extrapolateProjectiles(this.match.bullets, (id) => this.match.byId(id), dt);
      } else {
        // Offline 60 Hz authoritative match simulation
        this.acc += dt;
        let steps = 0;
        while (this.acc >= FIXED_STEP && steps < 5) {
          this.match.setInput(this.localId, inp);
          this.match.step(FIXED_STEP);
          if (this.match.phase !== 'playing') {
            this.edges = { jump: false, punch: false, pick: false, roll: false };
            this.clearTouchEdges();
          }
          inp.jump = false;
          inp.punch = false;
          inp.pick = false;
          inp.roll = false;
          this.acc -= FIXED_STEP;
          steps += 1;
        }
        if (steps >= 5) this.acc = 0;
        if (steps > 0) {
          this.edges = { jump: false, punch: false, pick: false, roll: false };
          this.clearTouchEdges();
        }
        if (this.match.events.length > 0) {
          this.processEventsList(this.match.events);
          this.match.events.length = 0;
        }
      }

      if (prevPhase !== 'playing' && this.match.phase === 'playing') {
        this.edges = { jump: false, punch: false, pick: false, roll: false };
        this.clearTouchEdges();
        this.mouseDown = false;
        this.mouseRightDown = false;
        const meGo = this.match.byId(this.localId);
        if (meGo) meGo.jbuf = 0;
      }

      // Dynamic music intensity (audible during combat, escalates in sudden death / final duel!)
      let aliveCount = 0;
      for (let i = 0; i < this.match.players.length; i++) {
        if (this.match.players[i]!.alive) aliveCount += 1;
      }
      const intense =
        this.match.phase === 'playing' &&
        (this.match.sudden || aliveCount <= 2 || this.match.roundTime < 22);
      this.sound.setIntensity(
        this.match.phase === 'playing' ? (intense ? 1 : 0.45) : 0.22,
      );
    } else {
      this.sound.setIntensity(0.2);
    }

    // Update timers & visual systems (only pause FX decay during online hitstop)
    this.updateCamera(fxPaused ? dt * 0.25 : dt);
    this.updateEffects(fxPaused ? 0 : dt);
    this.renderBarrels();
    this.renderPickups();
    this.renderFighters(fxPaused ? 0 : dt);
    this.renderBulletsAndSights(fxPaused ? 0 : dt);
    this.renderHitboxes();

    // Update HUD at ~10 Hz (zero React overhead during 60fps loop)
    this.hudAcc += dt;
    if (this.hudAcc >= 0.1) {
      this.hudAcc = 0;
      this.emitHud();
    }
  }

  private buildLocalInput(): InputState {
    const cam = this.scene?.cameras.main;
    const resolved = resolveLocalInput({
      match: this.match,
      localId: this.localId,
      keys: this.keys,
      codes: this.codes,
      edges: this.edges,
      mouseDown: this.mouseDown,
      mouseRightDown: this.mouseRightDown,
      mouseActive: this.mouseActive,
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      touchInput: this.touchInput,
      controlSettings: this.controlSettings,
      screenToWorld: cam ? (x, y) => cam.getWorldPoint(x, y) : null,
    });
    this.mouseActive = resolved.mouseActive;
    return resolved.input;
  }

  private clearTouchEdges(): void {
    clearTouchSourceEdges(this.touchInput);
  }

  private soundPanFor(x: number): number {
    return clamp((x - this.camX) / 560, -0.9, 0.9);
  }

  private soundVolFor(x: number, y: number): number {
    const d = Math.hypot(x - this.camX, y - this.camY);
    return clamp(1.15 - d / 1180, 0.16, 1);
  }

  private isTouchCameraMode(): boolean {
    if (this.controlSettings.touchMode === 'on') return true;
    if (this.controlSettings.touchMode === 'off') return false;
    if (this.touchInput && performance.now() - this.touchInput.lastTouchAt < 15_000) return true;
    return detectTouchDevice();
  }

  private addShake(amount: number, dirX = 0, dirY = 0): void {
    if (!this.controlSettings.screenShake) return;
    this.shake = Math.min(1.5, this.shake + amount);
    if (dirX !== 0 || dirY !== 0) {
      const len = Math.hypot(dirX, dirY) || 1;
      this.shakeDirX = (dirX / len) * amount * 8;
      this.shakeDirY = (dirY / len) * amount * 8;
    }
  }

  private processEventsList(events: GameEvent[]): void {
    const lowFx = this.perf.lowFx;
    const me = this.match.byId(this.localId);

    for (const ev of events) {
      this.onEvent?.(ev);
      switch (ev.t) {
        case 'round':
          this.sound.play('round', 1, 0, true);
          this.bannerText = `TUR ${ev.n}`;
          this.bannerT = 1.6;
          break;
        case 'tick':
          this.sound.play('tick', 0.95, 0, true);
          break;
        case 'go':
          this.sound.play('round', 1.1, 0, true);
          this.bannerText = 'BAŞLA!';
          this.bannerT = 0.95;
          this.zoomPunch = Math.max(this.zoomPunch, 0.03);
          break;
        case 'sudden':
          this.sound.play('lose', 0.95, 0, true);
          this.bannerText = 'ANİ ÖLÜM';
          this.bannerT = 2.0;
          this.addShake(0.42);
          break;
        case 'jump':
          this.sound.play('jump', this.soundVolFor(ev.x, ev.y) * 0.9, this.soundPanFor(ev.x));
          this.dustEmitter?.explode(lowFx ? 3 : 6, ev.x, ev.y);
          break;
        case 'land':
          this.sound.play('land', this.soundVolFor(ev.x, ev.y) * 0.85, this.soundPanFor(ev.x));
          this.dustEmitter?.explode(lowFx ? 2 : 6, ev.x, ev.y);
          break;
        case 'roll':
          this.sound.play('roll', this.soundVolFor(ev.x, ev.y) * 0.95, this.soundPanFor(ev.x));
          this.dustEmitter?.explode(lowFx ? 4 : 9, ev.x, ev.y);
          break;
        case 'empty':
          this.sound.play('empty', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x));
          break;
        case 'pick':
          this.sound.play('pickup', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x));
          this.ringEmitter?.setParticleTint(hexToNum(ev.c));
          this.ringEmitter?.explode(1, ev.x, ev.y - 12);
          break;
        case 'throw':
          this.sound.play('throw', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x));
          break;
        case 'heal':
          this.sound.play('pickup', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x));
          this.healEmitter?.explode(lowFx ? 6 : 15, ev.x, ev.y - 18);
          this.spawnFloat(ev.x, ev.y - 26, '+38', '#9dff3c');
          break;
        case 'disarm':
          this.sound.play('hit', 1, this.soundPanFor(ev.x));
          this.spawnFloat(ev.x, ev.y - 22, 'DÜŞTÜ!', '#ffb020');
          this.sparkEmitter?.setParticleTint(0xffb020);
          this.sparkEmitter?.explode(lowFx ? 5 : 12, ev.x, ev.y);
          break;
        case 'spark':
          this.sparkEmitter?.setParticleTint(hexToNum(ev.c));
          this.sparkEmitter?.explode(lowFx ? 2 : 5, ev.x, ev.y);
          break;
        case 'shot': {
          const def = WEAPONS[ev.w];
          const vol = this.soundVolFor(ev.x, ev.y);
          // priority=true prevents simultaneous gunfire from multiple players in the same snapshot batch from being muted
          this.sound.play(def.snd, vol, this.soundPanFor(ev.x), true);
          this.flashEmitter?.setParticleTint(hexToNum(ev.c));
          this.flashEmitter?.explode(1, ev.x, ev.y);
          if (!lowFx) {
            this.shellEmitter?.explode(1, ev.x - Math.cos(ev.a) * 14, ev.y - Math.sin(ev.a) * 14);
          }
          const isLocalShot =
            me &&
            me.alive &&
            Math.hypot(me.x - ev.x, me.y - AIM_Y - ev.y) < 58 &&
            (!me.weapon || me.weapon === ev.w);
          const shakeAdd =
            ev.w === 'rocket' ? 0.34 : ev.w === 'shotgun' || ev.w === 'sniper' ? 0.2 : 0.045;
          if (vol > 0.52) {
            this.addShake(shakeAdd, -Math.cos(ev.a), -Math.sin(ev.a));
          }
          if (isLocalShot) {
            this.crosshairBloom = Math.min(1.4, this.crosshairBloom + (ev.w === 'shotgun' ? 0.9 : 0.45));
            if (ev.w === 'shotgun' || ev.w === 'sniper' || ev.w === 'rocket') {
              this.zoomPunch = Math.max(this.zoomPunch, 0.025);
            }
          }
          for (const pl of this.match.players) {
            if (!pl.alive) continue;
            if (
              Math.hypot(pl.x - ev.x, pl.y - AIM_Y - ev.y) < 58 &&
              (!pl.weapon || pl.weapon === ev.w)
            ) {
              const rig = this.fighters.get(pl.id);
              if (rig) {
                rig.recoil = Math.min(
                  13,
                  ev.w === 'shotgun' || ev.w === 'rocket' ? 12 : ev.w === 'sniper' ? 11 : 6.5,
                );
                rig.muzzleT = 0.08;
              }
              break;
            }
          }
          break;
        }
        case 'punch':
          this.sound.play('punch', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x), Boolean(this.onlineTransport));
          if (ev.hit) {
            this.sparkEmitter?.setParticleTint(0xffffff);
            this.sparkEmitter?.explode(lowFx ? 5 : 10, ev.x, ev.y);
            this.addShake(0.14, ev.f, 0);
            this.hitmarkerT = 0.14;
            this.hitmarkerKill = false;
          }
          break;
        case 'hit': {
          this.sound.play('hit', this.soundVolFor(ev.x, ev.y) * 0.95, this.soundPanFor(ev.x), Boolean(this.onlineTransport));
          this.spawnFloat(
            ev.x + (Math.random() * 14 - 7),
            ev.y - 16,
            `-${Math.round(ev.d)}`,
            ev.kind === 'boom' ? '#ff7a18' : ev.kind === 'sudden' ? '#ff3b30' : '#ffd166',
          );
          this.sparkEmitter?.setParticleTint(hexToNum(ev.c));
          this.sparkEmitter?.explode(lowFx ? 4 : 9, ev.x, ev.y);
          const hitMe =
            me && Math.hypot(ev.x - me.x, ev.y - (me.y - 24)) < 56;
          if (hitMe) {
            this.hurtFlash = Math.min(0.68, this.hurtFlash + 0.36);
            this.hitIndicatorAngle = computeAttackerAngle(ev.dir);
            this.hitIndicatorT = 0.65;
            this.addShake(0.2, Math.cos(ev.dir), Math.sin(ev.dir));
            triggerHaptic('medium', this.controlSettings.haptics);
          } else {
            this.hitmarkerT = 0.14;
            this.hitmarkerKill = false;
          }
          break;
        }
        case 'boom':
          this.sound.play('boom', this.soundVolFor(ev.x, ev.y) * 1.18, this.soundPanFor(ev.x), true);
          this.ringEmitter?.setParticleTint(hexToNum(ev.c));
          this.ringEmitter?.explode(1, ev.x, ev.y);
          this.flashEmitter?.setParticleTint(0xffdf80);
          this.flashEmitter?.explode(2, ev.x, ev.y);
          this.sparkEmitter?.setParticleTint(0xff7a18);
          this.sparkEmitter?.explode(lowFx ? 12 : 30, ev.x, ev.y);
          this.smokeEmitter?.setParticleTint(0x3a3230);
          this.smokeEmitter?.explode(lowFx ? 8 : 20, ev.x, ev.y);
          this.addShake(0.92);
          this.zoomPunch = Math.max(this.zoomPunch, 0.06);
          if (this.controlSettings.screenFlash) {
            this.screenFlash = Math.min(0.34, this.screenFlash + 0.22);
          }
          this.hitstopT = Math.max(this.hitstopT, 0.048);
          triggerHaptic('heavy', this.controlSettings.haptics);
          break;
        case 'kill': {
          this.sound.play('death', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x), true);
          this.spawnRagdoll(ev.x, ev.y - 26, hexToNum(ev.vc), ev.kb);
          this.smokeEmitter?.setParticleTint(hexToNum(ev.vc));
          this.smokeEmitter?.explode(lowFx ? 8 : 20, ev.x, ev.y - 20);
          this.sparkEmitter?.setParticleTint(hexToNum(ev.vc));
          this.sparkEmitter?.explode(lowFx ? 10 : 22, ev.x, ev.y - 20);
          this.sparkEmitter?.setParticleTint(0xffffff);
          this.sparkEmitter?.explode(lowFx ? 6 : 14, ev.x, ev.y - 20);
          this.addShake(0.56);
          this.zoomPunch = Math.max(this.zoomPunch, 0.052);
          this.hitstopT = Math.max(this.hitstopT, 0.058);
          this.killFeed.unshift({
            id: this.killFeedSeq++,
            killerName: ev.kn,
            killerColor: ev.kc,
            victimName: ev.vn,
            victimColor: ev.vc,
            kind: ev.kind,
            ttl: 5.2,
          });
          if (this.killFeed.length > 5) this.killFeed.length = 5;
          if (ev.k === this.localId && ev.v !== this.localId) {
            this.hitmarkerT = 0.26;
            this.hitmarkerKill = true;
            this.streakCount = this.streakTimer > 0 ? this.streakCount + 1 : 1;
            this.streakTimer = 5.5;
            if (this.streakCount === 2) {
              this.bannerText = 'ÇİFT NAKAVT!';
              this.bannerT = 1.6;
            } else if (this.streakCount >= 3) {
              this.bannerText = `${this.streakCount}× SERİ!`;
              this.bannerT = 1.8;
            }
          }
          break;
        }
        case 'roundwin': {
          const myTeamWinKey =
            this.match.settings.teamMode && me && (me.team === 0 || me.team === 1)
              ? getTeamWinnerKey(me.team)
              : this.localId;
          if (ev.id === this.localId || ev.id === myTeamWinKey) {
            this.sound.play('win', 1, 0, true);
          } else {
            this.sound.play('lose', 0.85, 0, true);
          }
          break;
        }
        case 'matchend': {
          const myTeamWinKey =
            this.match.settings.teamMode && me && (me.team === 0 || me.team === 1)
              ? getTeamWinnerKey(me.team)
              : this.localId;
          if (this.match.matchWinner === this.localId || this.match.matchWinner === myTeamWinKey) {
            this.sound.play('win', 1.1, 0, true);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  private spawnFloat(x: number, y: number, text: string, color: string): void {
    const scene = this.scene;
    if (!scene || !this.fxLayer || this.floats.length > 28) return;
    const node = scene.add
      .text(x, y, text, {
        fontFamily: '"Chakra Petch", sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color,
        stroke: '#05070c',
        strokeThickness: 5,
        resolution: this.textRes,
      })
      .setOrigin(0.5);
    this.fxLayer.add(node);
    this.floats.push({ node, vy: -82, life: 0.78, maxLife: 0.78 });
  }

  private spawnRagdoll(x: number, y: number, color: number, kb: number): void {
    const scene = this.scene;
    if (!scene || !this.fxLayer) return;
    const pieces = this.perf.lowFx ? 6 : 10;
    for (let i = 0; i < pieces; i++) {
      const g = scene.add.graphics();
      const fill = i === 0 ? 0xf1c27d : i % 2 === 0 ? color : darkenColor(color, 0.68);
      g.fillStyle(fill, 1);
      g.lineStyle(2, 0x090d14, 1);
      if (i === 0) {
        g.fillCircle(0, 0, 8.5);
        g.strokeCircle(0, 0, 8.5);
        // Helmet fragment
        g.fillStyle(0x1e2636, 1);
        g.fillRoundedRect(-9, -9, 18, 8, 3);
      } else if (i >= 6) {
        // Small sharp shatter shards for stronger knockout impact
        g.fillTriangle(-5, 4, 0, -7, 5, 4);
        g.strokeTriangle(-5, 4, 0, -7, 5, 4);
      } else {
        g.fillRoundedRect(-6.5, -8.5, 13, 17, 3);
        g.strokeRoundedRect(-6.5, -8.5, 13, 17, 3);
      }
      g.setPosition(x, y);
      this.fxLayer.add(g);
      this.chunks.push({
        gfx: g,
        x,
        y,
        vx: (kb || 0) * 0.52 + (Math.random() - 0.5) * 440,
        vy: -280 - Math.random() * 310,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 22,
        life: 1.9 + Math.random() * 0.9,
        maxLife: 2.6,
        grounded: false,
      });
    }
  }

  private spawnRollGhost(rig: FighterRig, p: PlayerState): void {
    const scene = this.scene;
    if (!scene || !this.ghostLayer || this.ghosts.length > 16 || this.perf.lowFx) return;
    const sp = scene.add
      .image(p.x, p.y - 26, rig.texSet.torso)
      .setScale(0.5)
      .setFlipX(p.facing < 0)
      .setTint(hexToNum(p.color))
      .setAlpha(0.36);
    if (this.isWebGL) {
      sp.setTintMode(Phaser.TintModes.FILL);
    }
    this.ghostLayer.add(sp);
    this.ghosts.push({ sprite: sp, life: 0.22, maxLife: 0.22 });
  }

  private updateEffects(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.9);
    this.shakeDirX *= Math.pow(0.01, dt);
    this.shakeDirY *= Math.pow(0.01, dt);
    this.zoomPunch = Math.max(0, this.zoomPunch - dt * 0.28);
    this.crosshairBloom = Math.max(0, this.crosshairBloom - dt * 4.5);
    this.hitmarkerT = Math.max(0, this.hitmarkerT - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    this.hitIndicatorT = Math.max(0, this.hitIndicatorT - dt);
    this.screenFlash = Math.max(0, this.screenFlash - dt * 2.8);
    this.lightningT = Math.max(0, this.lightningT - dt * 3.8);

    // Occasional dramatic storm lightning flash on KALE (citadel)
    const pal = getMapPalette(this.match.mapIdx);
    if (pal.style === 'citadel' && !this.perf.lowFx) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.lightningT = 0.22;
        this.nextLightning = 7 + Math.random() * 7;
      }
    }

    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerText = null;
    }
    if (this.streakTimer > 0) this.streakTimer -= dt;

    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      const kf = this.killFeed[i]!;
      kf.ttl -= dt;
      if (kf.ttl <= 0) this.killFeed.splice(i, 1);
    }

    // Floating combat labels
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]!;
      f.life -= dt;
      f.node.y += f.vy * dt;
      f.vy += 125 * dt;
      const ratio = clamp(f.life / f.maxLife, 0, 1);
      f.node.setAlpha(ratio);
      f.node.setScale(ratio > 0.78 ? 1.18 : 0.96);
      if (f.life <= 0) {
        f.node.destroy();
        this.floats.splice(i, 1);
      }
    }

    // Roll afterimages
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const gh = this.ghosts[i]!;
      gh.life -= dt;
      gh.sprite.setAlpha(clamp(gh.life / gh.maxLife, 0, 1) * 0.4);
      if (gh.life <= 0) {
        gh.sprite.destroy();
        this.ghosts.splice(i, 1);
      }
    }

    // Knockout ragdoll chunks with simple tile bounce
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const ch = this.chunks[i]!;
      ch.life -= dt;
      if (!ch.grounded) {
        ch.vy += 1450 * dt;
        ch.x += ch.vx * dt;
        ch.y += ch.vy * dt;
        ch.rot += ch.vr * dt;
        for (const t of this.match.tiles) {
          if (ch.x >= t.x && ch.x <= t.x + t.w && ch.y >= t.y - 6 && ch.y <= t.y + 18 && ch.vy > 0) {
            ch.y = t.y - 6;
            ch.vy *= -0.32;
            ch.vx *= 0.65;
            ch.vr *= 0.5;
            if (Math.abs(ch.vy) < 40) ch.grounded = true;
            break;
          }
        }
      }
      ch.gfx.setPosition(ch.x, ch.y).setRotation(ch.rot);
      ch.gfx.setAlpha(clamp(ch.life / 0.65, 0, 1));
      if (ch.life <= 0) {
        ch.gfx.destroy();
        this.chunks.splice(i, 1);
      }
    }

    // Screen-space feedback rectangles (respects Flash toggle)
    if (this.lightningOverlay) {
      const a = this.controlSettings.screenFlash ? clamp(this.lightningT * 0.72, 0, 0.22) : 0;
      this.lightningOverlay.setFillStyle(0xe0f2fe, a);
    }
    if (this.hurtOverlay) {
      const suddenPulse = this.match.sudden ? 0.08 + Math.sin(this.clockT * 8) * 0.05 : 0;
      this.hurtOverlay.setFillStyle(0xff2a2a, clamp(this.hurtFlash * 0.34 + suddenPulse, 0, 0.36));
    }
    if (this.flashOverlay) {
      const a = this.controlSettings.screenFlash ? clamp(this.screenFlash, 0, 0.35) : 0;
      this.flashOverlay.setFillStyle(0xfff4d6, a);
    }

    // Crisp vector screen-space HUD effects: low-HP pulse, directional hit arc, off-screen enemy arrows
    if (this.hudFxGfx) {
      this.hudFxGfx.clear();
      const me = this.match.byId(this.localId);
      if (me) {
        const lowHpAlpha = computeLowHpPulse(me.hp, me.alive, this.clockT);
        if (lowHpAlpha > 0) {
          drawLowHpEdgeVignette(this.hudFxGfx, this.viewW, this.viewH, this.camScale, lowHpAlpha);
        }
      }
      if (this.hitIndicatorT > 0) {
        drawDirectionalHitIndicator(
          this.hudFxGfx,
          this.viewW,
          this.viewH,
          this.camScale,
          this.hitIndicatorAngle,
          clamp(this.hitIndicatorT / 0.65, 0, 1),
        );
      }
      drawOffscreenEnemyArrows(
        this.hudFxGfx,
        this.viewW,
        this.viewH,
        this.camScale,
        this.camX,
        this.camY,
        this.match.players,
        me,
        Boolean(this.match.settings.teamMode),
      );
    }

    // Approximate particle count for F3 perf monitor
    this.activeParticleCount =
      (this.sparkEmitter?.getAliveParticleCount() ?? 0) +
      (this.smokeEmitter?.getAliveParticleCount() ?? 0) +
      (this.mapVisuals.ambientEmitter?.getAliveParticleCount() ?? 0) +
      (this.dustEmitter?.getAliveParticleCount() ?? 0);
  }

  private updateCamera(dt: number): void {
    const scene = this.scene;
    if (!scene) return;
    const cam = scene.cameras.main;

    const mapW = this.match.mapW;
    const mapH = this.match.mapH;
    const me = this.match.byId(this.localId);
    const lookAheadWorld =
      this.mouseActive && me && me.alive ? cam.getWorldPoint(this.mouseX, this.mouseY) : null;
    const { tx, ty, scale } = computeArenaCameraTarget({
      mapW,
      mapH,
      viewW: this.viewW,
      viewH: this.viewH,
      players: this.match.players,
      localPlayer: me,
      corrX: this.predictor.corrX,
      corrY: this.predictor.corrY,
      lookAheadWorld,
      isTouch: this.isTouchCameraMode(),
    });

    const k = 1 - Math.pow(0.002, dt);
    this.camX = lerp(this.camX, tx, k);
    this.camY = lerp(this.camY, ty, k);
    this.camScale = lerp(this.camScale, scale + this.zoomPunch, 1 - Math.pow(0.02, dt));

    const shakeOn = this.controlSettings.screenShake;
    const sx = shakeOn
      ? (this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 12 : 0) + this.shakeDirX
      : 0;
    const sy = shakeOn
      ? (this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 12 : 0) + this.shakeDirY
      : 0;
    cam.setZoom(this.camScale);
    cam.centerOn(this.camX + sx, this.camY + sy);

    // Gap-free smooth parallax backdrop positioning
    if (this.mapVisuals.bgFar) {
      this.mapVisuals.bgFar.setPosition(
        lerp(mapW / 2, this.camX, 0.72),
        lerp(mapH / 2, this.camY, 0.78),
      );
    }
    if (this.mapVisuals.bgMid) {
      this.mapVisuals.bgMid.setPosition(
        lerp(mapW / 2, this.camX, 0.45),
        lerp(mapH / 2, this.camY, 0.56),
      );
    }

    this.syncViewportOverlays();
  }

  private groundBelow(x: number, y: number): number {
    let best = y + 260;
    for (const t of this.match.tiles) {
      if (x >= t.x - 10 && x <= t.x + t.w + 10 && t.y >= y - 4 && t.y < best) {
        best = t.y;
      }
    }
    return best;
  }

  private syncFighters(): void {
    const scene = this.scene;
    if (!scene || !this.playerLayer) return;
    syncFighterRigs({
      scene,
      playerLayer: this.playerLayer,
      fighters: this.fighters,
      players: this.match.players,
      localId: this.localId,
      teamMode: Boolean(this.match.settings.teamMode),
      textRes: this.textRes,
    });
  }

  private renderFighters(dt: number): void {
    const scene = this.scene;
    if (!scene || !this.playerLayer) return;
    renderFighterRigs({
      scene,
      playerLayer: this.playerLayer,
      fighters: this.fighters,
      players: this.match.players,
      localId: this.localId,
      teamMode: Boolean(this.match.settings.teamMode),
      textRes: this.textRes,
      isWebGL: this.isWebGL,
      lowFx: this.perf.lowFx,
      clockT: this.clockT,
      corrX: this.predictor.corrX,
      corrY: this.predictor.corrY,
      dt,
      groundBelow: (x, y) => this.groundBelow(x, y),
      onRunDust: (x, y) => {
        this.dustEmitter?.explode(1, x, y);
      },
      onRollGhost: (rig, p) => {
        this.spawnRollGhost(rig, p);
      },
    });
  }

  private renderBarrels(): void {
    const scene = this.scene;
    if (!scene || !this.barrelLayer) return;
    renderBarrelsLayer({
      scene,
      barrelLayer: this.barrelLayer,
      barrelsMap: this.barrels,
      barrels: this.match.barrels,
      clockT: this.clockT,
    });
  }

  private renderPickups(): void {
    const scene = this.scene;
    if (!scene || !this.pickupLayer) return;
    renderPickupsLayer({
      scene,
      pickupLayer: this.pickupLayer,
      pickupBadge: this.pickupBadge,
      pickupsMap: this.pickups,
      pickups: this.match.pickups,
      me: this.match.byId(this.localId),
      isTouchUi: this.isTouchCameraMode(),
      textRes: this.textRes,
      clockT: this.clockT,
    });
  }

  private renderBulletsAndSights(dt: number): void {
    const scene = this.scene;
    if (!this.bulletGfx || !this.sightGfx || !this.hitmarkerGfx || !scene || !this.fxLayer) return;
    renderBulletsSightsAndCrosshair({
      scene,
      fxLayer: this.fxLayer,
      bulletGfx: this.bulletGfx,
      sightGfx: this.sightGfx,
      hitmarkerGfx: this.hitmarkerGfx,
      lockWarnGfx: this.lockWarnGfx,
      crosshairImg: this.crosshairImg,
      rockets: this.rockets,
      bullets: this.match.bullets,
      me: this.match.byId(this.localId),
      localId: this.localId,
      byId: (id) => this.match.byId(id),
      corrX: this.predictor.corrX,
      corrY: this.predictor.corrY,
      mouseActive: this.mouseActive,
      mouseX: this.mouseX,
      mouseY: this.mouseY,
      crosshairBloom: this.crosshairBloom,
      hitmarkerT: this.hitmarkerT,
      hitmarkerKill: this.hitmarkerKill,
      clockT: this.clockT,
      lowFx: this.perf.lowFx,
      dt,
      onRocketSmoke: (x, y, locked) => {
        this.smokeEmitter?.setParticleTint(locked ? 0xcbd5e1 : 0x94a3b8);
        this.smokeEmitter?.explode(1, x, y);
      },
      onLocalLocked: () => {
        const nowMs = performance.now();
        if (nowMs - this.lastLockBeepAt >= 480) {
          this.lastLockBeepAt = nowMs;
          this.sound.play('lock', 0.9, 0, true);
        }
      },
    });
  }

  private renderHitboxes(): void {
    renderHitboxesOverlay(this.hitboxGfx, this.match.players, this.showHitboxes);
  }

  // ---- Online Sync Methods ----
  private handleOnlineMatchRestart(
    settings: MatchSettings,
    roster: RosterEntry[],
    snap: NetSnapshotMessage,
  ): void {
    this.predictor.clear();
    this.interpolator.clear();
    this.lastNetSnap = null;
    this.match = new Match(settings.map, settings, roster);
    this.match.localId = this.localId;
    this.lastMapIdx = -1;
    this.clearVisualPools();
    this.loadMapVisuals(this.match.mapIdx);
    this.syncFighters();
    this.streakCount = 0;
    this.bannerText = null;
    this.bannerT = 0;
    this.killFeed = [];
    this.paused = false;
    this.applyServerSnapshot(snap, true);
    this.emitHud();
  }

  private applyServerSnapshot(msg: NetSnapshotMessage, isInitial: boolean): void {
    const reconstructed = applyAuthoritativeSnapshot({
      match: this.match,
      localId: this.localId,
      lastNetSnap: this.lastNetSnap,
      msg,
      isInitial,
      nowMs: performance.now(),
      predictor: this.predictor,
      interpolator: this.interpolator,
      onPlayerRemoved: (id) => {
        const rig = this.fighters.get(id);
        if (rig) {
          rig.root.destroy();
          this.fighters.delete(id);
        }
      },
    });
    if (reconstructed) {
      this.lastNetSnap = reconstructed;
    }
  }

  // ---- Public Control API ----
  restart(
    settings?: MatchSettings,
    nick?: string,
    colorIndex?: number,
    playerTeam?: TeamId,
    allyBotCount?: number,
  ): void {
    const nextSettings = settings ?? this.match.settings;
    const me = this.match.byId(this.localId);
    const nextNick = nick ?? me?.name ?? 'Oyuncu';
    const nextCi = colorIndex ?? me?.ci ?? 0;
    const prevTeam = playerTeam ?? me?.team ?? 0;
    const prevAllies =
      allyBotCount ??
      (nextSettings.teamMode
        ? this.match.players.filter((p) => p.bot && p.team === prevTeam).length
        : 0);
    const roster = this.buildRoster(
      nextNick,
      nextCi,
      nextSettings.botCount,
      Boolean(nextSettings.teamMode),
      prevTeam,
      prevAllies,
    );
    this.match = new Match(nextSettings.map, nextSettings, roster);
    this.match.localId = this.localId;
    this.lastMapIdx = -1;
    this.clearVisualPools();
    this.loadMapVisuals(this.match.mapIdx);
    this.syncFighters();
    this.shake = 0;
    this.shakeDirX = 0;
    this.shakeDirY = 0;
    this.zoomPunch = 0;
    this.hurtFlash = 0;
    this.hitIndicatorT = 0;
    this.screenFlash = 0;
    this.lastLockBeepAt = 0;
    this.paused = false;
    this.acc = 0;
    this.edges = { jump: false, punch: false, pick: false, roll: false };
    this.clearTouchEdges();
    this.mouseDown = false;
    this.mouseRightDown = false;
    this.killFeed = [];
    this.streakCount = 0;
    this.bannerText = null;
    this.bannerT = 0;
    this.sound.setIntensity(0.45);
    this.emitHud();
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.emitHud();
  }

  setShowHitboxes(value: boolean): void {
    this.showHitboxes = value;
  }

  setFxQuality(mode: FxQualityMode): void {
    this.perf.setMode(mode);
  }

  setSoundEnabled(enabled: boolean): void {
    this.sound.setEnabled(enabled);
  }

  setMusicEnabled(enabled: boolean): void {
    this.sound.setMusicEnabled(enabled);
  }

  unlockAudio(): void {
    this.ensureAudioUnlocked();
  }

  setControlSettings(settings: ControlSettings): void {
    this.controlSettings = settings;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('pointerdown', this.handleUserGesture);
    window.removeEventListener('touchstart', this.handleUserGesture);
    window.removeEventListener('mousedown', this.handleUserGesture);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.onlineUnsub?.();
    this.onlineUnsub = null;
    // Keep the shared AudioContext unlocked across matches; just silence music on exit!
    this.sound.setIntensity(0);
    this.clearVisualPools();

    if (this.game) {
      this.game.destroy(false, false);
      this.game = null;
    }
    this.scene = null;
  }

  private emitHud(): void {
    this.onHudUpdate(
      buildHudSnapshot({
        match: this.match,
        localId: this.localId,
        perf: this.perf,
        activeParticles: this.activeParticleCount,
        paused: this.paused,
        banner: this.bannerText,
        killFeed: this.killFeed,
        online: Boolean(this.onlineTransport),
        roomCode: this.onlineRoomCode ?? undefined,
        pingMs: this.onlineTransport?.getRttMs() ?? undefined,
      }),
    );
  }
}
