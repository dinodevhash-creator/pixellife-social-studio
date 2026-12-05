import type {
  AutoUploadConfig,
  AutoUploadSyncResult,
  ContentItem,
  MediaAsset,
  PublishJob,
} from '../../shared/types.js';
import type { FetchLike } from '../adapters/live/types.js';
import { refreshYouTubeAccessToken } from '../auth/oauth.js';
import {
  downloadGoogleDriveFile,
  extractDriveFileId,
  listGoogleDriveVideos,
} from '../video/googleDrive.js';
import type { StudioOrchestrator } from './orchestrator.js';

/** `tips_kopi_pagi_01.mp4` → `Tips Kopi Pagi 01` */
export function cleanTitleFromFilename(filename: string): string {
  const base = filename
    .replace(/\.(mp4|mov|webm|mkv|m4v|avi)$/i, '')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Video Siap Tayang';
  return base
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** `#shorts, tips  kopi` → `['#shorts', '#tips', '#kopi']` */
export function parseExtraHashtags(raw: string): string[] {
  const out: string[] = [];
  for (const part of (raw || '').split(/[\s,;]+/)) {
    const cleaned = part.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!cleaned) continue;
    const tag = `#${cleaned}`;
    if (!out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out.slice(0, 15);
}

export interface PreparedReadyVideo {
  finalAsset: MediaAsset;
  reencoded: boolean;
  contents: ContentItem[];
  jobs: PublishJob[];
  nextSlotMs: number;
}

/**
 * Auto-Upload for ready-made videos: never regenerates content from scratch,
 * only runs pre-upload prep (inspection, optional 9:16/≤59s fix, copy + schedule).
 */
export class AutoUploadService {
  private syncRunning = false;
  private lastAutoCheckAt = 0;

  constructor(
    private readonly orchestrator: StudioOrchestrator,
    private readonly driveFetchFn?: FetchLike,
  ) {}

  isSyncRunning(): boolean {
    return this.syncRunning;
  }

  private get repo() {
    return this.orchestrator.repo;
  }

  private async getFreshGoogleToken(): Promise<string | null> {
    const secrets = this.repo.getConnectionSecrets('youtube_shorts');
    let token = secrets.accessToken;
    if (secrets.refreshToken) {
      try {
        token = await refreshYouTubeAccessToken(secrets.refreshToken, {
          clientId: secrets.oauthClientId,
          clientSecret: secrets.oauthClientSecret,
        });
        this.repo.updateConnection('youtube_shorts', { accessToken: token });
      } catch (err) {
        console.warn('[AutoUpload] Token refresh warning:', err);
      }
    }
    return token;
  }

  /** First drip slot: max(now, latest scheduled) + spacing. */
  computeFirstSlotMs(spacingHours: number): number {
    const latest = this.repo.getLatestScheduledAt();
    const latestMs = latest ? Date.parse(latest) : 0;
    const base = Math.max(Date.now(), Number.isFinite(latestMs) ? latestMs : 0);
    return base + Math.max(0.25, spacingHours) * 3_600_000;
  }

  async prepareReadyVideoAsset(
    asset: MediaAsset,
    config: AutoUploadConfig,
    opts?: { nextSlotMs?: number; overrideTopic?: string },
  ): Promise<PreparedReadyVideo> {
    const spacingMs = Math.max(0.25, config.postSpacingHours) * 3_600_000;
    let slotMs = opts?.nextSlotMs ?? this.computeFirstSlotMs(config.postSpacingHours);

    const needsVertical = asset.aspectRatio !== '9:16';
    const needsShortsTrim = config.platforms.includes('youtube_shorts') && asset.durationSec > 59;

    let finalAsset = asset;
    let reencoded = false;
    if (
      config.autoFixVertical &&
      (needsVertical || needsShortsTrim) &&
      (await this.orchestrator.ensureFfmpegStatus())
    ) {
      try {
        finalAsset = await this.orchestrator.transformVideo(asset.id, {
          targetAspect: needsVertical ? '9:16_blur' : 'keep',
          ...(needsShortsTrim ? { trimStartSec: 0, trimDurationSec: 59 } : {}),
        });
        reencoded = true;
      } catch (err) {
        console.warn('[AutoUpload] Auto-fix skipped, using original file:', err);
      }
    }

    const topicHint = opts?.overrideTopic?.trim() || cleanTitleFromFilename(asset.originalName);
    const actionMode =
      config.actionMode === 'schedule_drip'
        ? 'schedule'
        : config.actionMode === 'approval'
          ? 'approval'
          : 'publish_now';
    const scheduledAt = actionMode === 'schedule' ? new Date(slotMs).toISOString() : undefined;

    const { contents, jobs } = await this.orchestrator.distributeVideoToPlatforms({
      mediaAssetId: finalAsset.id,
      platforms: config.platforms,
      topicHint,
      actionMode,
      scheduledAt,
      briefHint: config.briefHint,
      extraHashtags: parseExtraHashtags(config.defaultHashtags),
      ctaFooter: config.ctaFooter,
    });

    if (actionMode === 'schedule') slotMs += spacingMs;
    return { finalAsset, reencoded, contents, jobs, nextSlotMs: slotMs };
  }

  private summarize(
    processed: number,
    reencoded: number,
    skipped: number,
    config: AutoUploadConfig,
    source: 'drive' | 'batch',
  ): string {
    const modeLabel =
      config.actionMode === 'schedule_drip'
        ? `dijadwalkan berurutan tiap ${config.postSpacingHours} jam`
        : config.actionMode === 'approval'
          ? 'masuk Approval Queue'
          : 'langsung diupload';
    const src = source === 'drive' ? 'Drive' : 'batch upload';
    if (processed === 0) {
      return skipped > 0
        ? `Tidak ada video baru di ${src} (${skipped} sudah pernah diproses).`
        : `Tidak ada video baru di ${src}.`;
    }
    return `${processed} video dari ${src} ${modeLabel} (${processed - reencoded} tanpa re-encode${
      reencoded > 0 ? `, ${reencoded} dirapikan 9:16/≤59s` : ''
    }${skipped > 0 ? `, ${skipped} duplikat dilewati` : ''}).`;
  }

  async syncDriveFolder(opts?: {
    overrideConfig?: Partial<AutoUploadConfig>;
  }): Promise<AutoUploadSyncResult> {
    if (this.syncRunning) {
      throw new Error('Sync Auto-Upload sedang berjalan. Tunggu sebentar lalu coba lagi.');
    }
    this.syncRunning = true;
    const config: AutoUploadConfig = { ...this.repo.getAutoUploadConfig(), ...opts?.overrideConfig };

    try {
      const folderUrl = config.driveFolderUrl.trim();
      if (!folderUrl) throw new Error('Tempel link folder Google Drive terlebih dahulu.');
      const folderId = extractDriveFileId(folderUrl);
      if (!folderId) throw new Error('Format link folder Google Drive tidak dikenali.');

      const token = await this.getFreshGoogleToken();
      if (!token) {
        const err = new Error(
          'Auto-Watch Folder memerlukan Login Google (izin Google Drive). Klik "Hubungkan Google" terlebih dahulu.',
        ) as Error & { needsDriveScope?: boolean };
        err.needsDriveScope = true;
        throw err;
      }

      const files = await listGoogleDriveVideos(token, {
        folder: folderUrl,
        pageSize: 30,
        fetchFn: this.driveFetchFn,
      });
      const unprocessed = files.filter((f) => !this.repo.isDriveFileProcessed(f.id));
      const skippedDuplicateCount = files.length - unprocessed.length;
      // Drive lists newest-first; upload oldest-first so the drip order follows creation order
      const batch = unprocessed
        .slice()
        .reverse()
        .slice(0, Math.max(1, config.maxPerSync));

      const contents: ContentItem[] = [];
      const jobs: PublishJob[] = [];
      let reencodedCount = 0;
      let slotMs = this.computeFirstSlotMs(config.postSpacingHours);

      for (const file of batch) {
        const downloaded = await downloadGoogleDriveFile({
          fileId: file.id,
          destDir: this.orchestrator.mediaDir,
          preferredName: file.name,
          accessToken: token,
          fetchFn: this.driveFetchFn,
        });
        const asset = await this.orchestrator.registerUploadedVideo({
          filename: downloaded.filename,
          originalName: downloaded.originalName,
          mimeType: downloaded.mimeType,
        });
        const prepared = await this.prepareReadyVideoAsset(asset, config, { nextSlotMs: slotMs });
        slotMs = prepared.nextSlotMs;
        if (prepared.reencoded) reencodedCount += 1;
        contents.push(...prepared.contents);
        jobs.push(...prepared.jobs);
        this.repo.markDriveFileProcessed({
          driveFileId: file.id,
          folderId,
          filename: file.name,
          mediaAssetId: prepared.finalAsset.id,
          status:
            config.actionMode === 'schedule_drip'
              ? 'scheduled'
              : config.actionMode === 'approval'
                ? 'pending_approval'
                : 'published',
          processedAt: new Date().toISOString(),
        });
      }

      const summary = this.summarize(
        batch.length,
        reencodedCount,
        skippedDuplicateCount,
        config,
        'drive',
      );
      const saved = this.repo.saveAutoUploadConfig({
        lastSyncAt: new Date().toISOString(),
        lastSyncSummary: summary,
        lastSyncError: null,
      });
      this.repo.addLog(null, 'Raka', 'success', 'auto_upload_sync', `Auto-Upload: ${summary}`);
      this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());

      return {
        config: saved,
        scannedCount: files.length,
        skippedDuplicateCount,
        processedCount: batch.length,
        reencodedCount,
        contents,
        jobs,
        processedFiles: this.repo.listProcessedDriveFiles(30),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.repo.saveAutoUploadConfig({
        lastSyncAt: new Date().toISOString(),
        lastSyncError: message,
      });
      this.repo.addLog(null, 'Raka', 'warning', 'auto_upload_sync_failed', `Auto-Upload gagal: ${message}`);
      this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());
      throw err;
    } finally {
      this.syncRunning = false;
    }
  }

  async prepareBatchUploadedFiles(
    files: Array<{ filename: string; originalName: string; mimetype: string }>,
    overrideConfig?: Partial<AutoUploadConfig>,
  ): Promise<AutoUploadSyncResult> {
    if (files.length === 0) throw new Error('Pilih minimal 1 video siap tayang.');
    const config: AutoUploadConfig = { ...this.repo.getAutoUploadConfig(), ...overrideConfig };
    const contents: ContentItem[] = [];
    const jobs: PublishJob[] = [];
    let reencodedCount = 0;
    let slotMs = this.computeFirstSlotMs(config.postSpacingHours);

    for (const file of files) {
      const asset = await this.orchestrator.registerUploadedVideo({
        filename: file.filename,
        originalName: file.originalName,
        mimeType: file.mimetype,
      });
      const prepared = await this.prepareReadyVideoAsset(asset, config, { nextSlotMs: slotMs });
      slotMs = prepared.nextSlotMs;
      if (prepared.reencoded) reencodedCount += 1;
      contents.push(...prepared.contents);
      jobs.push(...prepared.jobs);
    }

    const summary = this.summarize(files.length, reencodedCount, 0, config, 'batch');
    this.repo.addLog(null, 'Raka', 'success', 'auto_upload_batch', `Auto-Upload: ${summary}`);
    this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());

    return {
      config: this.repo.getAutoUploadConfig(),
      scannedCount: files.length,
      skippedDuplicateCount: 0,
      processedCount: files.length,
      reencodedCount,
      contents,
      jobs,
      processedFiles: this.repo.listProcessedDriveFiles(30),
    };
  }

  /** Called by StudioScheduler every tick; never throws. */
  async syncIfDue(): Promise<void> {
    const config = this.repo.getAutoUploadConfig();
    if (!config.enabled || !config.driveFolderUrl.trim() || this.syncRunning) return;
    const intervalMs = Math.max(5, config.checkIntervalMin) * 60_000;
    const lastMs = Math.max(
      this.lastAutoCheckAt,
      config.lastSyncAt ? Date.parse(config.lastSyncAt) || 0 : 0,
    );
    if (Date.now() - lastMs < intervalMs) return;
    this.lastAutoCheckAt = Date.now();
    try {
      await this.syncDriveFolder();
    } catch (err) {
      console.warn('[AutoUpload] Scheduled sync failed:', err instanceof Error ? err.message : err);
    }
  }
}
