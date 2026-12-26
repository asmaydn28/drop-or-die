# DROP OR DIE — 2D Online Arena

Üyelik gerektirmeyen, masaüstü ve mobilde tarayıcı üzerinden oynanan **2–6 oyunculu** 2D çok oyunculu arena dövüşü. **Phaser 4.3** tabanlı WebGL/Canvas motoru, yetkili 60 Hz Node.js/WebSocket sunucusu ve PWA desteğiyle tek portta çalışır.

## Öne Çıkan Özellikler

- **Phaser 4.3 Oyun Motoru:** Otomatik WebGL / Canvas 2D seçimi, hata durumunda hafif Canvas 2D yedek moduna geçiş.
- **2× Cel-Shaded Karakter Sprite'ları:** Hareketli bacaklar, akan taktik atkı, geri tepme, ezilme/uzama (squash & stretch), yuvarlanma gölgesi, kalkan halkası ve ragdoll parçaları.
- **4 Atmosferik Arena (Lazy Yükleme):**
  - `FABRİKA` — Endüstriyel dökümhane ve yükselen kor parçacıkları
  - `ÇATILAR` — Yağmurlu gece çatısı ve çukur tehlikesi
  - `METRO` — Yeraltı istasyonu ve süzülen toz zerrecikleri
  - `KULE` — Fırtınalı yüksek kule, yağmur, şimşek ve çukur tehlikesi
- **6 Silah + Yakın Dövüş:** Tabanca (`TABANCA`), Makineli Tabanca (`M. TABANCA`), Pompalı (`POMPALI`), Tüfek (`TÜFEK`), Roketatar (`ROKETATAR`), Keskin Nişancı (`KESKİN`), yumruk/silah düşürme ve can paketi (`+38`).
- **Oyun His & Görsel Geri Bildirim:** Fare yönüne kamera öncülüğü (look-ahead), yakınlaştırma vurgusu (zoom punch), kısa hitstop, hitmarker `X`, `[E]` alma rozeti, kill feed, seri afişleri ve ani ölüm (Sudden Death) modu.
- **Ses & Müzik:** Ortak WebAudio motoruyla prosedürel silah/patlama/hareket efektleri ve yoğunluğa göre dinamik değişen 128 BPM synth müzik.
- **Oyun Modları:**
  - **Herkes Tek (FFA) & Takımlı Mod (`MAVİ` / `KIRMIZI`):** 2v2, 3v3, 1v2 gibi eşleşmeler; dost ateşi kapalıdır.
  - **Hızlı Maç:** Online eşleşme kuyruğu (maks. 6 oyuncu; 2+ kişide sayaç, tek kalındığında 15 sn sonra botlarla başlama).
  - **Botlara Karşı (Offline):** 1–5 bot, kolay/normal/zor seviye, takım arkadaşı bot seçimi.
  - **Özel Oda (Online):** Oda kodu oluşturma/paylaşma, hazır sistemi, takım değiştirme ve host ayarları.
- **Mobil & PWA Desteği:** Çift analog yüzen dokunmatik kontroller (sol hareket, sağ nişan + %35 itiş eşikli otomatik ateş, ayarlanabilir yumuşak nişan desteği, yakın yay dizilimli `AL`/`AT` · `YUVARLAN` · `ZIPLA` · `YUMRUK` tuşları), kompakt mobil HUD, mobil için ~%22 daha yakın kamera, sol el modu, dikey ekran döndürme uyarısı, güvenli alan (`safe-area-inset`) uyumu, iOS otomatik zoom koruması ve yüklenebilir PWA desteği.
- **Çoklu Dil & Ayarlar:** TR/EN arayüz, ses/müzik açma-kapama, nişan desteği aç/kapa, FX kalite seçimi (`Oto` / `Yüksek` / `Düşük`), `F3` performans katmanı.

## Mimari ve Klasör Düzeni

```text
apps/web/                 Next.js 16 (App Router), React 19, Tailwind CSS 4, PWA, TR/EN i18n
  src/app/                layout, page, error, manifest, globals.css
  src/components/         offline-arena, online-lobby, phaser-arena-view, touch-controls,
                          settings-drawer, rotate-blocker, arena-preview, pwa-controls, ui/
packages/game-core/       Saf TypeScript 60 Hz simülasyon, fizik, silahlar, haritalar, bot AI
packages/game-client/     Phaser 4.3 render (phaser-arena.ts, phaser-textures.ts), WebAudio ses
                          motoru, dokunmatik kontroller, performans izleme, WebSocket/tahmin katmanı
packages/shared/          Ortak tipler, Zod doğrulayıcılar, delta snapshot protokolü
server.ts & server/       Tek port HTTP + Next.js + WebSocket (/ws) yetkili oda sunucusu
```

## Kontroller

### Bilgisayar (PC)

| Tuş | İşlev |
| --- | --- |
| `A` / `D` veya `←` / `→` | Hareket |
| `W`, `Space` veya `↑` | Zıpla |
| `S` veya `↓` | Platformdan in |
| Fare + Sol Tık (veya `J`) | Nişan al / Ateş et |
| Sağ Tık (veya `F`) | Yumruk / yakın dövüş |
| `E` | Silah/can al veya elindeki silahı fırlat |
| `Shift` | Yuvarlan (roll) |
| `Esc` | Duraklat |
| `H` | Hitbox görünümünü aç/kapat |
| `F3` | Performans (FPS / ping / FX) paneli |

### Mobil (Dokunmatik — Yatay Ekran)

- **Sol alan (%42):** Yüzen hareket analoğu (aşağı itince platformdan inme).
- **Sağ alan (%42):** Yüzen nişan analoğu (%35 itiş eşiğinde otomatik ateş; ölü bölgede kazara ateş etmez).
- **Sağ kenar butonları:** `AL`/`AT`, `YUVARLAN`, `ZIPLA` ve silah varken de kullanılabilen `YUMRUK` (Ayarlar'dan sol el modu, boyut, opaklık, ölü bölge, hassasiyet ve nişan desteği düzenlenebilir).

## Yerel Kurulum ve Komutlar

Gereksinim: **Node.js `>=20`** ve **npm**.

```bash
npm install
npm run dev         # HTTP + Next.js + WebSocket (/ws) birlikte (port 3000)
```

Diğer komutlar:

```bash
npm run typecheck   # Tüm çalışma alanları için TypeScript strict kontrolü
npm run test        # Vitest birim, içerik, kontrol ve ağ/oda testleri
npm run lint        # ESLint kontrolü
npm run build       # Üretim derlemesi (apps/web)
npm run start       # Üretim HTTP + WebSocket sunucusu (tsx server.ts)
```

## Render.com Deploy Ayarları

Proje, tek bir Render Web Service üzerinde hem arayüzü hem de `/ws` WebSocket oda sunucusunu birlikte yayınlamak üzere yapılandırılmıştır:

| Ayar | Değer |
| --- | --- |
| **Runtime / Environment** | `Node` (Node.js `>=20` — `package.json` `engines` alanında tanımlı) |
| **Region** | `Frankfurt` (EU Central) |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm run start` |
| **Health Check Path** | `/healthz` |

### Ortam Değişkenleri

Örnek dosya: `.env.example`

- `PORT`: Render tarafından otomatik atanır (yerelde varsayılan `3000`).
- `NEXT_PUBLIC_WS_URL`: Ön yüz ve oyun sunucusu aynı Render servisinde çalışıyorsa **boş bırakın** (istemci otomatik olarak aynı domain üzerindeki `/ws` yoluna bağlanır). Ön yüz ayrı bir yerde yayınlanıyorsa `wss://<servis>.onrender.com/ws` adresini girin.
- `NG_ALLOWED_HOSTS`: İsteğe bağlı geliştirme/proxy host izin listesi (virgülle ayrılmış).

### Sağlık Kontrolleri

- `GET /healthz`
- `GET /api/rooms/health`

Her iki uç nokta da `{ ok: true, rooms, clients, activeMatches, ticks, stepAvgMs, stepP95Ms, stepMaxMs }` JSON yanıtı döndürür. Sunucu 60 Hz simülasyon adım süresini (son 120 tick ortalaması, P95 ve maksimum ms) canlı olarak raporlar.

## Yeni Silah veya Harita Ekleme

- **Silah:** `packages/game-core/src/balance.ts` içindeki `WEAPONS` ve `DROP_WEIGHTS` listelerine veri ekle; `packages/shared` tiplerini ve gerekirse istemci tarafı metin/ikonları güncelle. Ardından `packages/game-client/src/phaser-textures.ts` dosyasına silah çizimini ekle.
- **Harita:** `packages/game-core/src/maps.ts` içindeki `MAPS` dizisine karo, spawn, silah doğma, varil ve tema tanımını ekle. Çukurlu haritalarda `pit: true` ayarlanır ve tüm varillerin doğma noktalarından en az `80px` uzakta olması otomatik testle doğrulanır. Harita paleti/atmosferi `packages/game-client/src/phaser-textures.ts` üzerinden özelleştirilebilir.

## Gerçek Cihaz Mobil Test Listesi (Android & iPhone)

- **Android (Chrome):** Yatay ekranda tam ekran kilidini (offline ve online başlangıçta), sol analog + `ZIPLA` aynı anda kullanımını, `AL`/`YUVARLAN`/`ZIPLA`/`YUMRUK` buton erişimini, Wi-Fi → mobil veri geçişinde otomatik yeniden bağlanmayı ve dokunmatik titreşimi kontrol et.
- **iPhone (Safari & Ana Ekrana Ekle):** Çentik (`safe-area-inset`) hizasını, üst-sol kompakt HUD okunurluğunu, çift dokunmada zoom olmamasını, ses/müziğin ilk dokunuşta açılmasını ve sağ analog ölü bölgesinde kazara ateş etmemesini doğrula.
- **Denge Simülasyonu:** `npx tsx scripts/sim.ts` komutu 4 bot × harita başına 200 tur çalıştırıp medyan tur süresi, ölüm nedenleri (`gun`, `punch`, `boom`, `pitPush`, `pitSelf`, `sudden`) ve silah dağılımını raporlar.
