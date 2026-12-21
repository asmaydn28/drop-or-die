import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@drop-or-die/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
      '@drop-or-die/game-core': path.resolve(__dirname, 'packages/game-core/src/index.ts'),
      '@drop-or-die/game-client': path.resolve(__dirname, 'packages/game-client/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/*/test/**/*.test.ts', 'server/**/*.test.ts'],
    globals: false,
  },
});
