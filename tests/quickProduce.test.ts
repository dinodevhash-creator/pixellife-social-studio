import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import { AIService } from '../server/ai/provider.js';
import { createStudioApp } from '../server/app.js';
import { checkFfmpegAvailable, runFfmpeg } from '../server/video/ffmpegUtils.js';
import { isDriveFolderUrl } from '../server/video/googleDrive.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-quick-produce-'));
let sampleLandscapeMp4: Buffer = Buffer.alloc(0);

beforeAll(async () => {
  const ffmpegOk = await checkFfmpegAvailable();
  if (ffmpegOk) {
    const samplePath = path.join(tmpDir, 'sample-16x9.mp4');
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=orange:s=320x180:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      samplePath,
    ]);
    sampleLandscapeMp4 = fs.readFileSync(samplePath);
  } else {
    sampleLandscapeMp4 = Buffer.alloc(256, 0x33);
  }
}, 20_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('1-Click Quick Produce (Prompt + Google Drive)', () => {
  it('detects Google Drive folder URLs vs file URLs accurately', () => {
    expect(isDriveFolderUrl('https://drive.google.com/drive/folders/1FolderAbcDef123456')).toBe(
      true,
    );
    expect(
      isDriveFolderUrl('https://drive.google.com/drive/u/0/folders/1FolderAbcDef123456?usp=sharing'),
    ).toBe(true);
    expect(
      isDriveFolderUrl('https://drive.google.com/file/d/1FileAbcDef123456/view?usp=sharing'),
    ).toBe(false);
    expect(isDriveFolderUrl('https://drive.google.com/open?id=1FileAbcDef123456')).toBe(false);
    expect(isDriveFolderUrl('')).toBe(false);
  });

  it('parses quick prompt into Brand Persona fields while preserving synced @handle unless explicitly specified', async () => {
    const ai = new AIService({ forceDemoMode: true });
    const syncedBrand = {
      id: 'brand-1',
      name: 'ShortAnyVid',
      handle: '@shortanyvid',
      niche: 'Old Niche',
      targetAudience: 'Old Audience',
      toneOfVoice: 'Old Tone',
      language: 'id' as const,
      contentPillars: ['Old'],
      activePlatforms: ['youtube_shorts' as const],
      autoApprove: false,
      autoReply: true,
      autopilotEnabled: false,
      autopilotIntervalMin: 30,
      updatedAt: new Date().toISOString(),
    };

    const idRes = await ai.parseQuickBriefFromPrompt(
      'Buat konten edukasi tips produktivitas yang santai dan lucu untuk pekerja muda kantoran',
      syncedBrand,
    );
    expect(idRes.brief.language).toBe('id');
    expect(idRes.brief.handle).toBeUndefined(); // MUST preserve @shortanyvid
    expect(idRes.brief.toneOfVoice.toLowerCase()).toMatch(/lucu|santai/);
    expect(idRes.brief.targetAudience.toLowerCase()).toMatch(/pekerja/);
    expect(idRes.brief.contentPillars.length).toBeGreaterThanOrEqual(2);

    const enRes = await ai.parseQuickBriefFromPrompt(
      'Create funny educational short video tips for Gen-Z creators about AI tools @newcreator',
      syncedBrand,
    );
    expect(enRes.brief.language).toBe('en');
    expect(enRes.brief.handle).toBe('@newcreator');
    expect(enRes.brief.topicHint.length).toBeGreaterThan(5);
  });

  it('handles POST /api/pipeline/quick-produce without Drive URL across approval, schedule, and publish_now modes', async () => {
    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
    });

    // Simulate OAuth-synced handle
    repo.updateBrand({ handle: '@shortanyvid', name: 'ShortAnyVid' });

    // 1. Approval mode
    const approvalRes = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Buat video tips kopi pagi yang hangat untuk pekerja muda',
        platforms: ['youtube_shorts'],
        actionMode: 'approval',
      });

    expect(approvalRes.status).toBe(201);
    expect(approvalRes.body.brand.handle).toBe('@shortanyvid');
    expect(approvalRes.body.brand.niche.toLowerCase()).toContain('kopi');
    expect(approvalRes.body.contents).toHaveLength(1);
    expect(approvalRes.body.contents[0].status).toBe('pending_approval');

    // 2. Schedule mode
    const scheduleRes = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Buat konten review gadget singkat untuk Gen-Z',
        platforms: ['youtube_shorts'],
        actionMode: 'schedule',
      });

    expect(scheduleRes.status).toBe(201);
    expect(scheduleRes.body.contents[0].status).toBe('scheduled');
    expect(scheduleRes.body.contents[0].scheduledAt).toBeTruthy();

    // 3. Publish now mode (simulation adapter succeeds immediately)
    const pubRes = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Buat video promo singkat untuk pemilik UMKM',
        platforms: ['youtube_shorts'],
        actionMode: 'publish_now',
      });

    expect(pubRes.status).toBe(201);
    expect(pubRes.body.contents[0].status).toBe('published');
    expect(pubRes.body.jobs).toHaveLength(1);
  });

  it('imports a public Google Drive file link, auto-converts 16:9 to 9:16, and distributes in 1 click', async () => {
    const mockDriveFetch: FetchLike = async () =>
      new Response(new Uint8Array(sampleLandscapeMp4), {
        status: 200,
        headers: {
          'content-type': 'video/mp4',
          'content-disposition': 'attachment; filename="clips-demo-1klik.mp4"',
        },
      });

    const { app } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
      driveFetchFn: mockDriveFetch,
    });

    const res = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Konten showcase produk kreatif untuk Gen-Z',
        driveUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing',
        platforms: ['youtube_shorts', 'tiktok'],
        actionMode: 'approval',
        autoConvert916: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.usedDriveMethod).toBe('public_link');
    expect(res.body.driveSourceName).toBe('clips-demo-1klik.mp4');
    expect(res.body.autoConverted916).toBe(true);
    expect(res.body.mediaAsset.aspectRatio).toBe('9:16');
    expect(res.body.contents).toHaveLength(2);
    expect(res.body.contents.every((c: { status: string }) => c.status === 'pending_approval')).toBe(
      true,
    );
    expect(
      res.body.contents.every(
        (c: { mediaAssetId: string }) => c.mediaAssetId === res.body.mediaAsset.id,
      ),
    ).toBe(true);
  }, 30_000);

  it('supports Google Drive folder link with OAuth token and returns helpful error when OAuth is missing', async () => {
    const mockDriveFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('/drive/v3/files?q=')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: '1NewestFolderVideo999',
                name: 'folder-latest-clip.mp4',
                mimeType: 'video/mp4',
                size: String(sampleLandscapeMp4.byteLength),
                modifiedTime: '2026-12-05T12:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('fields=id,name,mimeType,size')) {
        return new Response(
          JSON.stringify({
            id: '1NewestFolderVideo999',
            name: 'folder-latest-clip.mp4',
            mimeType: 'video/mp4',
            size: String(sampleLandscapeMp4.byteLength),
          }),
          { status: 200 },
        );
      }
      return new Response(new Uint8Array(sampleLandscapeMp4), {
        status: 200,
        headers: { 'content-type': 'video/mp4' },
      });
    };

    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
      driveFetchFn: mockDriveFetch,
    });

    // Without Google OAuth token, folder link returns clear 400 error
    const noTokenRes = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Buat konten edukasi singkat',
        driveUrl: 'https://drive.google.com/drive/folders/1FolderVideoExample9988',
        platforms: ['youtube_shorts'],
      });
    expect(noTokenRes.status).toBe(400);
    expect(noTokenRes.body.error).toMatch(/OAuth/i);

    // With Google OAuth token connected, folder link automatically imports latest video!
    repo.updateConnection('youtube_shorts', { accessToken: 'fake-google-token' });
    const folderRes = await request(app)
      .post('/api/pipeline/quick-produce')
      .send({
        prompt: 'Buat konten edukasi singkat untuk pekerja muda',
        driveUrl: 'https://drive.google.com/drive/folders/1FolderVideoExample9988',
        platforms: ['youtube_shorts'],
        actionMode: 'schedule',
        autoConvert916: false,
      });

    expect(folderRes.status).toBe(201);
    expect(folderRes.body.usedDriveMethod).toBe('folder_oauth');
    expect(folderRes.body.driveSourceName).toBe('folder-latest-clip.mp4');
    expect(folderRes.body.contents).toHaveLength(1);
    expect(folderRes.body.contents[0].status).toBe('scheduled');
  });
});
