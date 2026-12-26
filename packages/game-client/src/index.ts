import {
  AIM_Y,
  FIXED_STEP,
  HIT_H,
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
  type WeaponKey,
} from '@drop-or-die/game-core';
import {
  BOTNAMES,
  PCOLORS,
  TEAMS,
  createDefaultInput,
  parseTeamWinnerKey,
  type BotLevel,
  type InputState,
  type MatchPhase,
  type MatchSettings,
  type RosterEntry,
  type TeamId,
} from '@drop-or-die/shared';

export { PerfMonitor, type FxQualityMode, type PerfMetrics } from './perf-monitor';
export { SlotPool } from './pool';
export {
  SoundEngine,
  getSharedSoundEngine,
  unlockSharedAudio,
  type SoundName,
} from './sound';
export {
  type MessageListener,
  type StatusListener,
  type Transport,
  type TransportStatus,
} from './net/transport';
export { WebSocketTransport, type WebSocketTransportOptions } from './net/ws-transport';
export {
  PredictionBuffer,
  RemoteInterpolator,
  type InterpolatedPose,
  type PendingInput,
  type ReconcileStepResult,
} from './net/reconciliation';
export {
  DEFAULT_CONTROL_SETTINGS,
  DOUBLE_TAP_ROLL_MS,
  DROP_DOWN_THRESHOLD,
  DROP_MAX_X,
  FLICK_ROLL_SPEED,
  JUMP_REARM_THRESHOLD,
  JUMP_UP_THRESHOLD,
  computeTouchInput,
  createTouchInputSource,
  detectTouchDevice,
  getActionButtonSizePx,
  getStickRadiusPx,
  resetTouchInputSource,
  sanitizeControlOffsets,
  sanitizeControlSettings,
  triggerHaptic,
  updateMoveStickState,
  type ComputedTouchInput,
  type ControlElementKey,
  type ControlLayoutOffsets,
  type ControlOffset,
  type ControlSettings,
  type ControlSize,
  type HapticKind,
  type TouchInputSource,
  type TouchMode,
} from './controls';

export interface HudPlayerSummary {
  id: string;
  name: string;
  color: string;
  hp: number;
  alive: boolean;
  score: number;
  kills: number;
  deaths: number;
  dmg: number;
  weapon: WeaponKey | null;
  ammo: number;
  maxAmmo: number;
  bot: boolean;
  team?: TeamId;
}

export interface KillFeedEntry {
  id: number;
  killerName: string | null;
  killerColor: string;
  victimName: string;
  victimColor: string;
  kind: string;
  ttl: number;
}

export interface HudSnapshot {
  phase: MatchPhase;
  phaseT: number;
  round: number;
  wins: number;
  roundTime: number;
  sudden: boolean;
  winnerName: string | null;
  matchWinnerName: string | null;
  mapName: string;
  localId: string;
  me: HudPlayerSummary | null;
  players: HudPlayerSummary[];
  fps: number;
  frameMs?: number;
  resolutionScale?: number;
  lowFx?: boolean;
  activeParticles?: number;
  paused: boolean;
  nearPickupLabel: string | null;
  banner?: string | null;
  killFeed?: KillFeedEntry[];
  online?: boolean;
  roomCode?: string;
  pingMs?: number;
  teamMode?: boolean;
  winnerTeam?: TeamId | null;
  matchWinnerTeam?: TeamId | null;
}

export interface DebugArenaOptions {
  canvas: HTMLCanvasElement;
  settings: MatchSettings;
  nick: string;
  colorIndex: number;
  playerTeam?: TeamId;
  allyBotCount?: number;
  botLevel?: BotLevel;
  onHudUpdate: (hud: HudSnapshot) => void;
  onEvent?: (ev: GameEvent) => void;
}

interface BurstEffect {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingLabel {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

/**
 * Canvas 2D yedek (fallback) kontrolcüsü.
 * 60 Hz simülasyon React state dışında burada çalışır; React yalnızca ~10 Hz HUD anlığı alır.
 */
export class DebugArenaController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onHudUpdate: (hud: HudSnapshot) => void;
  private readonly onEvent?: (ev: GameEvent) => void;
  private readonly localId = 'me';

  private match: Match;
  private rafId: number | null = null;
  private lastTs = 0;
  private acc = 0;
  private hudAcc = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private paused = false;
  private destroyed = false;
  private showHitboxes = false;

  private camX = WW / 2;
  private camY = WH / 2;
  private camScale = 0.7;
  private shake = 0;

  private keys = new Set<string>();
  private codes = new Set<string>();
  private edges = { jump: false, punch: false, pick: false, roll: false };
  private mouseDown = false;
  private mouseActive = false;
  private mouseX = 0;
  private mouseY = 0;
  private viewW = 1;
  private viewH = 1;

  private rings: BurstEffect[] = [];
  private labels: FloatingLabel[] = [];

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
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
  };

  private readonly handleResize = (): void => {
    this.resize();
  };

  constructor(options: DebugArenaOptions) {
    this.canvas = options.canvas;
    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D context could not be initialized');
    }
    this.ctx = context;
    this.onHudUpdate = options.onHudUpdate;
    this.onEvent = options.onEvent;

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

    this.resize();
    this.bindEvents();
    this.emitHud();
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

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  start(): void {
    if (this.rafId !== null || this.destroyed) return;
    this.lastTs = performance.now();
    const tick = (now: number): void => {
      if (this.destroyed) return;
      this.rafId = requestAnimationFrame(tick);
      let dt = (now - this.lastTs) / 1000;
      this.lastTs = now;
      if (!Number.isFinite(dt) || dt < 0) dt = 0;
      if (dt > 0.25) dt = 0.25;

      this.fpsAcc += dt;
      this.fpsFrames += 1;
      if (this.fpsAcc >= 0.5) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAcc);
        this.fpsAcc = 0;
        this.fpsFrames = 0;
      }

      if (!this.paused) {
        this.acc += dt;
        const input = this.buildLocalInput();
        let steps = 0;
        while (this.acc >= FIXED_STEP && steps < 5) {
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
        }
        this.processEvents();
      }

      this.updateEffects(dt);
      this.updateCamera(dt);
      this.draw();

      this.hudAcc += dt;
      if (this.hudAcc >= 0.1) {
        this.hudAcc = 0;
        this.emitHud();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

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
    this.rings = [];
    this.labels = [];
    this.shake = 0;
    this.paused = false;
    this.acc = 0;
    this.emitHud();
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.emitHud();
  }

  setShowHitboxes(value: boolean): void {
    this.showHitboxes = value;
  }

  getShowHitboxes(): boolean {
    return this.showHitboxes;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.max(1, Math.floor(w * dpr));
    this.canvas.height = Math.max(1, Math.floor(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private buildLocalInput(): InputState {
    const inp = createDefaultInput();
    const left =
      this.keys.has('a') || this.codes.has('KeyA') || this.keys.has('arrowleft') || this.codes.has('ArrowLeft');
    const right =
      this.keys.has('d') || this.codes.has('KeyD') || this.keys.has('arrowright') || this.codes.has('ArrowRight');
    const me = this.match.byId(this.localId);
    inp.mx = (left ? -1 : 0) + (right ? 1 : 0);
    inp.down =
      this.keys.has('s') || this.codes.has('KeyS') || this.keys.has('arrowdown') || this.codes.has('ArrowDown');
    inp.fire = this.mouseDown || this.keys.has('j') || this.codes.has('KeyJ');
    const jumpHeld =
      this.codes.has('Space') ||
      this.keys.has(' ') ||
      this.codes.has('KeyW') ||
      this.keys.has('w') ||
      this.codes.has('ArrowUp') ||
      this.keys.has('arrowup');
    inp.jump = this.edges.jump || (jumpHeld && !inp.down && Boolean(me?.onGround));
    inp.punch = this.edges.punch;
    inp.pick = this.edges.pick;
    inp.roll = this.edges.roll;

    if (this.mouseActive && me && this.camScale > 0) {
      const wx = (this.mouseX - this.viewW / 2) / this.camScale + this.camX;
      const wy = (this.mouseY - this.viewH / 2) / this.camScale + this.camY;
      inp.ax = wx;
      inp.ay = wy;
      inp.aimMode = 'mouse';
      inp.aim = Math.atan2(wy - (me.y - AIM_Y), wx - me.x);
    }
    return inp;
  }

  private processEvents(): void {
    for (const ev of this.match.events) {
      this.onEvent?.(ev);
      if (ev.t === 'boom') {
        this.rings.push({ x: ev.x, y: ev.y, r: 8, maxR: ev.r * 1.15, color: ev.c, life: 0.45, maxLife: 0.45 });
        this.shake = Math.min(1.2, this.shake + 0.75);
      } else if (ev.t === 'hit') {
        this.labels.push({
          x: ev.x,
          y: ev.y - 8,
          vy: -55,
          text: `-${ev.d}`,
          color: ev.kind === 'boom' ? '#ff7a18' : '#ff5a3c',
          life: 0.75,
        });
        this.shake = Math.min(1, this.shake + 0.08);
      } else if (ev.t === 'disarm') {
        this.labels.push({ x: ev.x, y: ev.y, vy: -45, text: 'DISARM', color: '#ffb020', life: 0.85 });
      } else if (ev.t === 'heal') {
        this.labels.push({ x: ev.x, y: ev.y, vy: -45, text: '+38', color: '#9dff3c', life: 0.8 });
      } else if (ev.t === 'shot') {
        this.rings.push({ x: ev.x, y: ev.y, r: 3, maxR: 16, color: '#fff3c4', life: 0.08, maxLife: 0.08 });
      }
    }
    this.match.events.length = 0;
  }

  private updateEffects(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.8);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (!r) continue;
      r.life -= dt;
      r.r = lerp(r.r, r.maxR, 1 - Math.pow(0.002, dt));
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      if (!l) continue;
      l.life -= dt;
      l.y += l.vy * dt;
      l.vy += 90 * dt;
      if (l.life <= 0) this.labels.splice(i, 1);
    }
  }

  private updateCamera(dt: number): void {
    const mapW = this.match.mapW;
    const mapH = this.match.mapH;
    const alive = this.match.players.filter((p) => p.alive);
    const me = this.match.byId(this.localId);
    let tx = mapW / 2;
    let ty = mapH / 2;
    let needW = mapW >= 2000 ? 1600 : 1100;
    let needH = mapW >= 2000 ? 860 : 660;

    if (me && me.alive) {
      let nearest = null;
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
      needW = clamp((nearest ? bestD : 420) + 640, 860, Math.max(1520, mapW));
      needH = clamp((nearest ? Math.abs(nearest.y - me.y) : 0) + 520, 480, Math.max(900, mapH));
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
      needW = clamp(x2 - x1 + 620, 900, Math.max(1620, mapW));
      needH = clamp(y2 - y1 + 480, 520, Math.max(940, mapH));
    }

    const scale = clamp(Math.min(this.viewW / needW, this.viewH / needH), 0.28, 1.45);
    const halfW = this.viewW / (2 * scale);
    const halfH = this.viewH / (2 * scale);
    const maxY = mapH + (this.match.map.pit ? 150 : 40);
    tx = mapW > halfW * 2 ? clamp(tx, halfW, mapW - halfW) : mapW / 2;
    ty = maxY > halfH * 2 ? clamp(ty, halfH, maxY - halfH) : maxY / 2;

    const k = 1 - Math.pow(0.002, dt);
    this.camX = lerp(this.camX, tx, k);
    this.camY = lerp(this.camY, ty, k);
    this.camScale = lerp(this.camScale, scale, 1 - Math.pow(0.02, dt));
  }

  private draw(): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const th = this.match.map.theme;

    ctx.fillStyle = th.sky[1];
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    const sx = this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 10 : 0;
    const sy = this.shake > 0 ? (Math.random() * 2 - 1) * this.shake * 10 : 0;
    ctx.translate(w / 2 + sx, h / 2 + sy);
    ctx.scale(this.camScale, this.camScale);
    ctx.translate(-this.camX, -this.camY);

    // Arena sınırı
    ctx.fillStyle = th.fog;
    ctx.fillRect(0, 0, this.match.mapW, this.match.mapH);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, this.match.mapW, this.match.mapH);

    if (this.match.map.pit) {
      ctx.fillStyle = 'rgba(255, 46, 136, 0.16)';
      ctx.fillRect(0, this.match.mapH - 20, this.match.mapW, 200);
    }

    // Karolar (solid / one-way)
    for (const t of this.match.tiles) {
      if (t.solid) {
        ctx.fillStyle = '#1b2331';
        ctx.fillRect(t.x, t.y, t.w, t.h);
        ctx.fillStyle = th.accent;
        ctx.fillRect(t.x, t.y, t.w, 4);
      } else {
        ctx.fillStyle = '#141b26';
        ctx.fillRect(t.x, t.y, t.w, t.h);
        ctx.fillStyle = th.glow;
        ctx.fillRect(t.x, t.y, t.w, 3);
      }
    }

    // Variller
    for (const b of this.match.barrels) {
      if (!b.alive) continue;
      ctx.fillStyle = b.hp < 20 ? '#ff5a3c' : '#c93a22';
      ctx.fillRect(b.x - 15, b.y - 44, 30, 44);
      ctx.fillStyle = '#ffb020';
      ctx.fillRect(b.x - 15, b.y - 30, 30, 5);
      ctx.fillRect(b.x - 15, b.y - 16, 30, 5);
    }

    // Yer eşyaları
    for (const k of this.match.pickups) {
      const col = k.kind === 'health' ? '#9dff3c' : WEAPONS[k.w].c;
      const bob = Math.sin(k.bob * 3) * 3;
      ctx.save();
      ctx.translate(k.x, k.y + bob);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 14, 16, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      if (k.kind === 'health') {
        ctx.fillRect(-3, -9, 6, 16);
        ctx.fillRect(-8, -4, 16, 6);
      } else {
        ctx.fillRect(-10, -4, 20, 6);
      }
      ctx.restore();
    }

    // Oyuncular
    for (const p of this.match.players) {
      if (!p.alive) continue;
      const isMe = p.id === this.localId;
      ctx.save();
      ctx.translate(p.x, p.y);

      if (p.rollT > 0) {
        const k = 1 - p.rollT / ROLLD;
        ctx.translate(0, -20);
        ctx.rotate(p.facing * k * Math.PI * 2);
        ctx.translate(0, 20);
      }

      ctx.fillStyle = p.hurtT > 0 ? '#ffffff' : p.color;
      ctx.fillRect(-PW / 2, -PH + 10, PW, PH - 10);
      ctx.fillStyle = p.skin;
      ctx.beginPath();
      ctx.arc(p.facing * 2, -PH + 2, 9, 0, Math.PI * 2);
      ctx.fill();

      // Nişan çizgisi & silah
      ctx.save();
      ctx.translate(0, -AIM_Y);
      ctx.rotate(p.aim);
      if (p.weapon) {
        ctx.fillStyle = WEAPONS[p.weapon].c;
        ctx.fillRect(10, -3, 22, 6);
        if (isMe && p.ammo > 0) {
          ctx.strokeStyle = WEAPONS[p.weapon].c;
          ctx.globalAlpha = 0.25;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(32, 0);
          ctx.lineTo(Math.min(WEAPONS[p.weapon].range, 360), 0);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
      } else if (p.punchT > 0) {
        ctx.fillStyle = p.skin;
        ctx.beginPath();
        ctx.arc(24, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (p.invT > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(-PW / 2 - 3, -HIT_H - 3, PW + 6, HIT_H + 6);
      }

      if (this.showHitboxes) {
        ctx.strokeStyle = '#22e0ff';
        ctx.lineWidth = 1;
        ctx.strokeRect(-PW / 2, -PH, PW, PH);
        ctx.strokeStyle = '#ff2e88';
        ctx.strokeRect(-PW / 2, -HIT_H, PW, HIT_H);
      }

      // İsim + can barı
      ctx.fillStyle = 'rgba(6,9,14,0.75)';
      ctx.fillRect(-24, -68, 48, 5);
      ctx.fillStyle = p.hp > 55 ? '#9dff3c' : p.hp > 26 ? '#ffb020' : '#ff3b30';
      ctx.fillRect(-24, -68, 48 * clamp(p.hp / 100, 0, 1), 5);
      ctx.font = '600 12px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isMe ? '#9dff3c' : p.color;
      ctx.fillText(p.name, 0, -74);
      ctx.restore();
    }

    // Mermiler (yüksek görünürlüklü iz + parlak çekirdek)
    for (const b of this.match.bullets) {
      if (b.type === 'rocket') {
        ctx.fillStyle = 'rgba(255, 176, 32, 0.45)';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff5a3c';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const tx = b.x - b.vx * 0.048;
        const ty = b.y - b.vy * 0.048;
        ctx.strokeStyle = b.c;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Efekt halkaları
    for (const r of this.rings) {
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = clamp(r.life / r.maxLife, 0, 1);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Hasar/durum yazıları
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    for (const l of this.labels) {
      ctx.globalAlpha = clamp(l.life / 0.8, 0, 1);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
    }
    ctx.globalAlpha = 1;

    // Nişangah
    const me = this.match.byId(this.localId);
    if (me && me.alive && this.mouseActive) {
      const wx = (this.mouseX - w / 2) / this.camScale + this.camX;
      const wy = (this.mouseY - h / 2) / this.camScale + this.camY;
      ctx.strokeStyle = me.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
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
    const winnerPlayer = this.match.winner && winnerTeam === null ? this.match.byId(this.match.winner) : undefined;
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
      winnerName: winnerTeam !== null ? `${TEAMS[winnerTeam].name} TAKIM` : (winnerPlayer?.name ?? null),
      matchWinnerName:
        matchWinnerTeam !== null
          ? `${TEAMS[matchWinnerTeam].name} TAKIM`
          : (matchWinnerPlayer?.name ?? null),
      mapName: this.match.map.name,
      localId: this.localId,
      me,
      players,
      fps: this.currentFps,
      paused: this.paused,
      nearPickupLabel,
      teamMode: Boolean(this.match.settings.teamMode),
      winnerTeam,
      matchWinnerTeam,
    });
  }
}
