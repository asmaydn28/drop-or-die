import type { MetadataRoute } from 'next';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'DROP OR DIE — 2D Arena',
    short_name: 'DROP OR DIE',
    description:
      'Üyelik gerektirmeyen, tarayıcıda oynanan 2D çok oyunculu arena dövüşü. 2-6 oyuncu, oda kodu, PC ve telefon birlikte.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#080b11',
    theme_color: '#080b11',
    categories: ['games', 'action'],
    lang: 'tr',
    icons: [
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
