import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {
  PLATFORM_META,
  type AgentState,
  type ContentItem,
  type InteractionItem,
  type MediaAsset,
  type PlatformId,
  type PublishJob,
  type StudioEvent,
  type StudioStateSnapshot,
  type TikTokPostOptions,
  type VideoTransformOptions,
  type VisualSpec,
} from '../../shared/types.js';
import { PlatformAdapterRegistry } from '../adapters/registry.js';
import { AIService } from '../ai/provider.js';
import { refreshTikTokAccessToken, refreshYouTubeAccessToken } from '../auth/oauth.js';
import { makeId, StudioRepository } from '../db/repository.js';
import {
  checkFfmpegAvailable,
  extractThumbnail,
  getMediaDir,
  probeMedia,
} from '../video/ffmpegUtils.js';
import { generateShortVideoFromScript } from '../video/generator.js';
import { transformVideoAsset } from '../video/processor.js';
import { generatePixelCardSvg } from '../visuals/pixelCardGenerator.js';

export interface OrchestratorOptions {
  stepDelayMs?: number;
  mediaDir?: string;
}

export class StudioOrchestrator extends EventEmitter {
  private pipelineRunning = false;
  private duePublishRunning = false;
  private ffmpegAvailable = false;
  private readonly stepDelayMs: number;
  public readonly mediaDir: string;

  constructor(
    public readonly repo: StudioRepository,
    public readonly ai: AIService,
    public readonly adapters: PlatformAdapterRegistry,
    opts?: OrchestratorOptions,
  ) {
    super();
    this.stepDelayMs = opts?.stepDelayMs ?? 450;
    this.mediaDir = getMediaDir(opts?.mediaDir);
    void checkFfmpegAvailable().then((ok) => {
      this.ffmpegAvailable = ok;
    });
  }

  async ensureFfmpegStatus(): Promise<boolean> {
    if (this.ffmpegAvailable) return true;
    this.ffmpegAvailable = await checkFfmpegAvailable();
    return this.ffmpegAvailable;
  }

  triggerFfmpegCheckInBackground(): void {
    if (this.ffmpegAvailable) return;
    void checkFfmpegAvailable().then((ok) => {
      this.ffmpegAvailable = ok;
    });
  }

  isFfmpegAvailable(): boolean {
    return this.ffmpegAvailable;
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
    const publicBaseUrl =
      this.repo.getSetting('public_base_url') ?? process.env.PUBLIC_BASE_URL ?? '';

    return {
      brand: this.repo.getBrand(),
      agents: this.repo.listAgents(),
      contents: this.repo.listContents({ limit: 45, includeSvgLimit: 10 }),
      connections: this.repo.listConnections(),
      interactions: this.repo.listInteractions(),
      analytics: this.repo.getAnalyticsSummary(),
      logs: this.repo.listLogs(60),
      mediaAssets: this.repo.listMediaAssets(),
      publishJobs: this.repo.listPublishJobs(60),
      ai: {
        ...aiStatus,
        studioClockMinutes: clockMinutes,
        dayNumber,
        simulationSpeed,
        ffmpegAvailable: this.ffmpegAvailable,
        publicBaseUrl,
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

  async registerUploadedVideo(opts: {
    filename: string;
    originalName: string;
    mimeType: string;
  }): Promise<MediaAsset> {
    const fullPath = path.join(this.mediaDir, opts.filename);
    const id = makeId('vid');
    const thumbFilename = `${id}-thumb.png`;
    const thumbPath = path.join(this.mediaDir, thumbFilename);

    const ffmpegOk = await this.ensureFfmpegStatus();
    let probe = {
      durationSec: 15,
      width: 1080,
      height: 1920,
      aspectRatio: '9:16',
      hasAudio: true,
      sizeBytes: 0,
    };
    let hasThumb = false;

    if (ffmpegOk) {
      probe = await probeMedia(fullPath);
      hasThumb = await extractThumbnail(fullPath, thumbPath);
    }

    const asset: MediaAsset = {
      id,
      filename: opts.filename,
      url: `/api/media/${encodeURIComponent(opts.filename)}`,
      originalName: opts.originalName,
      mimeType: opts.mimeType || 'video/mp4',
      sizeBytes: probe.sizeBytes,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      aspectRatio: probe.aspectRatio,
      hasAudio: probe.hasAudio,
      sourceType: 'upload',
      parentAssetId: null,
      thumbnailUrl: hasThumb ? `/api/media/${encodeURIComponent(thumbFilename)}` : null,
      createdAt: new Date().toISOString(),
    };

    this.repo.createMediaAsset(asset, hasThumb ? thumbFilename : null);
    const sora = this.moveAndWork(
      'designer',
      'design_easel',
      'idle',
      `Video "${asset.originalName}" (${asset.width}x${asset.height}, ${asset.durationSec}s) siap diolah & disebar.`,
      'Video siap! 🎬',
      { xp: +10, tasks: 1 },
    );
    this.logAndEmit(
      sora,
      'success',
      'video_uploaded',
      `Video "${asset.originalName}" diunggah (${asset.aspectRatio}, ${asset.durationSec}s).`,
    );
    this.emitEvent('media_update', asset);
    return asset;
  }

  async transformVideo(mediaId: string, options: VideoTransformOptions): Promise<MediaAsset> {
    const source = this.repo.getMediaAsset(mediaId);
    if (!source) throw new Error(`Media asset tidak ditemukan: ${mediaId}`);

    const sora = this.moveAndWork(
      'designer',
      'design_easel',
      'working',
      `Mengonversi video "${source.originalName}" ke ${options.targetAspect} via FFmpeg...`,
      'Render FFmpeg... 🎞️',
    );

    const { asset, thumbnailFilename } = await transformVideoAsset(source, options, this.mediaDir);
    this.repo.createMediaAsset(asset, thumbnailFilename);

    this.moveAndWork(
      'designer',
      'design_easel',
      'idle',
      `Video hasil transformasi (${asset.width}x${asset.height}, ${asset.durationSec}s) selesai!`,
      'Video siap! ✨',
      { energy: -8, xp: +22, tasks: 1 },
    );
    this.logAndEmit(
      sora,
      'success',
      'video_transformed',
      `Sora merender ulang "${source.originalName}" -> ${asset.aspectRatio} (${asset.durationSec}s).`,
    );
    this.emitEvent('media_update', asset);
    return asset;
  }

  async generateShortVideo(opts: {
    contentId?: string;
    topic?: string;
    includeVoiceover?: boolean;
  }): Promise<{ asset: MediaAsset; contentId?: string }> {
    const brand = this.repo.getBrand();
    let topic = opts.topic?.trim() || `${brand.contentPillars[0] || brand.niche}`;
    let scenes = opts.contentId ? this.repo.getContent(opts.contentId)?.videoScript ?? [] : [];

    if (opts.contentId) {
      const linked = this.repo.getContent(opts.contentId);
      if (linked) {
        topic = linked.topic;
        scenes = linked.videoScript;
      }
    }

    if (scenes.length === 0) {
      const { ideas } = await this.ai.generateTrendIdeas(brand, ['tiktok'], topic);
      const { copy } = await this.ai.generatePlatformCopy(brand, ideas[0], 'tiktok');
      topic = ideas[0].topic;
      scenes = copy.videoScript;
    }

    const sora = this.moveAndWork(
      'designer',
      'design_easel',
      'working',
      `Merender video pendek 9:16 MP4 untuk "${topic}" (pixel-art + subtitle + audio)...`,
      'Render MP4 9:16! 🎬',
    );

    const { asset, thumbnailFilename } = await generateShortVideoFromScript({
      brand,
      topic,
      scenes,
      includeVoiceover: opts.includeVoiceover,
      mediaDir: this.mediaDir,
    });
    this.repo.createMediaAsset(asset, thumbnailFilename);

    if (opts.contentId && this.repo.getContent(opts.contentId)) {
      const updated = this.repo.updateContent(opts.contentId, { mediaAssetId: asset.id });
      this.emitEvent('content_update', updated);
    }

    this.moveAndWork(
      'designer',
      'design_easel',
      'idle',
      `Video MP4 9:16 (${asset.durationSec}s) siap diputar & disebar!`,
      'MP4 9:16 jadi! 🎉',
      { energy: -10, mood: +6, xp: +30, tasks: 1 },
    );
    this.logAndEmit(
      sora,
      'success',
      'short_video_generated',
      `Sora merender video pendek MP4 9:16 "${asset.originalName}" (${asset.durationSec}s).`,
    );
    this.emitEvent('media_update', asset);
    return { asset, contentId: opts.contentId };
  }

  async distributeVideoToPlatforms(opts: {
    mediaAssetId: string;
    platforms: PlatformId[];
    topicHint?: string;
    publishNow?: boolean;
    actionMode?: 'approval' | 'schedule' | 'publish_now';
    scheduledAt?: string;
    tiktokOptions?: TikTokPostOptions;
    briefHint?: string;
    extraHashtags?: string[];
    ctaFooter?: string;
    accountId?: string | null;
    accountHandle?: string | null;
    publishMode?: 'simulation' | 'live';
  }): Promise<{ contents: ContentItem[]; jobs: PublishJob[] }> {
    const media = this.repo.getMediaAsset(opts.mediaAssetId);
    if (!media) throw new Error(`Media asset tidak ditemukan: ${opts.mediaAssetId}`);
    if (opts.platforms.length === 0) throw new Error('Pilih minimal 1 platform target.');

    const mode: 'approval' | 'schedule' | 'publish_now' =
      opts.actionMode ?? (opts.publishNow ? 'publish_now' : 'schedule');
    const brand = this.repo.getBrand();
    const topicBase = opts.topicHint?.trim() || media.originalName.replace(/\.[^.]+$/, '');
    const contents: ContentItem[] = [];
    const jobs: PublishJob[] = [];

    const bima = this.moveAndWork(
      'copywriter',
      'writer_desk',
      'working',
      `Menulis judul, caption & hashtag video "${topicBase}" untuk ${opts.platforms.length} platform...`,
      'Copy video siap! ✍️',
    );

    for (let i = 0; i < opts.platforms.length; i++) {
      const platform = opts.platforms[i];
      const meta = PLATFORM_META[platform];
      const brief = opts.briefHint?.trim();
      const idea = {
        topic: topicBase,
        angle: `Video ${media.aspectRatio} berdurasi ${media.durationSec} detik untuk ${meta.displayName}${brief ? `. Gaya caption: ${brief}` : ''}`,
        trendReason: `Konten video native di ${meta.displayName} mendapatkan distribusi organik tertinggi.`,
        viralScore: 90,
      };
      const { copy } = await this.ai.generatePlatformCopy(brand, idea, platform);
      const { visual } = await this.ai.generateVisualConcept(brand, topicBase, copy.hook, platform);
      const visualSpec: VisualSpec = { ...visual, aspectRatio: meta.aspectRatio };
      const visualSvg = generatePixelCardSvg(visualSpec, brand.name, platform);

      let caption = copy.caption;
      const cta = opts.ctaFooter?.trim();
      if (cta && !caption.includes(cta)) caption = `${caption.trimEnd()}\n\n${cta}`;
      const hashtags = [...copy.hashtags];
      for (const tag of opts.extraHashtags ?? []) {
        const norm = tag.startsWith('#') ? tag : `#${tag}`;
        if (!hashtags.some((h) => h.toLowerCase() === norm.toLowerCase())) hashtags.push(norm);
      }

      const now = new Date().toISOString();
      const scheduledAt =
        mode === 'schedule'
          ? opts.scheduledAt ?? new Date(Date.now() + (i + 1) * 15 * 60_000).toISOString()
          : null;

      const content: ContentItem = {
        id: makeId('cnt'),
        brandId: brand.id,
        accountId: opts.accountId ?? null,
        accountHandle: opts.accountHandle ?? null,
        platform,
        format: 'short_video',
        topic: topicBase,
        trendReason: idea.trendReason,
        viralScore: idea.viralScore,
        hook: copy.hook,
        caption,
        threadPosts: copy.threadPosts,
        videoScript: copy.videoScript,
        hashtags,
        visualSpec,
        visualSvg,
        mediaAssetId: media.id,
        status: mode === 'approval' ? 'pending_approval' : 'scheduled',
        revisionNotes: null,
        scheduledAt,
        publishedAt: null,
        externalPostId: null,
        publishMode: opts.publishMode ?? this.repo.getConnection(platform).mode,
        createdBy: opts.accountHandle ? `ClipOps (${opts.accountHandle})` : 'Bima, Sora & Raka (Video Studio)',
        createdAt: now,
        updatedAt: now,
      };

      this.repo.createContent(content);
      this.emitEvent('content_update', content);

      if (mode === 'publish_now') {
        const { content: pubContent, job } = await this.publishContentWithJob(
          content.id,
          undefined,
          platform === 'tiktok' ? opts.tiktokOptions : undefined,
        );
        contents.push(pubContent);
        jobs.push(job);
      } else {
        contents.push(content);
      }
    }

    this.moveAndWork(
      'copywriter',
      'writer_desk',
      'idle',
      `Copy video untuk ${opts.platforms.length} platform selesai!`,
      null,
      { energy: -8, xp: +20, tasks: 1 },
    );
    this.logAndEmit(
      bima,
      'success',
      'video_distributed',
      mode === 'publish_now'
        ? `Video "${media.originalName}" disebar ke ${opts.platforms.length} platform.`
        : mode === 'approval'
          ? `Video "${media.originalName}" masuk Approval Queue untuk ${opts.platforms.length} platform.`
          : `Video "${media.originalName}" dijadwalkan untuk ${opts.platforms.length} platform.`,
    );
    this.emitEvent('state_sync', this.getSnapshot());
    return { contents, jobs };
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
        this.moveAndWork(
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
          mediaAssetId: null,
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

  async publishContentWithJob(
    contentId: string,
    existingJobId?: string,
    tiktokOptions?: TikTokPostOptions,
  ): Promise<{ content: ContentItem; job: PublishJob }> {
    const existing = this.repo.getContent(contentId);
    if (!existing) throw new Error(`Konten tidak ditemukan: ${contentId}`);

    const clipperAccount = existing.accountId
      ? this.repo.getClipperAccount(existing.accountId)
      : undefined;
    const baseConnection = this.repo.getConnection(existing.platform);
    const baseSecrets = this.repo.getConnectionSecrets(existing.platform);

    const connection = clipperAccount
      ? {
          ...baseConnection,
          mode: clipperAccount.mode,
          handle: clipperAccount.handle,
          accountId: clipperAccount.externalAccountId,
          publishTarget: clipperAccount.publishTarget,
          hasCredentials: clipperAccount.hasCredentials,
        }
      : baseConnection;

    const accSecrets = clipperAccount
      ? this.repo.getClipperAccountSecrets(clipperAccount.id)
      : null;
    const globalOAuth =
      existing.platform === 'youtube_shorts' || existing.platform === 'tiktok'
        ? this.repo.getGlobalOAuthAppCreds(existing.platform)
        : null;

    const secrets = clipperAccount && accSecrets
      ? {
          accessToken: accSecrets.accessToken,
          refreshToken: accSecrets.refreshToken,
          oauthClientId: globalOAuth?.clientId || baseSecrets.oauthClientId,
          oauthClientSecret: globalOAuth?.clientSecret || baseSecrets.oauthClientSecret,
          accountId: accSecrets.accountId || clipperAccount.externalAccountId,
          publishTarget: accSecrets.publishTarget,
        }
      : baseSecrets;

    const adapter = this.adapters.get(existing.platform);
    let mediaAsset = existing.mediaAssetId
      ? this.repo.getMediaAsset(existing.mediaAssetId) ?? null
      : null;
    let mediaFilePath = mediaAsset ? path.join(this.mediaDir, mediaAsset.filename) : null;
    const publicBaseUrl =
      this.repo.getSetting('public_base_url') ?? process.env.PUBLIC_BASE_URL ?? '';

    const now = new Date().toISOString();
    let job: PublishJob;
    if (existingJobId && this.repo.getPublishJob(existingJobId)) {
      const prev = this.repo.getPublishJob(existingJobId)!;
      job = this.repo.updatePublishJob(existingJobId, {
        status: 'uploading',
        progressPct: 10,
        errorMessage: null,
        retryCount: prev.retryCount + 1,
      });
    } else {
      job = this.repo.createPublishJob({
        id: makeId('job'),
        contentId: existing.id,
        mediaAssetId: mediaAsset?.id ?? null,
        accountId: clipperAccount?.id ?? existing.accountId ?? null,
        platform: existing.platform,
        mode: connection.mode,
        status: 'uploading',
        progressPct: 10,
        externalPostId: null,
        permalink: null,
        errorMessage: null,
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      });
    }
    this.emitEvent('job_update', job);

    const raka = this.moveAndWork(
      'scheduler',
      'broadcast_terminal',
      'working',
      `Mengunggah konten ke ${connection.displayName} ${connection.handle} (${connection.mode})...`,
      `Publishing ${PLATFORM_META[existing.platform].shortName}! 🚀`,
    );

    try {
      // Auto-render 9:16 MP4 short when publishing Live to video-only platforms without an attached MP4
      const needsVideoForLive =
        connection.mode === 'live' &&
        (existing.platform === 'youtube_shorts' || existing.platform === 'tiktok');
      const hasValidVideoFile = Boolean(mediaFilePath && fs.existsSync(mediaFilePath));

      if (needsVideoForLive && !hasValidVideoFile) {
        const ffmpegReady = await this.ensureFfmpegStatus();
        if (ffmpegReady) {
          this.logAndEmit(
            raka,
            'info',
            'auto_render_short',
            `Konten "${existing.topic}" belum memiliki MP4 — Sora otomatis merender video 9:16 sebelum upload ke ${connection.displayName}...`,
          );
          const generated = await this.generateShortVideo({
            contentId: existing.id,
            topic: existing.topic,
            includeVoiceover: true,
          });
          mediaAsset = generated.asset;
          mediaFilePath = path.join(this.mediaDir, mediaAsset.filename);
          job = this.repo.updatePublishJob(job.id, {
            mediaAssetId: mediaAsset.id,
            progressPct: 20,
          });
          this.emitEvent('job_update', job);
        }
      }

      let effectiveToken = secrets.accessToken;
      if (
        existing.platform === 'youtube_shorts' &&
        connection.mode === 'live' &&
        secrets.refreshToken
      ) {
        try {
          effectiveToken = await refreshYouTubeAccessToken(secrets.refreshToken, {
            clientId: secrets.oauthClientId,
            clientSecret: secrets.oauthClientSecret,
          });
          if (clipperAccount) {
            this.repo.updateClipperAccount(clipperAccount.id, { accessToken: effectiveToken });
          } else {
            this.repo.updateConnection('youtube_shorts', { accessToken: effectiveToken });
          }
        } catch (refreshErr) {
          console.warn('[Orchestrator] YouTube token refresh skipped:', refreshErr);
        }
      } else if (
        existing.platform === 'tiktok' &&
        connection.mode === 'live' &&
        secrets.refreshToken
      ) {
        try {
          const refreshed = await refreshTikTokAccessToken(secrets.refreshToken, {
            clientId: secrets.oauthClientId,
            clientSecret: secrets.oauthClientSecret,
          });
          effectiveToken = refreshed.accessToken;
          if (clipperAccount) {
            this.repo.updateClipperAccount(clipperAccount.id, {
              accessToken: refreshed.accessToken,
              ...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
            });
          } else {
            this.repo.updateConnection('tiktok', {
              accessToken: refreshed.accessToken,
              ...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
            });
          }
        } catch (refreshErr) {
          console.warn('[Orchestrator] TikTok token refresh skipped:', refreshErr);
        }
      }

      const result = await adapter.publish(existing, connection, effectiveToken, {
        mediaAsset,
        mediaFilePath,
        accountId: secrets.accountId,
        publishTarget: secrets.publishTarget,
        publicBaseUrl,
        tiktokOptions,
        onProgress: (pct) => {
          job = this.repo.updatePublishJob(job.id, {
            status: pct >= 80 && pct < 100 ? 'processing' : 'uploading',
            progressPct: pct,
          });
          this.emitEvent('job_update', job);
        },
      });

      job = this.repo.updatePublishJob(job.id, {
        status: 'published',
        mode: result.mode,
        progressPct: 100,
        externalPostId: result.externalPostId,
        permalink: result.permalink,
        errorMessage: null,
      });
      this.emitEvent('job_update', job);

      const updated = this.repo.updateContent(contentId, {
        status: 'published',
        publishedAt: result.publishedAt,
        externalPostId: result.externalPostId,
        publishMode: result.mode,
        revisionNotes: null,
      });

      this.moveAndWork(
        'scheduler',
        'broadcast_terminal',
        'idle',
        result.note,
        'Tayang! 🎉',
        { energy: -7, mood: +6, xp: +25, tasks: 1 },
      );

      this.logAndEmit(
        raka,
        'success',
        'content_published',
        clipperAccount ? `[${clipperAccount.handle}] ${result.note}` : result.note,
      );
      this.emitEvent('content_update', updated);

      if (!clipperAccount) {
        await this.simulateIncomingEngagementForPost(updated.id);
      }
      this.emitEvent('state_sync', this.getSnapshot());
      return { content: updated, job };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      job = this.repo.updatePublishJob(job.id, {
        status: 'failed',
        errorMessage: msg,
      });
      this.emitEvent('job_update', job);
      const noted = this.repo.updateContent(contentId, {
        revisionNotes: `Gagal publish: ${msg}`,
      });
      this.emitEvent('content_update', noted);
      this.logAndEmit(
        raka,
        'error',
        'publish_failed',
        `Upload ke ${connection.displayName} ${connection.handle} gagal: ${msg}`,
      );
      this.moveAndWork('scheduler', 'broadcast_terminal', 'idle', `Gagal: ${msg}`, 'Cek error! ⚠️');
      throw err;
    }
  }

  async publishContentNow(contentId: string): Promise<ContentItem> {
    const { content } = await this.publishContentWithJob(contentId);
    return content;
  }

  async retryPublishJob(jobId: string): Promise<{ content: ContentItem; job: PublishJob }> {
    const job = this.repo.getPublishJob(jobId);
    if (!job) throw new Error(`Publish job tidak ditemukan: ${jobId}`);
    return this.publishContentWithJob(job.contentId, job.id);
  }

  async publishDueScheduled(): Promise<ContentItem[]> {
    if (this.duePublishRunning) return [];
    this.duePublishRunning = true;
    try {
      // Fetch up to 6 due items so we can skip paused accounts and publish 1 active item per tick
      const due = this.repo.listDueScheduledContents(new Date().toISOString(), 6);
      const published: ContentItem[] = [];
      for (const item of due) {
        if (item.accountId) {
          const acc = this.repo.getClipperAccount(item.accountId);
          if (acc?.paused) continue;
        }
        try {
          const res = await this.publishContentNow(item.id);
          published.push(res);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          // Backoff +15 minutes so failing items never hammer APIs every 10 seconds
          const nextAttempt = new Date(Date.now() + 15 * 60_000).toISOString();
          const backedOff = this.repo.updateContent(item.id, {
            scheduledAt: nextAttempt,
            revisionNotes: `Gagal auto-publish (coba lagi 15m): ${msg}`,
          });
          this.emitEvent('content_update', backedOff);
          this.logAndEmit(
            null,
            'error',
            'publish_failed',
            `Gagal mempublikasikan ${item.accountHandle || item.id} (dijadwalkan ulang +15m): ${msg}`,
          );
        }
        break;
      }
      return published;
    } finally {
      this.duePublishRunning = false;
    }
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
