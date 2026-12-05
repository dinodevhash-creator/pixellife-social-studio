#!/usr/bin/env node
/**
 * Builds a TikTok App Review compliant HD MP4 demo walkthrough video (1280x720, H.264 + AAC, < 50MB)
 * showcasing PixelLife Social Studio at https://pixellife-social-studio-dino.fly.dev/
 * with embedded real UI screenshots, browser address bar, scope callouts, and English voiceover.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public', 'demo');
const OUT_MP4 = path.join(OUT_DIR, 'pixellife-tiktok-review-demo.mp4');
const SHOTS_DIR = path.join(ROOT, 'scripts', 'demo-shots');

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getDurationSec(filePath) {
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
    { encoding: 'utf8' },
  ).trim();
  return Math.max(4, Math.ceil(parseFloat(out) || 6));
}

const SCENES = [
  {
    id: 'scene1',
    shotFile: '01-dashboard.png',
    urlBar: 'https://pixellife-social-studio-dino.fly.dev/',
    stepBadge: 'STEP 1 / 5  •  OFFICIAL WEB APP',
    scopeTag: 'Website URL + Terms & Privacy',
    headline: 'PixelLife Social Studio — Official Web App & Visible Legal Links',
    subtitle: 'Full web studio hosted at pixellife-social-studio-dino.fly.dev with active Terms of Service & Privacy Policy links visible on the page.',
    narration:
      'Welcome to PixelLife Social Studio, hosted at pixellife dash social dash studio dash dino dot fly dot dev. Our web application provides creators with a visual content studio, with active Terms of Service and Privacy Policy links clearly visible in the footer.',
  },
  {
    id: 'scene2',
    shotFile: '02-settings-oauth.png',
    urlBar: 'https://pixellife-social-studio-dino.fly.dev/#settings',
    stepBadge: 'STEP 2 / 5  •  LOGIN KIT (user.info.basic)',
    scopeTag: 'Login Kit • user.info.basic',
    headline: 'TikTok Login Kit OAuth 2.0 & Creator Profile Sync',
    subtitle: 'Users click Connect OAuth to authorize via TikTok Sandbox, syncing creator handle, nickname, and Open ID via user.info.basic.',
    narration:
      'In Settings and Adapters, creators connect their TikTok account using TikTok Login Kit OAuth two point zero. After authorizing in TikTok Sandbox, the user info basic scope displays the authenticated handle and Open ID directly in the dashboard.',
  },
  {
    id: 'scene3',
    shotFile: '03-video-studio.png',
    urlBar: 'https://pixellife-social-studio-dino.fly.dev/#video-studio',
    stepBadge: 'STEP 3 / 5  •  VIDEO PREPARATION',
    scopeTag: '9:16 Vertical MP4 • Preview & Captions',
    headline: 'Video Studio — 9:16 Preview, FFmpeg Formatting & Editable Captions',
    subtitle: 'Creators upload, import from Google Drive, or render 9:16 MP4 videos, preview playback, and review captions before posting.',
    narration:
      'In the Video Studio tab, creators upload or generate vertical nine by sixteen MP4 videos, preview the video player, and edit captions or context before distributing content to TikTok.',
  },
  {
    id: 'scene4',
    shotFile: '04-tiktok-direct-post.png',
    urlBar: 'https://pixellife-social-studio-dino.fly.dev/#video-studio-tiktok',
    stepBadge: 'STEP 4 / 5  •  CONTENT POSTING API',
    scopeTag: 'video.upload • video.publish',
    headline: 'Creator Info, Privacy Selector, Interaction Toggles & Music Consent',
    subtitle: 'Explicit Privacy Level selection, Comment/Duet/Stitch toggles (default OFF), Commercial Content Disclosure, and Music Usage Confirmation.',
    narration:
      'Before publishing via the Content Posting API, our interface queries creator info and requires explicit selection of privacy level, comment, duet, and stitch permissions, commercial content disclosure, and TikTok Music Usage Confirmation for both Inbox Draft upload and Direct Post.',
  },
  {
    id: 'scene5',
    shotFile: '05-legal-terms.png',
    urlBar: 'https://pixellife-social-studio-dino.fly.dev/terms',
    stepBadge: 'STEP 5 / 5  •  JOB TRACKER & COMPLIANCE',
    scopeTag: 'Real-Time Status • /terms & /privacy',
    headline: 'Real-Time Upload Status & Public Terms / Privacy Compliance',
    subtitle: 'Upload progress is tracked in real time, and users can revoke TikTok permissions anytime as documented in our Terms & Privacy Policy.',
    narration:
      'Once submitted, upload progress and publish status are displayed in real time. Full Terms of Service and Privacy Policy pages are publicly accessible at slash terms and slash privacy, explaining encrypted token storage and how creators can revoke access at any time.',
  },
];

function buildSlideSvg(scene, imgDataUri) {
  const safeUrl = escapeXml(scene.urlBar);
  const safeStep = escapeXml(scene.stepBadge);
  const safeScope = escapeXml(scene.scopeTag);
  const safeHeadline = escapeXml(scene.headline);
  const safeSub = escapeXml(scene.subtitle);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <clipPath id="screenClip">
      <rect x="28" y="66" width="1224" height="534" rx="8" />
    </clipPath>
  </defs>

  <!-- Warm PixelLife Canvas Background -->
  <rect width="1280" height="720" fill="#EFE6D5" />

  <!-- Desktop Chrome-Style Browser Top Bar showing exact live domain -->
  <rect x="24" y="16" width="1232" height="588" rx="12" fill="#2B2118" />
  <rect x="28" y="20" width="1224" height="44" rx="8" fill="#3B2E24" />
  <!-- Window traffic dots -->
  <circle cx="52" cy="42" r="7" fill="#E05A47" />
  <circle cx="76" cy="42" r="7" fill="#F4B942" />
  <circle cx="100" cy="42" r="7" fill="#68B684" />

  <!-- HTTPS Address Bar -->
  <rect x="132" y="27" width="840" height="30" rx="6" fill="#FFFDF7" stroke="#2B2118" stroke-width="2" />
  <rect x="142" y="34" width="14" height="14" rx="3" fill="#3B7A57" />
  <text x="166" y="47" font-family="DejaVu Sans Mono, monospace" font-size="15" font-weight="700" fill="#2B2118">${safeUrl}</text>

  <!-- Scope Pill in Top Right -->
  <rect x="988" y="27" width="250" height="30" rx="6" fill="#0F766E" />
  <text x="1113" y="47" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="13" font-weight="700" fill="#FFFDF7">${safeScope}</text>

  <!-- Real Live UI Screenshot -->
  <rect x="28" y="66" width="1224" height="534" fill="#EFE6D5" />
  <image href="${imgDataUri}" x="28" y="66" width="1224" height="534" preserveAspectRatio="xMidYMin slice" clip-path="url(#screenClip)" />

  <!-- Crisp Bottom Caption & Step Banner -->
  <rect x="24" y="612" width="1232" height="94" rx="10" fill="#2B2118" />
  <rect x="38" y="624" width="280" height="24" rx="5" fill="#D96B27" />
  <text x="178" y="641" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="12" font-weight="700" fill="#FFFDF7">${safeStep}</text>

  <text x="334" y="642" font-family="DejaVu Sans, sans-serif" font-size="18" font-weight="700" fill="#FFFDF7">${safeHeadline}</text>
  <text x="38" y="678" font-family="DejaVu Sans, sans-serif" font-size="15" font-weight="500" fill="#EFE6D5">${safeSub}</text>
</svg>`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-tt-demo-'));
  console.log('Building TikTok App Review Demo Video in', tmpDir);

  const segmentPaths = [];
  for (const scene of SCENES) {
    const shotPath = path.join(SHOTS_DIR, scene.shotFile);
    if (!fs.existsSync(shotPath)) {
      throw new Error(`Missing screenshot for ${scene.id}: ${shotPath}`);
    }
    const imgBase64 = fs.readFileSync(shotPath).toString('base64');
    const svgPath = path.join(tmpDir, `${scene.id}.svg`);
    const pngPath = path.join(tmpDir, `${scene.id}.png`);
    const wavPath = path.join(tmpDir, `${scene.id}.wav`);
    const segPath = path.join(tmpDir, `${scene.id}.mp4`);

    fs.writeFileSync(svgPath, buildSlideSvg(scene, `data:image/png;base64,${imgBase64}`));
    execFileSync('rsvg-convert', ['-w', '1280', '-h', '720', svgPath, '-o', pngPath]);

    // Synthesize clear English narration via espeak-ng
    execFileSync('espeak-ng', ['-v', 'en-us', '-s', '152', '-p', '48', '-w', wavPath, scene.narration]);
    const dur = getDurationSec(wavPath) + 1;

    execFileSync('ffmpeg', [
      '-y',
      '-loop',
      '1',
      '-i',
      pngPath,
      '-i',
      wavPath,
      '-af',
      'apad=pad_dur=1',
      '-t',
      String(dur),
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '24',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      segPath,
    ]);
    segmentPaths.push(segPath);
    console.log(`  ✓ Rendered ${scene.id} (${dur}s)`);
  }

  const concatList = path.join(tmpDir, 'concat.txt');
  fs.writeFileSync(concatList, segmentPaths.map((p) => `file '${p}'`).join('\n'));

  execFileSync('ffmpeg', [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    concatList,
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '24',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    OUT_MP4,
  ]);

  const stat = fs.statSync(OUT_MP4);
  const totalDur = getDurationSec(OUT_MP4);
  console.log(
    `✅ Built ${OUT_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB, ${totalDur}s)`,
  );
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
