import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createStudioApp } from '../server/app.js';

describe('Express REST API Endpoints', () => {
  const { app } = createStudioApp({ dbPath: ':memory:', stepDelayMs: 0, apiKey: '' });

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
});
