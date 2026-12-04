import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type AgentState,
  type AnalyticsSnapshot,
  type AnalyticsSummary,
  type BrandProfile,
  type ContentItem,
  type ContentStatus,
  type InteractionItem,
  type PlatformConnection,
  type PlatformId,
  type PublishMode,
} from '../../shared/types.js';

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

export class StudioRepository {
  constructor(private readonly db: DatabaseSync) {}

  getBrand(): BrandProfile {
    const row = this.db
      .prepare('SELECT * FROM brand_profiles WHERE id = ?')
      .get('default-brand') as Record<string, unknown>;
    return {
      id: String(row.id),
      name: String(row.name),
      handle: String(row.handle),
      niche: String(row.niche),
      targetAudience: String(row.target_audience),
      toneOfVoice: String(row.tone_of_voice),
      language: row.language === 'en' ? 'en' : 'id',
      contentPillars: JSON.parse(String(row.content_pillars_json)),
      activePlatforms: JSON.parse(String(row.active_platforms_json)),
      autoApprove: Boolean(row.auto_approve),
      autoReply: Boolean(row.auto_reply),
      autopilotEnabled: Boolean(row.autopilot_enabled),
      autopilotIntervalMin: Number(row.autopilot_interval_min),
      updatedAt: String(row.updated_at),
    };
  }

  updateBrand(patch: Partial<BrandProfile>): BrandProfile {
    const current = this.getBrand();
    const next: BrandProfile = {
      ...current,
      ...patch,
      id: 'default-brand',
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE brand_profiles SET
          name = ?, handle = ?, niche = ?, target_audience = ?, tone_of_voice = ?,
          language = ?, content_pillars_json = ?, active_platforms_json = ?,
          auto_approve = ?, auto_reply = ?, autopilot_enabled = ?,
          autopilot_interval_min = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.name,
        next.handle,
        next.niche,
        next.targetAudience,
        next.toneOfVoice,
        next.language,
        JSON.stringify(next.contentPillars),
        JSON.stringify(next.activePlatforms),
        next.autoApprove ? 1 : 0,
        next.autoReply ? 1 : 0,
        next.autopilotEnabled ? 1 : 0,
        next.autopilotIntervalMin,
        next.updatedAt,
        next.id,
      );
    return next;
  }

  listAgents(): AgentState[] {
    const rows = this.db.prepare('SELECT * FROM agents ORDER BY id ASC').all() as Array<
      Record<string, unknown>
    >;
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      role: row.role as AgentState['role'],
      title: String(row.title),
      bio: String(row.bio),
      palette: JSON.parse(String(row.palette_json)),
      energy: Number(row.energy),
      mood: Number(row.mood),
      xp: Number(row.xp),
      level: Number(row.level),
      status: row.status as AgentState['status'],
      zone: row.zone as AgentState['zone'],
      homeZone: row.home_zone as AgentState['homeZone'],
      currentThought: String(row.current_thought),
      speechBubble: row.speech_bubble ? String(row.speech_bubble) : null,
      tasksCompleted: Number(row.tasks_completed),
      updatedAt: String(row.updated_at),
    }));
  }

  getAgentByRole(role: AgentState['role']): AgentState {
    const found = this.listAgents().find((a) => a.role === role);
    if (!found) throw new Error(`Agent not found for role: ${role}`);
    return found;
  }

  getAgentById(id: string): AgentState | undefined {
    return this.listAgents().find((a) => a.id === id);
  }

  updateAgent(id: string, patch: Partial<AgentState>): AgentState {
    const existing = this.getAgentById(id);
    if (!existing) throw new Error(`Agent not found: ${id}`);

    const rawXp = patch.xp ?? existing.xp;
    let level = patch.level ?? existing.level;
    let xp = rawXp;
    while (xp >= level * 100) {
      xp -= level * 100;
      level += 1;
    }

    const next: AgentState = {
      ...existing,
      ...patch,
      energy: Math.max(0, Math.min(100, Math.round(patch.energy ?? existing.energy))),
      mood: Math.max(0, Math.min(100, Math.round(patch.mood ?? existing.mood))),
      xp,
      level,
      updatedAt: new Date().toISOString(),
    };

    this.db
      .prepare(
        `UPDATE agents SET
          energy = ?, mood = ?, xp = ?, level = ?, status = ?, zone = ?,
          current_thought = ?, speech_bubble = ?, tasks_completed = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.energy,
        next.mood,
        next.xp,
        next.level,
        next.status,
        next.zone,
        next.currentThought,
        next.speechBubble,
        next.tasksCompleted,
        next.updatedAt,
        next.id,
      );

    return next;
  }

  listContents(): ContentItem[] {
    const rows = this.db
      .prepare('SELECT * FROM content_items ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map(this.mapContentRow);
  }

  getContent(id: string): ContentItem | undefined {
    const row = this.db
      .prepare('SELECT * FROM content_items WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapContentRow(row) : undefined;
  }

  createContent(item: ContentItem): ContentItem {
    this.db
      .prepare(
        `INSERT INTO content_items (
          id, brand_id, platform, format, topic, trend_reason, viral_score,
          hook, caption, thread_posts_json, video_script_json, hashtags_json,
          visual_spec_json, visual_svg, status, revision_notes, scheduled_at,
          published_at, external_post_id, publish_mode, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.id,
        item.brandId,
        item.platform,
        item.format,
        item.topic,
        item.trendReason,
        item.viralScore,
        item.hook,
        item.caption,
        JSON.stringify(item.threadPosts),
        JSON.stringify(item.videoScript),
        JSON.stringify(item.hashtags),
        JSON.stringify(item.visualSpec),
        item.visualSvg,
        item.status,
        item.revisionNotes,
        item.scheduledAt,
        item.publishedAt,
        item.externalPostId,
        item.publishMode,
        item.createdBy,
        item.createdAt,
        item.updatedAt,
      );
    return item;
  }

  updateContent(id: string, patch: Partial<ContentItem>): ContentItem {
    const existing = this.getContent(id);
    if (!existing) throw new Error(`Content not found: ${id}`);
    const next: ContentItem = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE content_items SET
          platform = ?, format = ?, topic = ?, trend_reason = ?, viral_score = ?,
          hook = ?, caption = ?, thread_posts_json = ?, video_script_json = ?,
          hashtags_json = ?, visual_spec_json = ?, visual_svg = ?, status = ?,
          revision_notes = ?, scheduled_at = ?, published_at = ?, external_post_id = ?,
          publish_mode = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.platform,
        next.format,
        next.topic,
        next.trendReason,
        next.viralScore,
        next.hook,
        next.caption,
        JSON.stringify(next.threadPosts),
        JSON.stringify(next.videoScript),
        JSON.stringify(next.hashtags),
        JSON.stringify(next.visualSpec),
        next.visualSvg,
        next.status,
        next.revisionNotes,
        next.scheduledAt,
        next.publishedAt,
        next.externalPostId,
        next.publishMode,
        next.updatedAt,
        next.id,
      );
    return next;
  }

  listDueScheduledContents(nowIso: string): ContentItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM content_items
         WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
         ORDER BY scheduled_at ASC`,
      )
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map(this.mapContentRow);
  }

  listConnections(): PlatformConnection[] {
    const rows = this.db
      .prepare('SELECT * FROM platform_connections')
      .all() as Array<Record<string, unknown>>;
    const map = new Map(rows.map((r) => [String(r.platform), r]));
    return ALL_PLATFORMS.map((platform) => {
      const meta = PLATFORM_META[platform];
      const row = map.get(platform);
      const config = row ? (JSON.parse(String(row.config_json)) as Record<string, string>) : {};
      const hasEnvToken = Boolean(this.getEnvTokenForPlatform(platform));
      const hasCredentials = hasEnvToken || Boolean(config.accessToken);
      return {
        platform,
        displayName: meta.displayName,
        enabled: row ? Boolean(row.enabled) : true,
        mode: (row?.mode === 'live' ? 'live' : 'simulation') as PublishMode,
        handle: row ? String(row.handle) : '@kopipixel.id',
        hasCredentials,
        apiGuide: meta.apiGuide,
        maxChars: meta.maxChars,
        aspectRatio: meta.aspectRatio,
        lastSyncedAt: row?.last_synced_at ? String(row.last_synced_at) : null,
      };
    });
  }

  getConnection(platform: PlatformId): PlatformConnection {
    const found = this.listConnections().find((c) => c.platform === platform);
    if (!found) throw new Error(`Connection not found: ${platform}`);
    return found;
  }

  getConnectionToken(platform: PlatformId): string | null {
    const row = this.db
      .prepare('SELECT config_json FROM platform_connections WHERE platform = ?')
      .get(platform) as { config_json: string } | undefined;
    if (row) {
      const cfg = JSON.parse(row.config_json) as Record<string, string>;
      if (cfg.accessToken) return cfg.accessToken;
    }
    return this.getEnvTokenForPlatform(platform);
  }

  updateConnection(
    platform: PlatformId,
    patch: { enabled?: boolean; mode?: PublishMode; handle?: string; accessToken?: string },
  ): PlatformConnection {
    const row = this.db
      .prepare('SELECT * FROM platform_connections WHERE platform = ?')
      .get(platform) as Record<string, unknown> | undefined;
    const currentConfig = row
      ? (JSON.parse(String(row.config_json)) as Record<string, string>)
      : {};
    if (patch.accessToken !== undefined) {
      if (patch.accessToken.trim() === '') {
        delete currentConfig.accessToken;
      } else {
        currentConfig.accessToken = patch.accessToken.trim();
      }
    }
    const enabled = patch.enabled ?? (row ? Boolean(row.enabled) : true);
    const mode = patch.mode ?? (row?.mode === 'live' ? 'live' : 'simulation');
    const handle = patch.handle ?? (row ? String(row.handle) : '@kopipixel.id');
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO platform_connections (platform, enabled, mode, handle, config_json, last_synced_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(platform) DO UPDATE SET
           enabled = excluded.enabled,
           mode = excluded.mode,
           handle = excluded.handle,
           config_json = excluded.config_json,
           last_synced_at = excluded.last_synced_at`,
      )
      .run(platform, enabled ? 1 : 0, mode, handle, JSON.stringify(currentConfig), now);

    return this.getConnection(platform);
  }

  listInteractions(): InteractionItem[] {
    const rows = this.db
      .prepare('SELECT * FROM interactions ORDER BY created_at DESC LIMIT 80')
      .all() as Array<Record<string, unknown>>;
    return rows.map(this.mapInteractionRow);
  }

  getInteraction(id: string): InteractionItem | undefined {
    const row = this.db
      .prepare('SELECT * FROM interactions WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapInteractionRow(row) : undefined;
  }

  createInteraction(item: InteractionItem): InteractionItem {
    this.db
      .prepare(
        `INSERT INTO interactions (
          id, content_id, platform, author_name, author_handle, message,
          sentiment, reply_text, status, replied_by_agent, created_at, replied_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.id,
        item.contentId,
        item.platform,
        item.authorName,
        item.authorHandle,
        item.message,
        item.sentiment,
        item.replyText,
        item.status,
        item.repliedByAgent,
        item.createdAt,
        item.repliedAt,
      );
    return item;
  }

  updateInteraction(id: string, patch: Partial<InteractionItem>): InteractionItem {
    const existing = this.getInteraction(id);
    if (!existing) throw new Error(`Interaction not found: ${id}`);
    const next: InteractionItem = { ...existing, ...patch };
    this.db
      .prepare(
        `UPDATE interactions SET
          sentiment = ?, reply_text = ?, status = ?, replied_by_agent = ?, replied_at = ?
         WHERE id = ?`,
      )
      .run(
        next.sentiment,
        next.replyText,
        next.status,
        next.repliedByAgent,
        next.repliedAt,
        next.id,
      );
    return next;
  }

  upsertAnalytics(snapshot: AnalyticsSnapshot): void {
    const existing = this.db
      .prepare('SELECT id FROM analytics_snapshots WHERE content_id = ?')
      .get(snapshot.contentId) as { id: string } | undefined;
    if (existing) {
      this.db
        .prepare(
          `UPDATE analytics_snapshots SET
            impressions = ?, likes = ?, comments = ?, shares = ?, saves = ?,
            clicks = ?, engagement_rate = ?, recorded_at = ?
           WHERE id = ?`,
        )
        .run(
          snapshot.impressions,
          snapshot.likes,
          snapshot.comments,
          snapshot.shares,
          snapshot.saves,
          snapshot.clicks,
          snapshot.engagementRate,
          snapshot.recordedAt,
          existing.id,
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO analytics_snapshots (
            id, content_id, platform, impressions, likes, comments, shares, saves, clicks, engagement_rate, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          snapshot.id,
          snapshot.contentId,
          snapshot.platform,
          snapshot.impressions,
          snapshot.likes,
          snapshot.comments,
          snapshot.shares,
          snapshot.saves,
          snapshot.clicks,
          snapshot.engagementRate,
          snapshot.recordedAt,
        );
    }
  }

  getAnalyticsSummary(): AnalyticsSummary {
    const snapshots = this.db
      .prepare('SELECT * FROM analytics_snapshots')
      .all() as Array<Record<string, unknown>>;
    const contents = this.listContents();
    const interactions = this.listInteractions();

    let totalImpressions = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;
    let totalSaves = 0;
    let erSum = 0;

    const platformMap = new Map<
      PlatformId,
      { posts: number; impressions: number; erSum: number; likes: number }
    >();

    for (const s of snapshots) {
      const platform = s.platform as PlatformId;
      const imp = Number(s.impressions);
      const likes = Number(s.likes);
      const comments = Number(s.comments);
      const shares = Number(s.shares);
      const saves = Number(s.saves);
      const er = Number(s.engagement_rate);

      totalImpressions += imp;
      totalLikes += likes;
      totalComments += comments;
      totalShares += shares;
      totalSaves += saves;
      erSum += er;

      const entry = platformMap.get(platform) ?? { posts: 0, impressions: 0, erSum: 0, likes: 0 };
      entry.posts += 1;
      entry.impressions += imp;
      entry.erSum += er;
      entry.likes += likes;
      platformMap.set(platform, entry);
    }

    const byPlatform = Array.from(platformMap.entries()).map(([platform, v]) => ({
      platform,
      posts: v.posts,
      impressions: v.impressions,
      likes: v.likes,
      engagementRate: v.posts > 0 ? Number((v.erSum / v.posts).toFixed(2)) : 0,
    }));

    const latestInsightRaw = this.getSetting('latest_analytics_insight');
    const latestInsight = latestInsightRaw
      ? (JSON.parse(latestInsightRaw) as AnalyticsSummary['latestInsight'])
      : null;

    return {
      totalImpressions,
      totalLikes,
      totalComments,
      totalShares,
      totalSaves,
      avgEngagementRate:
        snapshots.length > 0 ? Number((erSum / snapshots.length).toFixed(2)) : 0,
      publishedCount: contents.filter((c) => c.status === 'published').length,
      scheduledCount: contents.filter((c) => c.status === 'scheduled').length,
      pendingApprovalCount: contents.filter((c) => c.status === 'pending_approval').length,
      repliedCount: interactions.filter((i) => i.status === 'replied').length,
      byPlatform,
      latestInsight,
    };
  }

  addLog(
    agentId: string | null,
    agentName: string | null,
    level: ActivityLog['level'],
    action: string,
    message: string,
  ): ActivityLog {
    const log: ActivityLog = {
      id: makeId('log'),
      agentId,
      agentName,
      level,
      action,
      message,
      createdAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO activity_logs (id, agent_id, agent_name, level, action, message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(log.id, log.agentId, log.agentName, log.level, log.action, log.message, log.createdAt);
    return log;
  }

  listLogs(limit = 50): ActivityLog[] {
    const rows = this.db
      .prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      agentId: r.agent_id ? String(r.agent_id) : null,
      agentName: r.agent_name ? String(r.agent_name) : null,
      level: r.level as ActivityLog['level'],
      action: String(r.action),
      message: String(r.message),
      createdAt: String(r.created_at),
    }));
  }

  getSetting(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM studio_settings WHERE key = ?')
      .get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  setSetting(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO studio_settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }

  private getEnvTokenForPlatform(platform: PlatformId): string | null {
    switch (platform) {
      case 'x':
        return process.env.X_BEARER_TOKEN || null;
      case 'instagram':
      case 'threads':
      case 'facebook':
        return process.env.META_ACCESS_TOKEN || null;
      case 'tiktok':
        return process.env.TIKTOK_ACCESS_TOKEN || null;
      case 'youtube_shorts':
        return process.env.YOUTUBE_ACCESS_TOKEN || null;
      case 'linkedin':
        return process.env.LINKEDIN_ACCESS_TOKEN || null;
    }
  }

  private mapContentRow(row: Record<string, unknown>): ContentItem {
    return {
      id: String(row.id),
      brandId: String(row.brand_id),
      platform: row.platform as PlatformId,
      format: row.format as ContentItem['format'],
      topic: String(row.topic),
      trendReason: String(row.trend_reason),
      viralScore: Number(row.viral_score),
      hook: String(row.hook),
      caption: String(row.caption),
      threadPosts: JSON.parse(String(row.thread_posts_json)),
      videoScript: JSON.parse(String(row.video_script_json)),
      hashtags: JSON.parse(String(row.hashtags_json)),
      visualSpec: JSON.parse(String(row.visual_spec_json)),
      visualSvg: String(row.visual_svg),
      status: row.status as ContentStatus,
      revisionNotes: row.revision_notes ? String(row.revision_notes) : null,
      scheduledAt: row.scheduled_at ? String(row.scheduled_at) : null,
      publishedAt: row.published_at ? String(row.published_at) : null,
      externalPostId: row.external_post_id ? String(row.external_post_id) : null,
      publishMode: (row.publish_mode === 'live' ? 'live' : 'simulation') as PublishMode,
      createdBy: String(row.created_by),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapInteractionRow(row: Record<string, unknown>): InteractionItem {
    return {
      id: String(row.id),
      contentId: String(row.content_id),
      platform: row.platform as PlatformId,
      authorName: String(row.author_name),
      authorHandle: String(row.author_handle),
      message: String(row.message),
      sentiment: row.sentiment as InteractionItem['sentiment'],
      replyText: row.reply_text ? String(row.reply_text) : null,
      status: row.status as InteractionItem['status'],
      repliedByAgent: row.replied_by_agent ? String(row.replied_by_agent) : null,
      createdAt: String(row.created_at),
      repliedAt: row.replied_at ? String(row.replied_at) : null,
    };
  }
}
