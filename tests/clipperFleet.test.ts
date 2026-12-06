import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FetchLike } from '../server/adapters/live/types.js';
import {
  computeAccountMetrics,
  computeNextAccountSlot,
  formatDateInTimeZone,
} from '../server/agents/clipperEngine.js';
import { createStudioApp } from '../server/app.js';
import { parseOAuthState } from '../server/auth/oauth.js';
import { checkFfmpegAvailable, runFfmpeg } from '../server/video/ffmpegUtils.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-clipper-fleet-'));
let verticalMp4: Buffer = Buffer.alloc(0);

beforeAll(async () => {
  const ffmpegOk = await checkFfmpegAvailable();
  if (ffmpegOk) {
    const out = path.join(tmpDir, 'fixture-9x16.mp4');
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=navy:s=180x320:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      out,
    ]);
    verticalMp4 = fs.readFileSync(out);
  } else {
    verticalMp4 = Buffer.alloc(256, 0x44);
  }
}, 25_000);

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeDriveMock(files: Array<{ id: string; name: string }>): FetchLike {
  return async (input) => {
    const url = String(input);
    if (url.includes('/drive/v3/about')) {
      return new Response(
        JSON.stringify({ user: { displayName: 'Master Clipper', emailAddress: 'master@clipops.id' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.includes('/drive/v3/files?q=')) {
      return new Response(
        JSON.stringify({
          files: files.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: 'video/mp4',
            size: String(verticalMp4.byteLength),
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    const metaMatch = url.match(/\/drive\/v3\/files\/([^?]+)\?fields=/);
    if (metaMatch) {
      const f = files.find((x) => x.id === decodeURIComponent(metaMatch[1]));
      return new Response(
        JSON.stringify({ id: f?.id, name: f?.name ?? 'clip.mp4', mimeType: 'video/mp4', size: '1000' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response(new Uint8Array(verticalMp4), {
      status: 200,
      headers: { 'Content-Type': 'video/mp4' },
    });
  };
}

describe('ClipOps — Multi-Account Clipper Auto-Uploader', () => {
  it('computes consistent daily posting slots respecting timezone, maxPostsPerDay, and existing schedule', () => {
    const { repo } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });
    const acc = repo.createClipperAccount({
      name: 'Slot Test',
      platform: 'youtube_shorts',
      handle: '@slottest',
      postingSlots: ['09:00', '15:00', '20:00'],
      timezone: 'Asia/Jakarta',
      jitterMinutes: 0,
      maxPostsPerDay: 2,
    });

    // Fixed reference: 2026-06-10 01:00 UTC = 2026-06-10 08:00 WIB (before 09:00 WIB)
    const nowMs = Date.UTC(2026, 5, 10, 1, 0, 0);
    const usedKeys = new Set<string>();
    const usedDates = new Map<string, number>();

    const s1 = computeNextAccountSlot(acc, [], {
      nowMs,
      usedSlotKeys: usedKeys,
      usedDateCounts: usedDates,
      disableJitter: true,
    });
    const s2 = computeNextAccountSlot(acc, [], {
      nowMs,
      usedSlotKeys: usedKeys,
      usedDateCounts: usedDates,
      disableJitter: true,
    });
    const s3 = computeNextAccountSlot(acc, [], {
      nowMs,
      usedSlotKeys: usedKeys,
      usedDateCounts: usedDates,
      disableJitter: true,
    });

    expect(s1.slotKey).toBe('2026-06-10@09:00');
    expect(s2.slotKey).toBe('2026-06-10@15:00');
    // maxPostsPerDay = 2 → skips 20:00 on June 10 and rolls to June 11 09:00!
    expect(s3.slotKey).toBe('2026-06-11@09:00');
    expect(formatDateInTimeZone(new Date(s1.scheduledAt), 'Asia/Jakarta')).toBe('2026-06-10');
    expect(formatDateInTimeZone(new Date(s3.scheduledAt), 'Asia/Jakarta')).toBe('2026-06-11');
  });

  it('supports unlimited multi-account CRUD and multi-account OAuth state routing', async () => {
    const { app } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    const a1 = await request(app).post('/api/clipper/accounts').send({
      name: 'Podcast Clipper #1',
      platform: 'youtube_shorts',
      handle: '@podcast_klip_1',
      niche: 'Podcast',
      postingSlots: ['08:00', '13:00', '19:00'],
      defaultHashtags: '#shorts #podcast',
    });
    const a2 = await request(app).post('/api/clipper/accounts').send({
      name: 'Gaming Clipper #2',
      platform: 'youtube_shorts',
      handle: '@gaming_klip_2',
      niche: 'Gaming',
      postingSlots: ['10:00', '18:00'],
      defaultHashtags: '#shorts #gaming',
    });
    const a3 = await request(app).post('/api/clipper/accounts').send({
      name: 'TikTok Klip #3',
      platform: 'tiktok',
      handle: '@tiktok_klip_3',
      postingSlots: ['12:00', '20:00'],
    });

    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);
    expect(a3.status).toBe(201);

    // Configure global Google OAuth App once → works for all YouTube accounts & Master Drive
    const oauthSave = await request(app).put('/api/clipper/oauth-apps').send({
      platform: 'youtube_shorts',
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret',
    });
    expect(oauthSave.status).toBe(200);

    const startAcc = await request(app).get(
      `/api/oauth/youtube_shorts/start?accountId=${a1.body.account.id}&returnTo=accounts`,
    );
    expect(startAcc.status).toBe(200);
    expect(startAcc.body.configured).toBe(true);
    expect(startAcc.body.authorizeUrl).toContain('select_account');
    const url = new URL(startAcc.body.authorizeUrl);
    const parsedState = parseOAuthState(url.searchParams.get('state') || undefined);
    expect(parsedState.accountId).toBe(a1.body.account.id);
    expect(parsedState.returnTo).toBe('accounts');
    expect(parsedState.purpose).toBe('account');

    const startMaster = await request(app).get('/api/oauth/master_drive/start?returnTo=settings');
    const masterUrl = new URL(startMaster.body.authorizeUrl);
    const parsedMaster = parseOAuthState(masterUrl.searchParams.get('state') || undefined);
    expect(parsedMaster.purpose).toBe('master_drive');
    expect(parsedMaster.returnTo).toBe('settings');

    // Pause & delete check
    const paused = await request(app)
      .patch(`/api/clipper/accounts/${a2.body.account.id}`)
      .send({ paused: true });
    expect(paused.status).toBe(200);
    expect(paused.body.account.paused).toBe(true);

    const del = await request(app).delete(`/api/clipper/accounts/${a3.body.account.id}`);
    expect(del.status).toBe(200);
    expect(del.body.deleted).toBe(true);
  });

  it('distributes batch clips via Round-Robin and Cross-Post with zero re-encode and populates 7-day matrix', async () => {
    const { app } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    const acc1 = (
      await request(app).post('/api/clipper/accounts').send({
        name: 'Channel A',
        platform: 'youtube_shorts',
        handle: '@channel_a',
        postingSlots: ['09:00', '15:00'],
        defaultHashtags: '#shorts #chA',
        ctaFooter: 'Subscribe Channel A!',
      })
    ).body.account;

    const acc2 = (
      await request(app).post('/api/clipper/accounts').send({
        name: 'Channel B',
        platform: 'tiktok',
        handle: '@channel_b',
        postingSlots: ['10:00', '18:00'],
        defaultHashtags: '#fyp #chB',
        ctaFooter: 'Follow Channel B!',
      })
    ).body.account;

    // 1. Round-Robin: 4 clips → 2 unique clips for Channel A, 2 unique clips for Channel B
    const rr = await request(app)
      .post('/api/clipper/intake/batch')
      .field('mode', 'round_robin')
      .field('accountIds', JSON.stringify([acc1.id, acc2.id]))
      .field('actionMode', 'schedule_slots')
      .field('disableJitter', 'true')
      .attach('videos', verticalMp4, { filename: 'klip_satu.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'klip_dua.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'klip_tiga.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'klip_empat.mp4', contentType: 'video/mp4' });

    expect(rr.status).toBe(201);
    expect(rr.body.processedFilesCount).toBe(4);
    expect(rr.body.reencodedCount).toBe(0);
    expect(rr.body.scheduledCount).toBe(4);
    expect(rr.body.accountBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: acc1.id, count: 2 }),
        expect.objectContaining({ accountId: acc2.id, count: 2 }),
      ]),
    );

    // 2. Cross-Post: 1 clip → scheduled to BOTH accounts (2 items sharing 1 mediaAssetId)
    const cp = await request(app)
      .post('/api/clipper/intake/batch')
      .field('mode', 'cross_post')
      .field('accountIds', JSON.stringify([acc1.id, acc2.id]))
      .field('actionMode', 'schedule_slots')
      .field('disableJitter', 'true')
      .attach('videos', verticalMp4, { filename: 'klip_viral_cross.mp4', contentType: 'video/mp4' });

    expect(cp.status).toBe(201);
    expect(cp.body.contents).toHaveLength(2);
    expect(cp.body.contents[0].mediaAssetId).toBe(cp.body.contents[1].mediaAssetId);
    expect(cp.body.reencodedCount).toBe(0);

    // 3. Check Fleet & 7-Day Matrix
    const fleet = await request(app).get('/api/clipper/fleet');
    expect(fleet.status).toBe(200);
    const fleetAcc1 = fleet.body.accounts.find((a: { id: string }) => a.id === acc1.id);
    expect(fleetAcc1.metrics.queuedCount).toBe(3);
    expect(fleetAcc1.metrics.runwayDays).toBe(1); // 3 clips / 2 dailyTarget = 1 day

    const matrix = await request(app).get('/api/clipper/matrix?days=7');
    expect(matrix.status).toBe(200);
    expect(matrix.body.days).toHaveLength(7);
    expect(matrix.body.rows.length).toBeGreaterThanOrEqual(2);
  }, 40_000);

  it('syncs per-account Google Drive folders using shared Master Drive with per-account anti-duplicate history', async () => {
    const driveFiles = [
      { id: '1ClipDrive002', name: 'podcast_momen_02.mp4' },
      { id: '1ClipDrive001', name: 'podcast_momen_01.mp4' },
    ];
    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
      driveFetchFn: makeDriveMock(driveFiles),
    });

    // Save Master Google Drive token once
    repo.saveMasterGoogleDriveSecrets({
      accessToken: 'fake-master-drive-token',
      handle: '@master_drive',
    });

    const accA = repo.createClipperAccount({
      name: 'Akun Drive A',
      platform: 'youtube_shorts',
      handle: '@drive_a',
      driveFolderUrl: 'https://drive.google.com/drive/folders/1SharedClipFolder12345',
      driveAuthSource: 'master',
      autoWatchEnabled: true,
    });
    const accB = repo.createClipperAccount({
      name: 'Akun Drive B',
      platform: 'tiktok',
      handle: '@drive_b',
      driveFolderUrl: 'https://drive.google.com/drive/folders/1SharedClipFolder12345',
      driveAuthSource: 'master',
      autoWatchEnabled: true,
    });

    // Sync Akun A → imports 2 clips
    const syncA1 = await request(app)
      .post(`/api/clipper/accounts/${accA.id}/sync-drive`)
      .send({ disableJitter: true });
    expect(syncA1.status).toBe(201);
    expect(syncA1.body.processedFilesCount).toBe(2);
    expect(syncA1.body.reencodedCount).toBe(0);

    // Sync Akun A again → 0 new, 2 duplicates skipped
    const syncA2 = await request(app)
      .post(`/api/clipper/accounts/${accA.id}/sync-drive`)
      .send({ disableJitter: true });
    expect(syncA2.status).toBe(201);
    expect(syncA2.body.processedFilesCount).toBe(0);
    expect(syncA2.body.skippedDuplicateCount).toBe(2);

    // Sync Akun B → independently imports 2 clips via same Master Drive!
    const syncB1 = await request(app)
      .post(`/api/clipper/accounts/${accB.id}/sync-drive`)
      .send({ disableJitter: true });
    expect(syncB1.status).toBe(201);
    expect(syncB1.body.processedFilesCount).toBe(2);
  }, 40_000);

  it('computes accurate multi-day upload streak and runway status', () => {
    const { repo } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });
    const acc = repo.createClipperAccount({
      name: 'Streak Channel',
      platform: 'youtube_shorts',
      handle: '@streak_yt',
      postingSlots: ['09:00', '18:00'],
      timezone: 'Asia/Jakarta',
      maxPostsPerDay: 2,
    });
    const nowMs = Date.UTC(2026, 6, 15, 10, 0, 0); // July 15 17:00 WIB
    const mkPub = (daysAgo: number) => ({
      id: `pub-${daysAgo}`,
      brandId: 'b',
      accountId: acc.id,
      platform: 'youtube_shorts' as const,
      format: 'short_video' as const,
      topic: 't',
      trendReason: '',
      viralScore: 90,
      hook: '',
      caption: '',
      threadPosts: [],
      videoScript: [],
      hashtags: [],
      visualSpec: {
        theme: 'sunny_day' as const,
        headline: 'Clip',
        subheadline: '',
        badgeText: 'SHORTS',
        mascotIcon: 'rocket' as const,
        aspectRatio: '9:16' as const,
        ctaText: '',
        accentColor: '#000',
      },
      visualSvg: '',
      status: 'published' as const,
      revisionNotes: null,
      scheduledAt: null,
      publishedAt: new Date(nowMs - daysAgo * 86_400_000).toISOString(),
      externalPostId: 'yt1',
      publishMode: 'live' as const,
      createdBy: 'ClipOps',
      createdAt: new Date(nowMs).toISOString(),
      updatedAt: new Date(nowMs).toISOString(),
    });
    const mkSched = (idx: number) => ({
      ...mkPub(0),
      id: `sch-${idx}`,
      status: 'scheduled' as const,
      publishedAt: null,
      scheduledAt: new Date(nowMs + (idx + 1) * 3_600_000).toISOString(),
    });

    // Posted today, yesterday, 2 days ago (3-day streak) + 6 clips queued (3 days healthy runway)
    const metrics = computeAccountMetrics(
      acc,
      [mkPub(0), mkPub(1), mkPub(2), mkSched(1), mkSched(2), mkSched(3), mkSched(4), mkSched(5), mkSched(6)],
      [],
      nowMs,
    );
    expect(metrics.postedToday).toBe(1);
    expect(metrics.streakDays).toBe(3);
    expect(metrics.queuedCount).toBe(6);
    expect(metrics.runwayDays).toBe(3);
    expect(metrics.runwayStatus).toBe('healthy');
  });

  it('generates and parses .xlsx and .csv metadata sheets and saves edited titles/descriptions via PATCH /api/content/:id', async () => {
    const { app, repo } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    // 1. Download official .xlsx template and parse it back via POST /api/clipper/parse-sheet
    const tplRes = await request(app)
      .get('/api/clipper/sheet-template')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(tplRes.status).toBe(200);
    expect(Buffer.isBuffer(tplRes.body)).toBe(true);
    expect(tplRes.body.byteLength).toBeGreaterThan(1000);

    const parsedXlsx = await request(app)
      .post('/api/clipper/parse-sheet')
      .attach('sheet', tplRes.body, {
        filename: 'daftar_judul.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    expect(parsedXlsx.status).toBe(200);
    expect(parsedXlsx.body.count).toBe(2);
    expect(parsedXlsx.body.rows[0].filename).toBe('klip_01.mp4');
    expect(parsedXlsx.body.rows[0].title).toContain('Trik Fokus');

    // 2. Also verify Indonesian semicolon-delimited CSV parsing
    const csvBuf = Buffer.from(
      'filename;judul;deskripsi;hashtags\nklip_a.mp4;Judul Unik A;Deskripsi khusus A;#shorts #unikA\n;Judul Unik B;Deskripsi khusus B;#shorts #unikB\n',
      'utf8',
    );
    const parsedCsv = await request(app)
      .post('/api/clipper/parse-sheet')
      .attach('sheet', csvBuf, { filename: 'daftar.csv', contentType: 'text/csv' });
    expect(parsedCsv.status).toBe(200);
    expect(parsedCsv.body.rows).toHaveLength(2);
    expect(parsedCsv.body.rows[0].title).toBe('Judul Unik A');
    expect(parsedCsv.body.rows[1].description).toBe('Deskripsi khusus B');

    // 3. Batch upload with per-file clipMeta (no Kopi Pixel / #PixelLifeStudio leaks!)
    const acc = repo.createClipperAccount({
      name: 'ShortAnyVid',
      platform: 'youtube_shorts',
      handle: '@shortanyvid',
      niche: 'Fakta Unik',
      defaultHashtags: '#shorts #fakta',
    });

    const batch = await request(app)
      .post('/api/clipper/intake/batch')
      .field('mode', 'single')
      .field('accountIds', JSON.stringify([acc.id]))
      .field('actionMode', 'schedule_slots')
      .field('disableJitter', 'true')
      .field(
        'clipMeta',
        JSON.stringify([
          { title: 'Judul Pertama Custom', description: 'Deskripsi pertama custom', hashtags: '#shorts #satu' },
          { title: 'Judul Kedua Custom', description: 'Deskripsi kedua custom', hashtags: '#shorts #dua' },
        ]),
      )
      .attach('videos', verticalMp4, { filename: 'vid_01.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'vid_02.mp4', contentType: 'video/mp4' });

    expect(batch.status).toBe(201);
    const [c1, c2] = batch.body.contents as Array<{
      id: string;
      topic: string;
      caption: string;
      hashtags: string[];
    }>;
    expect(c1.topic).toBe('Judul Pertama Custom');
    expect(c1.caption).toBe('Deskripsi pertama custom');
    expect(c2.topic).toBe('Judul Kedua Custom');
    expect(c2.caption).toBe('Deskripsi kedua custom');
    expect(c1.caption).not.toMatch(/Kopi Pixel|Jangan scroll dulu/i);
    expect(c1.hashtags).not.toContain('#PixelLifeStudio');

    // 4. Edit topic (title) + caption via PATCH /api/content/:id and confirm persistence
    const patchRes = await request(app)
      .patch(`/api/content/${c1.id}`)
      .send({
        topic: 'Judul Baru Setelah Edit',
        caption: 'Deskripsi baru setelah edit!',
        hashtags: ['#shorts', '#edited'],
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.topic).toBe('Judul Baru Setelah Edit');
    expect(patchRes.body.caption).toBe('Deskripsi baru setelah edit!');
    expect(repo.getContent(c1.id)?.topic).toBe('Judul Baru Setelah Edit');
  }, 30_000);

  it('auto-reads an Excel/Google Sheet inside a Drive folder during syncAccountDrive', async () => {
    const csvContent =
      'filename,judul,deskripsi,hashtags\nclip_01.mp4,Judul Dari Sheet 1,Deskripsi Dari Sheet 1,#shorts #sheet1\n,Judul Dari Sheet 2,Deskripsi Dari Sheet 2,#shorts #sheet2\n';
    const driveFiles = [
      { id: '1VidTwo', name: 'clip_02.mp4' },
      { id: '1VidOne', name: 'clip_01.mp4' },
    ];
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('/drive/v3/files?q=') && url.includes('spreadsheet')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: '1SheetMetaId',
                name: 'daftar_judul_shorts',
                mimeType: 'application/vnd.google-apps.spreadsheet',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/1SheetMetaId/export')) {
        return new Response(csvContent, { status: 200, headers: { 'Content-Type': 'text/csv' } });
      }
      if (url.includes('/drive/v3/files?q=')) {
        return new Response(
          JSON.stringify({
            files: driveFiles.map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: 'video/mp4',
              size: String(verticalMp4.byteLength),
            })),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const metaMatch = url.match(/\/drive\/v3\/files\/([^?]+)\?fields=/);
      if (metaMatch) {
        const f = driveFiles.find((x) => x.id === decodeURIComponent(metaMatch[1]));
        return new Response(
          JSON.stringify({ id: f?.id, name: f?.name ?? 'clip.mp4', mimeType: 'video/mp4', size: '1000' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(new Uint8Array(verticalMp4), {
        status: 200,
        headers: { 'Content-Type': 'video/mp4' },
      });
    };

    const { app, repo } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpDir,
      stepDelayMs: 0,
      driveFetchFn: mockFetch,
    });
    repo.saveMasterGoogleDriveSecrets({ accessToken: 'fake-master-token', handle: '@master' });
    const acc = repo.createClipperAccount({
      name: 'Drive Sheet Channel',
      platform: 'youtube_shorts',
      handle: '@drivesheet',
      driveFolderUrl: 'https://drive.google.com/drive/folders/1DriveWithSheet12345',
      driveAuthSource: 'master',
    });

    const syncRes = await request(app)
      .post(`/api/clipper/accounts/${acc.id}/sync-drive`)
      .send({ disableJitter: true });
    expect(syncRes.status).toBe(201);
    expect(syncRes.body.contents).toHaveLength(2);
    expect(syncRes.body.contents[0].topic).toBe('Judul Dari Sheet 1');
    expect(syncRes.body.contents[0].caption).toBe('Deskripsi Dari Sheet 1');
    expect(syncRes.body.contents[1].topic).toBe('Judul Dari Sheet 2');
    expect(syncRes.body.contents[1].caption).toBe('Deskripsi Dari Sheet 2');
    expect(syncRes.body.account.lastSyncSummary).toContain('daftar_judul_shorts');
  }, 30_000);

  it('supports bulk-deleting selected queued clips via POST /api/content/bulk-delete', async () => {
    const { app, repo } = createStudioApp({ dbPath: ':memory:', mediaDir: tmpDir, stepDelayMs: 0 });

    const acc = repo.createClipperAccount({
      name: 'Bulk Delete Test',
      platform: 'youtube_shorts',
      handle: '@bulktest',
      postingSlots: ['09:00', '15:00', '20:00'],
      maxPostsPerDay: 5,
    });

    const batch = await request(app)
      .post('/api/clipper/intake/batch')
      .field('mode', 'single')
      .field('accountIds', JSON.stringify([acc.id]))
      .field('actionMode', 'schedule_slots')
      .field('disableJitter', 'true')
      .attach('videos', verticalMp4, { filename: 'klip_hapus_1.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'klip_hapus_2.mp4', contentType: 'video/mp4' })
      .attach('videos', verticalMp4, { filename: 'klip_simpan_3.mp4', contentType: 'video/mp4' });

    expect(batch.status).toBe(201);
    expect(batch.body.contents).toHaveLength(3);

    const [first, second, third] = batch.body.contents as Array<{ id: string; topic: string }>;

    // Empty ids array must return HTTP 400
    const badRes = await request(app).post('/api/content/bulk-delete').send({ ids: [] });
    expect(badRes.status).toBe(400);

    // Delete 2 of 3 queued clips atomically
    const delRes = await request(app)
      .post('/api/content/bulk-delete')
      .send({ ids: [first.id, second.id] });
    expect(delRes.status).toBe(200);
    expect(delRes.body.deletedCount).toBe(2);
    expect(delRes.body.deletedIds).toEqual([first.id, second.id]);

    // Verify only the 3rd clip remains in queue
    const fleet = await request(app).get('/api/clipper/fleet');
    expect(fleet.status).toBe(200);
    const remaining = (fleet.body.queue as Array<{ id: string }>).map((q) => q.id);
    expect(remaining).toEqual([third.id]);
    expect(repo.getContent(first.id)).toBeUndefined();
    expect(repo.getContent(second.id)).toBeUndefined();
    expect(repo.getContent(third.id)?.id).toBe(third.id);
  }, 30_000);
});
