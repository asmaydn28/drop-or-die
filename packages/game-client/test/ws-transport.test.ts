import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocketTransport, type TransportStatus } from '@drop-or-die/game-client';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];

  constructor(public readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }

  triggerOpen() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  triggerFailClose() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onerror?.();
    this.onclose?.();
  }
}

describe('WebSocketTransport waking-up reconnect', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps retrying past 8 failed attempts, reports waking status, and connects when server wakes up', () => {
    const statuses: TransportStatus[] = [];
    const tr = new WebSocketTransport({
      url: 'wss://example.onrender.com/ws',
      reconnectBaseDelayMs: 500,
      reconnectMaxDelayMs: 3000,
    });
    tr.onStatus((s) => statuses.push(s));

    tr.connect();
    expect(tr.getStatus()).toBe('connecting');

    // Simulate 12 consecutive failures (~30+ seconds while Render free tier wakes up)
    for (let i = 0; i < 12; i++) {
      const sock = FakeWebSocket.instances.at(-1)!;
      sock.triggerFailClose();
      expect(tr.getStatus()).not.toBe('closed');
      if (i === 0) {
        expect(tr.getStatus()).toBe('reconnecting');
      } else {
        expect(tr.getStatus()).toBe('waking');
      }
      vi.advanceTimersByTime(3000);
    }

    expect(FakeWebSocket.instances.length).toBeGreaterThanOrEqual(13);
    expect(tr.getStatus()).toBe('waking');

    // Server finally wakes up and accepts the socket
    FakeWebSocket.instances.at(-1)!.triggerOpen();
    expect(tr.getStatus()).toBe('connected');
    expect(tr.getReconnectAttempts()).toBe(0);

    tr.disconnect();
    expect(tr.getStatus()).toBe('closed');
  });

  it('respects explicit finite maxReconnectAttempts override and stops retrying on disconnect', () => {
    const tr = new WebSocketTransport({
      url: 'wss://example.onrender.com/ws',
      maxReconnectAttempts: 2,
      reconnectBaseDelayMs: 200,
      reconnectMaxDelayMs: 200,
    });

    tr.connect();
    FakeWebSocket.instances.at(-1)!.triggerFailClose();
    expect(tr.getStatus()).toBe('reconnecting');

    vi.advanceTimersByTime(200);
    FakeWebSocket.instances.at(-1)!.triggerFailClose();
    expect(tr.getStatus()).toBe('waking');

    vi.advanceTimersByTime(200);
    FakeWebSocket.instances.at(-1)!.triggerFailClose();
    expect(tr.getStatus()).toBe('closed');

    // Explicit disconnect cancels any scheduled reconnect timer
    const tr2 = new WebSocketTransport({ url: 'wss://example.onrender.com/ws' });
    tr2.connect();
    FakeWebSocket.instances.at(-1)!.triggerFailClose();
    const countBeforeDisconnect = FakeWebSocket.instances.length;
    tr2.disconnect();
    vi.advanceTimersByTime(10_000);
    expect(FakeWebSocket.instances.length).toBe(countBeforeDisconnect);
  });
});
