# DROP OR DIE — 2D Online Arena

Üyelik gerektirmeyen, masaüstü ve mobilde oynanan **2–6 oyunculu** 2D çok oyunculu arena dövüşü. **Phaser 4.3** tabanlı WebGL/Canvas motoru, yetkili 60 Hz Node.js/WebSocket sunucusu, tam PWA desteği ve Capacitor 7 Android/iOS native paket hazırlığı ile gelir.

## Öne Çıkan Özellikler

- **2A Studio Giriş & Minimalist Ana Menü:** Canlı Phaser 4 arka plan efektleri (kor parçacıkları & yağmur/ışık), sol üst dairesel avatar + rastgele oyuncu adı, sağ üst `?` Nasıl Oynanır penceresi ve ayrı tam ekran kurulum sayfaları (`Hızlı Oyun`, `Botlarla Maç`, `Online Oda`).
- **4 Bağımsız Kapalı Arena:**
  - `DÖKÜMHANE` — Endüstriyel çelik & eritme ocağı
  - `LİMAN` — Yağmurlu gece konteyner iskelesi
  - `METRO` — Yeraltı tren istasyonu ve park etmiş vagon
  - `KALE` — Genişletilmiş fırtınalı kale avlusu (dinamik kamera uzaklaşır)
- **Rastgele Patlayıcı Variller:** Her tur farklı aday noktalarda doğar; doğma alanlarından güvenli mesafededir.
- **6 Silah + Yakın Dövüş:** `TABANCA`, `M. TABANCA`, `POMPALI`, `TÜFEK`, `ROKETATAR`, `KESKİN`, yönsel yumruk / silah düşürme ve can paketi (`+38`). Mermisi biten silah elden otomatik atılıp kaybolur.
- **İnsanlaştırılmış Bot Yapay Zekâsı (`packages/game-core/src/bot.ts`):** `Kolay`, `Normal` ve `Zor` seviyelerinde silaha özel çatışma mesafesi, roket yerçekimi ve hız öngörüsü, rakip yakınındaki varilleri güvenli mesafeden patlatma, takım dost ateşi farkındalığı ve takılma/al-at döngüsü koruması.
- **Taktiksel Savaş Müziği & Ses:** Ortak WebAudio motoruyla prosedürel silah/patlama efektleri ve 136 BPM tempolu D-Phrygian savaş müziği (yoğunluğa göre değişen taiko davulları, trampet rolları, Drop-D bas ve bakır üflemeli vuruşlar).
- **Oyun Modları:**
  - **Herkes Tek (FFA) & Takımlı Mod (`MAVİ` / `KIRMIZI`):** 2v2, 3v3, 1v2 gibi eşleşmeler; dost ateşi kapalıdır.
  - **Hızlı Oyun:** Harita ve mod seçilebilir online kuyruk (maks. 6 oyuncu).
  - **Botlarla Maç (Offline):** 1–5 rakip bot, kolay/normal/zor seviye, takım arkadaşı bot seçimi.
  - **Online Oda:** Oda kodu oluşturma/paylaşma, hazır sistemi, takım değiştirme ve host ayarları.
- **Mobil & PWA Desteği:**
  - PC ve mobilde **eşitlenmiş dinamik kamera** (uzaktaki çatışmada uzaklaşır, yakınlaşınca odaklanır).
  - Mobilde sol hareket analoğu, sağ nişan analoğu (menzilde dokununca otomatik ateş, çekerek manuel ateş; silahsızken yumruk), yakın yay dizilimli `ZIPLA`/`YUVARLAN`/`AL` butonları ve **buton yeri/boyut/şeffaflık düzenleyicisi**.
  - Tam PWA paketi: `sw.js`, `manifest.webmanifest`, `icon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`.
  - Arka plana atınca sesi otomatik durdurma ve isteğe bağlı Capacitor Android yaşam döngüsü köprüsü.

## Mimari ve Klasör Düzeni

```text
apps/web/                 Next.js 16 (App Router), React 19, Tailwind CSS 4, PWA, TR/EN i18n
  public/                 sw.js, icon.svg, PNG PWA ikonları, /maps/*.jpg, /menu/hero.jpg
  src/app/                layout, page, error, manifest (force-static), globals.css
  src/components/         offline-arena, mode-setup-views, online-lobby, phaser-arena-view,
                          phaser-menu-backdrop, studio-splash, fighter-avatar,
                          how-to-play-modal, touch-controls, settings-drawer, pwa-controls, ui/
  src/lib/                mobile-lifecycle, random-nick, utils
packages/game-core/       Saf TypeScript 60 Hz simülasyon, fizik, silahlar, haritalar, bot.ts
packages/game-client/     Phaser 4.3 render (phaser-arena.ts, phaser-textures.ts, phaser-menu-bg.ts),
                          WebAudio ses motoru, dokunmatik kontroller, WebSocket/tahmin/temizlik katmanı
packages/shared/          Ortak tipler, Zod doğrulayıcılar, delta snapshot protokolü
server.ts & server/       Tek port HTTP + Next.js + WebSocket (/ws) yetkili oda sunucusu
capacitor.config.ts       Android (APK/AAB) & iOS (IPA) Capacitor ayarları (webDir: apps/web/out)
android/ & ios/           Yatay kilitli ve tam ekran native mobil projeler
```

## Kontroller

### Bilgisayar (PC)

| Tuş | İşlev |
| --- | --- |
| `A` / `D` veya `←` / `→` | Hareket |
| `W`, `Space` veya `↑` | Zıpla |
| `S` veya `↓` | Tek yönlü platformdan in |
| Fare + Sol Tık | Manuel nişan ve ateş (silahsızken yumruk) |
| Sağ Tık | Menzildeki en yakın rakibe otomatik nişan ve ateş |
| `E` | Silah/can al veya elindeki silahı fırlat |
| `Shift` | Yuvarlan (roll) |
| `Esc` | Duraklat |
| `H` | Hitbox görünümünü aç/kapat |
| `F3` | Performans (FPS / ping / FX) paneli |

### Mobil (Dokunmatik — Yatay Ekran)

- **Sol analog:** Hareket (aşağı itince tek yönlü platformdan inme).
- **Sağ analog:** Dokununca menzildeki rakibe otomatik nişan/ateş; sürükleyince manuel yönlü ateş. Silahsızken dokunarak veya yön vererek yumruk atılır.
- **Sağ kenar butonları:** `AL`/`AT`, `YUVARLAN`, `ZIPLA` (Ayarlar içinden konum, boyut, şeffaflık ve sol el modu özelleştirilebilir).

## Yerel Kurulum ve Komutlar

Gereksinim: **Node.js `>=20`** ve **npm**.

```bash
npm install
npm run dev           # HTTP + Next.js + WebSocket (/ws) birlikte (port 3000)
```

Diğer komutlar:

```bash
npm run typecheck     # Tüm çalışma alanları için TypeScript strict kontrolü
npm run test          # Vitest birim, bot AI, statik dosya ve ağ/oda testleri
npm run lint          # ESLint kontrolü
npm run build         # Render / Node.js üretim derlemesi (apps/web)
npm run build:mobile  # Statik dışa aktarma (MOBILE_EXPORT=1 -> apps/web/out)
npm run start         # Üretim HTTP + WebSocket sunucusu (tsx server.ts)
```

## Render.com Deploy Ayarları

| Ayar | Değer |
| --- | --- |
| **Runtime / Environment** | `Node` (Node.js `>=20`) |
| **Region** | `Frankfurt` (EU Central) |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm run start` |
| **Health Check Path** | `/healthz` |

### Ortam Değişkenleri

- `PORT`: Render tarafından otomatik atanır (yerelde varsayılan `3000`).
- `NEXT_PUBLIC_WS_URL`: Ön yüz ve sunucu aynı Render servisindeyse **boş bırakın**. Ayrı barındırmada veya Capacitor mobil derlemede `wss://<servis>.onrender.com/ws` girin.
- `MOBILE_EXPORT`: Yalnızca Capacitor statik derlemede `1` olarak verilir (`npm run build:mobile`).

## Android APK Oluşturma (Capacitor 7 — Node.js `>=20`)

Proje `android/` klasörüyle hazır gelir (yatay ekran kilidi, tam ekran immersive mod, maç içinde geri tuşuyla duraklat menüsü, arka plana alınca ses durdurma ve öne gelince yeniden bağlanma aktiftir).

1. **Bağımlılıkları kur:** `npm install`
2. **Web paketini mobil için üret** (Render WebSocket adresini mutlaka ver, yoksa komut hata verip durur):
   - **Windows PowerShell:**
     ```powershell
     $env:NEXT_PUBLIC_WS_URL="wss://<servis>.onrender.com/ws"; npm run build:mobile
     ```
   - **Windows CMD:**
     ```cmd
     set NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws && npm run build:mobile
     ```
   - **macOS / Linux:**
     ```bash
     NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws npm run build:mobile
     ```
3. **Android projesine eşitle ve Android Studio'da aç:**
   ```bash
   npx cap sync android
   npx cap open android
   ```
4. **APK / AAB üret:** Android Studio → **Build → Build Bundle(s) / APK(s) → Build APK(s)** (veya Play Store için imzalı **Generate Signed App Bundle / APK**).
5. **Güvenlik uyarısı:** İmza anahtarlarını (`.jks`, `.keystore`, `keystore.properties`, `key.properties`) ve `android/local.properties` dosyasını **ASLA Git'e ekleme**; bu dosyalar `.gitignore` içinde korunmaktadır.

## iOS Uygulaması Oluşturma (Capacitor 7 — macOS + Xcode)

Proje `ios/` Xcode klasörüyle hazır gelir (yatay ekran kilidi, tam ekran gizli durum çubuğu, arka plana alınca ses durdurma ve öne gelince yeniden bağlanma aktiftir).

1. **Bağımlılıkları kur:** `npm install`
2. **Mobil web paketini üret** (Render WebSocket adresiyle):
   ```bash
   NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws npm run build:mobile
   ```
3. **iOS projesine eşitle ve Xcode'da aç** (macOS'ta CocoaPods kurulu olmalıdır):
   ```bash
   npm run cap:sync
   npm run cap:ios
   ```
4. **Çalıştır / IPA üret:** Xcode → Signing & Capabilities içinden Apple geliştirici hesabını seç → gerçek iPhone'da çalıştır veya **Product → Archive** ile TestFlight / App Store'a gönder.
5. **Güvenlik uyarısı:** `.ipa`, `.mobileprovision`, `.p12`, `.cer` ve `ios/App/GoogleService-Info.plist` dosyalarını **ASLA Git'e ekleme**; `.gitignore` içinde korunmaktadır.

*(Xcode/Mac olmadan iPhone'da test etmek için canlı Render adresini Safari'de açıp **Paylaş → Ana Ekrana Ekle** ile PWA olarak tam ekran da oynayabilirsin.)*

## Denge Simülasyonu ve Diğer Testler

- **Android gerçek cihaz kontrolü:** Yatay kilit, tam ekran, maçta geri tuşuyla duraklatma menüsü, arka planda sesin susması ve Wi-Fi → mobil veri geçişinde otomatik yeniden bağlanma.
- **Denge Simülasyonu:** `npx tsx scripts/sim.ts` komutu 4 bot × harita başına 200 tur çalıştırıp istatistik raporlar.
