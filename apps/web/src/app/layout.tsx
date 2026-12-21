import type { Metadata, Viewport } from 'next';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import { PwaRegister } from '@/components/pwa-controls';
import './globals.css';

export const metadata: Metadata = {
  title: 'DROP OR DIE — 2D Online Arena',
  description:
    'DROP OR DIE — üyelik gerektirmeyen, tarayıcıda oynanan 2D çok oyunculu arena dövüşü. 2-6 oyuncu, oda kodu, PC ve telefon birlikte.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'DROP OR DIE',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    title: 'DROP OR DIE — 2D Online Arena',
    description:
      'Takma adını yaz, arenaya atla. 2-6 oyuncu, oda kodu ile arkadaşlarını çağır. PC ve telefon birlikte oynar.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#080b11',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body className="antialiased selection:bg-[var(--amber)] selection:text-[#080b11]">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
