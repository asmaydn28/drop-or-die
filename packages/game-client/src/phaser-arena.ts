import Phaser from 'phaser';
import {
  AIM_Y,
  BARREL_HP,
  FIXED_STEP,
  HIT_H,
  MAPS,
  Match,
  PH,
  PW,
  ROCKET_GRAVITY,
  ROLLD,
  WEAPONS,
  WKEYS,
  WH,
  WW,
  clamp,
  lerp,
  type GameEvent,
  type PlayerState,
  type WeaponKey,
} from '@drop-or-die/game-core';
import {
  BOTNAMES,
  PCOLORS,
  TEAMS,
  applyDeltaSnapshot,
  createDefaultInput,
  getTeamWinnerKey,
  parseTeamWinnerKey,
  type BotLevel,
  type InputState,
  type MatchSettings,
  type MatchSnapshot,
  type NetSnapshotMessage,
  type RosterEntry,
  type ServerMessage,
  type TeamId,
} from '@drop-or-die/shared';
import type { HudPlayerSummary, HudSnapshot, KillFeedEntry } from './index';
import type { Transport } from './net/transport';
import { PredictionBuffer, RemoteInterpolator } from './net/reconciliation';
import { PerfMonitor, type FxQualityMode } from './perf-monitor';
import { getSharedSoundEngine, type SoundEngine } from './sound';
import {
  DEFAULT_CONTROL_SETTINGS,
  computeTouchInput,
  resetTouchInputSource,
  triggerHaptic,
  type ControlSettings,
  type TouchInputSource,
} from './controls';
import {
  TEXTURE_KEYS,
  buildCorePhaserTextures,
  ensureFighterTextures,
  ensureMapTextures,
  getMapPalette,
  type FighterTextureSet,
} from './phaser-textures';
export { PhaserMenuBgController, type PhaserMenuBgOptions } from './phaser-menu-bg';

function hexToNum(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0xffffff;
}

function darkenColor(hex: number, factor = 0.6): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

function lightenColor(hex: number, factor = 0.35): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) + (255 - ((hex >> 16) & 255)) * factor));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) + (255 - ((hex >> 8) & 255)) * factor));
  const b = Math.min(255, Math.round((hex & 255) + (255 - (hex & 255)) * factor));
  return (r << 16) | (g << 8) | b;
}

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

interface FighterRig {
  root: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  bodyGroup: Phaser.GameObjects.Container;
  spinGroup: Phaser.GameObjects.Container;
  scarfGfx: Phaser.GameObjects.Graphics;
  legBack: Phaser.GameObjects.Image;
  legFront: Phaser.GameObjects.Image;
  torso: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  armGroup: Phaser.GameObjects.Container;
  muzzleLight: Phaser.GameObjects.Image;
  armSprite: Phaser.GameObjects.Image;
  weaponSprite: Phaser.GameObjects.Image;
  muzzleSprite: Phaser.GameObjects.Image;
  punchGfx: Phaser.GameObjects.Graphics;
  gloveSprite: Phaser.GameObjects.Image;
  shieldGfx: Phaser.GameObjects.Graphics;
  labelGroup: Phaser.GameObjects.Container;
  nameText: Phaser.GameObjects.Text;
  hpGfx: Phaser.GameObjects.Graphics;
  texSet: FighterTextureSet;
  paletteKey: string;
  walkPhase: number;
  runDustAcc: number;
  recoil: number;
  muzzleT: number;
  ghostAcc: number;
  scarfPhase: number;
  squashX: number;
  squashY: number;
  wasOnGround: boolean;
  lastVy: number;
  lastHp: number;
  lastName: string;
  lastWeapon: WeaponKey | null;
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

interface BarrelNode {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}

interface PickupNode {
  container: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  lastLabelKey: string;
}

interface RocketNode {
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  smokeAcc: number;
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
  private bgSkyImg: Phaser.GameObjects.Image | null = null;
  private bgFar: Phaser.GameObjects.Image | null = null;
  private bgMid: Phaser.GameObjects.Image | null = null;
  private tileImg: Phaser.GameObjects.Image | null = null;
  private pitImg: Phaser.GameObjects.Image | null = null;
  private ambientEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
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
    if (k === 'w' || k === ' ' || c === 'Space' || k === 'arrowup' || c === 'KeyW' || c === 'ArrowUp') {
      this.edges.jump = true;
    }
    if (k === 'f' || c === 'KeyF') this.edges.punch = true;
    if (k === 'e' || c === 'KeyE') this.edges.pick = true;
    if (k === 'shift' || c === 'ShiftLeft' || c === 'ShiftRight') this.edges.roll = true;
    if (k === 'h' || c === 'KeyH') this.showHitboxes = !this.showHitboxes;
    if (k === 'escape' || c === 'Escape') this.togglePause();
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
    this.fxLayer.add(this.hitmarkerGfx);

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
    this.uiLayer.add([this.vignetteImg, this.lightningOverlay, this.hurtOverlay, this.flashOverlay]);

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

    if (this.bgSkyImg) {
      this.bgSkyImg.setPosition(cx, cy).setDisplaySize(cw, ch);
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

    // Lazily generate ONLY the active map's artwork (saves ~75% GPU VRAM!)
    ensureMapTextures(scene, mapIdx);
    const pal = getMapPalette(mapIdx);

    // Clear previous map objects
    this.bgSkyImg?.destroy();
    this.bgSkyImg = null;
    this.bgFar?.destroy();
    this.bgFar = null;
    this.bgMid?.destroy();
    this.bgMid = null;
    this.tileImg?.destroy();
    this.tileImg = null;
    this.pitImg?.destroy();
    this.pitImg = null;
    this.ambientEmitter?.destroy();
    this.ambientEmitter = null;

    const mapW = this.match.mapW;
    const mapH = this.match.mapH;

    // Full-bleed painterly textured sky (zero shader/FBO black screen risk)
    this.bgSkyImg = scene.add
      .image(this.viewW / 2, this.viewH / 2, TEXTURE_KEYS.mapSky(mapIdx))
      .setScrollFactor(0)
      .setDepth(0);

    // Parallax far + mid realistic architectural layers (sized dynamically to mapW x mapH)
    this.bgFar = scene.add
      .image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapBgFar(mapIdx))
      .setScale(1.12)
      .setDepth(2);

    this.bgMid = scene.add
      .image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapBgMid(mapIdx))
      .setScale(1.06)
      .setDepth(4);

    // Foreground static platform artwork
    this.tileImg = scene.add.image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapTiles(mapIdx)).setDepth(10);
    this.worldLayer.add(this.tileImg);

    // Abyss hazard glow on pit maps (none by default on the 4 solid arenas)
    if (MAPS[mapIdx]?.pit) {
      this.pitImg = scene.add
        .image(mapW / 2, mapH + 90, TEXTURE_KEYS.mapPit(mapIdx))
        .setDepth(8);
      this.worldLayer.add(this.pitImg);
    }

    // Dynamic weather / atmospheric particles matched to arena biome
    if (pal.style === 'harbor' || pal.style === 'citadel') {
      const storm = pal.style === 'citadel';
      this.ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.rainDrop, {
        emitZone: {
          type: 'random',
          source: new Phaser.Geom.Rectangle(-160, -80, mapW + 420, 60),
        },
        frequency: this.perf.lowFx ? 55 : storm ? 16 : 24,
        lifespan: { min: 1100, max: 1650 },
        speedX: storm ? { min: -250, max: -180 } : { min: -140, max: -90 },
        speedY: storm ? { min: 860, max: 1120 } : { min: 720, max: 940 },
        scaleX: storm ? 1.1 : 0.9,
        scaleY: storm ? 1.25 : 1.0,
        rotate: storm ? 14 : 8,
        alpha: { start: storm ? 0.42 : 0.32, end: 0.08 },
        tint: storm ? 0xcfe8ff : 0xa5f3fc,
        maxAliveParticles: this.perf.lowFx ? 40 : storm ? 160 : 120,
      });
      this.ambientEmitter.setDepth(42);
    } else if (pal.style === 'foundry') {
      this.ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
        emitZone: {
          type: 'random',
          source: new Phaser.Geom.Rectangle(0, 0, mapW, mapH),
        },
        frequency: this.perf.lowFx ? 110 : 52,
        lifespan: { min: 2400, max: 4600 },
        speedY: { min: -64, max: -22 },
        speedX: { min: -22, max: 28 },
        scale: { start: 0.28, end: 0.05 },
        alpha: { start: 0.65, end: 0 },
        tint: pal.ambientTint,
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: this.perf.lowFx ? 28 : 64,
      });
      this.ambientEmitter.setDepth(14);
    } else {
      // Metro subterranean dust motes
      this.ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
        emitZone: {
          type: 'random',
          source: new Phaser.Geom.Rectangle(0, 0, mapW, mapH),
        },
        frequency: this.perf.lowFx ? 160 : 88,
        lifespan: { min: 3200, max: 5400 },
        speedY: { min: -14, max: 12 },
        speedX: { min: -18, max: 18 },
        scale: { start: 0.2, end: 0.04 },
        alpha: { start: 0.36, end: 0 },
        tint: pal.ambientTint,
        blendMode: Phaser.BlendModes.ADD,
        maxAliveParticles: this.perf.lowFx ? 20 : 42,
      });
      this.ambientEmitter.setDepth(14);
    }

    this.camX = mapW / 2;
    this.camY = mapH / 2;
    this.nextLightning = 6 + Math.random() * 7;
    this.syncViewportOverlays();
  }

  private onSceneShutdown(): void {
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

    // Brief hitstop freeze-frame on explosions / kills for juicy combat impact
    if (this.hitstopT > 0) {
      this.hitstopT = Math.max(0, this.hitstopT - dt);
      this.updateCamera(dt * 0.25);
      return;
    }

    if (!this.paused) {
      const inp = this.buildLocalInput();

      if (this.onlineTransport && this.onlineRoomCode) {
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
          this.onlineTransport.send({ t: 'input', seq: 0, input: { ...inp } });
        }

        // Smooth remote players
        const nowMs = performance.now();
        const rtt = this.onlineTransport.getRttMs();
        const delayMs = clamp(rtt * 0.8 + 80, 85, 210);
        for (const p of this.match.players) {
          if (p.id === this.localId || !p.alive) continue;
          const pose = this.interpolator.sample(p.id, nowMs, delayMs);
          if (pose) {
            p.x = pose.x;
            p.y = pose.y;
            p.aim = pose.aim;
          }
        }
        // Extrapolate projectiles gently between snapshots
        for (const b of this.match.bullets) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.type === 'rocket') b.vy += (b.gravity ?? ROCKET_GRAVITY) * dt;
        }
      } else {
        // Offline 60 Hz authoritative match simulation
        this.acc += dt;
        let steps = 0;
        while (this.acc >= FIXED_STEP && steps < 5) {
          this.match.setInput(this.localId, inp);
          this.match.step(FIXED_STEP);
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

      // Dynamic music intensity (audible during combat, escalates in sudden death / final duel!)
      const aliveCount = this.match.players.filter((p) => p.alive).length;
      const intense =
        this.match.phase === 'playing' &&
        (this.match.sudden || aliveCount <= 2 || this.match.roundTime < 22);
      this.sound.setIntensity(
        this.match.phase === 'playing' ? (intense ? 1 : 0.45) : 0.22,
      );
    } else {
      this.sound.setIntensity(0.2);
    }

    // Update timers & visual systems
    this.updateCamera(dt);
    this.updateEffects(dt);
    this.renderBarrels();
    this.renderPickups();
    this.renderFighters(dt);
    this.renderBulletsAndSights(dt);
    this.renderHitboxes();

    // Update HUD at ~10 Hz (zero React overhead during 60fps loop)
    this.hudAcc += dt;
    if (this.hudAcc >= 0.1) {
      this.hudAcc = 0;
      this.emitHud();
    }
  }

  private buildLocalInput(): InputState {
    const inp = createDefaultInput();
    const me = this.match.byId(this.localId);

    // Keyboard movement
    const left =
      this.keys.has('a') ||
      this.codes.has('KeyA') ||
      this.keys.has('arrowleft') ||
      this.codes.has('ArrowLeft');
    const right =
      this.keys.has('d') ||
      this.codes.has('KeyD') ||
      this.keys.has('arrowright') ||
      this.codes.has('ArrowRight');
    const downKey =
      this.keys.has('s') ||
      this.codes.has('KeyS') ||
      this.keys.has('arrowdown') ||
      this.codes.has('ArrowDown');
    const jumpHeld =
      this.codes.has('Space') ||
      this.keys.has(' ') ||
      this.codes.has('KeyW') ||
      this.keys.has('w') ||
      this.codes.has('ArrowUp') ||
      this.codes.has('arrowup');

    inp.mx = (left ? -1 : 0) + (right ? 1 : 0);
    inp.down = downKey;
    inp.fire = this.mouseDown || this.mouseRightDown || this.keys.has('j') || this.codes.has('KeyJ');
    inp.jump = this.edges.jump || (jumpHeld && !downKey && Boolean(me?.onGround));
    inp.punch = this.edges.punch;
    inp.pick = this.edges.pick;
    inp.roll = this.edges.roll;

    // Touch override
    let touchAimUsed = false;
    if (this.touchInput) {
      const hasTouchActive =
        this.touchInput.moveActive ||
        this.touchInput.aimActive ||
        this.touchInput.edgeJump ||
        this.touchInput.edgePunch ||
        this.touchInput.edgePick ||
        this.touchInput.edgeRoll;
      if (hasTouchActive) {
        const ti = computeTouchInput(this.touchInput, this.controlSettings);
        inp.mx = ti.mx;
        inp.down = ti.down;
        if (ti.jump) inp.jump = true;
        if (ti.punch) inp.punch = true;
        if (ti.pick) inp.pick = true;
        if (ti.roll) inp.roll = true;
        if (ti.aimMode === 'stick') {
          let aimAngle = ti.aim;
          if (this.controlSettings.aimAssist && me) {
            const maxCone = 0.24; // ~14° gentle cone
            const maxDist = me.weapon ? WEAPONS[me.weapon].range * 1.15 : 320;
            let bestDiff = maxCone;
            let bestAngle: number | null = null;
            for (const o of this.match.players) {
              if (o === me || !o.alive || this.match.areTeammates(me, o)) continue;
              const dx = o.x - me.x;
              const dy = o.y - AIM_Y - (me.y - AIM_Y);
              const dist = Math.hypot(dx, dy);
              if (dist > maxDist) continue;
              const targetAngle = Math.atan2(dy, dx);
              let diff = targetAngle - aimAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              if (
                Math.abs(diff) < Math.abs(bestDiff) &&
                this.match.los(me.x, me.y - AIM_Y, o.x, o.y - AIM_Y)
              ) {
                bestDiff = diff;
                bestAngle = targetAngle;
              }
            }
            if (bestAngle !== null) {
              aimAngle = aimAngle + bestDiff * 0.55;
            }
          }
          inp.aim = aimAngle;
          inp.aimMode = 'stick';
          if (ti.fire) inp.fire = true;
          this.mouseActive = false;
          touchAimUsed = true;
        } else if (ti.aimMode === 'auto') {
          inp.aimMode = 'auto';
          this.mouseActive = false;
          if (ti.fire) inp.fire = true;
          touchAimUsed = true;
        }
      }
    }

    // PC controls:
    // - Right-click held (without left-click): auto-aim nearest enemy in weapon range & fire!
    // - Left-click or moving mouse: manual cursor aim & fire
    if (!touchAimUsed) {
      if (this.mouseRightDown && !this.mouseDown) {
        inp.aimMode = 'auto';
        inp.fire = true;
      } else if (this.mouseActive && me && this.scene) {
        const worldPt = this.scene.cameras.main.getWorldPoint(this.mouseX, this.mouseY);
        inp.ax = worldPt.x;
        inp.ay = worldPt.y;
        inp.aimMode = 'mouse';
        inp.aim = Math.atan2(worldPt.y - (me.y - AIM_Y), worldPt.x - me.x);
      }
    }

    return inp;
  }

  private clearTouchEdges(): void {
    if (!this.touchInput) return;
    this.touchInput.edgeJump = false;
    this.touchInput.edgePunch = false;
    this.touchInput.edgePick = false;
    this.touchInput.edgeRoll = false;
  }

  private soundPanFor(x: number): number {
    return clamp((x - this.camX) / 560, -0.9, 0.9);
  }

  private soundVolFor(x: number, y: number): number {
    const d = Math.hypot(x - this.camX, y - this.camY);
    return clamp(1.15 - d / 1180, 0.16, 1);
  }

  private addShake(amount: number, dirX = 0, dirY = 0): void {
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
            this.addShake(0.2, ev.dir, -0.3);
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
          this.screenFlash = Math.min(0.34, this.screenFlash + 0.22);
          this.hitstopT = Math.max(this.hitstopT, 0.048);
          triggerHaptic('heavy', this.controlSettings.haptics);
          break;
        case 'kill': {
          this.sound.play('death', this.soundVolFor(ev.x, ev.y), this.soundPanFor(ev.x), true);
          this.spawnRagdoll(ev.x, ev.y - 26, hexToNum(ev.vc), ev.kb);
          this.smokeEmitter?.setParticleTint(hexToNum(ev.vc));
          this.smokeEmitter?.explode(lowFx ? 6 : 15, ev.x, ev.y - 20);
          this.sparkEmitter?.setParticleTint(0xffffff);
          this.sparkEmitter?.explode(lowFx ? 8 : 18, ev.x, ev.y - 20);
          this.addShake(0.5);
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
    const pieces = 6;
    for (let i = 0; i < pieces; i++) {
      const g = scene.add.graphics();
      const fill = i === 0 ? 0xf1c27d : i % 2 === 0 ? color : darkenColor(color, 0.7);
      g.fillStyle(fill, 1);
      g.lineStyle(2, 0x090d14, 1);
      if (i === 0) {
        g.fillCircle(0, 0, 8.5);
        g.strokeCircle(0, 0, 8.5);
        // Helmet fragment
        g.fillStyle(0x1e2636, 1);
        g.fillRoundedRect(-9, -9, 18, 8, 3);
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
        vx: (kb || 0) * 0.45 + (Math.random() - 0.5) * 360,
        vy: -240 - Math.random() * 260,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 18,
        life: 1.9 + Math.random() * 0.8,
        maxLife: 2.5,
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

    // Subtle pulsing pit glow
    if (this.pitImg) {
      this.pitImg.setAlpha(0.78 + Math.sin(this.clockT * 3.6) * 0.16);
    }

    // Screen-space feedback rectangles
    if (this.lightningOverlay) {
      this.lightningOverlay.setFillStyle(0xe0f2fe, clamp(this.lightningT * 0.72, 0, 0.22));
    }
    if (this.hurtOverlay) {
      const suddenPulse = this.match.sudden ? 0.08 + Math.sin(this.clockT * 8) * 0.05 : 0;
      this.hurtOverlay.setFillStyle(0xff2a2a, clamp(this.hurtFlash * 0.45 + suddenPulse, 0, 0.42));
    }
    if (this.flashOverlay) {
      this.flashOverlay.setFillStyle(0xfff4d6, clamp(this.screenFlash, 0, 0.35));
    }

    // Approximate particle count for F3 perf monitor
    this.activeParticleCount =
      (this.sparkEmitter?.getAliveParticleCount() ?? 0) +
      (this.smokeEmitter?.getAliveParticleCount() ?? 0) +
      (this.ambientEmitter?.getAliveParticleCount() ?? 0) +
      (this.dustEmitter?.getAliveParticleCount() ?? 0);
  }

  private updateCamera(dt: number): void {
    const scene = this.scene;
    if (!scene) return;
    const cam = scene.cameras.main;

    const mapW = this.match.mapW;
    const mapH = this.match.mapH;
    const isLargeMap = mapW >= 2000;
    const alive = this.match.players.filter((p) => p.alive);
    const me = this.match.byId(this.localId);
    let tx = mapW / 2;
    let ty = mapH / 2;
    let needW = isLargeMap ? 1680 : 1120;
    let needH = isLargeMap ? 880 : 660;

    if (me && me.alive) {
      const rx = me.x + this.predictor.corrX;
      const ry = me.y + this.predictor.corrY;
      // Compute bounding spread of all alive players so both mobile and PC dynamically
      // zoom out when battles stretch across the arena and zoom in when fighters cluster close.
      let x1 = rx;
      let x2 = rx;
      let y1 = ry;
      let y2 = ry;
      for (const p of alive) {
        if (p === me) continue;
        x1 = Math.min(x1, p.x);
        x2 = Math.max(x2, p.x);
        y1 = Math.min(y1, p.y);
        y2 = Math.max(y2, p.y);
      }

      const spreadW = x2 - x1;
      const spreadH = y2 - y1;
      const groupMidX = (x1 + x2) / 2;
      const groupMidY = (y1 + y2) / 2;

      // Subtle mouse look-ahead gives better tactical sightlines on desktop
      let lookX = 0;
      let lookY = 0;
      if (this.mouseActive) {
        const pt = cam.getWorldPoint(this.mouseX, this.mouseY);
        lookX = clamp((pt.x - rx) * 0.14, -120, 120);
        lookY = clamp((pt.y - (ry - AIM_Y)) * 0.11, -75, 75);
      }

      // Blend smoothly between player center and combat group center so you always track your fighter AND the fight
      tx = lerp(rx, groupMidX, alive.length > 1 ? 0.55 : 0) + lookX;
      ty = lerp(ry, groupMidY, alive.length > 1 ? 0.45 : 0) - 44 + lookY;
      needW = clamp(
        spreadW + (isLargeMap ? 680 : 540),
        isLargeMap ? 1180 : 820,
        Math.max(isLargeMap ? 2480 : 1680, mapW + 80),
      );
      needH = clamp(
        spreadH + (isLargeMap ? 560 : 460),
        isLargeMap ? 640 : 470,
        Math.max(isLargeMap ? 1140 : 940, mapH + 80),
      );
    } else if (alive.length > 0) {
      let x1 = Infinity;
      let x2 = -Infinity;
      let y1 = Infinity;
      let y2 = -Infinity;
      for (const p of alive) {
        x1 = Math.min(x1, p.x);
        x2 = Math.max(x2, p.x);
        y1 = Math.min(y1, p.y);
        y2 = Math.max(y2, p.y);
      }
      tx = (x1 + x2) / 2;
      ty = (y1 + y2) / 2 - 42;
      needW = clamp(x2 - x1 + 640, isLargeMap ? 1200 : 860, Math.max(1680, mapW + 80));
      needH = clamp(y2 - y1 + 500, isLargeMap ? 660 : 500, Math.max(940, mapH + 80));
    }

    // Unified dynamic zoom on both mobile and PC (no mobile FOV handicap)
    const maxZoom = isLargeMap ? 1.12 : 1.48;
    const minZoom = isLargeMap ? 0.28 : 0.34;
    const scale = clamp(
      Math.min(this.viewW / needW, this.viewH / needH),
      minZoom,
      maxZoom,
    );
    const halfW = this.viewW / (2 * scale);
    const halfH = this.viewH / (2 * scale);
    const maxY = mapH + (this.match.map.pit ? 150 : 40);
    tx = mapW > halfW * 2 ? clamp(tx, halfW, mapW - halfW) : mapW / 2;
    ty = maxY > halfH * 2 ? clamp(ty, halfH, maxY - halfH) : maxY / 2;

    const k = 1 - Math.pow(0.002, dt);
    this.camX = lerp(this.camX, tx, k);
    this.camY = lerp(this.camY, ty, k);
    this.camScale = lerp(this.camScale, scale + this.zoomPunch, 1 - Math.pow(0.02, dt));

    const sx = (this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 12 : 0) + this.shakeDirX;
    const sy = (this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 12 : 0) + this.shakeDirY;
    cam.setZoom(this.camScale);
    cam.centerOn(this.camX + sx, this.camY + sy);

    // Gap-free smooth parallax backdrop positioning
    if (this.bgFar) {
      this.bgFar.setPosition(
        lerp(mapW / 2, this.camX, 0.72),
        lerp(mapH / 2, this.camY, 0.78),
      );
    }
    if (this.bgMid) {
      this.bgMid.setPosition(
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

  private applyPartTint(img: Phaser.GameObjects.Image, hurt: boolean): void {
    if (hurt) {
      img.setTint(0xffffff);
      if (this.isWebGL) {
        img.setTintMode(Phaser.TintModes.FILL);
      }
    } else {
      img.clearTint();
    }
  }

  private syncFighters(): void {
    const scene = this.scene;
    if (!scene || !this.playerLayer) return;

    const activeIds = new Set(this.match.players.map((p) => p.id));
    for (const [id, rig] of this.fighters.entries()) {
      if (!activeIds.has(id)) {
        rig.root.destroy();
        this.fighters.delete(id);
      }
    }

    for (const p of this.match.players) {
      const isMe = p.id === this.localId;
      const paletteKey = `${p.color}_${p.skin || '#f1c27d'}_${isMe ? '1' : '0'}`;
      const existing = this.fighters.get(p.id);
      if (existing) {
        if (existing.paletteKey !== paletteKey) {
          const nextTex = ensureFighterTextures(scene, p.color, p.skin || '#f1c27d', isMe);
          existing.texSet = nextTex;
          existing.paletteKey = paletteKey;
          existing.torso.setTexture(nextTex.torso);
          existing.head.setTexture(nextTex.head);
          existing.legFront.setTexture(nextTex.legFront);
          existing.legBack.setTexture(nextTex.legBack);
          existing.armSprite.setTexture(nextTex.arm);
          existing.gloveSprite.setTexture(nextTex.glove);
          existing.aura.setTint(hexToNum(p.color));
        }
        continue;
      }

      const texSet = ensureFighterTextures(scene, p.color, p.skin || '#f1c27d', isMe);

      const root = scene.add.container(p.x, p.y);
      const shadow = scene.add.image(0, 0, TEXTURE_KEYS.shadow).setAlpha(0.75);
      const teamInfoInit =
        this.match.settings.teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
      const aura = scene.add
        .image(0, -24, TEXTURE_KEYS.glow)
        .setTint(teamInfoInit ? hexToNum(teamInfoInit.color) : hexToNum(p.color))
        .setAlpha(teamInfoInit ? (isMe ? 0.34 : 0.24) : isMe ? 0.26 : 0.14)
        .setScale(teamInfoInit ? 0.86 : 0.76);

      const bodyGroup = scene.add.container(0, 0);
      const spinGroup = scene.add.container(0, -24);

      const scarfGfx = scene.add.graphics();
      const legBack = scene.add
        .image(-2, 8, texSet.legBack)
        .setOrigin(0.47, 0.083)
        .setScale(0.48);
      const legFront = scene.add
        .image(2, 8, texSet.legFront)
        .setOrigin(0.47, 0.083)
        .setScale(0.48);
      const torso = scene.add
        .image(0, -2, texSet.torso)
        .setOrigin(0.5, 0.5)
        .setScale(0.5);
      const head = scene.add
        .image(1, -21, texSet.head)
        .setOrigin(0.5, 0.5)
        .setScale(0.49);

      const armGroup = scene.add.container(0, 24 - AIM_Y);
      const muzzleLight = scene.add
        .image(26, 0, TEXTURE_KEYS.glow)
        .setTint(0xffcf6e)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.9)
        .setAlpha(0.5)
        .setVisible(false);
      const armSprite = scene.add
        .image(0, 0, texSet.arm)
        .setOrigin(0.136, 0.5)
        .setScale(0.52);
      const weaponSprite = scene.add
        .image(16, 0, TEXTURE_KEYS.weapon('pistol'))
        .setScale(0.54)
        .setVisible(false);
      const muzzleSprite = scene.add
        .image(40, -1, TEXTURE_KEYS.flash)
        .setScale(0.72)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      armGroup.add([muzzleLight, armSprite, weaponSprite, muzzleSprite]);

      const punchGfx = scene.add.graphics();
      const gloveSprite = scene.add
        .image(0, 0, texSet.glove)
        .setScale(0.58)
        .setVisible(false);

      spinGroup.add([scarfGfx, legBack, legFront, torso, head, armGroup, punchGfx, gloveSprite]);
      bodyGroup.add(spinGroup);

      const shieldGfx = scene.add.graphics();

      const labelGroup = scene.add.container(0, -76);
      const hpGfx = scene.add.graphics();
      const teamInfo =
        this.match.settings.teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
      const labelTitle = teamInfo ? `[${teamInfo.short}] ${p.name}` : p.name;
      const labelColor = isMe ? '#fef08a' : (teamInfo?.color ?? '#ffffff');
      const nameText = scene.add
        .text(0, -19, labelTitle, {
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: labelColor,
          backgroundColor: 'rgba(6, 9, 15, 0.78)',
          stroke: '#05070c',
          strokeThickness: 4.5,
          resolution: this.textRes,
          padding: { left: 6, right: 6, top: 2, bottom: 2 },
        })
        .setOrigin(0.5);
      labelGroup.add([hpGfx, nameText]);

      root.add([shadow, aura, bodyGroup, shieldGfx, labelGroup]);
      this.playerLayer.add(root);

      this.fighters.set(p.id, {
        root,
        shadow,
        aura,
        bodyGroup,
        spinGroup,
        scarfGfx,
        legBack,
        legFront,
        torso,
        head,
        armGroup,
        muzzleLight,
        armSprite,
        weaponSprite,
        muzzleSprite,
        punchGfx,
        gloveSprite,
        shieldGfx,
        labelGroup,
        nameText,
        hpGfx,
        texSet,
        paletteKey,
        walkPhase: Math.random() * Math.PI * 2,
        runDustAcc: 0,
        recoil: 0,
        muzzleT: 0,
        ghostAcc: 0,
        scarfPhase: Math.random() * Math.PI * 2,
        squashX: 1,
        squashY: 1,
        wasOnGround: true,
        lastVy: 0,
        lastHp: -1,
        lastName: p.name,
        lastWeapon: null,
      });
    }
  }

  private renderFighters(dt: number): void {
    this.syncFighters();

    for (const p of this.match.players) {
      const rig = this.fighters.get(p.id);
      if (!rig) continue;

      if (!p.alive) {
        rig.root.setVisible(false);
        continue;
      }
      rig.root.setVisible(true);

      const isMe = p.id === this.localId;
      const rx = isMe ? p.x + this.predictor.corrX : p.x;
      const ry = isMe ? p.y + this.predictor.corrY : p.y;
      rig.root.setPosition(rx, ry);

      // Landing / Jumping squash & stretch physics!
      if (!rig.wasOnGround && p.onGround && rig.lastVy > 140) {
        const impact = clamp(rig.lastVy / 750, 0.35, 1);
        rig.squashX = 1 + 0.24 * impact;
        rig.squashY = 1 - 0.2 * impact;
      } else if (rig.wasOnGround && !p.onGround && p.vy < -160) {
        rig.squashX = 0.85;
        rig.squashY = 1.18;
      }
      rig.wasOnGround = p.onGround;
      rig.lastVy = p.vy;
      const sk = 1 - Math.pow(0.0005, dt);
      rig.squashX = lerp(rig.squashX, 1, sk);
      rig.squashY = lerp(rig.squashY, 1, sk);

      // Dynamic contact shadow hugs nearest platform below
      const groundY = this.groundBelow(rx, ry);
      const distGround = clamp(groundY - ry, 0, 220);
      const shScale = clamp(1 - distGround / 260, 0.25, 1.05);
      rig.shadow.setPosition(0, distGround + 1).setScale(shScale * 0.72, shScale * 0.65);
      rig.shadow.setAlpha(clamp(0.76 - distGround / 260, 0.12, 0.76));

      // Animation phases
      const speed = Math.abs(p.vx);
      if (p.onGround && speed > 30) {
        rig.walkPhase += dt * (speed / 30);
        rig.runDustAcc += dt;
        if (rig.runDustAcc > 0.11 && !this.perf.lowFx) {
          rig.runDustAcc = 0;
          this.dustEmitter?.explode(1, rx - p.facing * 8, ry - 2);
        }
      } else {
        rig.walkPhase += dt * 2.2;
      }
      rig.scarfPhase += dt * (4.2 + speed * 0.032);
      rig.recoil = Math.max(0, rig.recoil - dt * 44);
      if (rig.muzzleT > 0) rig.muzzleT -= dt;

      // Apply squash-and-stretch + subtle sprint lean on bodyGroup
      const lean = p.rollT > 0 ? 0 : clamp(p.vx / 1800, -0.14, 0.14);
      rig.bodyGroup.setScale(rig.squashX, rig.squashY);
      rig.bodyGroup.setRotation(lean);

      // Roll spin + ghost afterimages
      if (p.rollT > 0) {
        const k = 1 - p.rollT / ROLLD;
        rig.spinGroup.setRotation(p.facing * k * Phaser.Math.TAU);
        rig.ghostAcc += dt;
        if (rig.ghostAcc >= 0.042) {
          rig.ghostAcc = 0;
          this.spawnRollGhost(rig, p);
        }
      } else {
        rig.spinGroup.setRotation(0);
      }

      const f = p.facing;
      const aimLeft = Math.cos(p.aim) < 0;
      const lookLeft = p.weapon ? aimLeft : f < 0;
      const bob = p.onGround ? Math.sin(rig.walkPhase * 2) * (speed > 35 ? 2.0 : 0.7) : -1.5;

      // Articulated hip-pivoted leg swing
      const swing = p.onGround && speed > 35 ? Math.sin(rig.walkPhase) * 0.62 : p.onGround ? 0 : 0.34;
      rig.legBack.setFlipX(lookLeft).setPosition(-f * 2, 8 + bob * 0.4).setRotation(-swing);
      rig.legFront.setFlipX(lookLeft).setPosition(f * 2, 8 + bob * 0.4).setRotation(swing);

      // Torso & head facing direction + subtle breath bob
      rig.torso.setFlipX(lookLeft).setPosition(0, -2 + bob);
      const headTilt = p.weapon ? clamp(Math.sin(p.aim) * 0.18, -0.22, 0.22) : 0;
      rig.head
        .setFlipX(lookLeft)
        .setPosition((lookLeft ? -1 : 1) * 1.2, -21 + bob * 1.15)
        .setRotation(headTilt);

      // Phaser 4 crisp hurt tint across every body part
      const isHurt = p.hurtT > 0;
      this.applyPartTint(rig.legBack, isHurt);
      this.applyPartTint(rig.legFront, isHurt);
      this.applyPartTint(rig.torso, isHurt);
      this.applyPartTint(rig.head, isHurt);
      this.applyPartTint(rig.armSprite, isHurt);
      this.applyPartTint(rig.weaponSprite, isHurt);

      // Dynamic flowing tactical scarf tail
      const sg = rig.scarfGfx;
      sg.clear();
      const baseCol = hexToNum(p.color);
      const scarfCol = isHurt ? 0xffffff : lightenColor(baseCol, 0.36);
      const tailWave = Math.sin(rig.scarfPhase) * 4.5;
      const tailDrag = clamp(-p.vx * 0.048, -16, 16);
      const dir = lookLeft ? 1 : -1;
      sg.lineStyle(5, 0x06090f, 0.88);
      sg.beginPath();
      sg.moveTo(dir * 5, -13 + bob);
      sg.lineTo(dir * 14 + tailDrag * 0.55, -10 + bob + tailWave * 0.65);
      sg.lineTo(dir * 23 + tailDrag, -5 + bob + tailWave);
      sg.strokePath();
      sg.lineStyle(3.2, scarfCol, 0.96);
      sg.beginPath();
      sg.moveTo(dir * 5, -13 + bob);
      sg.lineTo(dir * 14 + tailDrag * 0.55, -10 + bob + tailWave * 0.65);
      sg.lineTo(dir * 23 + tailDrag, -5 + bob + tailWave);
      sg.strokePath();

      // Aiming arm + detailed 2x weapon sprite (with recoil kick + muzzle illumination!)
      rig.armGroup.setPosition(0, 24 - AIM_Y + bob);
      rig.armGroup.setRotation(p.aim);
      rig.armSprite.setFlipY(aimLeft);
      if (p.weapon) {
        if (rig.lastWeapon !== p.weapon) {
          rig.weaponSprite.setTexture(TEXTURE_KEYS.weapon(p.weapon));
          rig.lastWeapon = p.weapon;
        }
        rig.weaponSprite.setVisible(true);
        rig.weaponSprite.setFlipY(aimLeft);
        rig.armSprite.setPosition(-rig.recoil * 0.65, aimLeft ? -2 : 2);
        rig.weaponSprite.setPosition(17 - rig.recoil, aimLeft ? -1.5 : 1.5);
        if (rig.muzzleT > 0) {
          rig.muzzleSprite.setVisible(true);
          rig.muzzleSprite.setPosition(40 - rig.recoil, 0);
          rig.muzzleSprite.setScale(0.6 + Math.random() * 0.42);
          rig.muzzleSprite.setRotation(Math.random() * Math.PI);
          rig.muzzleLight.setVisible(true);
          rig.muzzleLight.setPosition(34 - rig.recoil, 0);
          rig.muzzleLight.setAlpha(0.55);
        } else {
          rig.muzzleSprite.setVisible(false);
          rig.muzzleLight.setVisible(false);
        }
      } else {
        rig.armSprite.setPosition(0, aimLeft ? -1 : 1);
        rig.weaponSprite.setVisible(false);
        rig.muzzleSprite.setVisible(false);
        rig.muzzleLight.setVisible(false);
        rig.lastWeapon = null;
      }

      // Melee punch glove + motion smear arc
      rig.punchGfx.clear();
      if (!p.weapon && p.punchT > 0) {
        const reach = 19 + Math.sin((p.punchT / 0.18) * Math.PI) * 20;
        const px = Math.cos(p.aim) * reach;
        const py = 24 - AIM_Y + Math.sin(p.aim) * reach;
        rig.punchGfx.lineStyle(7, scarfCol, 0.42);
        rig.punchGfx.beginPath();
        rig.punchGfx.moveTo(0, 24 - AIM_Y);
        rig.punchGfx.lineTo(px, py);
        rig.punchGfx.strokePath();
        rig.gloveSprite.setVisible(true).setPosition(px, py).setScale(0.66);
      } else {
        rig.gloveSprite.setVisible(false);
      }

      // Invulnerability shield ring
      rig.shieldGfx.clear();
      if (p.invT > 0) {
        rig.shieldGfx.lineStyle(2.5, 0x38e4ff, 0.65 + Math.sin(this.clockT * 18) * 0.25);
        rig.shieldGfx.strokeCircle(0, -HIT_H / 2 + 4, 31);
      }

      // Floating health bar + ammo micro-bar + crisp name badge
      rig.labelGroup.setPosition(0, -76 + bob);
      const teamInfo =
        this.match.settings.teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
      const desiredLabel = teamInfo ? `[${teamInfo.short}] ${p.name}` : p.name;
      if (rig.lastName !== desiredLabel) {
        rig.nameText.setText(desiredLabel);
        rig.nameText.setColor(isMe ? '#fef08a' : (teamInfo?.color ?? '#ffffff'));
        rig.lastName = desiredLabel;
      }
      const hpInt = Math.max(0, Math.round(p.hp));
      const hpPct = clamp(hpInt / 100, 0, 1);
      const hg = rig.hpGfx;
      hg.clear();
      hg.fillStyle(0x05070c, 0.92);
      hg.fillRoundedRect(-30, -5, 60, 10, 3);
      hg.lineStyle(teamInfo ? 2 : 1, teamInfo ? hexToNum(teamInfo.color) : 0xffffff, teamInfo ? 0.95 : 0.22);
      hg.strokeRoundedRect(-30, -5, 60, 10, 3);
      const hpColor = hpInt > 55 ? 0x9dff3c : hpInt > 26 ? 0xffb020 : 0xff3b30;
      hg.fillStyle(hpColor, 1);
      if (hpPct > 0) {
        hg.fillRoundedRect(-28, -3, 56 * hpPct, 6, 2);
      }
      if (p.weapon) {
        const amPct = clamp(p.ammo / Math.max(1, WEAPONS[p.weapon].ammo), 0, 1);
        hg.fillStyle(0x05070c, 0.85);
        hg.fillRect(-28, 6, 56, 3);
        hg.fillStyle(hexToNum(WEAPONS[p.weapon].c), 1);
        if (amPct > 0) {
          hg.fillRect(-28, 6, 56 * amPct, 3);
        }
      }
      if (isMe) {
        hg.fillStyle(0xfef08a, 1);
        hg.beginPath();
        hg.moveTo(-5, -39);
        hg.lineTo(5, -39);
        hg.lineTo(0, -32);
        hg.closePath();
        hg.fill();
      }
      rig.lastHp = hpInt;
    }
  }

  private renderBarrels(): void {
    const scene = this.scene;
    if (!scene || !this.barrelLayer) return;

    const seen = new Set<number>();
    for (const b of this.match.barrels) {
      if (!b.alive) continue;
      seen.add(b.id);
      let node = this.barrels.get(b.id);
      if (!node) {
        const container = scene.add.container(b.x, b.y);
        const shadow = scene.add.image(0, 1, TEXTURE_KEYS.shadow).setScale(0.72, 0.55);
        const glow = scene.add
          .image(0, -22, TEXTURE_KEYS.glow)
          .setTint(0xff5a3c)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.18)
          .setScale(0.65);
        const body = scene.add.image(0, -23, TEXTURE_KEYS.barrel).setScale(0.84);
        container.add([shadow, glow, body]);
        this.barrelLayer.add(container);
        node = { container, shadow, body, glow };
        this.barrels.set(b.id, node);
      }
      node.container.setPosition(b.x, b.y);
      const low = b.hp < BARREL_HP * 0.55;
      node.body.setTexture(low ? TEXTURE_KEYS.barrelDanger : TEXTURE_KEYS.barrel);
      node.glow.setAlpha(low ? 0.36 + Math.sin(this.clockT * 16) * 0.2 : 0.14);
    }

    for (const [id, node] of this.barrels.entries()) {
      if (!seen.has(id)) {
        node.container.destroy();
        this.barrels.delete(id);
      }
    }
  }

  private renderPickups(): void {
    const scene = this.scene;
    if (!scene || !this.pickupLayer) return;

    const me = this.match.byId(this.localId);
    const isTouchRecent = Boolean(this.touchInput && performance.now() - this.touchInput.lastTouchAt < 15_000);
    let nearestId = -1;
    let nearestLabel = '';
    let nearestX = 0;
    let nearestY = 0;
    let bestDist = 66;

    const seen = new Set<number>();
    for (const k of this.match.pickups) {
      seen.add(k.id);
      const colHex = k.kind === 'health' ? 0x9dff3c : hexToNum(WEAPONS[k.w].c);
      const labelStr = k.kind === 'health' ? '+38 CAN' : WEAPONS[k.w].n;
      const labelKey = k.kind === 'health' ? 'health' : k.w;
      const labelColor =
        k.kind === 'health' ? '#bef264' : `#${lightenColor(colHex, 0.38).toString(16).padStart(6, '0')}`;

      let node = this.pickups.get(k.id);
      if (!node) {
        const container = scene.add.container(k.x, k.y);
        const glow = scene.add
          .image(0, 0, TEXTURE_KEYS.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(0.84)
          .setAlpha(0.36);
        const ring = scene.add.image(0, 14, TEXTURE_KEYS.ring).setScale(0.4, 0.14).setAlpha(0.75);
        const icon = scene.add.image(
          0,
          0,
          k.kind === 'health' ? TEXTURE_KEYS.medkit : TEXTURE_KEYS.weapon(k.w),
        );
        const label = scene.add
          .text(0, -24, labelStr, {
            fontFamily: '"Chakra Petch", sans-serif',
            fontSize: '13px',
            fontStyle: 'bold',
            color: labelColor,
            backgroundColor: 'rgba(6, 9, 15, 0.88)',
            stroke: '#05070c',
            strokeThickness: 3.5,
            resolution: this.textRes,
            padding: { left: 6, right: 6, top: 2, bottom: 2 },
          })
          .setOrigin(0.5, 1);
        container.add([glow, ring, icon, label]);
        this.pickupLayer.add(container);
        node = { container, glow, ring, icon, label, lastLabelKey: labelKey };
        this.pickups.set(k.id, node);
      }
      const bob = Math.sin(k.bob * 3.2 + this.clockT * 2.5) * 4;
      node.container.setPosition(k.x, k.y);
      node.glow.setTint(colHex).setPosition(0, bob).setAlpha(0.34 + Math.sin(this.clockT * 4) * 0.12);
      node.ring.setTint(colHex);
      if (k.kind === 'health') {
        node.icon.setTexture(TEXTURE_KEYS.medkit).setScale(0.78).setPosition(0, bob);
      } else {
        node.icon.setTexture(TEXTURE_KEYS.weapon(k.w)).setScale(0.58).setPosition(0, bob);
      }
      if (node.lastLabelKey !== labelKey) {
        node.label.setText(labelStr).setColor(labelColor);
        node.lastLabelKey = labelKey;
      }
      node.label.setPosition(0, -22 + bob);

      if (me && me.alive && (k.kind === 'health' || k.ammo > 0)) {
        const d = Math.hypot(k.x - me.x, k.y - (me.y - 24));
        if (d < bestDist) {
          bestDist = d;
          nearestId = k.id;
          nearestLabel = isTouchRecent ? `AL · ${labelStr}` : `[E] ${labelStr}`;
          nearestX = k.x;
          nearestY = k.y - 26 + bob;
        }
      }
    }

    for (const [id, node] of this.pickups.entries()) {
      if (!seen.has(id)) {
        node.container.destroy();
        this.pickups.delete(id);
      } else {
        node.label.setVisible(id !== nearestId);
      }
    }

    if (this.pickupBadge) {
      if (nearestId >= 0) {
        this.pickupBadge.setVisible(true).setText(nearestLabel).setPosition(nearestX, nearestY);
      } else {
        this.pickupBadge.setVisible(false);
      }
    }
  }

  private renderBulletsAndSights(dt: number): void {
    const bg = this.bulletGfx;
    const sg = this.sightGfx;
    const hmg = this.hitmarkerGfx;
    const scene = this.scene;
    if (!bg || !sg || !hmg || !scene || !this.fxLayer) return;

    bg.clear();
    sg.clear();
    hmg.clear();

    // Tactical laser sight for local player when armed
    const me = this.match.byId(this.localId);
    if (me && me.alive && me.weapon && me.ammo > 0) {
      const def = WEAPONS[me.weapon];
      const ox = me.x + this.predictor.corrX;
      const oy = me.y + this.predictor.corrY - AIM_Y;
      const len = Math.min(def.range, 400);
      const ex = ox + Math.cos(me.aim) * len;
      const ey = oy + Math.sin(me.aim) * len;
      sg.lineStyle(1.8, hexToNum(def.c), 0.25);
      sg.beginPath();
      sg.moveTo(ox + Math.cos(me.aim) * 28, oy + Math.sin(me.aim) * 28);
      sg.lineTo(ex, ey);
      sg.strokePath();
      sg.fillStyle(hexToNum(def.c), 0.6);
      sg.fillCircle(ex, ey, 3.2);
    }

    // Update rocket sprite pool
    let rocketIdx = 0;
    for (const b of this.match.bullets) {
      if (b.type === 'rocket') {
        let rnode = this.rockets[rocketIdx];
        if (!rnode) {
          const sprite = scene.add.image(b.x, b.y, TEXTURE_KEYS.rocketProj).setScale(0.86);
          const glow = scene.add
            .image(b.x, b.y, TEXTURE_KEYS.glow)
            .setTint(0xff6b2c)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setScale(0.46)
            .setAlpha(0.78);
          this.fxLayer.add([glow, sprite]);
          rnode = { sprite, glow, smokeAcc: 0 };
          this.rockets.push(rnode);
        }
        const ang = Math.atan2(b.vy, b.vx);
        rnode.sprite.setVisible(true).setPosition(b.x, b.y).setRotation(ang);
        rnode.glow
          .setVisible(true)
          .setPosition(b.x - Math.cos(ang) * 16, b.y - Math.sin(ang) * 16);
        rnode.smokeAcc += dt;
        if (rnode.smokeAcc >= 0.03 && !this.perf.lowFx) {
          rnode.smokeAcc = 0;
          this.smokeEmitter?.setParticleTint(0x94a3b8);
          this.smokeEmitter?.explode(1, b.x - Math.cos(ang) * 18, b.y - Math.sin(ang) * 18);
        }
        rocketIdx += 1;
      } else {
        // High-visibility multi-layer ballistic tracer
        const tx = b.x - b.vx * 0.044;
        const ty = b.y - b.vy * 0.044;
        const col = hexToNum(b.c);
        bg.lineStyle(9, col, 0.34);
        bg.beginPath();
        bg.moveTo(b.x, b.y);
        bg.lineTo(tx, ty);
        bg.strokePath();

        bg.lineStyle(4, col, 0.96);
        bg.beginPath();
        bg.moveTo(b.x, b.y);
        bg.lineTo(tx, ty);
        bg.strokePath();

        bg.fillStyle(0xffffff, 1);
        bg.fillCircle(b.x, b.y, 3.8);
      }
    }
    for (let i = rocketIdx; i < this.rockets.length; i++) {
      const rnode = this.rockets[i]!;
      rnode.sprite.setVisible(false);
      rnode.glow.setVisible(false);
    }

    // Dynamic world-space crosshair reticle + crisp hitmarker X flash!
    if (this.crosshairImg) {
      if (me && me.alive && this.mouseActive) {
        const pt = scene.cameras.main.getWorldPoint(this.mouseX, this.mouseY);
        const bloom = 0.74 + this.crosshairBloom * 0.24;
        this.crosshairImg.setVisible(true).setPosition(pt.x, pt.y).setScale(bloom);
        this.crosshairImg.setTint(hexToNum(me.weapon ? WEAPONS[me.weapon].c : me.color));

        if (this.hitmarkerT > 0) {
          const hmCol = this.hitmarkerKill ? 0xff3b30 : 0xffffff;
          const hmA = clamp(this.hitmarkerT / (this.hitmarkerKill ? 0.26 : 0.14), 0, 1);
          const s1 = 6;
          const s2 = this.hitmarkerKill ? 15 : 12;
          hmg.lineStyle(this.hitmarkerKill ? 3 : 2.2, hmCol, hmA);
          for (const dx of [-1, 1]) {
            for (const dy of [-1, 1]) {
              hmg.beginPath();
              hmg.moveTo(pt.x + dx * s1, pt.y + dy * s1);
              hmg.lineTo(pt.x + dx * s2, pt.y + dy * s2);
              hmg.strokePath();
            }
          }
        }
      } else {
        this.crosshairImg.setVisible(false);
      }
    }
  }

  private renderHitboxes(): void {
    const hg = this.hitboxGfx;
    if (!hg) return;
    hg.clear();
    if (!this.showHitboxes) return;
    for (const p of this.match.players) {
      if (!p.alive) continue;
      hg.lineStyle(1.5, 0x22e0ff, 0.8);
      hg.strokeRect(p.x - PW / 2, p.y - PH, PW, PH);
      hg.lineStyle(1.5, 0xff2e88, 0.8);
      hg.strokeRect(p.x - PW / 2, p.y - HIT_H, PW, HIT_H);
    }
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
    const reconstructed = applyDeltaSnapshot(this.lastNetSnap, msg);
    if (!reconstructed) return;
    this.lastNetSnap = reconstructed;

    const prevPhase = this.match.phase;
    this.match.phase = reconstructed.ph;
    this.match.phaseT = reconstructed.pt;
    this.match.roundTime = reconstructed.rt;
    this.match.round = reconstructed.rn;
    this.match.sudden = reconstructed.sd === 1;
    this.match.winner = reconstructed.wn;
    this.match.matchWinner = reconstructed.mw;

    const nowMs = performance.now();
    const ackSeq = msg.ack[this.localId] ?? 0;

    for (const sp of reconstructed.p) {
      const p = this.match.byId(sp.i);
      if (!p) continue;

      if (sp.i === this.localId && !isInitial && this.match.phase === 'playing') {
        const predX = p.x;
        const predY = p.y;

        p.x = sp.x;
        p.y = sp.y;
        p.vx = sp.vx;
        p.vy = sp.vy;
        p.hp = sp.hp;
        p.alive = sp.al === 1;
        p.facing = sp.f;
        p.aim = sp.a;
        p.weapon = sp.w >= 0 && sp.w < WKEYS.length ? (WKEYS[sp.w] ?? null) : null;
        p.ammo = sp.am;
        p.rollT = sp.rl;
        p.hurtT = sp.hu;
        p.punchT = sp.pu;
        p.onGround = sp.og === 1;
        p.kills = sp.k;
        p.deaths = sp.d;
        p.score = sp.sc;
        p.dmg = sp.dm;

        if (p.alive) {
          const pending = this.predictor.ack(ackSeq);
          for (let i = 0; i < pending.length; i++) {
            const item = pending[i]!;
            this.match.control(p, item.input, item.dt);
            this.match.physics(p, item.dt);
          }
          if (prevPhase === 'playing') {
            this.predictor.applyCorrection(predX, predY, p.x, p.y);
          }
        } else {
          this.predictor.clear();
        }
      } else {
        p.x = sp.x;
        p.y = sp.y;
        p.vx = sp.vx;
        p.vy = sp.vy;
        p.hp = sp.hp;
        p.alive = sp.al === 1;
        p.facing = sp.f;
        p.aim = sp.a;
        p.weapon = sp.w >= 0 && sp.w < WKEYS.length ? (WKEYS[sp.w] ?? null) : null;
        p.ammo = sp.am;
        p.rollT = sp.rl;
        p.hurtT = sp.hu;
        p.punchT = sp.pu;
        p.onGround = sp.og === 1;
        p.kills = sp.k;
        p.deaths = sp.d;
        p.score = sp.sc;
        p.dmg = sp.dm;
        if (sp.i !== this.localId) {
          this.interpolator.push(sp, nowMs);
        }
      }
    }

    this.match.bullets = reconstructed.b.map((b) => ({
      x: b[0],
      y: b[1],
      vx: b[2],
      vy: b[3],
      dmg: 0,
      own: '',
      life: 1,
      type: b[4] === 1 ? 'rocket' : 'bullet',
      c: b[6] || '#ffb020',
      ci: b[5],
    }));

    if (reconstructed.k) {
      const prevBob = new Map<number, number>();
      for (const old of this.match.pickups) prevBob.set(old.id, old.bob);
      this.match.pickups = reconstructed.k.map((k) => ({
        id: k.i,
        x: k.x,
        y: k.y,
        vx: 0,
        vy: 0,
        kind: k.kd === 1 ? 'health' : 'weapon',
        w: k.w >= 0 && k.w < WKEYS.length ? (WKEYS[k.w] ?? 'pistol') : 'pistol',
        ammo: k.am,
        life: 30,
        bob: prevBob.get(k.i) ?? 0,
      }));
    }

    if (reconstructed.r) {
      const nextBarrels = reconstructed.r.map((br) => ({
        id: br[0],
        hp: br[1],
        alive: br[2] === 1,
        x: br[3] ?? this.match.barrels[br[0]]?.x ?? 0,
        y: br[4] ?? this.match.barrels[br[0]]?.y ?? 0,
        fuse: br[2] === 1 ? 0 : -1,
        src: null,
      }));
      this.match.barrels = nextBarrels;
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
    this.screenFlash = 0;
    this.paused = false;
    this.acc = 0;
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
    const players: HudPlayerSummary[] = this.match.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      hp: Math.max(0, Math.round(p.hp)),
      alive: p.alive,
      score: p.score,
      kills: p.kills,
      deaths: p.deaths,
      dmg: Math.round(p.dmg),
      weapon: p.weapon,
      ammo: p.ammo,
      maxAmmo: p.weapon ? WEAPONS[p.weapon].ammo : 0,
      bot: p.bot,
      ...(p.team === 0 || p.team === 1 ? { team: p.team } : {}),
    }));

    const me = players.find((p) => p.id === this.localId) ?? null;
    const rawMe = this.match.byId(this.localId);
    let nearPickupLabel: string | null = null;
    if (rawMe && rawMe.alive) {
      for (const k of this.match.pickups) {
        if (k.kind === 'weapon' && k.ammo <= 0) continue;
        if (Math.hypot(k.x - rawMe.x, k.y - (rawMe.y - 26)) < 58) {
          nearPickupLabel = k.kind === 'health' ? 'CAN +38' : WEAPONS[k.w].n;
          break;
        }
      }
    }

    const winnerTeam = parseTeamWinnerKey(this.match.winner);
    const matchWinnerTeam = parseTeamWinnerKey(this.match.matchWinner);
    const winnerPlayer =
      this.match.winner && winnerTeam === null ? this.match.byId(this.match.winner) : undefined;
    const matchWinnerPlayer =
      this.match.matchWinner && matchWinnerTeam === null
        ? this.match.byId(this.match.matchWinner)
        : undefined;

    this.onHudUpdate({
      phase: this.match.phase,
      phaseT: this.match.phaseT,
      round: this.match.round,
      wins: this.match.settings.wins,
      roundTime: this.match.roundTime,
      sudden: this.match.sudden,
      winnerName:
        winnerTeam !== null ? `${TEAMS[winnerTeam].name} TAKIM` : (winnerPlayer?.name ?? null),
      matchWinnerName:
        matchWinnerTeam !== null
          ? `${TEAMS[matchWinnerTeam].name} TAKIM`
          : (matchWinnerPlayer?.name ?? null),
      mapName: this.match.map.name,
      localId: this.localId,
      me,
      players,
      fps: this.perf.fps,
      frameMs: this.perf.frameMs,
      resolutionScale: this.perf.resolutionScale,
      lowFx: this.perf.lowFx,
      activeParticles: this.activeParticleCount,
      paused: this.paused,
      nearPickupLabel,
      banner: this.bannerText,
      killFeed: [...this.killFeed],
      online: Boolean(this.onlineTransport),
      roomCode: this.onlineRoomCode ?? undefined,
      pingMs: this.onlineTransport?.getRttMs() ?? undefined,
      teamMode: Boolean(this.match.settings.teamMode),
      winnerTeam,
      matchWinnerTeam,
    });
  }
}
