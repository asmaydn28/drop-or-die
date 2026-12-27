import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAPS } from '@drop-or-die/game-core';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const WEB_PUBLIC = path.join(REPO_ROOT, 'apps', 'web', 'public');

describe('Static assets & gitignore integrity', () => {
  it('anchors public/ in .gitignore so apps/web/public assets are never ignored', () => {
    const gitignore = readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    const lines = gitignore
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));

    expect(lines).not.toContain('public/');
    expect(lines).not.toContain('public');
  });

  it('includes every map preview, hero artwork, PWA icon, and service worker in apps/web/public', () => {
    const requiredFiles = [
      'sw.js',
      'icon.svg',
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png',
      'apple-touch-icon.png',
      'menu/hero.jpg',
      ...MAPS.map((m) => m.preview.replace(/^\//, '')),
    ];

    for (const rel of requiredFiles) {
      const full = path.join(WEB_PUBLIC, rel);
      expect(existsSync(full), `Missing static asset: apps/web/public/${rel}`).toBe(true);
      expect(statSync(full).size, `Empty static asset: apps/web/public/${rel}`).toBeGreaterThan(0);
    }
  });
});
