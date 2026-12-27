import { spawn } from 'node:child_process';

const rawWsUrl = (process.env.NEXT_PUBLIC_WS_URL ?? '').trim();

if (!rawWsUrl) {
  console.error(
    [
      '',
      'HATA: NEXT_PUBLIC_WS_URL bos olamaz!',
      'Mobil APK derlemesinde uygulamanin Render/sunucu WebSocket adresini bilmesi gerekir.',
      '',
      'Ornek (Windows PowerShell):',
      '  $env:NEXT_PUBLIC_WS_URL="wss://<servis>.onrender.com/ws"; npm run build:mobile',
      '',
      'Ornek (Windows CMD):',
      '  set NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws && npm run build:mobile',
      '',
      'Ornek (macOS / Linux):',
      '  NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws npm run build:mobile',
      '',
    ].join('\n'),
  );
  process.exit(1);
}

if (!/^wss?:\/\/.+/i.test(rawWsUrl)) {
  console.error(
    `HATA: NEXT_PUBLIC_WS_URL gecersiz ("${rawWsUrl}"). "wss://" veya "ws://" ile baslamalidir.`,
  );
  process.exit(1);
}

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const child = spawn(npmCmd, ['run', 'build', '--workspace=@drop-or-die/web'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    MOBILE_EXPORT: '1',
    NEXT_PUBLIC_WS_URL: rawWsUrl,
  },
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});

child.on('error', (err) => {
  console.error('Mobil derleme baslatilamadi:', err.message);
  process.exit(1);
});
