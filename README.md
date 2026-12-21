# DROP OR DIE — 2D Online Arena

Üyelik gerektirmeyen, tarayıcıda ve mobilde çalışan 2D çok oyunculu arena dövüşü (2–6 oyuncu).

## Mimari

```text
apps/web/                 Next.js 16 (App Router), React 19, Tailwind 4, PWA, TR/EN i18n
packages/game-core/       Saf TypeScript 60 Hz simülasyon, fizik, silahlar, haritalar, bot AI
packages/game-client/     PixiJS v8 render, dinamik çözünürlük, ses, dokunmatik kontroller, ağ katmanı
packages/shared/          Ortak tipler, Zod doğrulayıcılar, delta snapshot protokolü
server.ts & server/       Tek port HTTP + WebSocket (/ws) yetkili oda sunucusu
```

## Kurulum ve Çalıştırma

```bash
npm install
npm run dev         # HTTP + Next.js + WebSocket (/ws) birlikte (port 3000)
```

Diğer komutlar:

```bash
npm run typecheck   # Tüm çalışma alanları için TypeScript strict kontrolü
npm run test        # Vitest birim ve ağ/oda testleri
npm run lint        # ESLint kontrolü
npm run build       # Üretim derlemesi (apps/web)
npm run start       # Üretim HTTP + WebSocket sunucusu
```

## Ortam Değişkenleri

Örnek dosya: `.env.example`

- `PORT`: Sunucu portu (varsayılan `3000`).
- `NEXT_PUBLIC_WS_URL`: Ön yüz Vercel/Netlify gibi ayrı bir yerde yayınlanıyorsa ayrı çalışan oyun sunucusunun WebSocket adresi (örn. `wss://sunucu.example.com/ws`). Boş bırakılırsa aynı kaynak `/ws` kullanılır.

## Sağlık Kontrolleri

- `GET /healthz`
- `GET /api/rooms/health`

## Yeni Silah veya Harita Ekleme

- **Silah:** `packages/game-core/src/balance.ts` içindeki `WEAPONS` ve düşme ağırlıklarına veri ekle; `packages/shared` tiplerini ve gerekirse `GUNGAME_ORDER` listesini güncelle.
- **Harita:** `packages/game-core/src/maps.ts` içindeki `MAPS` dizisine karo, spawn, silah doğma, varil ve tema tanımını ekle. Çukurlu haritalarda `pit: true` ayarlanır.

## Yayın Notu

- **Bot modu ve PWA:** Vercel veya Netlify üzerinde doğrudan çalışır (`apps/web/.next`).
- **Online odalar (`/ws`):** Kalıcı WebSocket desteği için `npm run start` ile uzun ömürlü bir Node sunucusu (Fly.io, Railway, Render vb.) kullanın ve ön yüzün `NEXT_PUBLIC_WS_URL` değerini bu sunucuya yönlendirin.
