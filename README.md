# PixelLife Social Studio

[![CI](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/dinodevhash-creator/pixellife-social-studio/actions/workflows/deploy-pages.yml)

Aplikasi **AI Agent Sosial Media Otomatis** berbasis web yang terinspirasi dari mekanik dan estetika game *life-simulation* **Pixel Life**.

🌐 **Live Interactive Demo (GitHub Pages):** https://dinodevhash-creator.github.io/pixellife-social-studio/

## Fitur Utama

- **2D Pixel Life Studio Canvas (60fps)**: Ruang studio pixel-art interaktif dengan siklus waktu Pagi/Siang/Senja/Malam, pathfinding antar zona (*Trend Desk, Copy Studio, Pixel Atelier, Broadcast Ops, Growth Lounge, Coffee Bar*), animasi karakter, speech bubble real-time, energi, mood, XP & level, serta fitur *Coffee Break*.
- **Tim 5 AI Agent Otonom**:
  1. **Nara (Trend Scout)** — Riset ide, angle, dan skor potensi tren sesuai niche brand.
  2. **Bima (Story & Copywriter)** — Copywriting multi-platform (X thread, IG/Threads caption, TikTok/YouTube Shorts hook & storyboard script, LinkedIn/Facebook post) & hashtag.
  3. **Sora (Pixel Artist)** — Generator aset visual kartu pixel-art SVG sesuai rasio aspek (`1:1`, `16:9`, `9:16`) yang dapat diunduh sebagai PNG.
  4. **Raka (Broadcast Ops)** — Antrean approval *Human-in-the-Loop*, penjadwalan otomatis, dan eksekusi adapter platform.
  5. **Mila (Community & Growth Analyst)** — Klasifikasi sentimen komentar masuk, *Auto-Reply* sesuai *Brand Voice*, dan laporan analitik performa.
- **Dual-Mode Architecture**:
  - **Full-Stack Mode** (`npm run dev` / `npm start`): Express + SQLite (`node:sqlite`) + SSE real-time streaming + Gemini API (`@google/genai`) + Local Demo Fallback.
  - **Browser-Standalone Mode** (GitHub Pages): Berjalan 100% di browser dengan `localStorage` persistence, *Local Demo AI Engine*, dan opsional integrasi langsung Gemini REST API melalui tab **Settings & Adapters**.
- **Modular Multi-Platform Adapters**: Mendukung **X, Instagram, Threads, TikTok, YouTube Shorts, LinkedIn, dan Facebook** dalam *Simulation Mode* bawaan dan siap disambungkan ke *Live API Mode*.

## Menjalankan Secara Lokal (Full-Stack)

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

Opsional: salin `.env.example` menjadi `.env` dan isi `GEMINI_API_KEY` (atau masukkan langsung melalui tab **Settings & Adapters** di dalam aplikasi).

## Testing & Build

```bash
npm test
npm run build
```

Untuk build statis khusus GitHub Pages:

```bash
VITE_BASE_PATH=/pixellife-social-studio/ VITE_STANDALONE_MODE=true npm run build
```
