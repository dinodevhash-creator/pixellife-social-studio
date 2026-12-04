# Panduan Deploy PixelLife Social Studio ke Fly.io (Singapore)

Aplikasi ini sudah dikonfigurasi untuk berjalan penuh di **Fly.io** (region **Singapore `sin`**, **1GB RAM + 512MB Swap**, **Persistent Volume 3GB** di `/app/data`) lengkap dengan `ffmpeg`, `espeak-ng`, dan `rsvg-convert` agar bisa **render video MP4 9:16** dan **sebar video ke multi-platform 24/7**.

URL publik default: `https://pixellife-social-studio-dino.fly.dev`

---

## Langkah 1 — Buat `FLY_API_TOKEN` & Simpan di GitHub Secrets (Cukup 1x)

1. Buka [Fly.io Dashboard → Account → Tokens](https://fly.io/user/personal_access_tokens) (atau jalankan `fly tokens create deploy` jika sudah menginstal CLI).
2. Klik **Create Token** (pilih scope **Deploy / All Apps** untuk deploy pertama agar workflow bisa membuat app & volume otomatis).
3. Buka GitHub Repository Secrets:
   `https://github.com/dinodevhash-creator/pixellife-social-studio/settings/secrets/actions`
4. Klik **New repository secret**:
   - **Name:** `FLY_API_TOKEN`
   - **Secret:** tempel token Fly.io Anda → klik **Add secret**.

---

## Langkah 2 — Jalankan Deploy Otomatis

1. Buka tab **Actions** di repository GitHub Anda → pilih workflow **Deploy to Fly.io** → klik **Run workflow**.
2. Workflow secara otomatis akan:
   - Membuat app `pixellife-social-studio-dino` di Fly.io (jika belum ada).
   - Membuat Persistent Volume **3GB** (`pixellife_data`) di **Singapore (`sin`)** untuk database SQLite & file video `.mp4`.
   - Mem-build `Dockerfile` di Remote Builder Fly.io dan men-deploy 1 machine (`--ha=false` agar SQLite aman).
   - Memverifikasi `https://pixellife-social-studio-dino.fly.dev/api/health` mengembalikan `{"ok":true,"ffmpegAvailable":true}`.
3. Setelah itu, **setiap kali Anda push ke branch `main`**, Fly.io otomatis ter-update!

---

## Langkah 3 — (Sangat Disarankan) Kunci Studio dengan Password & Pasang API Secrets

Karena server Fly.io memiliki URL HTTPS publik, lindungi akses dashboard Anda dengan menyetel secrets berikut di dashboard Fly.io (atau via `fly secrets set`):

```bash
# 1. Lindungi Dashboard & API dengan password (Basic Auth — /api/media/* tetap terbuka untuk Instagram Reels!)
fly secrets set STUDIO_ACCESS_PASSWORD="password-kuat-anda" -a pixellife-social-studio-dino

# 2. Kunci enkripsi token sosial media di SQLite (32+ karakter acak)
fly secrets set APP_ENCRYPTION_KEY="kunci-acak-panjang-minimal-32-karakter" -a pixellife-social-studio-dino

# 3. Gemini AI Live (opsional — bisa juga diisi langsung lewat tab Settings di UI)
fly secrets set GEMINI_API_KEY="AIza..." -a pixellife-social-studio-dino
```

### Opsional: Aktifkan OAuth 1-Klik untuk YouTube Shorts & TikTok

Tambahkan redirect URI berikut di dashboard developer masing-masing:
- **Google Cloud Console (YouTube Data API v3):**
  `https://pixellife-social-studio-dino.fly.dev/api/oauth/youtube_shorts/callback`
- **TikTok Developer Portal (Content Posting API v2):**
  `https://pixellife-social-studio-dino.fly.dev/api/oauth/tiktok/callback`

Lalu simpan env OAuth di Fly Secrets:
```bash
fly secrets set \
  YOUTUBE_CLIENT_ID="..." \
  YOUTUBE_CLIENT_SECRET="..." \
  TIKTOK_CLIENT_KEY="..." \
  TIKTOK_CLIENT_SECRET="..." \
  -a pixellife-social-studio-dino
```

Untuk **Instagram Reels**, `PUBLIC_BASE_URL=https://pixellife-social-studio-dino.fly.dev` sudah otomatis aktif dari `fly.toml`, sehingga Anda tinggal mengisi **IG Business Account ID** dan **Meta Access Token** di tab **Settings & Adapters** lalu mengubah mode adapter ke **Live API Mode**.

---

## Tips Hemat Biaya vs Mode 24/7

- Default di `fly.toml` menggunakan `auto_stop_machines = "off"` dan `min_machines_running = 1` agar **jadwal posting & Autopilot berjalan 24/7**.
- Jika Anda hanya menyebar video secara manual sesekali dan ingin hemat biaya saat idle, ubah di `fly.toml`:
  ```toml
  auto_stop_machines = "stop"
  min_machines_running = 0
  ```
  Fly.io akan otomatis menidurkan machine saat tidak ada trafik dan membangunkannya kembali dalam beberapa detik ketika Anda membuka URL studio.
