import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import { cleanTitleFromFilename, parseExtraHashtags } from '../server/agents/autoUploader.js';
import { createStudioApp } from '../server/app.js';
import { checkFfmpegAvailable, runFfmpeg } from '../server/video/ffmpegUtils.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-auto-upload-'));
let ffmpegOk = false;
let verticalMp4: Buffer = Buffer.alloc(0);
let landscapeMp4: Buffer = Buffer.alloc(0);

async function makeClip(name: string, size: string): Promise<Buffer> {
  const out = path.join(tmpDir, name);
  await runFfmpeg([
    '-y',
    '-f',
    'lavfi',
    '-i',
    `color=c=teal:s=${size}:d=1`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    out,
  ]);
  return fs.readFileSync(out);
}

beforeAll(async () => {
  ffmpegOk = await checkFfmpegAvailable();
  if (ffmpegOk) {
    verticalMp4 = await makeClip('fixture-9x16.mp4', '180x320');
    landscapeMp4 = await makeClip('fixture-16x9.mp4', '320x180');
  } else {
    verticalMp4 = Buffer.alloc(256, 0x22);
    landscapeMp4 = Buffer.alloc(256, 0x33);
  }
}, 30_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeDriveMock(files: Array<{ id: string; name: string }>, clip: () => Buffer): FetchLike {
  return async (input) => {
    const url = String(input);
    if (url.includes('/drive/v3/files?q=')) {
      return new Response(
        JSON.stringify({
          files: files.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: 'video/mp4',
            size: String(clip().byteLength),
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const metaMatch = url.match(/\/drive\/v3\/files\/([^?]+)\?fields=/);
    if (metaMatch) {
      const f = files.find((x) => x.id === decodeURIComponent(metaMatch[1]));
      return new Response(
        JSON.stringify({ id: f?.id, name: f?.name ?? 'x.mp4', mimeType: 'video/mp4', size: '1000' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(new Uint8Array(clip()), {
      status: 200,
      headers: { 'Content-Type': 'video/mp4' },
    });
  };
}

describe('Auto-Upload Konten Siap Tayang (Pre-Upload Prep Only)', () => {
  it('cleans filenames into human titles and parses mandatory hashtags', () => {
    expect(cleanTitleFromFilename('tips_kopi_pagi_01.mp4')).toBe('Tips Kopi Pagi 01');
    expect(cleanTitleFromFilename('review-produk--baru.MOV')).toBe('Review Produk Baru');
    expect(cleanTitleFromFilename('.mp4')).toBe('Video Siap Tayang');
    expect(parseExtraHashtags('#shorts, tips  #Shorts kopi!')).toEqual(['#shorts', '#tips', '#kopi']);
  });

  it('batch uploads ready videos with ZERO re-encode when already 9:16, applying title, hashtags, CTA & drip spacing', async () => {
    const { app } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    const res = await request(app)
      .post('/api/auto-upload/batch-upload')
      .field('platforms', JSON.stringify(['youtube_shorts']))
      .field('actionMode', 'schedule_drip')
      .field('postSpacingHours', '6')
      .field('autoFixVertical', 'true')
      .field('defaultHashtags', '#shorts #tips')
      .field('ctaFooter', 'Follow untuk tips harian!')
      .attach('videos', verticalMp4, { filename: 'tips_kopi_pagi_01.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'tips_kopi_pagi_02.mp4', contentType: 'video/mp4' });

    expect(res.status).toBe(201);
    expect(res.body.processedCount).toBe(2);
    expect(res.body.reencodedCount).toBe(0);
    expect(res.body.contents).toHaveLength(2);

    const [first, second] = res.body.contents as Array<{
      topic: string;
      caption: string;
      hashtags: string[];
      status: string;
      scheduledAt: string;
    }>;
    expect(first.topic).toBe('Tips Kopi Pagi 01');
    expect(first.caption).toContain('Follow untuk tips harian!');
    expect(first.hashtags.map((h) => h.toLowerCase())).toEqual(
      expect.arrayContaining(['#shorts', '#tips']),
    );
    expect(first.status).toBe('scheduled');
    const gapH = (Date.parse(second.scheduledAt) - Date.parse(first.scheduledAt)) / 3_600_000;
    expect(gapH).toBeCloseTo(6, 3);
    expect(Date.parse(first.scheduledAt)).toBeGreaterThan(Date.now() + 5.9 * 3_600_000);
  }, 30_000);

  it('auto-fixes non-9:16 video only when autoFixVertical is enabled', async () => {
    if (!ffmpegOk) return;
    const { app } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    const res = await request(app)
      .post('/api/auto-upload/batch-upload')
      .field('actionMode', 'approval')
      .field('autoFixVertical', 'true')
      .attach('videos', landscapeMp4, { filename: 'landscape_clip.mp4', contentType: 'video/mp4' });
    expect(res.status).toBe(201);
    expect(res.body.reencodedCount).toBe(1);
    expect(res.body.contents[0].status).toBe('pending_approval');

    const noFix = await request(app)
      .post('/api/auto-upload/batch-upload')
      .field('actionMode', 'approval')
      .field('autoFixVertical', 'false')
      .attach('videos', landscapeMp4, { filename: 'landscape_raw.mp4', contentType: 'video/mp4' });
    expect(noFix.status).toBe(201);
    expect(noFix.body.reencodedCount).toBe(0);
  }, 40_000);

  it('syncs a Google Drive folder with anti-duplicate tracking and smart drip scheduling', async () => {
    const driveFiles = [
      { id: '1DriveVideoNewest0002', name: 'promo_akhir_tahun.mp4' },
      { id: '1DriveVideoOldest0001', name: 'tips_kopi_pagi_01.mp4' },
    ];
    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
      driveFetchFn: makeDriveMock(driveFiles, () => verticalMp4),
    });

    // Missing folder → 400
    const noFolder = await request(app).post('/api/auto-upload/sync-now').send({});
    expect(noFolder.status).toBe(400);

    const saveRes = await request(app).put('/api/auto-upload/config').send({
      driveFolderUrl: 'https://drive.google.com/drive/folders/1ReadyFolderAbc123456',
      platforms: ['youtube_shorts'],
      actionMode: 'schedule_drip',
      postSpacingHours: 3,
      maxPerSync: 5,
    });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.config.postSpacingHours).toBe(3);

    // Without Google token → helpful auth error
    const noToken = await request(app).post('/api/auto-upload/sync-now').send({});
    expect(noToken.status).toBe(400);
    expect(noToken.body.needsDriveAuth).toBe(true);

    repo.updateConnection('youtube_shorts', { accessToken: 'fake-google-token' });

    const run1 = await request(app).post('/api/auto-upload/sync-now').send({});
    expect(run1.status).toBe(201);
    expect(run1.body.scannedCount).toBe(2);
    expect(run1.body.processedCount).toBe(2);
    expect(run1.body.reencodedCount).toBe(0);
    expect(run1.body.processedFiles).toHaveLength(2);
    // Oldest first
    expect(run1.body.contents[0].topic).toBe('Tips Kopi Pagi 01');
    const gap =
      (Date.parse(run1.body.contents[1].scheduledAt) - Date.parse(run1.body.contents[0].scheduledAt)) /
      3_600_000;
    expect(gap).toBeCloseTo(3, 3);
    expect(run1.body.config.lastSyncSummary).toMatch(/2 video/);

    const run2 = await request(app).post('/api/auto-upload/sync-now').send({});
    expect(run2.status).toBe(201);
    expect(run2.body.processedCount).toBe(0);
    expect(run2.body.skippedDuplicateCount).toBe(2);

    // Reset one history entry → becomes eligible again, scheduled after the latest slot
    const del = await request(app).delete('/api/auto-upload/history/1DriveVideoNewest0002');
    expect(del.body.deleted).toBe(true);
    const run3 = await request(app).post('/api/auto-upload/sync-now').send({});
    expect(run3.body.processedCount).toBe(1);
    expect(Date.parse(run3.body.contents[0].scheduledAt)).toBeGreaterThan(
      Date.parse(run1.body.contents[1].scheduledAt),
    );

    const cfg = await request(app).get('/api/auto-upload/config');
    expect(cfg.status).toBe(200);
    expect(cfg.body.processedFiles).toHaveLength(2);
  }, 40_000);

  it('approves all pending items and schedules them sequentially', async () => {
    const { app, repo } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });
    const initialPending = repo.listPendingApprovalContents().length;

    const batch = await request(app)
      .post('/api/auto-upload/batch-upload')
      .field('actionMode', 'approval')
      .field('platforms', JSON.stringify(['youtube_shorts']))
      .attach('videos', verticalMp4, { filename: 'a_clip.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'b_clip.mp4', contentType: 'video/mp4' });
    expect(batch.status).toBe(201);
    expect(batch.body.contents.every((c: { status: string }) => c.status === 'pending_approval')).toBe(
      true,
    );

    const res = await request(app).post('/api/content/approve-all').send({ postSpacingHours: 12 });
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(initialPending + 2);
    const items = res.body.items as Array<{ status: string; scheduledAt: string }>;
    expect(items.every((it) => it.status === 'scheduled')).toBe(true);
    for (let i = 1; i < items.length; i++) {
      expect((Date.parse(items[i].scheduledAt) - Date.parse(items[i - 1].scheduledAt)) / 3_600_000).toBeCloseTo(
        12,
        3,
      );
    }
  }, 30_000);
});
