import type { NextConfig } from 'next';

const allowedHost = process.env.NG_ALLOWED_HOSTS?.split(',').map((h) => h.trim()).filter(Boolean) ?? [];
const isMobileExport = process.env.MOBILE_EXPORT === '1';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  supportsImmutableAssets: false,
  allowedDevOrigins: allowedHost.length > 0 ? allowedHost : undefined,
  ...(isMobileExport
    ? {
        output: 'export' as const,
        images: { unoptimized: true },
        trailingSlash: true,
      }
    : {}),
  transpilePackages: [
    '@drop-or-die/shared',
    '@drop-or-die/game-core',
    '@drop-or-die/game-client',
  ],
  ...(!isMobileExport
    ? {
        async headers() {
          return [
            {
              source: '/(.*)',
              headers: [
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
              ],
            },
            {
              source: '/sw.js',
              headers: [
                { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
                { key: 'Service-Worker-Allowed', value: '/' },
              ],
            },
            {
              source: '/manifest.webmanifest',
              headers: [{ key: 'Cache-Control', value: 'public, max-age=3600' }],
            },
            {
              source: '/maps/:path*',
              headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
            },
            {
              source: '/menu/:path*',
              headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
            },
          ];
        },
      }
    : {}),
};

export default nextConfig;
