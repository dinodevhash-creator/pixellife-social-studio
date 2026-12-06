import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type AgentState,
  type AnalyticsSnapshot,
  type AnalyticsSummary,
  type AutoUploadConfig,
  type BrandProfile,
  type ClipperAccount,
  type ClipperProcessedDriveEntry,
  type ContentItem,
  type ContentStatus,
  type DriveAuthSource,
  type InteractionItem,
  type MediaAsset,
  type PlatformConnection,
  type PlatformId,
  type ProcessedDriveFile,
  type PublishJob,
  type PublishMode,
} from '../../shared/types.js';

export function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function deriveAesKey(): Buffer | null {
  const secret = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!secret) return null;
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptSecret(plain: string): string {
  const key = deriveAesKey();
  if (!key) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

function decryptSecret(value: string): string {
  if (!value.startsWith('enc:v1:')) return value;
  const key = deriveAesKey();
  if (!key) return '';
  try {
    const [, , ivB64, tagB64, dataB64] = value.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

export interface StoredConnectionConfig {
  accessToken?: string;
  refreshToken?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  accountId?: string;
  publishTarget?: 'direct' | 'inbox';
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

  listContents(opts?: { limit?: number; includeSvgLimit?: number }): ContentItem[] {
    const rows =
      opts?.limit && opts.limit > 0
        ? (this.db
            .prepare('SELECT * FROM content_items ORDER BY created_at DESC LIMIT ?')
            .all(opts.limit) as Array<Record<string, unknown>>)
        : (this.db
            .prepare('SELECT * FROM content_items ORDER BY created_at DESC')
            .all() as Array<Record<string, unknown>>);

    const svgBudget = opts?.includeSvgLimit;
    if (svgBudget === undefined) {
      return rows.map((r) => this.mapContentRow(r));
    }

    let pendingSvgCount = 0;
    let publishedSvgCount = 0;
    return rows.map((r) => {
      const item = this.mapContentRow(r);
      if (item.status === 'pending_approval') {
        pendingSvgCount += 1;
        if (pendingSvgCount > svgBudget) item.visualSvg = '';
      } else if (item.status === 'published') {
        publishedSvgCount += 1;
        if (publishedSvgCount > svgBudget) item.visualSvg = '';
      } else {
        // Scheduled / rejected / draft items don't render SVG cards in Calendar or Queue
        item.visualSvg = '';
      }
      return item;
    });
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
          id, brand_id, account_id, account_handle, platform, format, topic, trend_reason, viral_score,
          hook, caption, thread_posts_json, video_script_json, hashtags_json,
          visual_spec_json, visual_svg, media_asset_id, status, revision_notes, scheduled_at,
          published_at, external_post_id, publish_mode, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        item.id,
        item.brandId,
        item.accountId ?? null,
        item.accountHandle ?? null,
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
        item.mediaAssetId ?? null,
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
          account_id = ?, account_handle = ?,
          platform = ?, format = ?, topic = ?, trend_reason = ?, viral_score = ?,
          hook = ?, caption = ?, thread_posts_json = ?, video_script_json = ?,
          hashtags_json = ?, visual_spec_json = ?, visual_svg = ?, media_asset_id = ?,
          status = ?, revision_notes = ?, scheduled_at = ?, published_at = ?,
          external_post_id = ?, publish_mode = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.accountId ?? null,
        next.accountHandle ?? null,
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
        next.mediaAssetId ?? null,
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

  listDueScheduledContents(nowIso: string, limit = 5): ContentItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM content_items
         WHERE status = 'scheduled' AND scheduled_at IS NOT NULL AND scheduled_at <= ?
         ORDER BY scheduled_at ASC
         LIMIT ?`,
      )
      .all(nowIso, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapContentRow(r));
  }

  deleteContent(id: string): boolean {
    const res = this.db.prepare('DELETE FROM content_items WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  deleteContentsByIds(ids: string[]): number {
    const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
    if (unique.length === 0) return 0;
    const placeholders = unique.map(() => '?').join(', ');
    const res = this.db
      .prepare(`DELETE FROM content_items WHERE id IN (${placeholders})`)
      .run(...unique);
    return Number(res.changes);
  }

  clearScheduledContents(): number {
    const res = this.db
      .prepare("DELETE FROM content_items WHERE status = 'scheduled'")
      .run();
    return Number(res.changes);
  }

  // Media Assets
  listMediaAssets(): MediaAsset[] {
    const rows = this.db
      .prepare('SELECT * FROM media_assets ORDER BY created_at DESC LIMIT 60')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapMediaRow(r));
  }

  getMediaAsset(id: string): MediaAsset | undefined {
    const row = this.db
      .prepare('SELECT * FROM media_assets WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapMediaRow(row) : undefined;
  }

  createMediaAsset(asset: MediaAsset, thumbnailFilename?: string | null): MediaAsset {
    this.db
      .prepare(
        `INSERT INTO media_assets (
          id, filename, original_name, mime_type, size_bytes, duration_sec,
          width, height, aspect_ratio, has_audio, source_type, parent_asset_id,
          thumbnail_filename, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        asset.id,
        asset.filename,
        asset.originalName,
        asset.mimeType,
        asset.sizeBytes,
        asset.durationSec,
        asset.width,
        asset.height,
        asset.aspectRatio,
        asset.hasAudio ? 1 : 0,
        asset.sourceType,
        asset.parentAssetId,
        thumbnailFilename ?? null,
        asset.createdAt,
      );
    return asset;
  }

  // Publish Jobs
  listPublishJobs(limit = 60): PublishJob[] {
    const rows = this.db
      .prepare('SELECT * FROM publish_jobs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapJobRow(r));
  }

  getPublishJob(id: string): PublishJob | undefined {
    const row = this.db
      .prepare('SELECT * FROM publish_jobs WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapJobRow(row) : undefined;
  }

  createPublishJob(job: PublishJob): PublishJob {
    this.db
      .prepare(
        `INSERT INTO publish_jobs (
          id, content_id, media_asset_id, account_id, platform, mode, status, progress_pct,
          external_post_id, permalink, error_message, retry_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        job.id,
        job.contentId,
        job.mediaAssetId,
        job.accountId ?? null,
        job.platform,
        job.mode,
        job.status,
        job.progressPct,
        job.externalPostId,
        job.permalink,
        job.errorMessage,
        job.retryCount,
        job.createdAt,
        job.updatedAt,
      );
    return job;
  }

  updatePublishJob(id: string, patch: Partial<PublishJob>): PublishJob {
    const existing = this.getPublishJob(id);
    if (!existing) throw new Error(`PublishJob not found: ${id}`);
    const next: PublishJob = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `UPDATE publish_jobs SET
          status = ?, progress_pct = ?, external_post_id = ?, permalink = ?,
          error_message = ?, retry_count = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        next.status,
        next.progressPct,
        next.externalPostId,
        next.permalink,
        next.errorMessage,
        next.retryCount,
        next.updatedAt,
        next.id,
      );
    return next;
  }

  // Platform Connections
  listConnections(): PlatformConnection[] {
    const rows = this.db
      .prepare('SELECT * FROM platform_connections')
      .all() as Array<Record<string, unknown>>;
    const map = new Map(rows.map((r) => [String(r.platform), r]));
    return ALL_PLATFORMS.map((platform) => {
      const meta = PLATFORM_META[platform];
      const row = map.get(platform);
      const config = row
        ? (JSON.parse(String(row.config_json)) as StoredConnectionConfig)
        : {};
      const hasEnvToken = Boolean(this.getEnvTokenForPlatform(platform));
      const hasCredentials = hasEnvToken || Boolean(config.accessToken);
      const hasEnvOAuth =
        platform === 'youtube_shorts'
          ? Boolean(process.env.YOUTUBE_CLIENT_ID && process.env.YOUTUBE_CLIENT_SECRET)
          : platform === 'tiktok'
            ? Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET)
            : false;
      const oauthConfigured =
        meta.oauthSupported &&
        (hasEnvOAuth || Boolean(config.oauthClientId && config.oauthClientSecret));
      return {
        platform,
        displayName: meta.displayName,
        enabled: row ? Boolean(row.enabled) : true,
        mode: (row?.mode === 'live' ? 'live' : 'simulation') as PublishMode,
        handle: row ? String(row.handle) : '@kopipixel.id',
        accountId: config.accountId ?? '',
        publishTarget: config.publishTarget === 'inbox' ? 'inbox' : 'direct',
        hasCredentials,
        oauthSupported: meta.oauthSupported,
        oauthConfigured,
        apiGuide: meta.apiGuide,
        maxChars: meta.maxChars,
        maxVideoSec: meta.maxVideoSec,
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

  getConnectionSecrets(platform: PlatformId): {
    accessToken: string | null;
    refreshToken: string | null;
    oauthClientId: string | null;
    oauthClientSecret: string | null;
    accountId: string;
    publishTarget: 'direct' | 'inbox';
  } {
    const row = this.db
      .prepare('SELECT config_json FROM platform_connections WHERE platform = ?')
      .get(platform) as { config_json: string } | undefined;
    const cfg = row ? (JSON.parse(row.config_json) as StoredConnectionConfig) : {};
    const storedToken = cfg.accessToken ? decryptSecret(cfg.accessToken) : null;
    const storedRefresh = cfg.refreshToken ? decryptSecret(cfg.refreshToken) : null;
    const storedClientId = cfg.oauthClientId ? decryptSecret(cfg.oauthClientId) : null;
    const storedClientSecret = cfg.oauthClientSecret ? decryptSecret(cfg.oauthClientSecret) : null;
    return {
      accessToken: storedToken || this.getEnvTokenForPlatform(platform),
      refreshToken: storedRefresh || null,
      oauthClientId: storedClientId || null,
      oauthClientSecret: storedClientSecret || null,
      accountId: cfg.accountId ?? '',
      publishTarget: cfg.publishTarget === 'inbox' ? 'inbox' : 'direct',
    };
  }

  getConnectionToken(platform: PlatformId): string | null {
    return this.getConnectionSecrets(platform).accessToken;
  }

  updateConnection(
    platform: PlatformId,
    patch: {
      enabled?: boolean;
      mode?: PublishMode;
      handle?: string;
      accountId?: string;
      publishTarget?: 'direct' | 'inbox';
      accessToken?: string;
      refreshToken?: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
    },
  ): PlatformConnection {
    const row = this.db
      .prepare('SELECT * FROM platform_connections WHERE platform = ?')
      .get(platform) as Record<string, unknown> | undefined;
    const currentConfig = row
      ? (JSON.parse(String(row.config_json)) as StoredConnectionConfig)
      : {};
    if (patch.accessToken !== undefined) {
      if (patch.accessToken.trim() === '') {
        delete currentConfig.accessToken;
      } else {
        currentConfig.accessToken = encryptSecret(patch.accessToken.trim());
      }
    }
    if (patch.refreshToken !== undefined) {
      if (patch.refreshToken.trim() === '') {
        delete currentConfig.refreshToken;
      } else {
        currentConfig.refreshToken = encryptSecret(patch.refreshToken.trim());
      }
    }
    if (patch.oauthClientId !== undefined) {
      if (patch.oauthClientId.trim() === '') {
        delete currentConfig.oauthClientId;
      } else {
        currentConfig.oauthClientId = encryptSecret(patch.oauthClientId.trim());
      }
    }
    if (patch.oauthClientSecret !== undefined) {
      if (patch.oauthClientSecret.trim() === '') {
        delete currentConfig.oauthClientSecret;
      } else {
        currentConfig.oauthClientSecret = encryptSecret(patch.oauthClientSecret.trim());
      }
    }
    if (patch.accountId !== undefined) {
      currentConfig.accountId = patch.accountId.trim();
    }
    if (patch.publishTarget !== undefined) {
      currentConfig.publishTarget = patch.publishTarget;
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
    return rows.map((r) => this.mapInteractionRow(r));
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

    const statusRows = this.db
      .prepare('SELECT status, COUNT(*) AS cnt FROM content_items GROUP BY status')
      .all() as Array<{ status: string; cnt: number }>;
    const statusCounts = new Map(statusRows.map((r) => [r.status, Number(r.cnt)]));

    const repliedRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM interactions WHERE status = 'replied'")
      .get() as { cnt: number } | undefined;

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
      publishedCount: statusCounts.get('published') ?? 0,
      scheduledCount: statusCounts.get('scheduled') ?? 0,
      pendingApprovalCount: statusCounts.get('pending_approval') ?? 0,
      repliedCount: Number(repliedRow?.cnt ?? 0),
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

  // Auto-Upload (ready-made content) config & anti-duplicate history
  getAutoUploadConfig(): AutoUploadConfig {
    const defaults: AutoUploadConfig = {
      enabled: false,
      driveFolderUrl: '',
      platforms: ['youtube_shorts'],
      actionMode: 'schedule_drip',
      postSpacingHours: 6,
      checkIntervalMin: 15,
      maxPerSync: 3,
      autoFixVertical: true,
      briefHint: '',
      defaultHashtags: '',
      ctaFooter: '',
      lastSyncAt: null,
      lastSyncSummary: null,
      lastSyncError: null,
    };
    const raw = this.getSetting('auto_upload_config');
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw) as Partial<AutoUploadConfig>;
      const merged = { ...defaults, ...parsed };
      if (!Array.isArray(merged.platforms) || merged.platforms.length === 0) {
        merged.platforms = defaults.platforms;
      }
      return merged;
    } catch {
      return defaults;
    }
  }

  saveAutoUploadConfig(patch: Partial<AutoUploadConfig>): AutoUploadConfig {
    const next: AutoUploadConfig = { ...this.getAutoUploadConfig(), ...patch };
    this.setSetting('auto_upload_config', JSON.stringify(next));
    return next;
  }

  isDriveFileProcessed(driveFileId: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS hit FROM processed_drive_files WHERE drive_file_id = ?')
      .get(driveFileId) as { hit: number } | undefined;
    return Boolean(row);
  }

  markDriveFileProcessed(entry: ProcessedDriveFile): ProcessedDriveFile {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO processed_drive_files
          (drive_file_id, folder_id, filename, media_asset_id, status, processed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.driveFileId,
        entry.folderId,
        entry.filename,
        entry.mediaAssetId ?? null,
        entry.status,
        entry.processedAt,
      );
    return entry;
  }

  listProcessedDriveFiles(limit = 30): ProcessedDriveFile[] {
    const rows = this.db
      .prepare('SELECT * FROM processed_drive_files ORDER BY processed_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      driveFileId: String(r.drive_file_id),
      folderId: String(r.folder_id ?? ''),
      filename: String(r.filename),
      mediaAssetId: r.media_asset_id ? String(r.media_asset_id) : null,
      status: String(r.status),
      processedAt: String(r.processed_at),
    }));
  }

  deleteProcessedDriveFile(driveFileId: string): boolean {
    const res = this.db
      .prepare('DELETE FROM processed_drive_files WHERE drive_file_id = ?')
      .run(driveFileId);
    return Number(res.changes) > 0;
  }

  getLatestScheduledAt(): string | null {
    const row = this.db
      .prepare(
        `SELECT MAX(scheduled_at) AS latest FROM content_items
         WHERE status = 'scheduled' AND scheduled_at IS NOT NULL`,
      )
      .get() as { latest: string | null } | undefined;
    return row?.latest ? String(row.latest) : null;
  }

  listPendingApprovalContents(): ContentItem[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM content_items WHERE status = 'pending_approval' ORDER BY created_at ASC",
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapContentRow(r));
  }

  // ===== ClipOps Multi-Account Clipper Repository =====
  listClipperAccounts(): ClipperAccount[] {
    const rows = this.db
      .prepare('SELECT * FROM clipper_accounts ORDER BY created_at ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapClipperAccountRow(r));
  }

  getClipperAccount(id: string): ClipperAccount | undefined {
    const row = this.db
      .prepare('SELECT * FROM clipper_accounts WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapClipperAccountRow(row) : undefined;
  }

  getClipperAccountSecrets(id: string): {
    accessToken: string | null;
    refreshToken: string | null;
    accountId: string;
    publishTarget: 'direct' | 'inbox';
  } {
    const row = this.db
      .prepare('SELECT platform, external_account_id, config_json FROM clipper_accounts WHERE id = ?')
      .get(id) as
      | { platform: string; external_account_id: string; config_json: string }
      | undefined;
    if (!row) {
      return { accessToken: null, refreshToken: null, accountId: '', publishTarget: 'inbox' };
    }
    let cfg: StoredConnectionConfig = {};
    try {
      cfg = JSON.parse(row.config_json || '{}') as StoredConnectionConfig;
    } catch {
      cfg = {};
    }
    const accessToken = cfg.accessToken ? decryptSecret(cfg.accessToken) : null;
    const refreshToken = cfg.refreshToken ? decryptSecret(cfg.refreshToken) : null;
    return {
      accessToken: accessToken || null,
      refreshToken: refreshToken || null,
      accountId: cfg.accountId || row.external_account_id || '',
      publishTarget: cfg.publishTarget === 'direct' ? 'direct' : 'inbox',
    };
  }

  createClipperAccount(input: {
    id?: string;
    name: string;
    platform: PlatformId;
    handle: string;
    externalAccountId?: string;
    niche?: string;
    colorTag?: string;
    mode?: PublishMode;
    paused?: boolean;
    publishTarget?: 'direct' | 'inbox';
    accessToken?: string;
    refreshToken?: string;
    postingSlots?: string[];
    timezone?: string;
    jitterMinutes?: number;
    maxPostsPerDay?: number;
    autoWatchEnabled?: boolean;
    driveFolderUrl?: string;
    driveAuthSource?: DriveAuthSource;
    checkIntervalMin?: number;
    maxPerSync?: number;
    autoFixVertical?: boolean;
    titlePrefix?: string;
    descriptionTemplate?: string;
    briefHint?: string;
    defaultHashtags?: string;
    ctaFooter?: string;
  }): ClipperAccount {
    const now = new Date().toISOString();
    const id = input.id || makeId('acc');
    const cfg: StoredConnectionConfig = {};
    if (input.accessToken?.trim()) cfg.accessToken = encryptSecret(input.accessToken.trim());
    if (input.refreshToken?.trim()) cfg.refreshToken = encryptSecret(input.refreshToken.trim());
    if (input.externalAccountId?.trim()) cfg.accountId = input.externalAccountId.trim();
    if (input.publishTarget) cfg.publishTarget = input.publishTarget;

    const slots =
      input.postingSlots && input.postingSlots.length > 0
        ? input.postingSlots
        : ['09:00', '15:00', '20:00'];
    const meta = PLATFORM_META[input.platform];
    const mode: PublishMode =
      input.mode ?? (cfg.accessToken || cfg.refreshToken ? 'live' : 'simulation');

    this.db
      .prepare(
        `INSERT INTO clipper_accounts (
          id, name, platform, handle, external_account_id, niche, color_tag,
          mode, paused, config_json, posting_slots_json, timezone, jitter_minutes,
          max_posts_per_day, auto_watch_enabled, drive_folder_url, drive_auth_source,
          check_interval_min, max_per_sync, auto_fix_vertical, title_prefix,
          description_template, brief_hint, default_hashtags, cta_footer, last_synced_at, last_sync_summary,
          last_sync_error, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?)`,
      )
      .run(
        id,
        input.name.trim(),
        input.platform,
        input.handle.trim().startsWith('@') ? input.handle.trim() : `@${input.handle.trim()}`,
        input.externalAccountId?.trim() || '',
        input.niche?.trim() || '',
        input.colorTag?.trim() || meta.accentColor,
        mode,
        input.paused ? 1 : 0,
        JSON.stringify(cfg),
        JSON.stringify(slots),
        input.timezone?.trim() || 'Asia/Jakarta',
        Math.max(0, Math.min(30, input.jitterMinutes ?? 10)),
        Math.max(1, Math.min(24, input.maxPostsPerDay ?? Math.max(1, slots.length))),
        input.autoWatchEnabled ? 1 : 0,
        input.driveFolderUrl?.trim() || '',
        input.driveAuthSource === 'self' ? 'self' : 'master',
        Math.max(5, Math.min(1440, input.checkIntervalMin ?? 15)),
        Math.max(1, Math.min(20, input.maxPerSync ?? 5)),
        input.autoFixVertical === false ? 0 : 1,
        input.titlePrefix?.trim() || '',
        input.descriptionTemplate?.trim() || '',
        input.briefHint?.trim() || '',
        input.defaultHashtags?.trim() || '',
        input.ctaFooter?.trim() || '',
        now,
        now,
      );

    return this.getClipperAccount(id)!;
  }

  updateClipperAccount(
    id: string,
    patch: Partial<{
      name: string;
      platform: PlatformId;
      handle: string;
      externalAccountId: string;
      niche: string;
      colorTag: string;
      mode: PublishMode;
      paused: boolean;
      publishTarget: 'direct' | 'inbox';
      accessToken: string;
      refreshToken: string;
      clearCredentials: boolean;
      postingSlots: string[];
      timezone: string;
      jitterMinutes: number;
      maxPostsPerDay: number;
      autoWatchEnabled: boolean;
      driveFolderUrl: string;
      driveAuthSource: DriveAuthSource;
      checkIntervalMin: number;
      maxPerSync: number;
      autoFixVertical: boolean;
      titlePrefix: string;
      descriptionTemplate: string;
      briefHint: string;
      defaultHashtags: string;
      ctaFooter: string;
      lastSyncedAt: string | null;
      lastSyncSummary: string | null;
      lastSyncError: string | null;
    }>,
  ): ClipperAccount {
    const existingRow = this.db
      .prepare('SELECT * FROM clipper_accounts WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!existingRow) throw new Error(`Clipper account tidak ditemukan: ${id}`);

    const existing = this.mapClipperAccountRow(existingRow);
    let cfg: StoredConnectionConfig = {};
    try {
      cfg = JSON.parse(String(existingRow.config_json || '{}')) as StoredConnectionConfig;
    } catch {
      cfg = {};
    }

    if (patch.clearCredentials) {
      delete cfg.accessToken;
      delete cfg.refreshToken;
    }
    if (patch.accessToken !== undefined && patch.accessToken.trim()) {
      cfg.accessToken = encryptSecret(patch.accessToken.trim());
    }
    if (patch.refreshToken !== undefined && patch.refreshToken.trim()) {
      cfg.refreshToken = encryptSecret(patch.refreshToken.trim());
    }
    if (patch.externalAccountId !== undefined) {
      cfg.accountId = patch.externalAccountId.trim();
    }
    if (patch.publishTarget !== undefined) {
      cfg.publishTarget = patch.publishTarget;
    }

    const nextHandleRaw = patch.handle !== undefined ? patch.handle.trim() : existing.handle;
    const nextHandle = nextHandleRaw
      ? nextHandleRaw.startsWith('@')
        ? nextHandleRaw
        : `@${nextHandleRaw}`
      : existing.handle;

    const nextSlots =
      patch.postingSlots && patch.postingSlots.length > 0
        ? patch.postingSlots
        : existing.postingSlots;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE clipper_accounts SET
          name = ?, platform = ?, handle = ?, external_account_id = ?, niche = ?,
          color_tag = ?, mode = ?, paused = ?, config_json = ?,
          posting_slots_json = ?, timezone = ?, jitter_minutes = ?, max_posts_per_day = ?,
          auto_watch_enabled = ?, drive_folder_url = ?, drive_auth_source = ?,
          check_interval_min = ?, max_per_sync = ?, auto_fix_vertical = ?,
          title_prefix = ?, description_template = ?, brief_hint = ?, default_hashtags = ?, cta_footer = ?,
          last_synced_at = ?, last_sync_summary = ?, last_sync_error = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
        patch.platform ?? existing.platform,
        nextHandle,
        patch.externalAccountId !== undefined
          ? patch.externalAccountId.trim()
          : existing.externalAccountId,
        patch.niche !== undefined ? patch.niche.trim() : existing.niche,
        patch.colorTag !== undefined ? patch.colorTag.trim() || existing.colorTag : existing.colorTag,
        patch.mode ?? existing.mode,
        patch.paused !== undefined ? (patch.paused ? 1 : 0) : existing.paused ? 1 : 0,
        JSON.stringify(cfg),
        JSON.stringify(nextSlots),
        patch.timezone !== undefined ? patch.timezone.trim() || 'Asia/Jakarta' : existing.timezone,
        patch.jitterMinutes !== undefined
          ? Math.max(0, Math.min(30, patch.jitterMinutes))
          : existing.jitterMinutes,
        patch.maxPostsPerDay !== undefined
          ? Math.max(1, Math.min(24, patch.maxPostsPerDay))
          : existing.maxPostsPerDay,
        patch.autoWatchEnabled !== undefined
          ? patch.autoWatchEnabled
            ? 1
            : 0
          : existing.autoWatchEnabled
            ? 1
            : 0,
        patch.driveFolderUrl !== undefined ? patch.driveFolderUrl.trim() : existing.driveFolderUrl,
        patch.driveAuthSource ?? existing.driveAuthSource,
        patch.checkIntervalMin !== undefined
          ? Math.max(5, Math.min(1440, patch.checkIntervalMin))
          : existing.checkIntervalMin,
        patch.maxPerSync !== undefined
          ? Math.max(1, Math.min(20, patch.maxPerSync))
          : existing.maxPerSync,
        patch.autoFixVertical !== undefined
          ? patch.autoFixVertical
            ? 1
            : 0
          : existing.autoFixVertical
            ? 1
            : 0,
        patch.titlePrefix !== undefined ? patch.titlePrefix.trim() : existing.titlePrefix,
        patch.descriptionTemplate !== undefined
          ? patch.descriptionTemplate.trim()
          : existing.descriptionTemplate,
        patch.briefHint !== undefined ? patch.briefHint.trim() : existing.briefHint,
        patch.defaultHashtags !== undefined ? patch.defaultHashtags.trim() : existing.defaultHashtags,
        patch.ctaFooter !== undefined ? patch.ctaFooter.trim() : existing.ctaFooter,
        patch.lastSyncedAt !== undefined ? patch.lastSyncedAt : existing.lastSyncedAt,
        patch.lastSyncSummary !== undefined ? patch.lastSyncSummary : existing.lastSyncSummary,
        patch.lastSyncError !== undefined ? patch.lastSyncError : existing.lastSyncError,
        now,
        id,
      );

    return this.getClipperAccount(id)!;
  }

  deleteClipperAccount(id: string): boolean {
    this.db.prepare('DELETE FROM clipper_processed_drive_files WHERE account_id = ?').run(id);
    const res = this.db.prepare('DELETE FROM clipper_accounts WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  getGlobalOAuthAppCreds(platform: 'youtube_shorts' | 'tiktok'): {
    clientId: string;
    clientSecret: string;
    hasDbOverride: boolean;
  } {
    const raw = this.getSetting(`oauth_app_${platform}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { clientId?: string; clientSecret?: string };
        const clientId = parsed.clientId ? decryptSecret(parsed.clientId) : '';
        const clientSecret = parsed.clientSecret ? decryptSecret(parsed.clientSecret) : '';
        if (clientId || clientSecret) {
          return { clientId, clientSecret, hasDbOverride: true };
        }
      } catch {
        // fallback below
      }
    }
    // Fallback to legacy platform_connections stored OAuth creds
    const legacy = this.getConnectionSecrets(platform);
    if (legacy.oauthClientId || legacy.oauthClientSecret) {
      return {
        clientId: legacy.oauthClientId || '',
        clientSecret: legacy.oauthClientSecret || '',
        hasDbOverride: true,
      };
    }
    return { clientId: '', clientSecret: '', hasDbOverride: false };
  }

  saveGlobalOAuthAppCreds(
    platform: 'youtube_shorts' | 'tiktok',
    creds: { clientId?: string; clientSecret?: string },
  ): void {
    const existing = this.getGlobalOAuthAppCreds(platform);
    const nextId = creds.clientId !== undefined ? creds.clientId.trim() : existing.clientId;
    const nextSecret =
      creds.clientSecret !== undefined ? creds.clientSecret.trim() : existing.clientSecret;
    this.setSetting(
      `oauth_app_${platform}`,
      JSON.stringify({
        clientId: nextId ? encryptSecret(nextId) : '',
        clientSecret: nextSecret ? encryptSecret(nextSecret) : '',
      }),
    );
    // Keep legacy platform_connections synced for backward compatibility
    this.updateConnection(platform, {
      oauthClientId: nextId,
      oauthClientSecret: nextSecret,
    });
  }

  getMasterGoogleDriveSecrets(): {
    accessToken: string | null;
    refreshToken: string | null;
    handle: string | null;
  } {
    const raw = this.getSetting('master_google_drive');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as {
          accessToken?: string;
          refreshToken?: string;
          handle?: string;
        };
        const accessToken = parsed.accessToken ? decryptSecret(parsed.accessToken) : null;
        const refreshToken = parsed.refreshToken ? decryptSecret(parsed.refreshToken) : null;
        if (accessToken || refreshToken) {
          return {
            accessToken: accessToken || null,
            refreshToken: refreshToken || null,
            handle: parsed.handle || null,
          };
        }
      } catch {
        // fallback below
      }
    }
    // Fallback: reuse legacy youtube_shorts token or first connected YouTube clipper account
    const legacy = this.getConnectionSecrets('youtube_shorts');
    if (legacy.accessToken || legacy.refreshToken) {
      return {
        accessToken: legacy.accessToken,
        refreshToken: legacy.refreshToken,
        handle: this.getConnection('youtube_shorts').handle || null,
      };
    }
    const ytAcc = this.listClipperAccounts().find(
      (a) => a.platform === 'youtube_shorts' && a.hasCredentials,
    );
    if (ytAcc) {
      const sec = this.getClipperAccountSecrets(ytAcc.id);
      return {
        accessToken: sec.accessToken,
        refreshToken: sec.refreshToken,
        handle: ytAcc.handle,
      };
    }
    return { accessToken: null, refreshToken: null, handle: null };
  }

  saveMasterGoogleDriveSecrets(patch: {
    accessToken?: string | null;
    refreshToken?: string | null;
    handle?: string | null;
  }): void {
    const existing = this.getMasterGoogleDriveSecrets();
    const nextAccess =
      patch.accessToken !== undefined ? patch.accessToken : existing.accessToken;
    const nextRefresh =
      patch.refreshToken !== undefined ? patch.refreshToken : existing.refreshToken;
    const nextHandle = patch.handle !== undefined ? patch.handle : existing.handle;
    this.setSetting(
      'master_google_drive',
      JSON.stringify({
        accessToken: nextAccess ? encryptSecret(nextAccess) : '',
        refreshToken: nextRefresh ? encryptSecret(nextRefresh) : '',
        handle: nextHandle || '',
      }),
    );
  }

  isAccountDriveFileProcessed(accountId: string, driveFileId: string): boolean {
    const row = this.db
      .prepare(
        'SELECT 1 AS hit FROM clipper_processed_drive_files WHERE account_id = ? AND drive_file_id = ?',
      )
      .get(accountId, driveFileId) as { hit: number } | undefined;
    return Boolean(row);
  }

  markAccountDriveFileProcessed(
    entry: ClipperProcessedDriveEntry,
  ): ClipperProcessedDriveEntry {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO clipper_processed_drive_files
          (account_id, drive_file_id, folder_id, filename, media_asset_id, status, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.accountId,
        entry.driveFileId,
        entry.folderId,
        entry.filename,
        entry.mediaAssetId ?? null,
        entry.status,
        entry.processedAt,
      );
    return entry;
  }

  listAccountProcessedDriveFiles(
    accountId?: string,
    limit = 40,
  ): ClipperProcessedDriveEntry[] {
    const rows = accountId
      ? (this.db
          .prepare(
            'SELECT * FROM clipper_processed_drive_files WHERE account_id = ? ORDER BY processed_at DESC LIMIT ?',
          )
          .all(accountId, limit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare(
            'SELECT * FROM clipper_processed_drive_files ORDER BY processed_at DESC LIMIT ?',
          )
          .all(limit) as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      accountId: String(r.account_id),
      driveFileId: String(r.drive_file_id),
      folderId: String(r.folder_id ?? ''),
      filename: String(r.filename),
      mediaAssetId: r.media_asset_id ? String(r.media_asset_id) : null,
      status: String(r.status),
      processedAt: String(r.processed_at),
    }));
  }

  deleteAccountProcessedDriveFile(accountId: string, driveFileId: string): boolean {
    const res = this.db
      .prepare(
        'DELETE FROM clipper_processed_drive_files WHERE account_id = ? AND drive_file_id = ?',
      )
      .run(accountId, driveFileId);
    return Number(res.changes) > 0;
  }

  listContentsByAccount(accountId: string, limit = 200): ContentItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM content_items
         WHERE account_id = ?
         ORDER BY COALESCE(scheduled_at, published_at, created_at) ASC
         LIMIT ?`,
      )
      .all(accountId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const item = this.mapContentRow(r);
      item.visualSvg = '';
      return item;
    });
  }

  listClipperContents(limit = 250): ContentItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM content_items
         WHERE account_id IS NOT NULL
         ORDER BY COALESCE(scheduled_at, published_at, created_at) ASC
         LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => {
      const item = this.mapContentRow(r);
      item.visualSvg = '';
      return item;
    });
  }

  private mapClipperAccountRow(row: Record<string, unknown>): ClipperAccount {
    let cfg: StoredConnectionConfig = {};
    try {
      cfg = JSON.parse(String(row.config_json || '{}')) as StoredConnectionConfig;
    } catch {
      cfg = {};
    }
    let slots: string[] = ['09:00', '15:00', '20:00'];
    try {
      const parsed = JSON.parse(String(row.posting_slots_json || '[]')) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        slots = parsed.map((s) => String(s));
      }
    } catch {
      // default slots
    }
    const accessToken = cfg.accessToken ? decryptSecret(cfg.accessToken) : '';
    const refreshToken = cfg.refreshToken ? decryptSecret(cfg.refreshToken) : '';
    return {
      id: String(row.id),
      name: String(row.name),
      platform: row.platform as PlatformId,
      handle: String(row.handle),
      externalAccountId: String(row.external_account_id || cfg.accountId || ''),
      niche: String(row.niche || ''),
      colorTag: String(row.color_tag || '#D96B27'),
      mode: (row.mode === 'live' ? 'live' : 'simulation') as PublishMode,
      paused: Boolean(row.paused),
      publishTarget: cfg.publishTarget === 'direct' ? 'direct' : 'inbox',
      hasCredentials: Boolean(accessToken || refreshToken),
      hasRefreshToken: Boolean(refreshToken),
      postingSlots: slots,
      timezone: String(row.timezone || 'Asia/Jakarta'),
      jitterMinutes: Number(row.jitter_minutes ?? 10),
      maxPostsPerDay: Number(row.max_posts_per_day ?? 3),
      autoWatchEnabled: Boolean(row.auto_watch_enabled),
      driveFolderUrl: String(row.drive_folder_url || ''),
      driveAuthSource: (row.drive_auth_source === 'self' ? 'self' : 'master') as DriveAuthSource,
      checkIntervalMin: Number(row.check_interval_min ?? 15),
      maxPerSync: Number(row.max_per_sync ?? 5),
      autoFixVertical: row.auto_fix_vertical === 0 ? false : true,
      titlePrefix: String(row.title_prefix || ''),
      descriptionTemplate: String(row.description_template || ''),
      briefHint: String(row.brief_hint || ''),
      defaultHashtags: String(row.default_hashtags || ''),
      ctaFooter: String(row.cta_footer || ''),
      lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
      lastSyncSummary: row.last_sync_summary ? String(row.last_sync_summary) : null,
      lastSyncError: row.last_sync_error ? String(row.last_sync_error) : null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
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
      accountId: row.account_id ? String(row.account_id) : null,
      accountHandle: row.account_handle ? String(row.account_handle) : null,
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
      mediaAssetId: row.media_asset_id ? String(row.media_asset_id) : null,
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

  private mapMediaRow(row: Record<string, unknown>): MediaAsset {
    const filename = String(row.filename);
    const thumb = row.thumbnail_filename ? String(row.thumbnail_filename) : null;
    return {
      id: String(row.id),
      filename,
      url: `/api/media/${encodeURIComponent(filename)}`,
      originalName: String(row.original_name),
      mimeType: String(row.mime_type),
      sizeBytes: Number(row.size_bytes),
      durationSec: Number(row.duration_sec),
      width: Number(row.width),
      height: Number(row.height),
      aspectRatio: String(row.aspect_ratio),
      hasAudio: Boolean(row.has_audio),
      sourceType: row.source_type as MediaAsset['sourceType'],
      parentAssetId: row.parent_asset_id ? String(row.parent_asset_id) : null,
      thumbnailUrl: thumb ? `/api/media/${encodeURIComponent(thumb)}` : null,
      createdAt: String(row.created_at),
    };
  }

  private mapJobRow(row: Record<string, unknown>): PublishJob {
    return {
      id: String(row.id),
      contentId: String(row.content_id),
      mediaAssetId: row.media_asset_id ? String(row.media_asset_id) : null,
      accountId: row.account_id ? String(row.account_id) : null,
      platform: row.platform as PlatformId,
      mode: (row.mode === 'live' ? 'live' : 'simulation') as PublishMode,
      status: row.status as PublishJob['status'],
      progressPct: Number(row.progress_pct),
      externalPostId: row.external_post_id ? String(row.external_post_id) : null,
      permalink: row.permalink ? String(row.permalink) : null,
      errorMessage: row.error_message ? String(row.error_message) : null,
      retryCount: Number(row.retry_count),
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
