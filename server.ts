import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { MAX_WS_PAYLOAD_BYTES, type ServerMessage } from './packages/shared/src/index';
import { RoomManager, type ClientConnection } from './server/rooms';

interface NextServerLike {
  prepare(): Promise<void>;
  getRequestHandler(): (req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>;
  getUpgradeHandler?: () => (
    req: http.IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
  ) => Promise<void>;
}

type NextFactory = (opts: {
  dev: boolean;
  dir: string;
  hostname: string;
  port: number;
}) => NextServerLike;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dev = process.env.NODE_ENV !== 'production';
const port = Number(process.env.PORT || process.env.DEFAULT_APP_PORT || '3000');
const hostname = '0.0.0.0';
const webDir = path.join(__dirname, 'apps', 'web');

const requireFromWeb = createRequire(path.join(webDir, 'package.json'));
const next = requireFromWeb('next') as NextFactory;

const nextApp = next({ dev, dir: webDir, hostname, port });
const handle = nextApp.getRequestHandler();
const rooms = new RoomManager();

async function start(): Promise<void> {
  await nextApp.prepare();
  const nextUpgrade =
    typeof nextApp.getUpgradeHandler === 'function' ? nextApp.getUpgradeHandler() : null;

  const server = http.createServer((req, res) => {
    const reqUrl = req.url ?? '/';
    const pathname = reqUrl.split('?')[0] ?? '/';

    if ((pathname === '/api/rooms/health' || pathname === '/healthz') && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ ok: true, ...rooms.stats }));
      return;
    }

    void handle(req, res);
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  server.on('upgrade', (req, socket, head) => {
    const reqUrl = req.url ?? '/';
    const pathname = reqUrl.split('?')[0] ?? '/';

    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }

    if (nextUpgrade) {
      void nextUpgrade(req, socket, head);
      return;
    }
    socket.destroy();
  });

  wss.on('connection', (ws: WebSocket) => {
    const send = (msg: ServerMessage): void => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    };
    const client: ClientConnection = rooms.registerClient(send);

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      if (buf.byteLength > MAX_WS_PAYLOAD_BYTES) {
        ws.close(1009, 'Message too large');
        return;
      }
      rooms.handleRawMessage(client, buf);
    });

    ws.on('close', () => {
      rooms.disconnectClient(client);
    });

    ws.on('error', () => {
      rooms.disconnectClient(client);
    });
  });

  // Authoritative 60 Hz simulation & 20 Hz delta snapshot tick
  let lastTick = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;
    rooms.tick(dt);
  }, 1000 / 60);

  const shutdown = (): void => {
    clearInterval(loop);
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.listen(port, hostname, () => {
    console.log(`DROP OR DIE ready on http://${hostname}:${port} (dev=${dev}, ws=/ws)`);
  });
}

start().catch((err) => {
  console.error('Failed to start DROP OR DIE server:', err);
  process.exit(1);
});
