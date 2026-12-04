# PixelLife Social Studio (v2.0)

[![CI](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/deploy-pages.yml)

Aplikasi **AI Agent Sosial Media & Distributor Video Otomatis** berbasis web yang terinspirasi dari mekanik dan estetika game *life-simulation* **Pixel Life**.

🌐 **Live Interactive Demo (GitHub Pages):** https://dinodevhash-creator.github.io/pixellife-social-studio/

## Fitur Utama

- **2D Pixel Life Studio Canvas (60fps)**: Ruang studio pixel-art interaktif dengan siklus waktu Pagi/Siang/Senja/Malam, pathfinding antar zona (*Trend Desk, Copy Studio, Pixel Atelier, Broadcast Ops, Growth Lounge, Coffee Bar*), animasi karakter, speech bubble real-time, energi, mood, XP & level, serta fitur *Coffee Break*.
- **Tim 5 AI Agent Otonom**:
  1. **Nara (Trend Scout)** — Riset ide, angle, dan skor potensi tren sesuai niche brand.
  2. **Bima (Story & Copywriter)** — Copywriting multi-platform (X thread, IG/Threads caption, TikTok/YouTube Shorts hook & storyboard script, LinkedIn/Facebook post) & hashtag.
  3. **Sora (Pixel Artist & Video Renderer)** — Generator kartu visual pixel-art (`1:1`, `16:9`, `9:16` siap unduh PNG) **dan** generator video pendek **MP4 9:16** otomatis lengkap dengan narasi suara TTS & burn-in subtitle.
  4. **Raka (Broadcast Ops)** — Antrean approval *Human-in-the-Loop*, penjadwalan otomatis, dan eksekusi upload ke multi-platform dengan real-time **Publish Job Tracker** & tombol **Retry**.
  5. **Mila (Community & Growth Analyst)** — Klasifikasi sentimen komentar masuk, *Auto-Reply* sesuai *Brand Voice*, dan laporan analitik performa.
- **Video Studio & Multi-Platform Video Distributor (Full-Stack / Docker)**:
  - **Upload Video Sendiri (`MP4 / MOV / WEBM`)** hingga 200MB dengan inspeksi otomatis `ffprobe` & thumbnail preview.
  - **Auto-Generate Video Pendek 9:16 MP4** dari storyboard AI + `espeak-ng` TTS + subtitle burn-in.
  - **FFmpeg Auto-Transform**: Konversi `16:9 → 9:16` (*Blur-Pad* atau *Center-Crop*), trim durasi, burn-in subtitle `.srt`, dan watermark brand.
  - **Real Live Video Upload Adapters** (plus Mode Simulasi default):
    - **YouTube Shorts** (YouTube Data API v3 Resumable Upload + OAuth2)
    - **TikTok** (Content Posting API v2 Chunked Upload — Inbox Draft / Direct Post + OAuth2)
    - **Instagram Reels & Facebook Reels** (Meta Graph API v21.0)
    - **X (Twitter) Video** (Chunked Media Upload + Tweet v2)
    - **LinkedIn Video** (Videos API + Posts API)
- **Dual-Mode Architecture**:
  - **Full-Stack Mode** (`npm run dev` / `npm start` / Docker): Express + SQLite + FFmpeg + SSE + Gemini API (`@google/genai`) + Live Video Upload.
  - **Browser-Standalone Mode** (GitHub Pages): Berjalan 100% di browser untuk simulasi interaktif & preview tanpa server.

## Menjalankan Secara Lokal (Full-Stack + Video Studio)

Prasyarat sistem untuk fitur render & konversi video: `ffmpeg`, `espeak-ng`, dan `librsvg2-bin` (`rsvg-convert`).

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

### Menjalankan dengan Docker atau Deploy 24/7 ke Fly.io (Singapore)

Lihat panduan lengkap 2 langkah di [DEPLOY_FLY.md](./DEPLOY_FLY.md) untuk mengaktifkan auto-deploy GitHub Actions ke **Fly.io** (region `sin`, 1GB RAM + 512MB swap, Persistent Volume 3GB untuk SQLite & MP4).

```bash
docker build -t pixellife-social-studio .
docker run -p 3001:3001 -v $(pwd)/data:/app/data --env-file .env pixellife-social-studio
```

## Testing & Build

```bash
npm test
npm run build
```
