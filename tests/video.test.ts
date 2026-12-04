import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { BrandProfile } from '../shared/types.js';
import { checkFfmpegAvailable, probeMedia } from '../server/video/ffmpegUtils.js';
import { generateShortVideoFromScript } from '../server/video/generator.js';
import { transformVideoAsset } from '../server/video/processor.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-video-test-'));

const testBrand: BrandProfile = {
  id: 'default-brand',
  name: 'Kopi Pixel Studio',
  handle: '@kopipixel.id',
  niche: 'Kopi spesialti dan gaya hidup kreator',
  targetAudience: 'Kreator indie',
  toneOfVoice: 'Hangat',
  language: 'id',
  contentPillars: ['Ritual kopi pagi'],
  activePlatforms: ['youtube_shorts', 'tiktok'],
  autoApprove: false,
  autoReply: true,
  autopilotEnabled: false,
  autopilotIntervalMin: 5,
  updatedAt: new Date().toISOString(),
};

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('FFmpeg Video Generator & Processor', () => {
  it('detects ffmpeg, renders a valid 9:16 MP4 short with audio, and transforms to 1:1 with watermark', async () => {
    const ffmpegOk = await checkFfmpegAvailable();
    expect(ffmpegOk).toBe(true);

    // 1. Render real 9:16 MP4 from storyboard scenes
    const { asset } = await generateShortVideoFromScript({
      brand: testBrand,
      topic: 'Ritual Seduh V60 Pagi',
      scenes: [
        {
          timecode: '00:00 - 00:03',
          visual: 'Seduh kopi hangat',
          voiceover: 'Mulai pagi dengan segelas kopi hangat!',
        },
        {
          timecode: '00:03 - 00:06',
          visual: 'Fokus kerja kreatif',
          voiceover: 'Tulis tiga prioritas utama hari ini.',
        },
      ],
      includeVoiceover: true,
      mediaDir: tmpDir,
    });

    const outPath = path.join(tmpDir, asset.filename);
    expect(fs.existsSync(outPath)).toBe(true);
    expect(asset.width).toBe(1080);
    expect(asset.height).toBe(1920);
    expect(asset.aspectRatio).toBe('9:16');
    expect(asset.durationSec).toBeGreaterThan(2);
    expect(asset.hasAudio).toBe(true);

    const probed = await probeMedia(outPath);
    expect(probed.width).toBe(1080);
    expect(probed.height).toBe(1920);

    // 2. Transform video: trim to 3s + watermark + 9:16_blur
    const { asset: transformed } = await transformVideoAsset(
      asset,
      {
        targetAspect: '9:16_blur',
        trimDurationSec: 3,
        watermarkText: '@kopipixel.id',
        subtitleText: 'Kopi pagi bikin fokus!',
      },
      tmpDir,
    );

    const transPath = path.join(tmpDir, transformed.filename);
    expect(fs.existsSync(transPath)).toBe(true);
    expect(transformed.width).toBe(1080);
    expect(transformed.height).toBe(1920);
    expect(transformed.durationSec).toBeLessThanOrEqual(3.5);
    expect(transformed.parentAssetId).toBe(asset.id);
  }, 45_000);
});
