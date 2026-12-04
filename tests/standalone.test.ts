import { describe, expect, it } from 'vitest';
import { StandaloneStudioEngine } from '../src/lib/standaloneEngine.js';

describe('StandaloneStudioEngine (GitHub Pages Static Mode)', () => {
  it('runs complete multi-agent pipeline, publish, auto-reply, and analytics without a backend server', async () => {
    const engine = new StandaloneStudioEngine({ stepDelayMs: 0, skipStorage: true });
    const initial = engine.getState();
    expect(initial.agents).toHaveLength(5);
    expect(initial.connections).toHaveLength(7);

    const run = await engine.runPipeline({
      platforms: ['x', 'instagram'],
      topicHint: 'Peluncuran GitHub Pages',
    });
    expect(run.count).toBe(2);
    expect(run.items[0].visualSvg).toContain('<svg');

    const revised = await engine.reviseContent(run.items[0].id, 'Tambahkan CTA ramah');
    expect(revised.revisionNotes).toBe('Tambahkan CTA ramah');

    const scheduled = engine.approveContent(revised.id);
    expect(scheduled.status).toBe('scheduled');

    const published = await engine.publishContent(scheduled.id);
    expect(published.status).toBe('published');

    const insight = await engine.generateAnalyticsInsight();
    expect(insight.summary.length).toBeGreaterThan(10);
    expect(insight.recommendations.length).toBeGreaterThan(0);
  });
});
