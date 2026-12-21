import {
  Application,
  Container,
  Graphics,
  Particle,
  ParticleContainer,
  Sprite,
  Text,
  TextStyle,
  type Texture,
} from 'pixi.js';
import {
  WKEYS,
  AIM_Y,
  BARREL_HP,
  FIXED_STEP,
  HIT_H,
  MAPS,
  Match,
  PH,
  PW,
  ROLLD,
  WEAPONS,
  WH,
  WW,
  clamp,
  lerp,
  type GameEvent,
  type PlayerState,
  type TileDef,
  type WeaponKey,
} from '@drop-or-die/game-core';
import {
  BOTNAMES,
  COSTUMES,
  PCOLORS,
  applyDeltaSnapshot,
  createDefaultInput,
  type BotLevel,
  type CostumeId,
  type InputState,
  type MatchSettings,
  type MatchSnapshot,
  type NetSnapshotMessage,
  type RosterEntry,
  type ServerMessage,
} from '@drop-or-die/shared';
import type { HudPlayerSummary, HudSnapshot, KillFeedEntry } from './index';
import type { Transport } from './net/transport';
import { PredictionBuffer, RemoteInterpolator } from './net/reconciliation';
import { PerfMonitor, type FxQualityMode } from './perf-monitor';
import { SlotPool } from './pool';
import { SoundEngine } from './sound';
import {
  DEFAULT_CONTROL_SETTINGS,
  computeTouchInput,
  resetTouchInputSource,
  triggerHaptic,
  type ControlSettings,
  type TouchInputSource,
} from './controls';
import {
  buildMapTextureCache,
  createCoreTextures,
  type CoreTextureSet,
  type MapTextureCache,
} from './textures';

function hexToNum(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0xffffff;
}

type ParticleKind = 'spark' | 'flash' | 'ring' | 'smoke' | 'dust' | 'shell';

interface SimParticle {
  active: boolean;
  kind: ParticleKind;
  p: Particle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  maxSize: number;
  grav: number;
  drag: number;
  rot: number;
  vr: number;
  color: number;
}

interface FloatingTextItem {
  active: boolean;
  node: Text;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface CorpseItem {
  active: boolean;
  node: Container;
  torso: Sprite;
  head: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  grounded: boolean;
}

interface PlayerVisual {
  root: Container;
  shadow: Sprite;
  glow: Sprite;
  body: Container;
  legL: Sprite;
  legR: Sprite;
  torsoBg: Sprite;
  torso: Sprite;
  torsoShade: Sprite;
  belt: Sprite;
  head: Sprite;
  helmet: Sprite;
  band: Sprite;
  visor: Sprite;
  headgear: Graphics;
  armGroup: Container;
  arm: Sprite;
  gun: Sprite;
  fist: Sprite;
  shield: Graphics;
  labelGroup: Container;
  nameText: Text;
  hpBg: Sprite;
  hpFill: Sprite;
  chevron: Graphics;
  walkPhase: number;
  runDustAcc: number;
  lastHp: number;
  lastName: string;
  lastCostume: CostumeId | '';
}

interface BulletVisual {
  container: Container;
  tracer: Sprite;
  core: Sprite;
}

interface PickupVisual {
  container: Container;
  glow: Sprite;
  ring: Sprite;
  icon: Sprite;
}

interface BarrelVisual {
  container: Container;
  shadow: Sprite;
  body: Sprite;
  pulse: Sprite;
}

export type TutorialAction = 'move' | 'jump' | 'pick' | 'shoot' | 'punch' | 'roll';

export interface OnlineSessionConfig {
  transport: Transport;
  roomCode: string;
  localId: string;
  roster: RosterEntry[];
  settings: MatchSettings;
  initialSnapshot: NetSnapshotMessage;
}

export interface PixiArenaOptions {
  canvas: HTMLCanvasElement;
  settings: MatchSettings;
  nick: string;
  colorIndex: number;
  costume?: CostumeId;
  botLevel?: BotLevel;
  fxQuality?: FxQualityMode;
  soundEnabled?: boolean;
  controlSettings?: ControlSettings;
  touchInput?: TouchInputSource;
  tutorial?: boolean;
  online?: OnlineSessionConfig;
  onHudUpdate: (hud: HudSnapshot) => void;
  onEvent?: (ev: GameEvent) => void;
  onTutorialAction?: (action: TutorialAction) => void;
  onFatalRenderError?: (err: unknown) => void;
}

/**
 * Faz 2 PixiJS v8 WebGL render + juice kontrolcüsü.
 * - Statik katmanlar (gökyüzü, paralaks şehir, karolar, ışık hüzmeleri, vinyet) BİR KEZ dokuya önbelleklenir.
 * - Parçacıklar ParticleContainer + sabit boyutlu SlotPool ile çizilir (her karede splice/new yok).
 * - Dinamik çözünürlük ve otomatik düşük efekt geçişi PerfMonitor üzerinden yapılır.
 * - 60 Hz simülasyon React dışında çalışır; React yalnızca ~10 Hz HUD snapshot alır.
 */
export class PixiArenaController {
  private readonly canvas: HTMLCanvasElement;
  private readonly onHudUpdate: (hud: HudSnapshot) => void;
  private readonly onEvent?: (ev: GameEvent) => void;
  private localId = 'me';
  private onlineTransport: Transport | null = null;
  private onlineRoomCode: string | null = null;
  private onlineUnsub: (() => void) | null = null;
  private lastNetSnap: MatchSnapshot | null = null;
  private readonly predictor = new PredictionBuffer();
  private readonly interpolator = new RemoteInterpolator();
  private netInputAcc = 0;

  private app: Application | null = null;
  private textures: CoreTextureSet | null = null;
  private mapCache: MapTextureCache | null = null;
  private readonly sound = new SoundEngine();
  private readonly perf: PerfMonitor;

  private match: Match;
  private destroyed = false;
  private initialized = false;
  private fatalTriggered = false;
  private paused = false;
  private showHitboxes = false;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private readonly onFatalRenderError?: (err: unknown) => void;

  // Sahne katmanları
  private bgSky: Sprite | null = null;
  private bgFar: Sprite | null = null;
  private bgMid: Sprite | null = null;
  private bgShafts: Sprite | null = null;
  private worldLayer: Container | null = null;
  private tileSprite: Sprite | null = null;
  private pitGlowSprite: Sprite | null = null;
  private barrelLayer: Container | null = null;
  private pickupLayer: Container | null = null;
  private corpseLayer: Container | null = null;
  private sightGraphics: Graphics | null = null;
  private playerLayer: Container | null = null;
  private hitboxGraphics: Graphics | null = null;
  private bulletLayer: Container | null = null;
  private fxNormalContainer: ParticleContainer | null = null;
  private fxAddContainer: ParticleContainer | null = null;
  private textLayer: Container | null = null;
  private crosshairSprite: Sprite | null = null;
  private vignetteSprite: Sprite | null = null;
  private hurtOverlay: Sprite | null = null;
  private flashOverlay: Sprite | null = null;

  // Havuzlar
  private addPool: SlotPool<SimParticle> | null = null;
  private normalPool: SlotPool<SimParticle> | null = null;
  private textPool: SlotPool<FloatingTextItem> | null = null;
  private corpsePool: SlotPool<CorpseItem> | null = null;
  private readonly playerVisuals = new Map<string, PlayerVisual>();
  private readonly bulletVisuals: BulletVisual[] = [];
  private readonly pickupVisuals: PickupVisual[] = [];
  private readonly barrelVisuals: BarrelVisual[] = [];

  // Zamanlama ve kamera
  private rafId: number | null = null;
  private lastTs = 0;
  private acc = 0;
  private hudAcc = 0;
  private viewW = 1;
  private viewH = 1;
  private baseDpr = 1;
  private appliedResolution = 1;
  private camX = WW / 2;
  private camY = WH / 2;
  private camScale = 0.7;
  private shake = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private flash = 0;
  private zoomPunch = 0;
  private hitStopT = 0;
  private slowMoT = 0;
  private streakCount = 0;
  private streakT = 0;
  private bannerText: string | null = null;
  private bannerT = 0;
  private killFeed: KillFeedEntry[] = [];
  private nextKillFeedId = 1;

  // Girdi
  private keys = new Set<string>();
  private codes = new Set<string>();
  private edges = { jump: false, punch: false, pick: false, roll: false };
  private mouseDown = false;
  private mouseActive = false;
  private mouseX = 0;
  private mouseY = 0;
  private lastTouchSeenAt = 0;
  private soundUnlocked = false;
  private controlSettings: ControlSettings = { ...DEFAULT_CONTROL_SETTINGS };
  private touchInput: TouchInputSource | null = null;
  private tutorial = false;
  private onTutorialAction?: (action: TutorialAction) => void;
  private lastMeHp = 100;
  private lastMoveReported = 0;

  private readonly labelStyle = new TextStyle({
    fontFamily: '"Chakra Petch", sans-serif',
    fontSize: 13,
    fontWeight: '700',
    fill: 0xffffff,
    dropShadow: {
      alpha: 0.85,
      blur: 0,
      color: 0x05070c,
      distance: 2,
      angle: Math.PI / 4,
    },
  });

  private readonly nameStyle = new TextStyle({
    fontFamily: '"Chakra Petch", sans-serif',
    fontSize: 13,
    fontWeight: '600',
    fill: 0xffffff,
    dropShadow: {
      alpha: 0.85,
      blur: 0,
      color: 0x04070d,
      distance: 1.5,
      angle: Math.PI / 2,
    },
  });

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    this.unlockSound();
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
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - r.left;
    this.mouseY = e.clientY - r.top;
    this.mouseActive = true;
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    this.unlockSound();
    const r = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - r.left;
    this.mouseY = e.clientY - r.top;
    if (e.button === 0) {
      this.mouseDown = true;
      this.mouseActive = true;
    } else if (e.button === 2) {
      this.edges.punch = true;
    }
  };

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false;
  };

  private readonly handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.codes.clear();
    this.mouseDown = false;
    this.edges = { jump: false, punch: false, pick: false, roll: false };
    if (this.touchInput) {
      resetTouchInputSource(this.touchInput);
    }
  };

  private readonly handleResize = (): void => {
    this.resize();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.handleBlur();
    }
  };

  private readonly handleOrientationChange = (): void => {
    this.handleBlur();
    window.setTimeout(() => this.resize(), 180);
  };

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.lastTouchSeenAt = performance.now();
      this.mouseDown = false;
    }
    this.unlockSound();
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.triggerFatalError(new Error('WebGL context lost'));
  };

  constructor(options: PixiArenaOptions) {
    this.canvas = options.canvas;
    this.onHudUpdate = options.onHudUpdate;
    this.onEvent = options.onEvent;
    this.onTutorialAction = options.onTutorialAction;
    this.onFatalRenderError = options.onFatalRenderError;
    this.tutorial = Boolean(options.tutorial);
    this.touchInput = options.touchInput ?? null;
    if (options.controlSettings) {
      this.controlSettings = { ...options.controlSettings };
    }
    this.perf = new PerfMonitor(options.fxQuality ?? 'auto');
    if (options.soundEnabled === false) {
      this.sound.setEnabled(false);
    }

    if (options.online) {
      this.onlineTransport = options.online.transport;
      this.onlineRoomCode = options.online.roomCode;
      this.localId = options.online.localId;
      this.match = new Match(
        options.online.settings.map,
        options.online.settings,
        options.online.roster,
      );
      this.match.localId = this.localId;
      this.applyServerSnapshot(options.online.initialSnapshot, true);
      this.onlineUnsub = this.onlineTransport.onMessage((msg: ServerMessage) => {
        if (msg.t === 'snapshot') {
          this.applyServerSnapshot(msg, false);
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
        options.costume,
      );
      this.match = new Match(mergedSettings.map, mergedSettings, roster);
      this.match.localId = this.localId;
      if (this.tutorial) {
        this.prepareTutorialState();
      }
    }
  }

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
    this.loadMapCache(this.match.mapIdx);
    this.syncPlayerVisuals();
    this.clearFxPools();
    this.streakCount = 0;
    this.bannerText = null;
    this.bannerT = 0;
    this.killFeed = [];
    this.paused = false;
    this.applyServerSnapshot(snap, true);
    this.emitHud();
  }

  private clearFxPools(): void {
    this.addPool?.clear((it) => {
      it.p.scaleX = 0;
      it.p.scaleY = 0;
      it.p.alpha = 0;
    });
    this.normalPool?.clear((it) => {
      it.p.scaleX = 0;
      it.p.scaleY = 0;
      it.p.alpha = 0;
    });
    this.textPool?.clear((it) => {
      it.node.visible = false;
    });
    this.corpsePool?.clear((it) => {
      it.node.visible = false;
    });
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

        // Apply authoritative server state for local player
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

        // Replay unacknowledged inputs on top of authoritative state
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

    // Authoritative bullets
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

    // Authoritative pickups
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

    // Authoritative barrels
    if (reconstructed.r) {
      for (const br of reconstructed.r) {
        const target = this.match.barrels[br[0]];
        if (target) {
          target.hp = br[1];
          target.alive = br[2] === 1;
        }
      }
    }

    // Forward authoritative game events for audio/particles
    if (msg.ev && msg.ev.length > 0 && !isInitial) {
      for (const ev of msg.ev) {
        this.match.events.push(ev as GameEvent);
      }
      if (this.initialized) {
        this.processEvents();
      } else {
        this.match.events.length = 0;
      }
    }
  }

  private prepareTutorialState(): void {
    // Eğitim modunda hızlı başlangıç: geri sayımı atla ve yakına silah yerleştir
    if (this.match.phase === 'countdown') {
      this.match.phase = 'playing';
      this.match.phaseT = 0;
    }
    this.match.roundTime = 600;
    const me = this.match.byId(this.localId);
    if (me) {
      me.hp = 100;
      me.invT = 0;
      this.lastMeHp = 100;
      this.match.pickups = [
        {
          id: 901,
          x: clamp(me.x + 150, 120, WW - 120),
          y: me.y - 16,
          vx: 0,
          vy: 0,
          kind: 'weapon',
          w: 'pistol',
          ammo: WEAPONS.pistol.ammo,
          life: 600,
          bob: 0,
        },
        {
          id: 902,
          x: clamp(me.x - 170, 120, WW - 120),
          y: me.y - 16,
          vx: 0,
          vy: 0,
          kind: 'weapon',
          w: 'rifle',
          ammo: WEAPONS.rifle.ammo,
          life: 600,
          bob: 1,
        },
      ];
    }
  }

  private triggerFatalError(err: unknown): void {
    if (this.fatalTriggered || this.destroyed) return;
    this.fatalTriggered = true;
    if (this.onFatalRenderError) {
      this.onFatalRenderError(err);
    } else {
      console.error('PixiArenaController fatal render error:', err);
    }
  }

  private isContextLost(): boolean {
    const renderer = this.app?.renderer as { gl?: WebGLRenderingContext } | undefined;
    return Boolean(renderer?.gl && renderer.gl.isContextLost());
  }

  private readViewportSize(): { w: number; h: number } {
    const parentRect = this.canvas.parentElement?.getBoundingClientRect();
    const rect = this.canvas.getBoundingClientRect();
    const rawW = parentRect && parentRect.width > 0 ? parentRect.width : rect.width;
    const rawH = parentRect && parentRect.height > 0 ? parentRect.height : rect.height;
    return {
      w: Math.max(1, Math.round(rawW || window.innerWidth || 1280)),
      h: Math.max(1, Math.round(rawH || window.innerHeight || 720)),
    };
  }

  async start(): Promise<void> {
    if (this.initialized || this.destroyed) return;
    this.initialized = true;

    const { w, h } = this.readViewportSize();
    this.viewW = w;
    this.viewH = h;
    this.baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.appliedResolution = this.baseDpr * this.perf.resolutionScale;

    const app = new Application();
    await app.init({
      canvas: this.canvas,
      width: this.viewW,
      height: this.viewH,
      background: 0x080b11,
      antialias: false,
      preference: 'webgl',
      resolution: this.appliedResolution,
      autoDensity: true,
    });

    if (this.destroyed) {
      app.destroy(false, { children: true, texture: true });
      return;
    }

    this.app = app;
    app.ticker.stop(); // Kendi sabit adımlı requestAnimationFrame döngümüzü kullanırız.

    if (this.isContextLost()) {
      app.destroy(false, { children: true, texture: true });
      this.app = null;
      throw new Error('WebGL context lost immediately after initialization');
    }

    try {
      this.textures = createCoreTextures();
      this.buildSceneGraph(app);
      this.loadMapCache(this.match.mapIdx);
      this.syncPlayerVisuals();
      this.updateCamera(0.016);
      this.renderScene(0, performance.now());
    } catch (err) {
      this.mapCache?.destroy();
      this.mapCache = null;
      this.textures?.destroy();
      this.textures = null;
      this.playerVisuals.clear();
      this.app.destroy(false, { children: true, texture: false });
      this.app = null;
      throw err;
    }

    this.bindEvents();
    this.resize();
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = null;
      if (!this.destroyed) this.resize();
    });
    this.emitHud();

    this.lastTs = performance.now();
    const tick = (now: number): void => {
      if (this.destroyed || this.fatalTriggered) return;
      this.rafId = requestAnimationFrame(tick);
      this.frame(now);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private unlockSound(): void {
    if (!this.soundUnlocked) {
      this.soundUnlocked = true;
      this.sound.init();
      this.sound.setIntensity(1);
    }
    this.sound.resume();
  }

  private buildRoster(
    nick: string,
    colorIndex: number,
    botCount: number,
    costume?: CostumeId,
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
        costume: costume ?? 'soldier',
      },
    ];
    const count = clamp(botCount, 1, 5);
    for (let i = 0; i < count; i++) {
      const ci = (safeCi + i + 1) % PCOLORS.length;
      const col = PCOLORS[ci] ?? PCOLORS[0]!;
      const name = BOTNAMES[i % BOTNAMES.length] ?? `Bot${i + 1}`;
      const botCostume = COSTUMES[(i + 1) % COSTUMES.length]?.id ?? 'soldier';
      roster.push({
        id: `b${i}`,
        name,
        color: col.c,
        ci,
        bot: true,
        host: false,
        ready: true,
        costume: botCostume,
      });
    }
    return roster;
  }

  private buildSceneGraph(app: Application): void {
    const tex = this.textures!;

    // 1) Statik arka plan & paralaks katmanı
    this.bgSky = new Sprite();
    this.bgFar = new Sprite();
    this.bgFar.alpha = 0.72;
    this.bgMid = new Sprite();
    this.bgShafts = new Sprite();
    this.bgShafts.blendMode = 'add';
    this.bgShafts.alpha = 0.85;
    app.stage.addChild(this.bgSky, this.bgFar, this.bgMid, this.bgShafts);

    // 2) Kamera dönüşümlü dünya katmanı
    const worldLayer = new Container();
    this.worldLayer = worldLayer;
    app.stage.addChild(worldLayer);

    this.tileSprite = new Sprite();
    this.pitGlowSprite = new Sprite();
    this.barrelLayer = new Container();
    this.pickupLayer = new Container();
    this.corpseLayer = new Container();
    this.sightGraphics = new Graphics();
    this.playerLayer = new Container();
    this.hitboxGraphics = new Graphics();
    this.bulletLayer = new Container();

    this.fxNormalContainer = new ParticleContainer({
      texture: tex.particles.baseTexture,
      dynamicProperties: {
        position: true,
        rotation: true,
        vertex: true,
        uvs: true,
        color: true,
      },
    });
    this.fxAddContainer = new ParticleContainer({
      texture: tex.particles.baseTexture,
      dynamicProperties: {
        position: true,
        rotation: true,
        vertex: true,
        uvs: true,
        color: true,
      },
    });
    this.fxAddContainer.blendMode = 'add';

    this.textLayer = new Container();
    this.crosshairSprite = new Sprite(tex.crosshair);
    this.crosshairSprite.anchor.set(0.5);
    this.crosshairSprite.visible = false;

    worldLayer.addChild(
      this.tileSprite,
      this.pitGlowSprite,
      this.barrelLayer,
      this.pickupLayer,
      this.corpseLayer,
      this.sightGraphics,
      this.playerLayer,
      this.hitboxGraphics,
      this.bulletLayer,
      this.fxNormalContainer,
      this.fxAddContainer,
      this.textLayer,
      this.crosshairSprite,
    );

    // 3) Ekran üstü atmosfer (önbellekli vinyet + düşük can nabzı + patlama parlaması)
    this.vignetteSprite = new Sprite(tex.vignette);
    this.hurtOverlay = new Sprite(tex.hurtVignette);
    this.hurtOverlay.alpha = 0;
    this.flashOverlay = new Sprite(tex.pixel);
    this.flashOverlay.tint = 0xffb866;
    this.flashOverlay.alpha = 0;
    app.stage.addChild(this.vignetteSprite, this.hurtOverlay, this.flashOverlay);

    // Havuzları bir kez oluştur (zero-GC)
    const createParticleSlot = (container: ParticleContainer, defaultTex: Texture): SimParticle => {
      const p = new Particle({
        texture: defaultTex,
        anchorX: 0.5,
        anchorY: 0.5,
        scaleX: 0,
        scaleY: 0,
        alpha: 0,
      });
      container.addParticle(p);
      return {
        active: false,
        kind: 'spark',
        p,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        maxSize: 1,
        grav: 0,
        drag: 1,
        rot: 0,
        vr: 0,
        color: 0xffffff,
      };
    };

    this.addPool = new SlotPool(320, () =>
      createParticleSlot(this.fxAddContainer!, tex.particles.spark),
    );
    this.normalPool = new SlotPool(180, () =>
      createParticleSlot(this.fxNormalContainer!, tex.particles.smoke),
    );

    this.textPool = new SlotPool(28, () => {
      const node = new Text({ text: '', style: this.labelStyle });
      node.anchor.set(0.5);
      node.visible = false;
      this.textLayer!.addChild(node);
      return { active: false, node, x: 0, y: 0, vy: 0, life: 0, maxLife: 0.85 };
    });

    this.corpsePool = new SlotPool(10, () => {
      const node = new Container();
      const torso = new Sprite(tex.pixel);
      torso.anchor.set(0.5);
      torso.width = 22;
      torso.height = 18;
      const head = new Sprite(tex.particles.dot);
      head.anchor.set(0.5);
      head.width = 14;
      head.height = 14;
      head.position.set(12, 0);
      node.addChild(torso, head);
      node.visible = false;
      this.corpseLayer!.addChild(node);
      return {
        active: false,
        node,
        torso,
        head,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        rot: 0,
        vr: 0,
        life: 0,
        grounded: false,
      };
    });

    // Mermi, pickup ve varil havuzlarını ön-oluştur
    for (let i = 0; i < 64; i++) {
      const container = new Container();
      const tracer = new Sprite(tex.particles.spark);
      tracer.anchor.set(0.92, 0.5);
      tracer.blendMode = 'add';
      const core = new Sprite(tex.particles.dot);
      core.anchor.set(0.5);
      container.addChild(tracer, core);
      container.visible = false;
      this.bulletLayer.addChild(container);
      this.bulletVisuals.push({ container, tracer, core });
    }

    for (let i = 0; i < 14; i++) {
      const container = new Container();
      const glow = new Sprite(tex.glowDisc);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.width = 76;
      glow.height = 76;
      const ring = new Sprite(tex.particles.ring);
      ring.anchor.set(0.5);
      ring.width = 40;
      ring.height = 14;
      ring.position.set(0, 14);
      const icon = new Sprite(tex.healthPack);
      icon.anchor.set(0.5);
      container.addChild(glow, ring, icon);
      container.visible = false;
      this.pickupLayer.addChild(container);
      this.pickupVisuals.push({ container, glow, ring, icon });
    }

    for (let i = 0; i < 8; i++) {
      const container = new Container();
      const shadow = new Sprite(tex.shadowEllipse);
      shadow.anchor.set(0.5);
      shadow.width = 38;
      shadow.height = 11;
      const body = new Sprite(tex.barrel);
      body.anchor.set(0.5, 0.92);
      const pulse = new Sprite(tex.barrelGlow);
      pulse.anchor.set(0.5, 0.92);
      pulse.blendMode = 'add';
      pulse.alpha = 0;
      container.addChild(shadow, body, pulse);
      container.visible = false;
      this.barrelLayer.addChild(container);
      this.barrelVisuals.push({ container, shadow, body, pulse });
    }

    this.layoutScreenOverlays();
  }

  private loadMapCache(mapIdx: number): void {
    if (this.mapCache && this.mapCache.mapIdx === mapIdx) return;
    this.mapCache?.destroy();
    const cache = buildMapTextureCache(mapIdx);
    this.mapCache = cache;

    if (this.bgSky) this.bgSky.texture = cache.sky;
    if (this.bgFar) this.bgFar.texture = cache.far;
    if (this.bgMid) this.bgMid.texture = cache.mid;
    if (this.bgShafts) this.bgShafts.texture = cache.shafts;
    if (this.tileSprite) {
      this.tileSprite.texture = cache.tiles;
      this.tileSprite.position.set(0, 0);
    }
    if (this.pitGlowSprite) {
      if (cache.pitGlow) {
        this.pitGlowSprite.texture = cache.pitGlow;
        this.pitGlowSprite.position.set(0, WH - 30);
        this.pitGlowSprite.width = WW;
        this.pitGlowSprite.height = 220;
        this.pitGlowSprite.visible = true;
      } else {
        this.pitGlowSprite.visible = false;
      }
    }
    this.layoutScreenOverlays();
  }

  private layoutScreenOverlays(): void {
    const w = this.viewW;
    const h = this.viewH;
    if (this.bgSky) {
      this.bgSky.visible = true;
      this.bgSky.width = w;
      this.bgSky.height = h;
    }
    if (this.bgShafts) {
      this.bgShafts.width = w;
      this.bgShafts.height = h;
    }
    if (this.tileSprite) {
      this.tileSprite.visible = true;
    }
    if (this.vignetteSprite) {
      this.vignetteSprite.width = w;
      this.vignetteSprite.height = h;
    }
    if (this.hurtOverlay) {
      this.hurtOverlay.width = w;
      this.hurtOverlay.height = h;
    }
    if (this.flashOverlay) {
      this.flashOverlay.width = w;
      this.flashOverlay.height = h;
    }
  }

  private syncPlayerVisuals(): void {
    const tex = this.textures;
    const layer = this.playerLayer;
    if (!tex || !layer) return;

    const validIds = new Set<string>();
    for (const p of this.match.players) {
      validIds.add(p.id);
      if (this.playerVisuals.has(p.id)) continue;

      const root = new Container();
      const shadow = new Sprite(tex.shadowEllipse);
      shadow.anchor.set(0.5);
      shadow.width = 34;
      shadow.height = 10;
      shadow.position.set(0, 1);

      const glow = new Sprite(tex.glowDisc);
      glow.anchor.set(0.5);
      glow.blendMode = 'add';
      glow.width = 92;
      glow.height = 92;
      glow.position.set(0, -24);
      glow.alpha = 0.24;

      const body = new Container();

      const legL = new Sprite(tex.pixel);
      legL.anchor.set(0.5, 0);
      legL.width = 6;
      legL.height = 22;
      legL.position.set(-4, -22);
      legL.tint = 0x222b3a;

      const legR = new Sprite(tex.pixel);
      legR.anchor.set(0.5, 0);
      legR.width = 6;
      legR.height = 22;
      legR.position.set(4, -22);
      legR.tint = 0x1a2230;

      const torsoBg = new Sprite(tex.pixel);
      torsoBg.anchor.set(0.5, 1);
      torsoBg.width = 24;
      torsoBg.height = 24;
      torsoBg.position.set(0, -20);
      torsoBg.tint = 0x0e141f;

      const torso = new Sprite(tex.pixel);
      torso.anchor.set(0.5, 1);
      torso.width = 20;
      torso.height = 20;
      torso.position.set(0, -22);

      const torsoShade = new Sprite(tex.pixel);
      torsoShade.anchor.set(0.5, 1);
      torsoShade.width = 7;
      torsoShade.height = 20;
      torsoShade.position.set(-6.5, -22);
      torsoShade.tint = 0x000000;
      torsoShade.alpha = 0.28;

      const belt = new Sprite(tex.pixel);
      belt.anchor.set(0.5);
      belt.width = 20;
      belt.height = 3.5;
      belt.position.set(0, -28);
      belt.tint = 0x0c111b;

      const head = new Sprite(tex.particles.dot);
      head.anchor.set(0.5);
      head.width = 20;
      head.height = 20;
      head.position.set(0, -49);

      const helmet = new Sprite(tex.pixel);
      helmet.anchor.set(0.5, 1);
      helmet.width = 21;
      helmet.height = 7;
      helmet.position.set(0, -52);
      helmet.tint = 0x0e141f;

      const band = new Sprite(tex.pixel);
      band.anchor.set(0.5);
      band.width = 20;
      band.height = 4;
      band.position.set(0, -51);

      const visor = new Sprite(tex.pixel);
      visor.anchor.set(0.5);
      visor.width = 5;
      visor.height = 3;
      visor.position.set(4, -47);
      visor.tint = 0x090d16;

      const armGroup = new Container();
      armGroup.position.set(0, -AIM_Y);

      const arm = new Sprite(tex.pixel);
      arm.anchor.set(0, 0.5);
      arm.width = 16;
      arm.height = 5.5;
      arm.tint = 0x242e3e;

      const gun = new Sprite(tex.weapons.pistol);
      gun.anchor.set(0.18, 0.5);
      gun.position.set(13, -1);
      gun.scale.set(0.52);

      const fist = new Sprite(tex.particles.dot);
      fist.anchor.set(0.5);
      fist.width = 11;
      fist.height = 11;
      fist.position.set(14, 2);

      armGroup.addChild(arm, gun, fist);

      const shield = new Graphics();
      shield.circle(0, -24, 26).stroke({ color: 0xffffff, width: 2, alpha: 0.55 });
      shield.visible = false;

      const headgear = new Graphics();
      body.addChild(
        legL,
        legR,
        torsoBg,
        torso,
        torsoShade,
        belt,
        head,
        helmet,
        band,
        headgear,
        visor,
        armGroup,
        shield,
      );

      const labelGroup = new Container();
      labelGroup.position.set(0, -68);

      const nameText = new Text({ text: p.name, style: this.nameStyle });
      nameText.anchor.set(0.5, 1);
      nameText.position.set(0, -2);

      const hpBg = new Sprite(tex.pixel);
      hpBg.anchor.set(0, 0);
      hpBg.width = 44;
      hpBg.height = 5;
      hpBg.position.set(-22, 2);
      hpBg.tint = 0x06090e;
      hpBg.alpha = 0.85;

      const hpFill = new Sprite(tex.pixel);
      hpFill.anchor.set(0, 0);
      hpFill.width = 44;
      hpFill.height = 5;
      hpFill.position.set(-22, 2);
      hpFill.tint = 0x9dff3c;

      const chevron = new Graphics();
      chevron.moveTo(0, -18).lineTo(-5, -26).lineTo(5, -26).closePath().fill(0x9dff3c);
      chevron.visible = p.id === this.localId;

      labelGroup.addChild(nameText, hpBg, hpFill, chevron);
      root.addChild(shadow, glow, body, labelGroup);
      layer.addChild(root);

      this.playerVisuals.set(p.id, {
        root,
        shadow,
        glow,
        body,
        legL,
        legR,
        torsoBg,
        torso,
        torsoShade,
        belt,
        head,
        helmet,
        band,
        visor,
        headgear,
        armGroup,
        arm,
        gun,
        fist,
        shield,
        labelGroup,
        nameText,
        hpBg,
        hpFill,
        chevron,
        walkPhase: 0,
        runDustAcc: 0,
        lastHp: -1,
        lastName: p.name,
        lastCostume: '',
      });
    }

    for (const [id, vis] of this.playerVisuals.entries()) {
      if (!validIds.has(id)) {
        layer.removeChild(vis.root);
        vis.root.destroy({ children: true });
        this.playerVisuals.delete(id);
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pagehide', this.handleBlur);
    window.addEventListener('orientationchange', this.handleOrientationChange);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    if (typeof ResizeObserver !== 'undefined') {
      const target = this.canvas.parentElement ?? this.canvas;
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resize();
      });
      this.resizeObserver.observe(target);
    }
  }

  private frame(now: number): void {
    let dt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;

    const metrics = this.perf.recordFrame(dt);
    if (metrics.resolutionChanged && this.app) {
      this.applyResolution();
    }

    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerText = null;
    }
    if (this.streakT > 0) {
      this.streakT -= dt;
      if (this.streakT <= 0) this.streakCount = 0;
    }
    if (this.killFeed.length > 0) {
      for (let i = this.killFeed.length - 1; i >= 0; i--) {
        const kf = this.killFeed[i];
        if (!kf) continue;
        kf.ttl -= dt;
        if (kf.ttl <= 0) this.killFeed.splice(i, 1);
      }
    }

    // Hit-stop: kısa darbe dondurması (vuruş hissi)
    let simDt = dt;
    if (this.hitStopT > 0) {
      this.hitStopT -= dt;
      simDt = 0;
    } else if (this.slowMoT > 0) {
      this.slowMoT -= dt;
      simDt = dt * 0.38;
    }

    if (this.onlineTransport) {
      this.predictor.decay(dt);
      this.acc += simDt;
      const input = this.paused ? createDefaultInput() : this.buildLocalInput();
      const hasEdge = input.jump || input.punch || input.pick || input.roll;
      let steps = 0;
      const me = this.match.byId(this.localId);

      while (this.acc >= FIXED_STEP && steps < 4) {
        this.netInputAcc += FIXED_STEP;
        const stepInput: InputState = {
          ...input,
          jump: steps === 0 ? input.jump : false,
          punch: steps === 0 ? input.punch : false,
          pick: steps === 0 ? input.pick : false,
          roll: steps === 0 ? input.roll : false,
        };
        if (this.match.phase === 'playing' && me && me.alive && !this.paused) {
          // Local prediction step
          const seq = this.predictor.record(stepInput, FIXED_STEP);
          me.fireCd -= FIXED_STEP;
          me.punchCd -= FIXED_STEP;
          me.rollCd -= FIXED_STEP;
          me.dropT -= FIXED_STEP;
          me.punchT -= FIXED_STEP;
          me.regrabT -= FIXED_STEP;
          if (me.rollT > 0) me.rollT -= FIXED_STEP;
          this.match.control(me, stepInput, FIXED_STEP);
          this.match.physics(me, FIXED_STEP);
          // Clear locally generated events in online mode (server events are authoritative)
          this.match.events.length = 0;
          if (hasEdge && steps === 0 || this.netInputAcc >= 0.032) {
            this.netInputAcc = 0;
            this.onlineTransport.send({ t: 'input', seq, input: stepInput });
          }
        }
        this.acc -= FIXED_STEP;
        steps += 1;
      }
      if (steps >= 4) this.acc = 0;

      // Advance pickup bob & smooth remote interpolation
      for (const pk of this.match.pickups) pk.bob += dt;
      const delayMs = clamp(85 + this.onlineTransport.getRttMs() * 0.5, 95, 195);
      for (const p of this.match.players) {
        if (p.id === this.localId || !p.alive) continue;
        const pose = this.interpolator.sample(p.id, now, delayMs);
        if (pose) {
          p.x = pose.x;
          p.y = pose.y;
          p.aim = pose.aim;
        }
      }

      // Predict bullet flight slightly between snapshots
      for (const b of this.match.bullets) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
      }

      if (steps > 0) {
        this.edges = { jump: false, punch: false, pick: false, roll: false };
        if (this.touchInput) {
          this.touchInput.edgeJump = false;
          this.touchInput.edgePunch = false;
          this.touchInput.edgePick = false;
          this.touchInput.edgeRoll = false;
        }
      }
    } else if (!this.paused && simDt > 0) {
      this.acc += simDt;
      const input = this.buildLocalInput();
      let steps = 0;
      while (this.acc >= FIXED_STEP && steps < 5) {
        if (this.tutorial) {
          this.keepTutorialAlive();
        }
        this.match.setInput(this.localId, input);
        this.match.step(FIXED_STEP);
        input.jump = false;
        input.punch = false;
        input.pick = false;
        input.roll = false;
        this.acc -= FIXED_STEP;
        steps += 1;
      }
      if (steps >= 5) this.acc = 0;
      if (steps > 0) {
        this.edges = { jump: false, punch: false, pick: false, roll: false };
        if (this.touchInput) {
          this.touchInput.edgeJump = false;
          this.touchInput.edgePunch = false;
          this.touchInput.edgePick = false;
          this.touchInput.edgeRoll = false;
        }
      }
      this.processEvents();
    }

    this.updateEffects(dt);
    this.updateCamera(dt);
    try {
      this.renderScene(dt, now);
    } catch (err) {
      this.triggerFatalError(err);
      return;
    }

    this.hudAcc += dt;
    if (this.hudAcc >= 0.1) {
      this.hudAcc = 0;
      this.emitHud();
    }
  }

  private applyResolution(): void {
    const app = this.app;
    if (!app) return;
    const target = clamp(this.baseDpr * this.perf.resolutionScale, 0.75, 2);
    if (Math.abs(target - this.appliedResolution) < 0.04) return;
    this.appliedResolution = target;
    app.renderer.resolution = target;
    app.renderer.resize(this.viewW, this.viewH);
  }

  private keepTutorialAlive(): void {
    this.match.roundTime = 600;
    const me = this.match.byId(this.localId);
    if (me && me.alive && me.hp < 50) me.hp = 100;
    for (const p of this.match.players) {
      if (p.id === this.localId) continue;
      // Eğitim botu pasif hedef gibi davranır
      p.input.fire = false;
      p.input.punch = false;
      p.input.mx = 0;
      if (p.hp < 40) p.hp = 100;
      if (!p.alive) {
        p.alive = true;
        p.hp = 100;
      }
    }
    if (this.match.pickups.length === 0 && me) {
      this.match.pickups.push({
        id: 905,
        x: clamp(me.x + 140, 120, WW - 120),
        y: me.y - 16,
        vx: 0,
        vy: 0,
        kind: 'weapon',
        w: 'pistol',
        ammo: WEAPONS.pistol.ammo,
        life: 600,
        bob: 0,
      });
    }
  }

  private buildLocalInput(): InputState {
    const inp = createDefaultInput();
    const left =
      this.keys.has('a') || this.codes.has('KeyA') || this.keys.has('arrowleft') || this.codes.has('ArrowLeft');
    const right =
      this.keys.has('d') || this.codes.has('KeyD') || this.keys.has('arrowright') || this.codes.has('ArrowRight');
    const meNow = this.match.byId(this.localId);
    let mx = (left ? -1 : 0) + (right ? 1 : 0);
    let down =
      this.keys.has('s') || this.codes.has('KeyS') || this.keys.has('arrowdown') || this.codes.has('ArrowDown');
    let fire = this.mouseDown || this.keys.has('j') || this.codes.has('KeyJ');
    const jumpHeld =
      this.codes.has('Space') ||
      this.keys.has(' ') ||
      this.codes.has('KeyW') ||
      this.keys.has('w') ||
      this.codes.has('ArrowUp') ||
      this.keys.has('arrowup');
    // Tuş basılı tutulurken de (aşağı inme tuşu hariç) zemindeyken zıplama kaçmasın
    let jump = this.edges.jump || (jumpHeld && !down && Boolean(meNow?.onGround));
    let punch = this.edges.punch;
    let pick = this.edges.pick;
    let roll = this.edges.roll;

    const recentTouch =
      this.touchInput !== null &&
      performance.now() - Math.max(this.lastTouchSeenAt, this.touchInput.lastTouchAt) < 600;

    if (this.touchInput) {
      const ti = computeTouchInput(this.touchInput, this.controlSettings);
      if (Math.abs(ti.mx) > 0) mx = ti.mx;
      if (ti.down) down = true;
      if (ti.jump) jump = true;
      if (ti.punch) punch = true;
      if (ti.pick) pick = true;
      if (ti.roll) roll = true;
      if (ti.fire) fire = true;

      if (ti.aimMode === 'stick') {
        inp.aimMode = 'stick';
        inp.aim = ti.aim;
      } else if (ti.aimMode === 'auto') {
        inp.aimMode = 'auto';
      }
    }

    inp.mx = clamp(mx, -1, 1);
    inp.down = down;
    inp.fire = fire;
    inp.jump = jump;
    inp.punch = punch;
    inp.pick = pick;
    inp.roll = roll;

    const me = this.match.byId(this.localId);
    if (this.mouseActive && !recentTouch && inp.aimMode === 'auto' && (!this.touchInput || !this.touchInput.aimActive) && me && this.camScale > 0) {
      const wx = (this.mouseX - this.viewW / 2) / this.camScale + this.camX;
      const wy = (this.mouseY - this.viewH / 2) / this.camScale + this.camY;
      inp.ax = wx;
      inp.ay = wy;
      inp.aimMode = 'mouse';
      inp.aim = Math.atan2(wy - (me.y - AIM_Y), wx - me.x);
    }

    if (this.tutorial && this.onTutorialAction) {
      if (Math.abs(inp.mx) > 0.25) {
        const now = performance.now();
        if (now - this.lastMoveReported > 120) {
          this.lastMoveReported = now;
          this.onTutorialAction('move');
        }
      }
      if (inp.jump) this.onTutorialAction('jump');
      if (inp.punch) this.onTutorialAction('punch');
      if (inp.roll) this.onTutorialAction('roll');
      if (inp.fire && me?.weapon) this.onTutorialAction('shoot');
    }

    return inp;
  }

  private spawnParticle(
    additive: boolean,
    kind: ParticleKind,
    texture: Texture,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    maxSize: number,
    grav: number,
    drag: number,
    color: number,
    rot = 0,
    vr = 0,
  ): void {
    const pool = additive ? this.addPool : this.normalPool;
    if (!pool) return;
    const cap = additive
      ? this.perf.lowFx
        ? 110
        : 320
      : this.perf.lowFx
        ? 60
        : 180;
    const slot = pool.acquire(cap);
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.life = life;
    slot.maxLife = Math.max(0.01, life);
    slot.size = size;
    slot.maxSize = maxSize;
    slot.grav = grav;
    slot.drag = drag;
    slot.rot = rot;
    slot.vr = vr;
    slot.color = color;
    slot.p.texture = texture;
    slot.p.tint = color;
    slot.p.x = x;
    slot.p.y = y;
    slot.p.rotation = rot;
    slot.p.alpha = 1;
    const s = size / 128;
    slot.p.scaleX = s;
    slot.p.scaleY = s;
  }

  private burstSparks(
    x: number,
    y: number,
    count: number,
    colorHex: string,
    spd: number,
    life: number,
    grav: number,
  ): void {
    const tex = this.textures?.particles;
    if (!tex) return;
    const q = this.perf.lowFx ? Math.max(1, Math.ceil(count * 0.42)) : count;
    const color = hexToNum(colorHex);
    for (let i = 0; i < q; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = spd * (0.28 + Math.random() * 0.72);
      this.spawnParticle(
        true,
        'spark',
        tex.spark,
        x,
        y,
        Math.cos(a) * s,
        Math.sin(a) * s,
        life * (0.5 + Math.random() * 0.5),
        10 + Math.random() * 14,
        4,
        grav,
        0.93,
        color,
        a,
        0,
      );
    }
  }

  private spawnSmoke(x: number, y: number, count: number, color: number, isDust = false): void {
    const tex = this.textures?.particles;
    if (!tex) return;
    const q = this.perf.lowFx ? Math.max(1, Math.ceil(count * 0.35)) : count;
    for (let i = 0; i < q; i++) {
      this.spawnParticle(
        false,
        isDust ? 'dust' : 'smoke',
        isDust ? tex.dust : tex.smoke,
        x + (Math.random() - 0.5) * 14,
        y + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * (isDust ? 90 : 50),
        isDust ? -20 - Math.random() * 35 : -25 - Math.random() * 60,
        isDust ? 0.28 + Math.random() * 0.22 : 0.45 + Math.random() * 0.5,
        isDust ? 16 + Math.random() * 12 : 20 + Math.random() * 18,
        isDust ? 42 : 66,
        isDust ? 40 : -35,
        0.95,
        color,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 1.4,
      );
    }
  }

  private spawnRing(x: number, y: number, maxRadius: number, colorHex: string, life: number): void {
    const tex = this.textures?.particles;
    if (!tex) return;
    this.spawnParticle(
      true,
      'ring',
      tex.ring,
      x,
      y,
      0,
      0,
      life,
      20,
      maxRadius * 2.1,
      0,
      1,
      hexToNum(colorHex),
      0,
      0,
    );
  }

  private spawnShell(x: number, y: number, aimAngle: number): void {
    if (this.perf.lowFx) return;
    const tex = this.textures?.particles;
    if (!tex) return;
    const dir = Math.cos(aimAngle) >= 0 ? -1 : 1;
    this.spawnParticle(
      false,
      'shell',
      tex.shell,
      x,
      y,
      dir * (70 + Math.random() * 75),
      -150 - Math.random() * 80,
      1.15,
      14,
      14,
      1150,
      0.99,
      0xffffff,
      Math.random() * Math.PI,
      dir * (10 + Math.random() * 8),
    );
  }

  private spawnText(x: number, y: number, text: string, colorHex: string): void {
    const slot = this.textPool?.acquire();
    if (!slot) return;
    slot.x = x;
    slot.y = y;
    slot.vy = -66;
    slot.life = 0.85;
    slot.maxLife = 0.85;
    slot.node.text = text;
    slot.node.tint = hexToNum(colorHex);
    slot.node.position.set(x, y);
    slot.node.alpha = 1;
    slot.node.scale.set(1.15);
    slot.node.visible = true;
  }

  private spawnCorpse(p: PlayerState, vx: number, vy: number): void {
    const slot = this.corpsePool?.acquire();
    if (!slot) return;
    slot.x = p.x;
    slot.y = p.y - 22;
    slot.vx = vx;
    slot.vy = vy;
    slot.rot = 0;
    slot.vr = (Math.random() - 0.5) * 14;
    slot.life = 7;
    slot.grounded = false;
    slot.torso.tint = hexToNum(p.color);
    slot.head.tint = hexToNum(p.skin);
    slot.node.position.set(slot.x, slot.y);
    slot.node.rotation = 0;
    slot.node.alpha = 0.92;
    slot.node.visible = true;
  }

  private addShake(amount: number, dirX = 0, dirY = 0): void {
    this.shake = Math.min(1.4, this.shake + amount);
    if (dirX !== 0 || dirY !== 0) {
      const m = Math.hypot(dirX, dirY) || 1;
      this.shakeDirX = dirX / m;
      this.shakeDirY = dirY / m;
    }
  }

  private processEvents(): void {
    const tex = this.textures?.particles;
    for (const e of this.match.events) {
      this.onEvent?.(e);
      const ex = 'x' in e ? e.x : this.camX;
      const ey = 'y' in e ? e.y : this.camY;
      const dist = Math.hypot(ex - this.camX, ey - this.camY);
      const vol = clamp(1 - dist / 1350, 0.14, 1);
      const pan = clamp((ex - this.camX) / 700, -1, 1);

      switch (e.t) {
        case 'shot': {
          const w = WEAPONS[e.w];
          if (tex) {
            this.spawnParticle(
              true,
              'flash',
              tex.flash,
              e.x,
              e.y,
              0,
              0,
              0.08,
              e.w === 'shotgun' || e.w === 'rocket' ? 54 : 34,
              12,
              0,
              1,
              0xfff2c2,
              e.a,
              0,
            );
          }
          this.burstSparks(e.x, e.y, e.w === 'shotgun' ? 8 : 4, w.c, 320, 0.22, 240);
          this.spawnSmoke(e.x, e.y, 2, 0x8b92a0, false);
          if (e.w !== 'rocket') {
            this.spawnShell(e.x - Math.cos(e.a) * 14, e.y - Math.sin(e.a) * 8, e.a);
          }
          this.sound.play(w.snd, vol, pan);
          const kick = e.w === 'shotgun' ? 0.34 : e.w === 'rocket' ? 0.48 : 0.11;
          this.addShake(kick, -Math.cos(e.a), -Math.sin(e.a));
          if (e.w === 'rocket') this.zoomPunch = Math.min(0.08, this.zoomPunch + 0.035);
          break;
        }
        case 'hit':
          this.burstSparks(e.x, e.y, 8, '#ff2e88', 290, 0.38, 720);
          this.spawnText(e.x, e.y - 12, `-${e.d}`, e.kind === 'boom' ? '#ff7a18' : '#ff5a3c');
          this.sound.play('hit', vol * 0.9, pan);
          this.addShake(0.1, Math.cos(e.dir), Math.sin(e.dir));
          if (e.d >= 26) this.hitStopT = Math.max(this.hitStopT, 0.042);
          break;
        case 'punch':
          this.burstSparks(e.x, e.y, e.hit ? 10 : 4, e.hit ? '#ffb020' : '#6b7280', e.hit ? 280 : 120, 0.28, 420);
          if (e.hit) {
            this.spawnRing(e.x, e.y, 34, '#ffb020', 0.24);
            this.hitStopT = Math.max(this.hitStopT, 0.038);
            this.addShake(0.22, e.f, 0);
          }
          this.sound.play('punch', vol * (e.hit ? 1 : 0.5), pan);
          break;
        case 'boom':
          this.spawnRing(e.x, e.y, e.r * 1.18, '#ffb020', 0.5);
          this.spawnRing(e.x, e.y, e.r * 0.72, '#ff5a3c', 0.34);
          this.burstSparks(e.x, e.y, 32, '#ff7a18', 580, 0.65, 580);
          this.burstSparks(e.x, e.y, 14, '#ffd479', 340, 0.48, 280);
          this.spawnSmoke(e.x, e.y, 14, 0x4a4f5a, false);
          if (tex) {
            this.spawnParticle(true, 'flash', tex.flash, e.x, e.y, 0, 0, 0.16, 170, 48, 0, 1, 0xffd9a0, 0, 0);
          }
          this.sound.play('boom', vol, pan);
          this.addShake(0.95, 0, -1);
          this.flash = Math.min(0.85, this.flash + 0.62);
          this.zoomPunch = Math.min(0.11, this.zoomPunch + 0.075);
          this.hitStopT = Math.max(this.hitStopT, 0.05);
          break;
        case 'kill': {
          const vp = this.match.byId(e.v);
          if (vp) this.spawnCorpse(vp, Math.cos(e.kb) * 220, -320);
          this.burstSparks(e.x, e.y, 22, '#ff2e88', 420, 0.65, 780);
          this.spawnSmoke(e.x, e.y, 6, 0x3a3f4a, false);
          this.sound.play('death', vol, pan);
          this.addShake(0.35, Math.cos(e.kb), Math.sin(e.kb));
          this.slowMoT = 0.28;
          this.hitStopT = Math.max(this.hitStopT, 0.045);
          if (e.k === this.localId && e.v !== this.localId) {
            this.streakCount += 1;
            this.streakT = 5.5;
            if (this.streakCount === 2) {
              this.bannerText = 'SERİ x2!';
              this.bannerT = 1.6;
            } else if (this.streakCount === 3) {
              this.bannerText = 'SERİ x3!';
              this.bannerT = 1.8;
            } else if (this.streakCount >= 4) {
              this.bannerText = `DURDURULAMAZ x${this.streakCount}!`;
              this.bannerT = 2.0;
            }
          }
          this.killFeed.unshift({
            id: this.nextKillFeedId++,
            killerName: e.kn,
            killerColor: e.kc,
            victimName: e.vn,
            victimColor: e.vc,
            kind: e.kind,
            ttl: 4.5,
          });
          if (this.killFeed.length > 4) this.killFeed.length = 4;
          break;
        }
        case 'pick':
          this.spawnRing(e.x, e.y, 32, e.c, 0.3);
          this.spawnText(e.x, e.y - 16, WEAPONS[e.w].n, e.c);
          this.sound.play('pickup', vol, pan);
          if (this.tutorial && this.onTutorialAction) {
            this.onTutorialAction('pick');
          }
          break;
        case 'heal':
          this.spawnRing(e.x, e.y, 32, '#9dff3c', 0.34);
          this.spawnText(e.x, e.y - 16, '+38', '#9dff3c');
          this.sound.play('pickup', vol, pan);
          break;
        case 'disarm':
          this.spawnText(e.x, e.y, 'SİLAH DÜŞTÜ!', '#ffb020');
          break;
        case 'throw':
          this.sound.play('throw', vol, pan);
          break;
        case 'empty':
          this.sound.play('empty', vol * 0.7, pan);
          break;
        case 'jump':
          this.spawnSmoke(e.x, e.y - 2, 3, 0x9aa4b8, true);
          this.sound.play('jump', vol * 0.5, pan);
          break;
        case 'land':
          this.spawnSmoke(e.x, e.y - 2, 5, 0x8690a4, true);
          this.sound.play('land', vol * 0.5, pan);
          break;
        case 'roll':
          this.spawnSmoke(e.x, e.y - 6, 5, 0x9aa4b8, true);
          this.sound.play('roll', vol * 0.6, pan);
          break;
        case 'spark':
          this.burstSparks(e.x, e.y, 5, e.c, 190, 0.24, 620);
          break;
        case 'spawn':
          this.spawnRing(e.x, e.y, 28, e.c, 0.34);
          break;
        case 'tick':
          this.sound.play('tick', 0.9, 0);
          break;
        case 'go':
          this.sound.play('round', 1, 0);
          this.streakCount = 0;
          break;
        case 'round':
          if (e.n > 1) this.sound.play('round', 0.8, 0);
          this.corpsePool?.clear((c) => {
            c.node.visible = false;
          });
          this.syncPlayerVisuals();
          break;
        case 'sudden':
          this.sound.play('lose', 0.8, 0);
          this.bannerText = 'ANİ ÖLÜM';
          this.bannerT = 2.0;
          break;
      }

      // Titreşim (haptic) geri bildirimi — Android'de çalışır, iOS'ta sessizce atlanır
      if (e.t === 'boom' && dist < 420) {
        triggerHaptic('heavy', this.controlSettings.haptics);
      } else if (e.t === 'kill' && (e.k === this.localId || e.v === this.localId)) {
        triggerHaptic('heavy', this.controlSettings.haptics);
      } else if (e.t === 'shot') {
        const me = this.match.byId(this.localId);
        if (me && Math.hypot(e.x - me.x, e.y - (me.y - AIM_Y)) < 68) {
          triggerHaptic('light', this.controlSettings.haptics);
          if (this.tutorial && this.onTutorialAction) {
            this.onTutorialAction('shoot');
          }
        }
      }
    }

    const me = this.match.byId(this.localId);
    if (me) {
      if (me.hp < this.lastMeHp - 0.5) {
        triggerHaptic('medium', this.controlSettings.haptics);
      }
      this.lastMeHp = me.hp;
    }

    this.match.events.length = 0;
  }

  private updatePool(pool: SlotPool<SimParticle> | null, dt: number, tiles: readonly TileDef[]): void {
    if (!pool) return;
    const items = pool.items;
    for (let i = 0; i < items.length; i++) {
      const a = items[i]!;
      if (!a.active) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.active = false;
        a.p.scaleX = 0;
        a.p.scaleY = 0;
        a.p.alpha = 0;
        continue;
      }

      a.vy += a.grav * dt;
      const damp = Math.pow(a.drag, dt * 60);
      a.vx *= damp;
      a.vy *= damp;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.vr * dt;

      if (a.kind === 'shell') {
        for (let ti = 0; ti < tiles.length; ti++) {
          const t = tiles[ti]!;
          if (a.x > t.x && a.x < t.x + t.w && a.y > t.y && a.y < t.y + 18 && a.vy > 0) {
            a.y = t.y;
            a.vy = -a.vy * 0.42;
            a.vx *= 0.65;
            a.vr *= 0.6;
            break;
          }
        }
      }

      const k = clamp(a.life / a.maxLife, 0, 1);
      const t = 1 - k;
      const sz = lerp(a.size, a.maxSize, t);
      const scale = sz / 128;

      a.p.x = a.x;
      a.p.y = a.y;
      a.p.rotation = a.kind === 'spark' ? Math.atan2(a.vy, a.vx) : a.rot;

      if (a.kind === 'smoke' || a.kind === 'dust') {
        a.p.scaleX = scale;
        a.p.scaleY = scale;
        a.p.alpha = k * (a.kind === 'dust' ? 0.34 : 0.24);
      } else if (a.kind === 'ring') {
        a.p.scaleX = scale;
        a.p.scaleY = scale;
        a.p.alpha = k * 0.88;
      } else if (a.kind === 'flash') {
        a.p.scaleX = scale;
        a.p.scaleY = scale;
        a.p.alpha = k;
      } else if (a.kind === 'shell') {
        a.p.scaleX = scale * 1.4;
        a.p.scaleY = scale * 0.9;
        a.p.alpha = k < 0.25 ? k / 0.25 : 1;
      } else {
        a.p.scaleX = scale * 1.3;
        a.p.scaleY = scale * 0.7;
        a.p.alpha = k * 0.95;
      }
    }
  }

  private updateEffects(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.8);
    this.flash = Math.max(0, this.flash - dt * 3.1);
    this.zoomPunch = Math.max(0, this.zoomPunch - dt * 0.24);

    this.updatePool(this.addPool, dt, this.match.tiles);
    this.updatePool(this.normalPool, dt, this.match.tiles);

    if (this.textPool) {
      const items = this.textPool.items;
      for (let i = 0; i < items.length; i++) {
        const l = items[i]!;
        if (!l.active) continue;
        l.life -= dt;
        if (l.life <= 0) {
          l.active = false;
          l.node.visible = false;
          continue;
        }
        l.y += l.vy * dt;
        l.vy += 110 * dt;
        const k = clamp(l.life / l.maxLife, 0, 1);
        l.node.position.set(l.x, l.y);
        l.node.alpha = k;
        const pop = k > 0.82 ? 1.25 : 1;
        l.node.scale.set(pop);
      }
    }

    if (this.corpsePool) {
      const items = this.corpsePool.items;
      for (let i = 0; i < items.length; i++) {
        const c = items[i]!;
        if (!c.active) continue;
        c.life -= dt;
        if (c.life <= 0) {
          c.active = false;
          c.node.visible = false;
          continue;
        }
        if (!c.grounded) {
          c.vy += 1900 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vr * dt;
          for (const t of this.match.tiles) {
            if (c.x > t.x && c.x < t.x + t.w && c.y > t.y && c.y < t.y + 26 && c.vy > 0) {
              c.y = t.y;
              c.grounded = true;
              c.vr = 0;
              c.rot = (Math.PI / 2) * (c.vx > 0 ? 1 : -1);
              break;
            }
          }
          if (c.y > WH + 220) {
            c.active = false;
            c.node.visible = false;
            continue;
          }
        }
        c.node.position.set(c.x, c.y);
        c.node.rotation = c.rot;
        c.node.alpha = clamp(c.life / 2, 0, 1) * 0.9;
      }
    }
  }

  private updateCamera(dt: number): void {
    const alive = this.match.players.filter((p) => p.alive);
    const me = this.match.byId(this.localId);
    let tx = WW / 2;
    let ty = WH / 2;
    let needW = 1080;
    let needH = 640;

    if (me && me.alive) {
      let nearest: PlayerState | null = null;
      let bestD = Infinity;
      for (const p of alive) {
        if (p === me) continue;
        const d = Math.hypot(p.x - me.x, p.y - me.y);
        if (d < bestD) {
          bestD = d;
          nearest = p;
        }
      }
      tx = me.x + (nearest ? clamp((nearest.x - me.x) * 0.22, -170, 170) : 0);
      ty = me.y - 44 + (nearest ? clamp((nearest.y - me.y) * 0.18, -110, 110) : 0);
      needW = clamp((nearest ? bestD : 420) + 640, 860, 1520);
      needH = clamp((nearest ? Math.abs(nearest.y - me.y) : 0) + 520, 480, 900);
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
      ty = (y1 + y2) / 2 - 40;
      needW = clamp(x2 - x1 + 620, 900, 1620);
      needH = clamp(y2 - y1 + 480, 520, 940);
    }

    const scale = clamp(Math.min(this.viewW / needW, this.viewH / needH), 0.35, 1.48);
    const halfW = this.viewW / (2 * scale);
    const halfH = this.viewH / (2 * scale);
    const maxY = WH + (this.match.map.pit ? 150 : 40);
    tx = WW > halfW * 2 ? clamp(tx, halfW, WW - halfW) : WW / 2;
    ty = maxY > halfH * 2 ? clamp(ty, halfH, maxY - halfH) : maxY / 2;

    const k = 1 - Math.pow(0.002, dt);
    this.camX = lerp(this.camX, tx, k);
    this.camY = lerp(this.camY, ty, k);
    this.camScale = lerp(this.camScale, scale, 1 - Math.pow(0.02, dt));
  }

  private renderScene(dt: number, now: number): void {
    const tex = this.textures;
    const worldLayer = this.worldLayer;
    if (!tex || !worldLayer) return;

    const lowFx = this.perf.lowFx;
    const sc = this.camScale * (1 + this.zoomPunch);

    // Paralaks arka plan kaydırma (önbellekli dokular, sıfır gradient!)
    const horizon = this.viewH * 0.78;
    if (this.bgFar) {
      const fScale = clamp(sc * 0.65, 0.55, 1.2);
      this.bgFar.scale.set(fScale);
      this.bgFar.position.set(
        this.viewW * 0.5 - (this.camX * 0.18 + 900) * fScale,
        horizon - 460 * fScale,
      );
    }
    if (this.bgMid) {
      const mScale = clamp(sc * 0.82, 0.65, 1.35);
      this.bgMid.scale.set(mScale);
      this.bgMid.position.set(
        this.viewW * 0.5 - (this.camX * 0.42 + 900) * mScale,
        horizon - 420 * mScale,
      );
    }
    if (this.bgShafts) {
      this.bgShafts.visible = !lowFx;
    }

    // Yönlü ekran sarsıntısı + kamera dönüşümü
    const shakeMag = this.shake * 11;
    const sx = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 2 + this.shakeDirX * shakeMag * 0.45 : 0;
    const sy = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 2 + this.shakeDirY * shakeMag * 0.45 : 0;
    worldLayer.position.set(this.viewW / 2 + sx, this.viewH / 2 + sy);
    worldLayer.scale.set(sc);
    worldLayer.pivot.set(this.camX, this.camY);

    // Variller
    for (let i = 0; i < this.barrelVisuals.length; i++) {
      const bv = this.barrelVisuals[i]!;
      const b = this.match.barrels[i];
      if (!b || !b.alive) {
        bv.container.visible = false;
        continue;
      }
      bv.container.visible = true;
      bv.container.position.set(b.x, b.y);
      const dmgFrac = 1 - clamp(b.hp / BARREL_HP, 0, 1);
      bv.pulse.alpha = dmgFrac > 0.25 ? (0.35 + 0.4 * Math.sin(now / 85)) * dmgFrac : 0;
    }

    // Yer eşyaları (pickups)
    for (let i = 0; i < this.pickupVisuals.length; i++) {
      const pv = this.pickupVisuals[i]!;
      const k = this.match.pickups[i];
      if (!k) {
        pv.container.visible = false;
        continue;
      }
      pv.container.visible = true;
      const bob = Math.sin(k.bob * 2.6) * 3.5;
      pv.container.position.set(k.x, k.y + bob);
      const dead = k.kind === 'weapon' && k.ammo <= 0;
      const col = k.kind === 'health' ? 0x9dff3c : hexToNum(WEAPONS[k.w].c);
      pv.container.alpha = dead ? 0.34 : k.life < 5 ? 0.4 + 0.6 * Math.abs(Math.sin(k.life * 8)) : 1;
      pv.ring.tint = col;
      pv.glow.tint = col;
      pv.glow.visible = !dead && !lowFx;
      pv.glow.alpha = 0.32 + 0.1 * Math.sin(now / 260 + k.id);
      if (k.kind === 'health') {
        pv.icon.texture = tex.healthPack;
        pv.icon.scale.set(0.95);
        pv.icon.position.set(0, -1);
      } else {
        pv.icon.texture = tex.weapons[k.w];
        pv.icon.scale.set(0.55);
        pv.icon.position.set(0, -2);
      }
    }

    // Nişan çizgisi & hitbox katmanı (yeniden kullanım, sıfır yeni Graphics nesnesi)
    const sightG = this.sightGraphics;
    const hitG = this.hitboxGraphics;
    sightG?.clear();
    hitG?.clear();

    // Oyuncular
    for (const p of this.match.players) {
      const vis = this.playerVisuals.get(p.id);
      if (!vis) continue;
      if (!p.alive) {
        vis.root.visible = false;
        continue;
      }
      vis.root.visible = true;
      const isMe = p.id === this.localId;
      vis.root.position.set(
        isMe && this.onlineTransport ? p.x + this.predictor.corrX : p.x,
        isMe && this.onlineTransport ? p.y + this.predictor.corrY : p.y,
      );
      const hurt = p.hurtT > 0;
      const colNum = hurt ? 0xffffff : hexToNum(p.color);
      const moving = Math.abs(p.vx) > 24 && p.onGround;
      vis.walkPhase += dt * (moving ? Math.abs(p.vx) / 38 : 4);

      if (moving && p.onGround) {
        vis.runDustAcc += dt * (Math.abs(p.vx) / 220);
        if (vis.runDustAcc >= 0.34) {
          vis.runDustAcc = 0;
          this.spawnSmoke(p.x - p.facing * 8, p.y - 2, 1, 0x8b95a8, true);
        }
      }

      vis.glow.tint = hexToNum(p.color);
      vis.glow.visible = !lowFx;

      if (p.rollT > 0) {
        const k = 1 - p.rollT / ROLLD;
        vis.body.position.set(0, -20);
        vis.body.rotation = p.facing * k * Math.PI * 2;
        vis.body.pivot.set(0, -20);
      } else {
        vis.body.position.set(0, 0);
        vis.body.pivot.set(0, 0);
        vis.body.rotation = 0;
      }

      const legSwing = moving ? Math.sin(vis.walkPhase) * 0.55 : p.onGround ? 0 : 0.38;
      vis.legL.rotation = legSwing;
      vis.legR.rotation = -legSwing;
      vis.legL.tint = hurt ? 0xffffff : 0x242e3e;
      vis.legR.tint = hurt ? 0xffffff : 0x1a2230;

      vis.torso.tint = colNum;
      vis.band.tint = colNum;
      vis.head.tint = hurt ? 0xffffff : hexToNum(p.skin);
      vis.head.position.set(p.facing * 1.5, -49);
      vis.helmet.position.set(p.facing * 1.5, -52);
      vis.band.position.set(p.facing * 1.5, -51);
      vis.visor.position.set(p.facing * 4.5, -47);
      vis.torsoShade.position.set(p.facing > 0 ? -6.5 : 6.5, -22);

      // Karakter kostüm silüeti (değiştiğinde bir kez çizilir, kare başına zero-GC)
      if (vis.lastCostume !== p.costume) {
        vis.lastCostume = p.costume;
        const g = vis.headgear;
        const col = hexToNum(p.color);
        g.clear();
        vis.helmet.visible = p.costume === 'soldier' || p.costume === 'pilot';
        vis.band.visible = p.costume === 'soldier' || p.costume === 'ninja';
        if (p.costume === 'ninja') {
          g.moveTo(-9, -51).lineTo(-19, -55).lineTo(-15, -47).closePath().fill(col);
        } else if (p.costume === 'pilot') {
          g.rect(-9, -53, 18, 5).fill(0x1f2937);
          g.circle(-3, -50, 3.6).fill(0x22e0ff);
          g.circle(4, -50, 3.6).fill(0x22e0ff);
        } else if (p.costume === 'robot') {
          g.rect(-10, -59, 20, 11).fill(0x334155);
          g.rect(-7, -56, 14, 4).fill(col);
          g.rect(-1, -66, 2, 7).fill(0x94a3b8);
          g.circle(0, -67, 2.5).fill(col);
        } else if (p.costume === 'punk') {
          g.moveTo(-6, -56).lineTo(-2, -67).lineTo(2, -57).lineTo(5, -66).lineTo(8, -55).closePath().fill(col);
        } else if (p.costume === 'crown') {
          g.moveTo(-9, -56)
            .lineTo(-9, -65)
            .lineTo(-3, -60)
            .lineTo(0, -67)
            .lineTo(3, -60)
            .lineTo(9, -65)
            .lineTo(9, -56)
            .closePath()
            .fill(0xfacc15);
        }
      }
      vis.headgear.scale.set(p.facing, 1);

      // Kol + silah/yumruk
      if (p.punchT > 0) {
        const ext = 1 - p.punchT / 0.18;
        const reach = 10 + Math.sin(ext * Math.PI) * 20;
        vis.armGroup.rotation = p.facing > 0 ? 0 : Math.PI;
        vis.armGroup.scale.set(1, 1);
        vis.arm.width = reach;
        vis.gun.visible = false;
        vis.fist.visible = true;
        vis.fist.tint = hurt ? 0xffffff : hexToNum(p.skin);
        vis.fist.position.set(reach, 0);
      } else if (p.weapon) {
        vis.armGroup.rotation = p.aim;
        vis.armGroup.scale.set(1, Math.cos(p.aim) < 0 ? -1 : 1);
        vis.arm.width = 15;
        vis.gun.visible = true;
        vis.gun.texture = tex.weapons[p.weapon];
        vis.fist.visible = false;
      } else {
        vis.armGroup.rotation = p.facing > 0 ? 0.55 : Math.PI - 0.55;
        vis.armGroup.scale.set(1, 1);
        vis.arm.width = 13;
        vis.gun.visible = false;
        vis.fist.visible = true;
        vis.fist.tint = hurt ? 0xffffff : hexToNum(p.skin);
        vis.fist.position.set(13, 0);
      }

      vis.shield.visible = p.invT > 0 && p.rollT > 0;

      // Nişan hattı (yalnızca yerel oyuncu, silahlı ve taklasız)
      if (isMe && p.weapon && p.ammo > 0 && p.rollT <= 0 && sightG) {
        const w = WEAPONS[p.weapon];
        const ox = p.x;
        const oy = p.y - AIM_Y;
        const maxL = Math.min(w.range * 0.95, 380);
        const steps = lowFx ? 12 : 20;
        let endX = ox + Math.cos(p.aim) * maxL;
        let endY = oy + Math.sin(p.aim) * maxL;
        for (let s = 1; s <= steps; s++) {
          const d = (maxL * s) / steps;
          const nx = ox + Math.cos(p.aim) * d;
          const ny = oy + Math.sin(p.aim) * d;
          let hit = false;
          for (const t of this.match.solids) {
            if (nx > t.x && nx < t.x + t.w && ny > t.y && ny < t.y + t.h) {
              hit = true;
              break;
            }
          }
          if (hit) {
            endX = nx;
            endY = ny;
            break;
          }
        }
        const sx0 = ox + Math.cos(p.aim) * 26;
        const sy0 = oy + Math.sin(p.aim) * 26;
        if (Math.hypot(endX - ox, endY - oy) > 28) {
          sightG
            .moveTo(sx0, sy0)
            .lineTo(endX, endY)
            .stroke({ color: hexToNum(w.c), width: 1.8, alpha: 0.28 });
        }
      }

      if (this.showHitboxes && hitG) {
        hitG
          .rect(p.x - PW / 2, p.y - PH, PW, PH)
          .stroke({ color: 0x22e0ff, width: 1.2 });
        hitG
          .rect(p.x - PW / 2, p.y - HIT_H, PW, HIT_H)
          .stroke({ color: 0xff2e88, width: 1.2 });
      }

      // İsim ve can barı
      if (vis.lastName !== p.name) {
        vis.lastName = p.name;
        vis.nameText.text = p.name;
      }
      vis.nameText.tint = isMe ? 0x9dff3c : hexToNum(p.color);
      const hpInt = Math.max(0, Math.round(p.hp));
      if (vis.lastHp !== hpInt) {
        vis.lastHp = hpInt;
        vis.hpFill.width = 44 * clamp(p.hp / 100, 0, 1);
        vis.hpFill.tint = p.hp > 55 ? 0x9dff3c : p.hp > 26 ? 0xffb020 : 0xff3b30;
      }
    }

    // Mermiler ve roketler (havuzlanmış)
    for (let i = 0; i < this.bulletVisuals.length; i++) {
      const bv = this.bulletVisuals[i]!;
      const b = this.match.bullets[i];
      if (!b) {
        bv.container.visible = false;
        continue;
      }
      bv.container.visible = true;
      bv.container.position.set(b.x, b.y);
      const ang = Math.atan2(b.vy, b.vx);
      bv.container.rotation = ang;
      if (b.type === 'rocket') {
        bv.tracer.tint = 0xffb020;
        bv.tracer.width = 34;
        bv.tracer.height = 16;
        bv.tracer.alpha = 0.95;
        bv.core.tint = 0xff5a3c;
        bv.core.width = 13;
        bv.core.height = 13;
        if (!lowFx && Math.random() < 0.75) {
          this.spawnSmoke(b.x - Math.cos(ang) * 10, b.y - Math.sin(ang) * 10, 1, 0x9ca3af, false);
        }
      } else {
        const spd = Math.hypot(b.vx, b.vy);
        const isFast = spd >= 1300;
        const isShotgun = b.dmg <= 10;
        bv.tracer.tint = hexToNum(b.c);
        bv.tracer.width = isFast ? 76 : isShotgun ? 40 : 56;
        bv.tracer.height = isFast ? 9.5 : isShotgun ? 6.5 : 8;
        bv.tracer.alpha = 1;
        bv.core.tint = 0xffffff;
        bv.core.width = isFast ? 11.5 : isShotgun ? 8.5 : 10;
        bv.core.height = isFast ? 11.5 : isShotgun ? 8.5 : 10;
      }
    }

    // Dünya uzayı nişangahı
    const me = this.match.byId(this.localId);
    if (this.crosshairSprite) {
      if (me && me.alive && this.mouseActive) {
        const wx = (this.mouseX - this.viewW / 2) / sc + this.camX;
        const wy = (this.mouseY - this.viewH / 2) / sc + this.camY;
        this.crosshairSprite.visible = true;
        this.crosshairSprite.position.set(wx, wy);
        this.crosshairSprite.tint = hexToNum(me.color);
        this.crosshairSprite.scale.set(0.68 / clamp(sc, 0.5, 1.3));
      } else {
        this.crosshairSprite.visible = false;
      }
    }

    // Ekran üstü düşük can & patlama parlaması
    if (this.hurtOverlay) {
      if (me && me.alive && me.hp < 34) {
        const pulse = 0.6 + 0.4 * Math.sin(now / 210);
        this.hurtOverlay.alpha = (1 - me.hp / 34) * 0.42 * pulse;
      } else {
        this.hurtOverlay.alpha = 0;
      }
    }
    if (this.flashOverlay) {
      this.flashOverlay.alpha = this.flash * 0.28;
    }

    // Pixi ticker durdurulduğu için kareyi açıkça WebGL sahnesine çiz
    const app = this.app;
    if (!app) return;
    if (this.isContextLost()) {
      throw new Error('WebGL context lost');
    }
    app.renderer.render({ container: app.stage });
  }

  restart(
    settings?: MatchSettings,
    nick?: string,
    colorIndex?: number,
    costume?: CostumeId,
  ): void {
    const nextSettings = settings ?? this.match.settings;
    const me = this.match.byId(this.localId);
    const nextNick = nick ?? me?.name ?? 'Oyuncu';
    const nextCi = colorIndex ?? me?.ci ?? 0;
    const nextCostume = costume ?? me?.costume ?? 'soldier';
    const roster = this.buildRoster(nextNick, nextCi, nextSettings.botCount, nextCostume);
    this.match = new Match(nextSettings.map, nextSettings, roster);
    this.match.localId = this.localId;
    if (this.tutorial) {
      this.prepareTutorialState();
    }
    this.loadMapCache(this.match.mapIdx);
    this.syncPlayerVisuals();
    this.clearFxPools();
    this.shake = 0;
    this.flash = 0;
    this.zoomPunch = 0;
    this.hitStopT = 0;
    this.slowMoT = 0;
    this.streakCount = 0;
    this.bannerText = null;
    this.bannerT = 0;
    this.killFeed = [];
    this.paused = false;
    this.acc = 0;
    this.emitHud();
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.sound.setIntensity(this.paused ? 0 : 1);
    this.emitHud();
  }

  setShowHitboxes(value: boolean): void {
    this.showHitboxes = value;
  }

  setFxQuality(mode: FxQualityMode): void {
    this.perf.setMode(mode);
    this.applyResolution();
    this.emitHud();
  }

  setSoundEnabled(on: boolean): void {
    this.sound.setEnabled(on);
  }

  setControlSettings(settings: ControlSettings): void {
    this.controlSettings = { ...settings };
  }

  setTouchInput(source: TouchInputSource | null): void {
    this.touchInput = source;
  }

  resize(): void {
    const app = this.app;
    if (!app || this.destroyed) return;
    const { w, h } = this.readViewportSize();
    this.viewW = w;
    this.viewH = h;
    this.baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextRes = clamp(this.baseDpr * this.perf.resolutionScale, 0.75, 2);
    this.appliedResolution = nextRes;
    app.renderer.resolution = nextRes;
    app.renderer.resize(this.viewW, this.viewH);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.layoutScreenOverlays();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pagehide', this.handleBlur);
    window.removeEventListener('orientationchange', this.handleOrientationChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    if (this.onlineUnsub) {
      this.onlineUnsub();
      this.onlineUnsub = null;
    }
    this.predictor.clear();
    this.interpolator.clear();
    this.sound.destroy();
    this.mapCache?.destroy();
    this.mapCache = null;
    this.textures?.destroy();
    this.textures = null;
    this.playerVisuals.clear();
    if (this.app) {
      this.app.destroy(false, { children: true, texture: false });
      this.app = null;
    }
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

    const winnerPlayer = this.match.winner ? this.match.byId(this.match.winner) : undefined;
    const matchWinnerPlayer = this.match.matchWinner
      ? this.match.byId(this.match.matchWinner)
      : undefined;

    const activeParticles =
      (this.addPool?.countActive() ?? 0) + (this.normalPool?.countActive() ?? 0);

    this.onHudUpdate({
      phase: this.match.phase,
      phaseT: this.match.phaseT,
      round: this.match.round,
      wins: this.match.settings.wins,
      roundTime: this.match.roundTime,
      sudden: this.match.sudden,
      winnerName: winnerPlayer?.name ?? null,
      matchWinnerName: matchWinnerPlayer?.name ?? null,
      mapName: MAPS[this.match.mapIdx]?.name ?? this.match.map.name,
      localId: this.localId,
      mode: this.match.settings.mode ?? 'ffa',
      me,
      players,
      fps: this.perf.fps,
      frameMs: this.perf.frameMs,
      resolutionScale: this.perf.resolutionScale,
      lowFx: this.perf.lowFx,
      activeParticles,
      paused: this.paused,
      nearPickupLabel,
      banner: this.bannerText,
      killFeed: this.killFeed.length > 0 ? this.killFeed.map((k) => ({ ...k })) : undefined,
      online: Boolean(this.onlineTransport),
      roomCode: this.onlineRoomCode ?? undefined,
      pingMs: this.onlineTransport ? this.onlineTransport.getRttMs() : undefined,
    });
  }
}

export type { FxQualityMode, WeaponKey };
