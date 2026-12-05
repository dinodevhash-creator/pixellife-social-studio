import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { ContentItem } from '../shared/types.js';
import { createStudioApp } from '../server/app.js';

function makeHeavyContent(idx: number, status: ContentItem['status']): ContentItem {
  const now = new Date(Date.now() + idx * 1000).toISOString();
  return {
    id: `cnt_perf_${idx}`,
    brandId: 'default-brand',
    platform: 'tiktok',
    format: 'short_video',
    topic: `Topic ${idx}`,
    trendReason: 'Perf test',
    viralScore: 85,
    hook: 'Hook',
    caption: `Caption #${idx}`,
    threadPosts: [],
    videoScript: [],
    hashtags: ['#PixelLife'],
    visualSpec: {
      theme: 'terracotta_warm',
      headline: `Card ${idx}`,
      subheadline: 'Sub',
      badgeText: 'TT',
      mascotIcon: 'camera',
      aspectRatio: '9:16',
      ctaText: 'Go',
      accentColor: '#0F766E',
    },
    visualSvg: `<svg>${'x'.repeat(18_000)}</svg>`, // ~18KB each (simulating real pixel SVG)
    mediaAssetId: null,
    status,
    revisionNotes: null,
    scheduledAt: status === 'scheduled' ? now : null,
    publishedAt: status === 'published' ? now : null,
    externalPostId: status === 'published' ? `ext_${idx}` : null,
    publishMode: 'simulation',
    createdBy: 'perf-test',
    createdAt: now,
    updatedAt: now,
  };
}

describe('Snapshot & Analytics Performance Optimization', () => {
  it('caps /api/state contents payload size even with 120+ heavy SVG rows while keeping SQL analytics counts exact', async () => {
    const { app, repo } = createStudioApp({ dbPath: ':memory:', stepDelayMs: 0 });
    const initialAnalytics = repo.getAnalyticsSummary();

    for (let i = 0; i < 60; i++) repo.createContent(makeHeavyContent(i, 'pending_approval'));
    for (let i = 60; i < 100; i++) repo.createContent(makeHeavyContent(i, 'published'));
    for (let i = 100; i < 120; i++) repo.createContent(makeHeavyContent(i, 'scheduled'));

    const res = await request(app).get('/api/state');
    expect(res.status).toBe(200);
    // Bounded snapshot (<= 45 items) and compact JSON (< 600KB instead of > 2.2MB)
    expect(res.body.contents.length).toBeLessThanOrEqual(45);
    const jsonBytes = Buffer.byteLength(JSON.stringify(res.body), 'utf8');
    expect(jsonBytes).toBeLessThan(600_000);

    // SQL COUNT(*) totals reflect ALL rows across entire database accurately
    expect(res.body.analytics.pendingApprovalCount).toBe(
      initialAnalytics.pendingApprovalCount + 60,
    );
    expect(res.body.analytics.publishedCount).toBe(initialAnalytics.publishedCount + 40);
    expect(res.body.analytics.scheduledCount).toBe(initialAnalytics.scheduledCount + 20);
  });
});
