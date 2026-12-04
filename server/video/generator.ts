import fs from 'node:fs';
import path from 'node:path';
import type { BrandProfile, MediaAsset, ScriptScene, VisualSpec } from '../../shared/types.js';
import { makeId } from '../db/repository.js';
import { generatePixelCardSvg } from '../visuals/pixelCardGenerator.js';
import {
  checkFfmpegAvailable,
  getMediaDir,
  probeMedia,
  runFfmpeg,
  svgMarkupToPng,
  synthesizeTtsWav,
} from './ffmpegUtils.js';

const SCENE_THEMES: VisualSpec['theme'][] = [
  'neon_night',
  'sunset_cozy',
  'forest_mint',
  'terracotta_warm',
  'sunny_day',
];

const SCENE_ICONS: VisualSpec['mascotIcon'][] = [
  'camera',
  'sparkle',
  'coffee',
  'rocket',
  'heart',
];

function buildSceneSrt(scenes: Array<{ text: string; durationSec: number }>): string {
  const fmt = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  let cursor = 0;
  return scenes
    .map((sc, idx) => {
      const start = cursor;
      const end = cursor + sc.durationSec - 0.1;
      cursor += sc.durationSec;
      return `${idx + 1}\n${fmt(start)} --> ${fmt(Math.max(start + 0.5, end))}\n${sc.text.trim()}\n`;
    })
    .join('\n');
}

export async function generateShortVideoFromScript(opts: {
  brand: BrandProfile;
  topic: string;
  scenes: ScriptScene[];
  includeVoiceover?: boolean;
  mediaDir?: string;
}): Promise<{ asset: MediaAsset; thumbnailFilename: string | null }> {
  const ready = await checkFfmpegAvailable();
  if (!ready) {
    throw new Error('FFmpeg tidak tersedia di server ini.');
  }

  const dir = getMediaDir(opts.mediaDir);
  const outId = makeId('short');
  const outFilename = `${outId}.mp4`;
  const outPath = path.join(dir, outFilename);
  const thumbFilename = `${outId}-thumb.png`;
  const thumbPath = path.join(dir, thumbFilename);

  const workDir = path.join(dir, `.tmp-${outId}`);
  fs.mkdirSync(workDir, { recursive: true });

  const scenes: ScriptScene[] =
    opts.scenes.length > 0
      ? opts.scenes
      : [
          {
            timecode: '00:00 - 00:04',
            visual: opts.topic,
            voiceover: `${opts.topic}. Tips cepat dari ${opts.brand.name}!`,
          },
          {
            timecode: '00:04 - 00:08',
            visual: 'Langkah praktis untuk audiens kreatif',
            voiceover: `Mulai dari kebiasaan sederhana yang ramah untuk ${opts.brand.targetAudience}.`,
          },
          {
            timecode: '00:08 - 00:12',
            visual: 'Simpan dan bagikan ke temanmu!',
            voiceover: `Jangan lupa simpan video ini dan follow ${opts.brand.handle}!`,
          },
        ];

  try {
    const sceneClips: Array<{
      pngPath: string;
      wavPath: string | null;
      durationSec: number;
      voiceover: string;
    }> = [];

    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const spec: VisualSpec = {
        theme: SCENE_THEMES[i % SCENE_THEMES.length],
        headline: i === 0 ? opts.topic.slice(0, 46) : sc.visual.slice(0, 46),
        subheadline: sc.voiceover.slice(0, 86),
        badgeText: `SCENE ${i + 1}/${scenes.length}`,
        mascotIcon: SCENE_ICONS[i % SCENE_ICONS.length],
        aspectRatio: '9:16',
        ctaText: i === scenes.length - 1 ? `Follow ${opts.brand.handle}!` : sc.timecode,
        accentColor: i % 2 === 0 ? '#D96B27' : '#3B7A57',
      };

      const svg = generatePixelCardSvg(spec, opts.brand.name, 'tiktok');
      const pngPath = path.join(workDir, `scene-${i}.png`);
      await svgMarkupToPng(svg, pngPath, 1080, 1920);

      if (i === 0) {
        fs.copyFileSync(pngPath, thumbPath);
      }

      let wavPath: string | null = null;
      let durationSec = 4;

      if (opts.includeVoiceover !== false) {
        const candidateWav = path.join(workDir, `scene-${i}.wav`);
        const ok = await synthesizeTtsWav(sc.voiceover, opts.brand.language, candidateWav);
        if (ok) {
          wavPath = candidateWav;
          const wavProbe = await probeMedia(candidateWav).catch(() => null);
          if (wavProbe && wavProbe.durationSec > 1) {
            durationSec = Math.min(12, Math.max(3, Math.ceil(wavProbe.durationSec) + 0.6));
          }
        }
      }

      sceneClips.push({
        pngPath,
        wavPath,
        durationSec,
        voiceover: sc.voiceover,
      });
    }

    // Render each scene clip to an individual normalized H.264/AAC mp4 segment
    const segmentPaths: string[] = [];
    for (let i = 0; i < sceneClips.length; i++) {
      const clip = sceneClips[i];
      const segPath = path.join(workDir, `seg-${i}.mp4`);
      const frames = Math.round(clip.durationSec * 30);

      // Gentle pixel-friendly zoom motion
      const vf = `scale=1080:1920,zoompan=z='min(zoom+0.0008,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30,format=yuv420p`;

      const args: string[] = ['-y', '-loop', '1', '-t', String(clip.durationSec), '-i', clip.pngPath];
      if (clip.wavPath) {
        args.push('-i', clip.wavPath);
      } else {
        args.push('-f', 'lavfi', '-t', String(clip.durationSec), '-i', 'anullsrc=r=44100:cl=stereo');
      }

      args.push(
        '-vf',
        vf,
        '-t',
        String(clip.durationSec),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ac',
        '2',
        '-ar',
        '44100',
        '-shortest',
        segPath,
      );

      await runFfmpeg(args);
      segmentPaths.push(segPath);
    }

    // Concatenate segments + burn-in crisp subtitles
    const concatListPath = path.join(workDir, 'concat.txt');
    fs.writeFileSync(
      concatListPath,
      segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf8',
    );

    const mergedPath = path.join(workDir, 'merged.mp4');
    await runFfmpeg([
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c',
      'copy',
      mergedPath,
    ]);

    const srtPath = path.join(workDir, 'captions.srt');
    fs.writeFileSync(
      srtPath,
      buildSceneSrt(sceneClips.map((c) => ({ text: c.voiceover, durationSec: c.durationSec }))),
      'utf8',
    );
    const escapedSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

    await runFfmpeg([
      '-y',
      '-i',
      mergedPath,
      '-vf',
      `subtitles='${escapedSrt}':force_style='FontName=DejaVu Sans,FontSize=15,PrimaryColour=&H00FFFFFF,OutlineColour=&H0018212B,BorderStyle=3,Outline=2,Alignment=2,MarginV=55'`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      outPath,
    ]);

    const probe = await probeMedia(outPath);
    const asset: MediaAsset = {
      id: outId,
      filename: outFilename,
      url: `/api/media/${encodeURIComponent(outFilename)}`,
      originalName: `${opts.topic.slice(0, 32).replace(/[^a-zA-Z0-9_-]+/g, '_')}-short.mp4`,
      mimeType: 'video/mp4',
      sizeBytes: probe.sizeBytes,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      aspectRatio: probe.aspectRatio,
      hasAudio: probe.hasAudio,
      sourceType: 'generated',
      parentAssetId: null,
      thumbnailUrl: fs.existsSync(thumbPath) ? `/api/media/${encodeURIComponent(thumbFilename)}` : null,
      createdAt: new Date().toISOString(),
    };

    return { asset, thumbnailFilename: fs.existsSync(thumbPath) ? thumbFilename : null };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
