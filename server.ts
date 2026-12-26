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

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
  }
  const envPort = Number(process.env.PORT || process.env.DEFAULT_APP_PORT || '3000');
  return Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : 3000;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dev = process.env.NODE_ENV !== 'production';
const port = resolvePort();
const hostname = '0.0.0.0';
const webDir = path.join(__dirname, 'apps', 'web');

const requireFromWeb = createRequire(path.join(webDir, 'package.json'));
const next = requireFromWeb('next') as NextFactory;

const nextApp = next({ dev, dir: webDir, hostname, port });
const handle = nextApp.getRequestHandler();
const rooms = new RoomManager();

async function start(): Promise<void> {
  let nextUpgrade:
    | ((
        req: http.IncomingMessage,
        socket: import('node:stream').Duplex,
        head: Buffer,
      ) => Promise<void>)
    | null = null;

  const readyPromise = nextApp.prepare().then(() => {
    nextUpgrade =
      typeof nextApp.getUpgradeHandler === 'function' ? nextApp.getUpgradeHandler() : null;
  });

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

    readyPromise
      .then(() => handle(req, res))
      .catch((err) => {
        console.error('Request handling error:', err);
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        res.end('Internal Server Error');
      });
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

    readyPromise
      .then(() => {
        if (nextUpgrade) {
          return nextUpgrade(req, socket, head);
        }
        socket.destroy();
      })
      .catch(() => {
        socket.destroy();
      });
  });

  const socketAlive = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws: WebSocket) => {
    socketAlive.set(ws, true);
    const send = (msg: ServerMessage): void => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    };
    const client: ClientConnection = rooms.registerClient(send);

    ws.on('pong', () => {
      socketAlive.set(ws, true);
      client.lastSeenAt = Date.now();
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      socketAlive.set(ws, true);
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

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (socketAlive.get(ws) === false) {
        ws.terminate();
        continue;
      }
      socketAlive.set(ws, false);
      try {
        ws.ping();
      } catch {
        ws.terminate();
      }
    }
  }, 12_000);
  heartbeat.unref();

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
    clearInterval(heartbeat);
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.on('error', (err) => {
    console.error('Failed to bind DROP OR DIE server:', err);
    process.exit(1);
  });

  server.listen(port, hostname, () => {
    console.log(`DROP OR DIE listening on http://${hostname}:${port} (dev=${dev}, ws=/ws)`);
  });

  await readyPromise;
  console.log(`DROP OR DIE Next.js ready on http://${hostname}:${port}`);
}

start().catch((err) => {
  console.error('Failed to start DROP OR DIE server:', err);
  process.exit(1);
});
