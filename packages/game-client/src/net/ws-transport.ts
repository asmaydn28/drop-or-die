import type { ClientMessage, ServerMessage } from '@drop-or-die/shared';
import type { MessageListener, StatusListener, Transport, TransportStatus } from './transport';

export interface WebSocketTransportOptions {
  url?: string;
  pingIntervalMs?: number;
  maxReconnectAttempts?: number;
  wakeAfterAttempts?: number;
  reconnectBaseDelayMs?: number;
  reconnectMaxDelayMs?: number;
}

function defaultWsUrl(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3000/ws';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

/**
 * Real WebSocket transport with exponential-backoff auto-reconnect, token-based room rejoin,
 * RTT heartbeat measurement, and brief-disconnect message buffering (non-input messages).
 */
export class WebSocketTransport implements Transport {
  private readonly url: string;
  private readonly pingIntervalMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly wakeAfterAttempts: number;
  private readonly reconnectBaseDelayMs: number;
  private readonly reconnectMaxDelayMs: number;

  private ws: WebSocket | null = null;
  private status: TransportStatus = 'idle';
  private clientId: string | null = null;
  private reconnectToken: string | null = null;
  private activeRoomCode: string | null = null;
  private rttMs = 0;

  private intentionalClose = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private readonly pendingQueue: ClientMessage[] = [];

  private readonly messageListeners = new Set<MessageListener>();
  private readonly statusListeners = new Set<StatusListener>();

  constructor(options?: WebSocketTransportOptions) {
    this.url = options?.url ?? defaultWsUrl();
    this.pingIntervalMs = options?.pingIntervalMs ?? 2000;
    this.maxReconnectAttempts = options?.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
    this.wakeAfterAttempts = options?.wakeAfterAttempts ?? 2;
    this.reconnectBaseDelayMs = options?.reconnectBaseDelayMs ?? 500;
    this.reconnectMaxDelayMs = options?.reconnectMaxDelayMs ?? 3000;
  }

  connect(): void {
    if (typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.intentionalClose = false;
    this.setStatus(this.getRetryStatus());

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        this.setStatus('connected');
        this.startPingLoop();

        if (this.activeRoomCode && this.reconnectToken) {
          this.sendImmediate({
            t: 'room:reconnect',
            code: this.activeRoomCode,
            token: this.reconnectToken,
          });
        }

        while (this.pendingQueue.length > 0) {
          const next = this.pendingQueue.shift();
          if (next) this.sendImmediate(next);
        }
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket || typeof event.data !== 'string') return;
        let msg: ServerMessage;
        try {
          msg = JSON.parse(event.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.t === 'welcome') {
          this.clientId = msg.clientId;
          this.reconnectToken = msg.token;
        } else if (msg.t === 'pong') {
          const rtt = Math.max(0, Math.round(performance.now() - msg.ts));
          this.rttMs = this.rttMs === 0 ? rtt : Math.round(this.rttMs * 0.7 + rtt * 0.3);
        }
        for (const listener of this.messageListeners) {
          listener(msg);
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        this.stopPingLoop();
        if (this.intentionalClose) {
          this.setStatus('closed');
          return;
        }
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        // onclose will handle cleanup and reconnect
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.reconnectAttempts = 0;
    this.activeRoomCode = null;
    this.reconnectToken = null;
    this.pendingQueue.length = 0;
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnect');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('closed');
  }

  send(msg: ClientMessage): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return this.sendImmediate(msg);
    }
    // Queue non-volatile lobby/room actions during brief reconnects
    if (msg.t !== 'input' && msg.t !== 'ping' && this.pendingQueue.length < 16) {
      this.pendingQueue.push(msg);
    }
    return false;
  }

  onMessage(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  getStatus(): TransportStatus {
    return this.status;
  }

  getClientId(): string | null {
    return this.clientId;
  }

  getRttMs(): number {
    return this.rttMs;
  }

  getReconnectAttempts(): number {
    return this.reconnectAttempts;
  }

  setActiveRoom(code: string | null): void {
    this.activeRoomCode = code;
  }

  reconnectNow(): void {
    if (this.intentionalClose) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connect();
  }

  private sendImmediate(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.sendImmediate({ t: 'ping', ts: performance.now() });
    this.pingTimer = setInterval(() => {
      this.sendImmediate({ t: 'ping', ts: performance.now() });
    }, this.pingIntervalMs);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private getRetryStatus(): TransportStatus {
    if (this.reconnectAttempts <= 0) return 'connecting';
    return this.reconnectAttempts >= this.wakeAfterAttempts ? 'waking' : 'reconnecting';
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.setStatus('closed');
      return;
    }
    this.reconnectAttempts += 1;
    this.setStatus(this.getRetryStatus());
    const delayMs = Math.min(
      this.reconnectMaxDelayMs,
      this.reconnectBaseDelayMs * Math.pow(1.5, this.reconnectAttempts - 1),
    );
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private setStatus(next: TransportStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }
}
