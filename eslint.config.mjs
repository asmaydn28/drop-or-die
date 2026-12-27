import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

const __dirname = dirname(fileURLToPath(import.meta.url));

const eslintConfig = [
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'apps/web/.next/**',
      'apps/web/out/**',
      'android/**',
      'ios/**',
      'public/**',
      'dist/**',
      'js/**',
      'css/**',
      'server.js',
      'index.html',
      '**/*.d.ts',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypeScript,
  {
    settings: {
      next: {
        rootDir: `${__dirname}/apps/web`,
      },
    },
    rules: {
      '@next/next/no-html-link-for-pages': 'off',
    },
  },
];

export default eslintConfig;
