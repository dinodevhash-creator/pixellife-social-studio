import fs from 'node:fs';
import path from 'node:path';
import type { MediaAsset, VideoTransformOptions } from '../../shared/types.js';
import { makeId } from '../db/repository.js';
import {
  checkFfmpegAvailable,
  extractThumbnail,
  getMediaDir,
  probeMedia,
  runFfmpeg,
} from './ffmpegUtils.js';

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function buildSrtContent(text: string, totalSec: number): string {
  const clean = text.trim();
  const sentences = clean
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks = sentences.length > 0 ? sentences : [clean];
  const step = Math.max(2, totalSec / chunks.length);

  const fmt = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec - Math.floor(sec)) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  return chunks
    .map((line, i) => {
      const start = i * step;
      const end = Math.min(totalSec, (i + 1) * step - 0.08);
      return `${i + 1}\n${fmt(start)} --> ${fmt(Math.max(start + 0.5, end))}\n${line}\n`;
    })
    .join('\n');
}

export async function transformVideoAsset(
  sourceAsset: MediaAsset,
  options: VideoTransformOptions,
  mediaDir?: string,
): Promise<{ asset: MediaAsset; thumbnailFilename: string | null }> {
  const ready = await checkFfmpegAvailable();
  if (!ready) {
    throw new Error('FFmpeg tidak tersedia di server ini.');
  }

  const dir = getMediaDir(mediaDir);
  const inputPath = path.join(dir, sourceAsset.filename);
  if (!fs.existsSync(inputPath)) {
    throw new Error(`File media sumber tidak ditemukan: ${sourceAsset.filename}`);
  }

  const outId = makeId('vid');
  const outFilename = `${outId}.mp4`;
  const outPath = path.join(dir, outFilename);
  const thumbFilename = `${outId}-thumb.png`;
  const thumbPath = path.join(dir, thumbFilename);
  let srtPath: string | null = null;

  try {
    const args: string[] = ['-y'];

    if (options.trimStartSec && options.trimStartSec > 0) {
      args.push('-ss', String(options.trimStartSec));
    }

    args.push('-i', inputPath);

    if (options.trimDurationSec && options.trimDurationSec > 0) {
      args.push('-t', String(options.trimDurationSec));
    }

    const effectiveDuration = Math.max(
      2,
      options.trimDurationSec ??
        Math.max(2, sourceAsset.durationSec - (options.trimStartSec ?? 0)),
    );

    // Build video filter graph
    const useBlurPad = options.targetAspect === '9:16_blur';
    const postFilters: string[] = [];

    if (options.subtitleText && options.subtitleText.trim()) {
      srtPath = path.join(dir, `${outId}.srt`);
      fs.writeFileSync(srtPath, buildSrtContent(options.subtitleText, effectiveDuration), 'utf8');
      const escapedSrt = srtPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
      postFilters.push(
        `subtitles='${escapedSrt}':force_style='FontName=DejaVu Sans,FontSize=16,PrimaryColour=&H00FFFFFF,OutlineColour=&H0018212B,BorderStyle=3,Outline=2,Alignment=2,MarginV=45'`,
      );
    }

    if (options.watermarkText && options.watermarkText.trim()) {
      const wm = escapeDrawtext(options.watermarkText.slice(0, 40));
      postFilters.push(
        `drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='${wm}':fontcolor=white@0.85:fontsize=26:box=1:boxcolor=0x2B2118@0.65:boxborderw=10:x=w-tw-28:y=28`,
      );
    }

    if (useBlurPad) {
      const postChain = postFilters.length > 0 ? `,${postFilters.join(',')}` : '';
      const filterComplex =
        `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2[bg];` +
        `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease[fg];` +
        `[bg][fg]overlay=(W-w)/2:(H-h)/2${postChain}[vout]`;
      args.push('-filter_complex', filterComplex, '-map', '[vout]');
      if (sourceAsset.hasAudio) {
        args.push('-map', '0:a?');
      }
    } else {
      const vfParts: string[] = [];
      if (options.targetAspect === '9:16_crop') {
        vfParts.push('scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920');
      } else if (options.targetAspect === '1:1') {
        vfParts.push('scale=1080:1080:force_original_aspect_ratio=increase,crop=1080:1080');
      } else if (options.targetAspect === '16:9') {
        vfParts.push('scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x2B2118');
      } else {
        // Ensure even dimensions for yuv420p H.264 compatibility
        vfParts.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
      }
      vfParts.push(...postFilters);
      args.push('-vf', vfParts.join(','));
    }

    args.push(
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '30',
      '-movflags',
      '+faststart',
    );

    if (sourceAsset.hasAudio) {
      args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '44100');
    } else {
      args.push('-an');
    }

    args.push(outPath);

    await runFfmpeg(args);
    const probe = await probeMedia(outPath);
    const hasThumb = await extractThumbnail(outPath, thumbPath);

    const asset: MediaAsset = {
      id: outId,
      filename: outFilename,
      url: `/api/media/${encodeURIComponent(outFilename)}`,
      originalName: `${path.parse(sourceAsset.originalName).name}-${options.targetAspect}.mp4`,
      mimeType: 'video/mp4',
      sizeBytes: probe.sizeBytes,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      aspectRatio: probe.aspectRatio,
      hasAudio: probe.hasAudio,
      sourceType: 'transformed',
      parentAssetId: sourceAsset.id,
      thumbnailUrl: hasThumb ? `/api/media/${encodeURIComponent(thumbFilename)}` : null,
      createdAt: new Date().toISOString(),
    };

    return { asset, thumbnailFilename: hasThumb ? thumbFilename : null };
  } finally {
    if (srtPath && fs.existsSync(srtPath)) {
      fs.unlinkSync(srtPath);
    }
  }
}
