import type { ClientMessage, ServerMessage } from '@drop-or-die/shared';

export type TransportStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'waking'
  | 'closed';

export type MessageListener = (msg: ServerMessage) => void;
export type StatusListener = (status: TransportStatus) => void;

/**
 * Abstract network transport so the game client can swap WebSockets, WebRTC, or mock transports
 * in tests without coupling simulation or rendering logic to a specific protocol.
 */
export interface Transport {
  connect(): void;
  disconnect(): void;
  send(msg: ClientMessage): boolean;
  onMessage(listener: MessageListener): () => void;
  onStatus(listener: StatusListener): () => void;
  getStatus(): TransportStatus;
  getClientId(): string | null;
  getRttMs(): number;
  setActiveRoom(code: string | null): void;
}
