import { describe, expect, it } from 'vitest';
import { PlatformAdapterRegistry } from '../server/adapters/registry.js';
import { StudioOrchestrator } from '../server/agents/orchestrator.js';
import { AIService } from '../server/ai/provider.js';
import { createDatabase } from '../server/db/database.js';
import { StudioRepository } from '../server/db/repository.js';

describe('StudioOrchestrator End-to-End Multi-Agent Lifecycle', () => {
  it('runs ideation -> copy -> pixel visual -> revision -> approval -> publish -> auto-reply -> analytics', async () => {
    const db = createDatabase(':memory:');
    const repo = new StudioRepository(db);
    const ai = new AIService({ apiKey: '' });
    const adapters = new PlatformAdapterRegistry();
    const orchestrator = new StudioOrchestrator(repo, ai, adapters, { stepDelayMs: 0 });

    const beforeAgents = repo.listAgents();
    const initialNaraTasks = beforeAgents.find((a) => a.role === 'researcher')!.tasksCompleted;

    // 1. Run multi-agent cycle for X & TikTok
    const created = await orchestrator.runContentCycle({
      platforms: ['x', 'tiktok'],
      topicHint: 'Tips kerja cozy di kafe',
    });
    expect(created).toHaveLength(2);
    expect(created[0].status).toBe('pending_approval');
    expect(created[0].visualSvg).toContain('<svg');
    expect(created[1].videoScript.length).toBeGreaterThan(0);

    // Verify Nara gained tasks & XP
    const afterNara = repo.getAgentByRole('researcher');
    expect(afterNara.tasksCompleted).toBe(initialNaraTasks + 1);

    // 2. Request AI revision on X draft
    const revised = await orchestrator.reviseContent(created[0].id, 'Tambahkan ajakan ngopi sore');
    expect(revised.revisionNotes).toBe('Tambahkan ajakan ngopi sore');
    expect(revised.caption).toContain('ajakan ngopi sore');

    // 3. Approve & schedule, then publish now
    const scheduled = orchestrator.approveAndSchedule(revised.id);
    expect(scheduled.status).toBe('scheduled');
    expect(scheduled.scheduledAt).toBeTruthy();

    const published = await orchestrator.publishContentNow(revised.id);
    expect(published.status).toBe('published');
    expect(published.externalPostId).toContain('sim_x_');

    // 4. Verify Mila auto-replied to simulated comments & updated analytics
    const interactions = repo.listInteractions().filter((i) => i.contentId === published.id);
    expect(interactions.length).toBeGreaterThan(0);
    expect(interactions.every((i) => i.status === 'replied' && i.repliedByAgent === 'Mila')).toBe(
      true,
    );

    const insight = await orchestrator.generateAnalyticsInsight();
    expect(insight.summary.length).toBeGreaterThan(15);
    expect(insight.recommendations.length).toBeGreaterThan(0);

    // 5. Verify Coffee Break restores agent energy
    const fatigued = repo.updateAgent(afterNara.id, { energy: 40 });
    expect(fatigued.energy).toBe(40);
    const rested = orchestrator.sendAgentToCoffeeBreak(afterNara.id);
    expect(rested.zone).toBe('coffee_bar');
    expect(rested.energy).toBe(75);
  });
});
