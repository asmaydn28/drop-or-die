import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webDir = path.join(rootDir, 'apps', 'web');

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const port = String(process.env.DEFAULT_APP_PORT || '3000');
const hostname = '0.0.0.0';

const candidateBins = [
  path.join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next'),
  path.join(rootDir, 'node_modules', 'next', 'dist', 'bin', 'next'),
];
const nextBin = candidateBins.find((p) => fs.existsSync(p));

if (!nextBin) {
  console.error('Could not locate Next.js binary in apps/web/node_modules or root node_modules.');
  process.exit(1);
}

const childEnv = {
  ...process.env,
  PORT: port,
  HOSTNAME: hostname,
};

const child = spawn(process.execPath, [nextBin, mode, '--hostname', hostname, '--port', port], {
  cwd: webDir,
  stdio: 'inherit',
  env: childEnv,
});

const forwardSignal = (signal) => {
  if (!child.killed) {
    child.kill(signal);
  }
};

process.on('SIGTERM', () => forwardSignal('SIGTERM'));
process.on('SIGINT', () => forwardSignal('SIGINT'));

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});

child.on('error', (err) => {
  console.error('Failed to launch Next.js server:', err);
  process.exit(1);
});
