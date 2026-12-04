import { EventEmitter } from 'node:events';
import {
  PLATFORM_META,
  type AgentState,
  type ContentItem,
  type InteractionItem,
  type PlatformId,
  type StudioEvent,
  type StudioStateSnapshot,
  type VisualSpec,
} from '../../shared/types.js';
import { PlatformAdapterRegistry } from '../adapters/registry.js';
import { AIService } from '../ai/provider.js';
import { makeId, StudioRepository } from '../db/repository.js';
import { generatePixelCardSvg } from '../visuals/pixelCardGenerator.js';

export interface OrchestratorOptions {
  stepDelayMs?: number;
}

export class StudioOrchestrator extends EventEmitter {
  private pipelineRunning = false;
  private readonly stepDelayMs: number;

  constructor(
    public readonly repo: StudioRepository,
    public readonly ai: AIService,
    public readonly adapters: PlatformAdapterRegistry,
    opts?: OrchestratorOptions,
  ) {
    super();
    this.stepDelayMs = opts?.stepDelayMs ?? 450;
  }

  isPipelineRunning(): boolean {
    return this.pipelineRunning;
  }

  emitEvent(type: StudioEvent['type'], payload: unknown): void {
    const evt: StudioEvent = {
      type,
      payload,
      timestamp: new Date().toISOString(),
    };
    this.emit('studio_event', evt);
  }

  getSnapshot(): StudioStateSnapshot {
    const aiStatus = this.ai.getStatus();
    const clockMinutes = Number(this.repo.getSetting('studio_clock_minutes') ?? 555);
    const dayNumber = Number(this.repo.getSetting('day_number') ?? 1);
    const simulationSpeed = Number(this.repo.getSetting('simulation_speed') ?? 1);

    return {
      brand: this.repo.getBrand(),
      agents: this.repo.listAgents(),
      contents: this.repo.listContents(),
      connections: this.repo.listConnections(),
      interactions: this.repo.listInteractions(),
      analytics: this.repo.getAnalyticsSummary(),
      logs: this.repo.listLogs(60),
      ai: {
        ...aiStatus,
        studioClockMinutes: clockMinutes,
        dayNumber,
        simulationSpeed,
      },
      pipelineRunning: this.pipelineRunning,
    };
  }

  private async pause(ms = this.stepDelayMs): Promise<void> {
    if (ms <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private moveAndWork(
    role: AgentState['role'],
    zone: AgentState['zone'],
    status: AgentState['status'],
    thought: string,
    speechBubble: string | null,
    deltas?: { energy?: number; mood?: number; xp?: number; tasks?: number },
  ): AgentState {
    const agent = this.repo.getAgentByRole(role);
    const updated = this.repo.updateAgent(agent.id, {
      zone,
      status,
      currentThought: thought,
      speechBubble,
      energy: agent.energy + (deltas?.energy ?? 0),
      mood: agent.mood + (deltas?.mood ?? 0),
      xp: agent.xp + (deltas?.xp ?? 0),
      tasksCompleted: agent.tasksCompleted + (deltas?.tasks ?? 0),
    });
    this.emitEvent('agent_update', updated);
    return updated;
  }

  private logAndEmit(
    agent: AgentState | null,
    level: 'info' | 'success' | 'warning' | 'error',
    action: string,
    message: string,
  ): void {
    const log = this.repo.addLog(agent?.id ?? null, agent?.name ?? null, level, action, message);
    this.emitEvent('log_added', log);
  }

  sendAgentToCoffeeBreak(agentId: string): AgentState {
    const existing = this.repo.getAgentById(agentId);
    if (!existing) throw new Error(`Agent not found: ${agentId}`);
    const updated = this.repo.updateAgent(agentId, {
      zone: 'coffee_bar',
      status: 'resting',
      energy: Math.min(100, existing.energy + 35),
      mood: Math.min(100, existing.mood + 15),
      currentThought: 'Menyeruput kopi hangat untuk mengisi ulang energi kreatif!',
      speechBubble: 'Coffee break dulu ☕',
    });
    this.emitEvent('agent_update', updated);
    this.logAndEmit(
      updated,
      'info',
      'coffee_break',
      `${updated.name} beristirahat di Coffee Bar (Energi -> ${updated.energy}%).`,
    );
    return updated;
  }

  async runContentCycle(opts?: {
    platforms?: PlatformId[];
    topicHint?: string;
  }): Promise<ContentItem[]> {
    if (this.pipelineRunning) {
      throw new Error('Siklus AI Agent sedang berjalan, tunggu sebentar hingga selesai.');
    }

    this.pipelineRunning = true;
    this.emitEvent('pipeline_status', { running: true });

    const createdItems: ContentItem[] = [];

    try {
      const brand = this.repo.getBrand();
      const targetPlatforms: PlatformId[] =
        opts?.platforms && opts.platforms.length > 0
          ? opts.platforms
          : brand.activePlatforms.length > 0
            ? brand.activePlatforms.slice(0, 3)
            : ['x', 'instagram'];

      // 1. NARA — Trend Scout
      const nara = this.moveAndWork(
        'researcher',
        'research_desk',
        'working',
        `Memindai tren hangat untuk niche "${brand.niche}"...`,
        'Riset tren dimulai! 🔍',
      );
      this.logAndEmit(
        nara,
        'info',
        'trend_research',
        `Nara mulai meriset ${targetPlatforms.length} ide konten untuk ${targetPlatforms.map((p) => PLATFORM_META[p].shortName).join(', ')}.`,
      );
      await this.pause();

      const { ideas, usedProvider } = await this.ai.generateTrendIdeas(
        brand,
        targetPlatforms,
        opts?.topicHint,
      );

      this.moveAndWork(
        'researcher',
        'meeting_table',
        'chatting',
        `Menemukan ${ideas.length} ide konten via ${usedProvider === 'gemini' ? 'Gemini AI' : 'Demo Engine'}.`,
        `${ideas.length} ide segar siap! 💡`,
        { energy: -10, mood: +4, xp: +20, tasks: 1 },
      );
      await this.pause();

      for (let i = 0; i < targetPlatforms.length; i++) {
        const platform = targetPlatforms[i];
        const idea = ideas[i] ?? ideas[0];
        const meta = PLATFORM_META[platform];

        // 2. BIMA — Copywriter
        const bima = this.moveAndWork(
          'copywriter',
          'writer_desk',
          'working',
          `Menulis copy ${meta.displayName}: "${idea.topic}"...`,
          `Menulis ${meta.shortName}... ✍️`,
        );
        await this.pause();

        const { copy } = await this.ai.generatePlatformCopy(brand, idea, platform);
        this.moveAndWork(
          'copywriter',
          'design_easel',
          'chatting',
          `Draft ${meta.displayName} selesai, menyerahkan brief visual ke Sora.`,
          `Brief ${meta.shortName} ke Sora!`,
          { energy: -9, mood: +3, xp: +22, tasks: 1 },
        );

        // 3. SORA — Pixel Artist / Designer
        const sora = this.moveAndWork(
          'designer',
          'design_easel',
          'working',
          `Merancang kartu visual pixel ${meta.aspectRatio} untuk ${meta.displayName}...`,
          `Bikin visual ${meta.aspectRatio}! 🎨`,
        );
        await this.pause();

        const { visual } = await this.ai.generateVisualConcept(brand, idea.topic, copy.hook, platform);
        const visualSpec: VisualSpec = {
          ...visual,
          aspectRatio: meta.aspectRatio,
        };
        const visualSvg = generatePixelCardSvg(visualSpec, brand.name, platform);

        this.moveAndWork(
          'designer',
          'design_easel',
          'working',
          `Aset pixel-art ${meta.shortName} selesai dirender.`,
          'Kartu pixel beres! ✨',
          { energy: -9, mood: +5, xp: +24, tasks: 1 },
        );

        const now = new Date().toISOString();
        const contentId = makeId('cnt');
        const initialStatus = brand.autoApprove ? 'scheduled' : 'pending_approval';
        const autoScheduleTime = brand.autoApprove
          ? new Date(Date.now() + (i + 1) * 60_000 * 15).toISOString()
          : null;

        const item: ContentItem = {
          id: contentId,
          brandId: brand.id,
          platform,
          format: copy.format,
          topic: idea.topic,
          trendReason: idea.trendReason,
          viralScore: idea.viralScore,
          hook: copy.hook,
          caption: copy.caption,
          threadPosts: copy.threadPosts,
          videoScript: copy.videoScript,
          hashtags: copy.hashtags,
          visualSpec,
          visualSvg,
          status: initialStatus,
          revisionNotes: null,
          scheduledAt: autoScheduleTime,
          publishedAt: null,
          externalPostId: null,
          publishMode: this.repo.getConnection(platform).mode,
          createdBy: 'Nara, Bima & Sora',
          createdAt: now,
          updatedAt: now,
        };

        this.repo.createContent(item);
        createdItems.push(item);
        this.emitEvent('content_update', item);

        this.logAndEmit(
          sora,
          'success',
          'content_created',
          `Draft + Visual ${meta.displayName} "${idea.topic}" siap (${brand.autoApprove ? 'Auto-Scheduled' : 'Menunggu Approval'}).`,
        );
        void bima;
      }

      // 4. RAKA — Scheduler Review
      const raka = this.moveAndWork(
        'scheduler',
        'broadcast_terminal',
        'working',
        brand.autoApprove
          ? `Menjadwalkan ${createdItems.length} konten baru secara otomatis.`
          : `Memasukkan ${createdItems.length} paket konten ke Approval Queue.`,
        brand.autoApprove ? 'Jadwal aktif! 📅' : 'Siap direview! 📋',
        { energy: -6, mood: +4, xp: +18, tasks: 1 },
      );
      this.logAndEmit(
        raka,
        'info',
        'queue_updated',
        `Raka memperbarui antrean dengan ${createdItems.length} konten baru.`,
      );
      await this.pause();

      // Return agents to home zone or coffee break if tired
      for (const agent of this.repo.listAgents()) {
        if (agent.energy < 35) {
          this.sendAgentToCoffeeBreak(agent.id);
        } else {
          const rested = this.repo.updateAgent(agent.id, {
            zone: agent.homeZone,
            status: 'idle',
            speechBubble: null,
          });
          this.emitEvent('agent_update', rested);
        }
      }

      return createdItems;
    } finally {
      this.pipelineRunning = false;
      this.emitEvent('pipeline_status', { running: false });
      this.emitEvent('state_sync', this.getSnapshot());
    }
  }

  async reviseContent(contentId: string, feedback: string): Promise<ContentItem> {
    const existing = this.repo.getContent(contentId);
    if (!existing) throw new Error(`Konten tidak ditemukan: ${contentId}`);

    const brand = this.repo.getBrand();
    const meta = PLATFORM_META[existing.platform];

    const bima = this.moveAndWork(
      'copywriter',
      'writer_desk',
      'working',
      `Merevisi draft ${meta.displayName} berdasarkan masukan: "${feedback}"`,
      'Revisi sedang diproses ✍️',
    );
    await this.pause(this.stepDelayMs > 0 ? 300 : 0);

    const { copy } = await this.ai.generatePlatformCopy(
      brand,
      {
        topic: existing.topic,
        angle: feedback,
        trendReason: existing.trendReason,
        viralScore: existing.viralScore,
      },
      existing.platform,
      feedback,
    );

    const sora = this.moveAndWork(
      'designer',
      'design_easel',
      'working',
      `Menyegarkan visual ${meta.displayName} sesuai revisi terbaru...`,
      'Refresh desain! 🎨',
    );

    const { visual } = await this.ai.generateVisualConcept(
      brand,
      existing.topic,
      copy.hook,
      existing.platform,
    );
    const visualSpec: VisualSpec = { ...visual, aspectRatio: meta.aspectRatio };
    const visualSvg = generatePixelCardSvg(visualSpec, brand.name, existing.platform);

    const updated = this.repo.updateContent(contentId, {
      hook: copy.hook,
      caption: copy.caption,
      threadPosts: copy.threadPosts,
      videoScript: copy.videoScript,
      hashtags: copy.hashtags,
      visualSpec,
      visualSvg,
      revisionNotes: feedback,
      status: 'pending_approval',
    });

    this.moveAndWork(
      'copywriter',
      'writer_desk',
      'idle',
      'Revisi copy selesai dan dikembalikan ke Approval Queue.',
      'Revisi beres! ✅',
      { energy: -6, xp: +15, tasks: 1 },
    );
    this.moveAndWork(
      'designer',
      'design_easel',
      'idle',
      'Kartu visual diperbarui.',
      null,
      { energy: -5, xp: +12, tasks: 1 },
    );

    this.logAndEmit(
      bima,
      'success',
      'content_revised',
      `Bima & ${sora.name} merevisi konten ${meta.displayName} sesuai catatan pengguna.`,
    );
    this.emitEvent('content_update', updated);
    return updated;
  }

  approveAndSchedule(contentId: string, scheduledAt?: string): ContentItem {
    const existing = this.repo.getContent(contentId);
    if (!existing) throw new Error(`Konten tidak ditemukan: ${contentId}`);

    const targetSchedule =
      scheduledAt ?? new Date(Date.now() + 1000 * 60 * 30).toISOString();

    const updated = this.repo.updateContent(contentId, {
      status: 'scheduled',
      scheduledAt: targetSchedule,
    });

    const raka = this.moveAndWork(
      'scheduler',
      'broadcast_terminal',
      'working',
      `Menjadwalkan ${PLATFORM_META[existing.platform].displayName} pada ${new Date(targetSchedule).toLocaleTimeString('id-ID')}.`,
      'Terjadwal! 🗓️',
      { energy: -4, xp: +12, tasks: 1 },
    );
    this.logAndEmit(
      raka,
      'success',
      'content_scheduled',
      `Konten ${PLATFORM_META[existing.platform].displayName} disetujui dan dijadwalkan.`,
    );
    this.emitEvent('content_update', updated);
    return updated;
  }

  rejectContent(contentId: string): ContentItem {
    const existing = this.repo.getContent(contentId);
    if (!existing) throw new Error(`Konten tidak ditemukan: ${contentId}`);

    const updated = this.repo.updateContent(contentId, { status: 'rejected' });
    this.logAndEmit(
      null,
      'warning',
      'content_rejected',
      `Draft ${PLATFORM_META[existing.platform].displayName} "${existing.topic}" ditolak/diarsipkan.`,
    );
    this.emitEvent('content_update', updated);
    return updated;
  }

  async publishContentNow(contentId: string): Promise<ContentItem> {
    const existing = this.repo.getContent(contentId);
    if (!existing) throw new Error(`Konten tidak ditemukan: ${contentId}`);

    const connection = this.repo.getConnection(existing.platform);
    const token = this.repo.getConnectionToken(existing.platform);
    const adapter = this.adapters.get(existing.platform);

    const raka = this.moveAndWork(
      'scheduler',
      'broadcast_terminal',
      'working',
      `Mengirim konten ke adapter ${connection.displayName} (${connection.mode})...`,
      `Publishing ${PLATFORM_META[existing.platform].shortName}! 🚀`,
    );

    const result = await adapter.publish(existing, connection, token);
    const updated = this.repo.updateContent(contentId, {
      status: 'published',
      publishedAt: result.publishedAt,
      externalPostId: result.externalPostId,
      publishMode: result.mode,
    });

    this.moveAndWork(
      'scheduler',
      'broadcast_terminal',
      'idle',
      result.note,
      'Tayang! 🎉',
      { energy: -7, mood: +6, xp: +25, tasks: 1 },
    );

    this.logAndEmit(raka, 'success', 'content_published', result.note);
    this.emitEvent('content_update', updated);

    // Trigger simulated initial engagement & comments for simulation visibility
    await this.simulateIncomingEngagementForPost(updated.id);
    this.emitEvent('state_sync', this.getSnapshot());
    return updated;
  }

  async publishDueScheduled(): Promise<ContentItem[]> {
    const due = this.repo.listDueScheduledContents(new Date().toISOString());
    const published: ContentItem[] = [];
    for (const item of due) {
      try {
        const res = await this.publishContentNow(item.id);
        published.push(res);
      } catch (err) {
        this.logAndEmit(
          null,
          'error',
          'publish_failed',
          `Gagal mempublikasikan ${item.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return published;
  }

  async simulateIncomingEngagementForPost(contentId?: string): Promise<InteractionItem[]> {
    const contents = this.repo.listContents().filter((c) => c.status === 'published');
    if (contents.length === 0) return [];

    const target = contentId
      ? contents.find((c) => c.id === contentId)
      : contents[Math.floor(Math.random() * contents.length)];
    if (!target) return [];

    const adapter = this.adapters.get(target.platform);
    const brand = this.repo.getBrand();
    const { metrics, comments } = adapter.simulateEngagement(target);

    this.repo.upsertAnalytics({
      id: makeId('an'),
      ...metrics,
      recordedAt: new Date().toISOString(),
    });

    const mila = this.moveAndWork(
      'analyst',
      'analytics_lounge',
      'working',
      `Menerima ${comments.length} komentar baru di ${PLATFORM_META[target.platform].displayName}...`,
      'Ada komentar baru! 💬',
    );

    const createdInteractions: InteractionItem[] = [];
    for (const c of comments) {
      const { reply } = await this.ai.generateAutoReply(brand, target, c);
      const shouldAutoReply = brand.autoReply;
      const now = new Date().toISOString();

      const item: InteractionItem = {
        id: makeId('int'),
        contentId: target.id,
        platform: target.platform,
        authorName: c.authorName,
        authorHandle: c.authorHandle,
        message: c.message,
        sentiment: reply.sentiment,
        replyText: reply.replyText,
        status: shouldAutoReply ? 'replied' : 'pending',
        repliedByAgent: shouldAutoReply ? 'Mila' : null,
        createdAt: now,
        repliedAt: shouldAutoReply ? now : null,
      };
      this.repo.createInteraction(item);
      createdInteractions.push(item);
      this.emitEvent('interaction_update', item);
    }

    this.moveAndWork(
      'analyst',
      'analytics_lounge',
      'idle',
      brand.autoReply
        ? `Mila membalas otomatis ${createdInteractions.length} komentar & memperbarui grafik.`
        : `${createdInteractions.length} draft balasan siap ditinjau di Inbox.`,
      brand.autoReply ? 'Auto-reply terkirim! 💚' : 'Draft balasan siap!',
      { energy: -6, mood: +4, xp: +18, tasks: 1 },
    );

    this.logAndEmit(
      mila,
      'success',
      'engagement_processed',
      brand.autoReply
        ? `Mila membalas otomatis ${createdInteractions.length} komentar baru di ${PLATFORM_META[target.platform].displayName} & menyegarkan metrik.`
        : `Mila menyiapkan ${createdInteractions.length} draft balasan komentar untuk direview.`,
    );

    return createdInteractions;
  }

  async replyToInteraction(interactionId: string, customReplyText?: string): Promise<InteractionItem> {
    const existing = this.repo.getInteraction(interactionId);
    if (!existing) throw new Error(`Interaksi tidak ditemukan: ${interactionId}`);

    const post = this.repo.getContent(existing.contentId);
    const brand = this.repo.getBrand();
    let finalReply = customReplyText?.trim() || existing.replyText || '';

    if (!finalReply && post) {
      const { reply } = await this.ai.generateAutoReply(brand, post, existing);
      finalReply = reply.replyText;
    }

    const connection = this.repo.getConnection(existing.platform);
    const token = this.repo.getConnectionToken(existing.platform);
    const adapter = this.adapters.get(existing.platform);
    await adapter.replyToComment(existing, finalReply, connection, token);

    const updated = this.repo.updateInteraction(interactionId, {
      replyText: finalReply,
      status: 'replied',
      repliedByAgent: customReplyText ? 'User + Mila' : 'Mila',
      repliedAt: new Date().toISOString(),
    });

    const mila = this.moveAndWork(
      'analyst',
      'analytics_lounge',
      'idle',
      `Balasan ke ${existing.authorHandle} terkirim.`,
      'Balasan terkirim! 💬',
      { energy: -3, xp: +10, tasks: 1 },
    );

    this.logAndEmit(
      mila,
      'success',
      'interaction_replied',
      `Balasan ke ${existing.authorHandle} di ${PLATFORM_META[existing.platform].displayName} terkirim.`,
    );
    this.emitEvent('interaction_update', updated);
    return updated;
  }

  async generateAnalyticsInsight(): Promise<{
    summary: string;
    recommendations: string[];
    bestPlatform: string;
    generatedAt: string;
  }> {
    const brand = this.repo.getBrand();
    const summary = this.repo.getAnalyticsSummary();

    const mila = this.moveAndWork(
      'analyst',
      'analytics_lounge',
      'working',
      'Menganalisis performa lintas platform untuk menyusun rekomendasi pertumbuhan...',
      'Meracik insight... 📊',
    );

    const { insight } = await this.ai.generateAnalyticsInsight(brand, summary);
    const stored = {
      ...insight,
      generatedAt: new Date().toISOString(),
    };
    this.repo.setSetting('latest_analytics_insight', JSON.stringify(stored));

    this.moveAndWork(
      'analyst',
      'analytics_lounge',
      'idle',
      `Insight terbaru selesai: platform terbaik adalah ${stored.bestPlatform}.`,
      'Insight baru siap! 🌟',
      { energy: -5, mood: +5, xp: +16, tasks: 1 },
    );
    this.logAndEmit(
      mila,
      'success',
      'analytics_insight',
      `Mila merilis laporan insight analitik terbaru (Best Platform: ${stored.bestPlatform}).`,
    );
    this.emitEvent('state_sync', this.getSnapshot());
    return stored;
  }

  tickStudioClock(minutesDelta = 15): { studioClockMinutes: number; dayNumber: number } {
    const currentMin = Number(this.repo.getSetting('studio_clock_minutes') ?? 555);
    let dayNumber = Number(this.repo.getSetting('day_number') ?? 1);
    let nextMin = currentMin + minutesDelta;
    if (nextMin >= 1440) {
      nextMin = nextMin % 1440;
      dayNumber += 1;
    }
    this.repo.setSetting('studio_clock_minutes', String(nextMin));
    this.repo.setSetting('day_number', String(dayNumber));

    // Gently recover resting/idle agents' energy over studio time
    for (const agent of this.repo.listAgents()) {
      if (agent.status === 'resting' && agent.energy < 100) {
        const nextEnergy = Math.min(100, agent.energy + 12);
        const doneResting = nextEnergy >= 85;
        const updated = this.repo.updateAgent(agent.id, {
          energy: nextEnergy,
          mood: Math.min(100, agent.mood + 5),
          status: doneResting ? 'idle' : 'resting',
          zone: doneResting ? agent.homeZone : 'coffee_bar',
          speechBubble: doneResting ? 'Energi penuh lagi! ⚡' : 'Menikmati kopi ☕',
        });
        this.emitEvent('agent_update', updated);
      } else if (agent.status === 'idle' && agent.energy < 100) {
        const updated = this.repo.updateAgent(agent.id, {
          energy: Math.min(100, agent.energy + 3),
        });
        this.emitEvent('agent_update', updated);
      }
    }

    const payload = { studioClockMinutes: nextMin, dayNumber };
    this.emitEvent('clock_tick', payload);
    return payload;
  }
}
