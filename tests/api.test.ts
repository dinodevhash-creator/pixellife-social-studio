import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createStudioApp } from '../server/app.js';

const tmpMediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-api-media-'));

afterAll(() => {
  fs.rmSync(tmpMediaDir, { recursive: true, force: true });
});

describe('Express REST API Endpoints', () => {
  const { app } = createStudioApp({
    dbPath: ':memory:',
    mediaDir: tmpMediaDir,
    stepDelayMs: 0,
    apiKey: '',
  });

  it('GET /api/health and GET /api/state return initial PixelLife studio snapshot', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);

    const state = await request(app).get('/api/state');
    expect(state.status).toBe(200);
    expect(state.body.agents).toHaveLength(5);
    expect(state.body.connections).toHaveLength(7);
    expect(state.body.brand.name).toBe('Kopi Pixel & Kreatif');
  });

  it('PUT /api/brand updates brand profile and POST /api/pipeline/run creates new drafts', async () => {
    const brandRes = await request(app).put('/api/brand').send({
      name: 'Studio Teh Hangat',
      niche: 'Teh artisan dan jurnal harian',
      activePlatforms: ['instagram', 'linkedin'],
    });
    expect(brandRes.status).toBe(200);
    expect(brandRes.body.name).toBe('Studio Teh Hangat');

    const runRes = await request(app).post('/api/pipeline/run').send({
      platforms: ['instagram', 'linkedin'],
      topicHint: 'Matcha pagi hari',
    });
    expect(runRes.status).toBe(201);
    expect(runRes.body.count).toBe(2);

    const firstId = runRes.body.items[0].id as string;
    const approveRes = await request(app).post(`/api/content/${firstId}/approve`).send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('scheduled');

    const pubRes = await request(app).post(`/api/content/${firstId}/publish`).send({});
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.status).toBe('published');
  });

  it('supports simulating interactions, generating analytics insights, and updating connections', async () => {
    const simRes = await request(app).post('/api/interactions/simulate').send({});
    expect(simRes.status).toBe(201);
    expect(simRes.body.interactions.length).toBeGreaterThan(0);

    const insightRes = await request(app).post('/api/analytics/insight').send({});
    expect(insightRes.status).toBe(200);
    expect(insightRes.body.bestPlatform).toBeTruthy();

    const connRes = await request(app).put('/api/connections/x').send({
      handle: '@tehhangat_id',
      mode: 'simulation',
    });
    expect(connRes.status).toBe(200);
    expect(connRes.body.handle).toBe('@tehhangat_id');
  });

  it('generates a real 9:16 MP4 short and distributes it across multiple platforms with publish jobs', async () => {
    const genRes = await request(app).post('/api/media/generate-short').send({
      topic: 'Matcha Seduh Cepat',
      includeVoiceover: false,
    });
    expect(genRes.status).toBe(201);
    expect(genRes.body.asset.aspectRatio).toBe('9:16');
    expect(genRes.body.asset.filename).toMatch(/\.mp4$/);

    const mediaGet = await request(app).get(genRes.body.asset.url);
    expect(mediaGet.status).toBe(200);
    expect(mediaGet.headers['content-type']).toContain('video/mp4');

    const distRes = await request(app).post('/api/video/distribute').send({
      mediaAssetId: genRes.body.asset.id,
      platforms: ['youtube_shorts', 'tiktok', 'instagram'],
      topicHint: 'Matcha Seduh Cepat',
      publishNow: true,
    });
    expect(distRes.status).toBe(201);
    expect(distRes.body.contents).toHaveLength(3);
    expect(distRes.body.jobs).toHaveLength(3);
    expect(distRes.body.jobs.every((j: { status: string }) => j.status === 'published')).toBe(true);

    const jobsRes = await request(app).get('/api/jobs');
    expect(jobsRes.status).toBe(200);
    expect(jobsRes.body.length).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('enforces STUDIO_ACCESS_PASSWORD on /api/state while keeping /api/health public', async () => {
    const { app: guardedApp } = createStudioApp({
      dbPath: ':memory:',
      mediaDir: tmpMediaDir,
      stepDelayMs: 0,
      accessPassword: 'super-secret-password',
    });

    const health = await request(guardedApp).get('/api/health');
    expect(health.status).toBe(200);

    const denied = await request(guardedApp).get('/api/state');
    expect(denied.status).toBe(401);

    const allowed = await request(guardedApp)
      .get('/api/state')
      .auth('admin', 'super-secret-password');
    expect(allowed.status).toBe(200);
    expect(allowed.body.agents).toHaveLength(5);
  });

  it('supports configuring YouTube Shorts OAuth credentials via API and returns Google authorizeUrl + redirectUri', async () => {
    const before = await request(app).get('/api/oauth/youtube_shorts/start');
    expect(before.status).toBe(200);
    expect(before.body.configured).toBe(false);
    expect(before.body.redirectUri).toContain('/api/oauth/youtube_shorts/callback');

    const save = await request(app).put('/api/connections/youtube_shorts').send({
      oauthClientId: '123456.apps.googleusercontent.com',
      oauthClientSecret: 'GOCSPX-test-secret',
    });
    expect(save.status).toBe(200);
    expect(save.body.oauthConfigured).toBe(true);

    const after = await request(app).get('/api/oauth/youtube_shorts/start');
    expect(after.status).toBe(200);
    expect(after.body.configured).toBe(true);
    expect(after.body.authorizeUrl).toContain('https://accounts.google.com/o/oauth2/v2/auth');
    expect(after.body.authorizeUrl).toContain('youtube.upload');
    expect(after.body.authorizeUrl).toContain('access_type=offline');
  });
});
