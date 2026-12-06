import type {
  AISettingsStatus,
  AgentState,
  AutoUploadConfig,
  AutoUploadSyncResult,
  BrandProfile,
  ClipDistributionMode,
  ClipIntakeActionMode,
  ClipperAccount,
  ClipperFleetSnapshot,
  ClipperIntakeResult,
  ClipperMatrixResponse,
  ClipperProcessedDriveEntry,
  ContentItem,
  DriveAuthSource,
  GoogleAuthStatus,
  InteractionItem,
  MediaAsset,
  MetadataSheetRow,
  PlatformConnection,
  PlatformId,
  ProcessedDriveFile,
  PublishJob,
  PublishMode,
  QuickProduceActionMode,
  QuickProduceResponse,
  StudioEvent,
  StudioStateSnapshot,
  TikTokCreatorInfo,
  TikTokPostOptions,
  TikTokVerificationConfig,
  VideoTransformOptions,
} from '../../shared/types';
import { standaloneEngine } from './standaloneEngine';

let useStandalone = import.meta.env.VITE_STANDALONE_MODE === 'true';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(
      typeof body?.error === 'string' ? body.error : `Request failed (${res.status})`,
    );
  }
  return res.json() as Promise<T>;
}

export const api = {
  isStandalone: () => useStandalone,

  getState: async (): Promise<StudioStateSnapshot> => {
    if (useStandalone) return standaloneEngine.getState();
    try {
      return await request<StudioStateSnapshot>('/api/state');
    } catch {
      useStandalone = true;
      return standaloneEngine.getState();
    }
  },

  updateBrand: async (patch: Partial<BrandProfile>): Promise<BrandProfile> => {
    if (useStandalone) return standaloneEngine.updateBrand(patch);
    return request<BrandProfile>('/api/brand', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  runPipeline: async (opts?: {
    platforms?: PlatformId[];
    topicHint?: string;
  }): Promise<{ items: ContentItem[]; count: number }> => {
    if (useStandalone) return standaloneEngine.runPipeline(opts);
    return request<{ items: ContentItem[]; count: number }>('/api/pipeline/run', {
      method: 'POST',
      body: JSON.stringify(opts ?? {}),
    });
  },

  quickProduce: async (opts: {
    prompt: string;
    driveUrl?: string;
    platforms?: PlatformId[];
    actionMode?: QuickProduceActionMode;
    autoConvert916?: boolean;
  }): Promise<QuickProduceResponse> => {
    if (useStandalone) {
      if (opts.driveUrl?.trim()) {
        throw new Error(
          'Import video dari link Google Drive membutuhkan Full-Stack Server (Fly.io / lokal).',
        );
      }
      const cleanTopic = opts.prompt.trim().slice(0, 140);
      const updatedBrand = standaloneEngine.updateBrand({
        niche: cleanTopic,
        ...(opts.platforms && opts.platforms.length > 0
          ? { activePlatforms: opts.platforms }
          : {}),
      });
      const res = await standaloneEngine.runPipeline({
        platforms: opts.platforms,
        topicHint: cleanTopic,
      });
      const actionMode = opts.actionMode ?? 'approval';
      const contents = await Promise.all(
        res.items.map(async (item) => {
          if (actionMode === 'schedule') {
            return standaloneEngine.approveContent(item.id);
          }
          if (actionMode === 'publish_now') {
            return standaloneEngine.publishContent(item.id);
          }
          return item;
        }),
      );
      return {
        brand: updatedBrand,
        brief: {
          niche: updatedBrand.niche,
          targetAudience: updatedBrand.targetAudience,
          toneOfVoice: updatedBrand.toneOfVoice,
          language: updatedBrand.language,
          contentPillars: updatedBrand.contentPillars,
          topicHint: cleanTopic,
        },
        mediaAsset: null,
        autoConverted916: false,
        usedDriveMethod: null,
        driveSourceName: null,
        actionMode,
        contents,
        jobs: [],
      };
    }

    return request<QuickProduceResponse>('/api/pipeline/quick-produce', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  },

  sendAgentCoffeeBreak: async (agentId: string): Promise<AgentState> => {
    if (useStandalone) return standaloneEngine.sendAgentCoffeeBreak(agentId);
    return request<AgentState>(`/api/agents/${agentId}/coffee-break`, {
      method: 'POST',
    });
  },

  // Video Studio APIs
  uploadVideo: async (file: File): Promise<MediaAsset> => {
    if (useStandalone) {
      throw new Error(
        'Upload & render MP4 FFmpeg membutuhkan Full-Stack Server (jalankan npm run dev / Docker).',
      );
    }
    const form = new FormData();
    form.append('video', file);
    const res = await fetch('/api/media/upload', { method: 'POST', body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(typeof body?.error === 'string' ? body.error : 'Upload gagal');
    }
    return res.json() as Promise<MediaAsset>;
  },

  transformVideo: async (
    mediaId: string,
    options: VideoTransformOptions,
  ): Promise<MediaAsset> => {
    if (useStandalone) {
      throw new Error('FFmpeg Transform hanya tersedia di Full-Stack Server.');
    }
    return request<MediaAsset>(`/api/media/${mediaId}/transform`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
  },

  generateShortVideo: async (opts: {
    contentId?: string;
    topic?: string;
    includeVoiceover?: boolean;
  }): Promise<{ asset: MediaAsset; contentId?: string }> => {
    if (useStandalone) {
      throw new Error(
        'Render MP4 9:16 via FFmpeg hanya tersedia di Full-Stack Server (npm run dev / Docker).',
      );
    }
    return request<{ asset: MediaAsset; contentId?: string }>('/api/media/generate-short', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  },

  listGoogleDriveFiles: async (opts?: {
    q?: string;
    folder?: string;
  }): Promise<{
    connected: boolean;
    needsDriveScope: boolean;
    files: Array<{
      id: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      modifiedTime: string;
      thumbnailLink: string | null;
      durationSec: number | null;
      width: number | null;
      height: number | null;
    }>;
    error?: string;
  }> => {
    if (useStandalone) {
      return {
        connected: false,
        needsDriveScope: true,
        files: [],
        error: 'Import Google Drive hanya tersedia di Full-Stack Server (Fly.io / lokal).',
      };
    }
    const params = new URLSearchParams();
    if (opts?.q) params.set('q', opts.q);
    if (opts?.folder) params.set('folder', opts.folder);
    const qs = params.toString();
    return request(`/api/gdrive/files${qs ? `?${qs}` : ''}`);
  },

  importFromGoogleDrive: async (opts: {
    fileUrlOrId: string;
    fileName?: string;
  }): Promise<{ asset: MediaAsset; method: 'oauth' | 'public_link' }> => {
    if (useStandalone) {
      throw new Error('Import Google Drive hanya tersedia di Full-Stack Server (Fly.io / lokal).');
    }
    return request('/api/gdrive/import', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  },

  distributeVideo: async (opts: {
    mediaAssetId: string;
    platforms: PlatformId[];
    topicHint?: string;
    publishNow?: boolean;
    scheduledAt?: string;
    tiktokOptions?: TikTokPostOptions;
  }): Promise<{ contents: ContentItem[]; jobs: PublishJob[] }> => {
    if (useStandalone) {
      throw new Error('Distribusi video MP4 hanya tersedia di Full-Stack Server.');
    }
    return request<{ contents: ContentItem[]; jobs: PublishJob[] }>('/api/video/distribute', {
      method: 'POST',
      body: JSON.stringify(opts),
    });
  },

  retryPublishJob: async (jobId: string): Promise<{ content: ContentItem; job: PublishJob }> => {
    if (useStandalone) {
      throw new Error('Retry job hanya tersedia di Full-Stack Server.');
    }
    return request<{ content: ContentItem; job: PublishJob }>(`/api/jobs/${jobId}/retry`, {
      method: 'POST',
    });
  },

  getTikTokVerification: async (): Promise<TikTokVerificationConfig> => {
    if (useStandalone) {
      return {
        filename: '',
        content: '',
        contactEmail: '',
        verificationUrl: null,
        configured: false,
        files: [],
      };
    }
    return request<TikTokVerificationConfig>('/api/tiktok/verification');
  },

  saveTikTokVerification: async (patch: {
    filename?: string;
    content?: string;
    deleteFilename?: string;
    contactEmail?: string;
  }): Promise<TikTokVerificationConfig> => {
    if (useStandalone) {
      throw new Error(
        'Verifikasi URL TikTok dinamis hanya aktif di Full-Stack Server (Fly.io / lokal).',
      );
    }
    return request<TikTokVerificationConfig>('/api/tiktok/verification', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  convertTikTokDemoVideo: async (
    blob: Blob,
    filename = 'sandbox-recording.webm',
  ): Promise<{ url: string; filename: string; sizeBytes: number; durationSec: number }> => {
    if (useStandalone) {
      throw new Error('Konversi MP4 FFmpeg hanya tersedia di Full-Stack Server (Fly.io / lokal).');
    }
    const form = new FormData();
    form.append('video', blob, filename);
    const res = await fetch('/api/tiktok/demo-convert', { method: 'POST', body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(typeof body?.error === 'string' ? body.error : 'Konversi MP4 gagal.');
    }
    return res.json() as Promise<{
      url: string;
      filename: string;
      sizeBytes: number;
      durationSec: number;
    }>;
  },

  getTikTokCreatorInfo: async (): Promise<{
    connected: boolean;
    creatorInfo: TikTokCreatorInfo | null;
    error?: string;
  }> => {
    if (useStandalone) {
      return {
        connected: false,
        creatorInfo: null,
        error: 'TikTok Creator Info hanya tersedia di Full-Stack Server.',
      };
    }
    return request('/api/tiktok/creator-info');
  },

  getGoogleAuthStatus: async (
    returnTo?: 'mission' | 'video' | 'settings',
  ): Promise<GoogleAuthStatus> => {
    if (useStandalone) {
      return {
        oauthConfigured: false,
        hasToken: false,
        driveConnected: false,
        needsDriveScope: true,
        apiDisabled: false,
        apiEnableUrl: null,
        accountEmail: null,
        accountName: null,
        youtubeHandle: null,
        authorizeUrl: null,
        redirectUri: null,
        error: 'Google Auth (Drive & YouTube) hanya aktif di Full-Stack Server (Fly.io / lokal).',
      };
    }
    const qs = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
    return request<GoogleAuthStatus>(`/api/oauth/google/status${qs}`);
  },

  getOAuthStart: async (
    platform: PlatformId | 'google',
    returnTo?: 'mission' | 'video' | 'settings',
  ): Promise<{
    configured: boolean;
    authorizeUrl: string | null;
    redirectUri: string | null;
    missingEnv: string[];
  }> => {
    if (useStandalone) {
      return {
        configured: false,
        authorizeUrl: null,
        redirectUri: null,
        missingEnv: ['FULL_STACK_SERVER'],
      };
    }
    const qs = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : '';
    return request(`/api/oauth/${platform}/start${qs}`);
  },

  getAutoUploadConfig: async (): Promise<{
    config: AutoUploadConfig;
    processedFiles: ProcessedDriveFile[];
    syncRunning?: boolean;
  }> => {
    if (useStandalone) {
      throw new Error('Auto-Upload Konten Siap Tayang hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/auto-upload/config');
  },

  saveAutoUploadConfig: async (
    patch: Partial<AutoUploadConfig>,
  ): Promise<{ config: AutoUploadConfig; processedFiles: ProcessedDriveFile[] }> => {
    if (useStandalone) {
      throw new Error('Auto-Upload hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/auto-upload/config', { method: 'PUT', body: JSON.stringify(patch) });
  },

  syncAutoUploadNow: async (patch?: Partial<AutoUploadConfig>): Promise<AutoUploadSyncResult> => {
    if (useStandalone) {
      throw new Error('Sync Folder Google Drive hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/auto-upload/sync-now', {
      method: 'POST',
      body: JSON.stringify(patch ?? {}),
    });
  },

  batchUploadReadyVideos: async (
    files: File[],
    opts: Partial<AutoUploadConfig>,
  ): Promise<AutoUploadSyncResult> => {
    if (useStandalone) {
      throw new Error('Batch upload video siap tayang hanya aktif di Full-Stack Server (Fly.io).');
    }
    const form = new FormData();
    for (const f of files.slice(0, 10)) form.append('videos', f);
    if (opts.platforms) form.append('platforms', JSON.stringify(opts.platforms));
    if (opts.actionMode) form.append('actionMode', opts.actionMode);
    if (opts.postSpacingHours) form.append('postSpacingHours', String(opts.postSpacingHours));
    if (opts.autoFixVertical !== undefined) form.append('autoFixVertical', String(opts.autoFixVertical));
    if (opts.briefHint !== undefined) form.append('briefHint', opts.briefHint);
    if (opts.defaultHashtags !== undefined) form.append('defaultHashtags', opts.defaultHashtags);
    if (opts.ctaFooter !== undefined) form.append('ctaFooter', opts.ctaFooter);
    const res = await fetch('/api/auto-upload/batch-upload', { method: 'POST', body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(typeof body?.error === 'string' ? body.error : 'Batch upload gagal.');
    }
    return res.json() as Promise<AutoUploadSyncResult>;
  },

  deleteProcessedDriveFile: async (
    driveFileId: string,
  ): Promise<{ deleted: boolean; processedFiles: ProcessedDriveFile[] }> => {
    if (useStandalone) return { deleted: false, processedFiles: [] };
    return request(`/api/auto-upload/history/${encodeURIComponent(driveFileId)}`, {
      method: 'DELETE',
    });
  },

  approveAllPending: async (
    postSpacingHours?: number,
  ): Promise<{ count: number; items: ContentItem[] }> => {
    if (useStandalone) {
      throw new Error('Jadwalkan Semua hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/content/approve-all', {
      method: 'POST',
      body: JSON.stringify(postSpacingHours ? { postSpacingHours } : {}),
    });
  },

  updateContent: async (id: string, patch: Partial<ContentItem>): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.updateContent(id, patch);
    return request<ContentItem>(`/api/content/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  approveContent: async (id: string, scheduledAt?: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.approveContent(id, scheduledAt);
    return request<ContentItem>(`/api/content/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ scheduledAt }),
    });
  },

  reviseContent: async (id: string, feedback: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.reviseContent(id, feedback);
    return request<ContentItem>(`/api/content/${id}/revise`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    });
  },

  publishContent: async (id: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.publishContent(id);
    return request<ContentItem>(`/api/content/${id}/publish`, {
      method: 'POST',
    });
  },

  rejectContent: async (id: string): Promise<ContentItem> => {
    if (useStandalone) return standaloneEngine.rejectContent(id);
    return request<ContentItem>(`/api/content/${id}/reject`, {
      method: 'POST',
    });
  },

  deleteContent: async (id: string): Promise<{ deleted: boolean; id: string }> => {
    if (useStandalone) {
      standaloneEngine.rejectContent(id);
      return { deleted: true, id };
    }
    return request<{ deleted: boolean; id: string }>(`/api/content/${id}`, {
      method: 'DELETE',
    });
  },

  bulkDeleteContents: async (
    ids: string[],
  ): Promise<{ deletedCount: number; deletedIds: string[] }> => {
    if (useStandalone) {
      for (const id of ids) standaloneEngine.rejectContent(id);
      return { deletedCount: ids.length, deletedIds: ids };
    }
    return request<{ deletedCount: number; deletedIds: string[] }>('/api/content/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    });
  },

  clearScheduledContents: async (): Promise<{ deletedCount: number }> => {
    if (useStandalone) {
      return { deletedCount: 0 };
    }
    return request<{ deletedCount: number }>('/api/content/scheduled/clear', {
      method: 'DELETE',
    });
  },

  simulateInteractions: async (
    contentId?: string,
  ): Promise<{ interactions: InteractionItem[] }> => {
    if (useStandalone) return standaloneEngine.simulateInteractions(contentId);
    return request<{ interactions: InteractionItem[] }>('/api/interactions/simulate', {
      method: 'POST',
      body: JSON.stringify({ contentId }),
    });
  },

  replyInteraction: async (id: string, replyText?: string): Promise<InteractionItem> => {
    if (useStandalone) return standaloneEngine.replyInteraction(id, replyText);
    return request<InteractionItem>(`/api/interactions/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ replyText }),
    });
  },

  generateAnalyticsInsight: async (): Promise<{
    summary: string;
    recommendations: string[];
    bestPlatform: string;
    generatedAt: string;
  }> => {
    if (useStandalone) return standaloneEngine.generateAnalyticsInsight();
    return request('/api/analytics/insight', { method: 'POST' });
  },

  updateConnection: async (
    platform: PlatformId,
    patch: {
      enabled?: boolean;
      mode?: PublishMode;
      handle?: string;
      accountId?: string;
      publishTarget?: 'direct' | 'inbox';
      accessToken?: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
    },
  ): Promise<PlatformConnection> => {
    if (useStandalone) return standaloneEngine.updateConnection(platform, patch);
    return request<PlatformConnection>(`/api/connections/${platform}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  syncConnectionProfile: async (
    platform: PlatformId,
    opts?: { syncBrand?: boolean },
  ): Promise<{
    profile: { handle: string; accountId: string; displayName: string };
    connection: PlatformConnection;
    brand: BrandProfile;
  }> => {
    if (useStandalone) {
      throw new Error('Sync Profil Akun OAuth hanya tersedia di Full-Stack Server (Fly.io / lokal).');
    }
    return request(`/api/connections/${platform}/sync-profile`, {
      method: 'POST',
      body: JSON.stringify(opts ?? {}),
    });
  },

  updateAISettings: async (patch: {
    geminiApiKey?: string;
    model?: string;
    forceDemoMode?: boolean;
    simulationSpeed?: number;
    publicBaseUrl?: string;
  }): Promise<AISettingsStatus> => {
    if (useStandalone) return standaloneEngine.updateAISettings(patch);
    return request<AISettingsStatus>('/api/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  getClipperFleet: async (): Promise<ClipperFleetSnapshot> => {
    if (useStandalone) return buildStandaloneClipperFleet();
    try {
      return await request<ClipperFleetSnapshot>('/api/clipper/fleet');
    } catch {
      useStandalone = true;
      return buildStandaloneClipperFleet();
    }
  },

  getClipperMatrix: async (days = 7): Promise<ClipperMatrixResponse> => {
    if (useStandalone) return buildStandaloneClipperMatrix(days);
    return request<ClipperMatrixResponse>(`/api/clipper/matrix?days=${days}`);
  },

  createClipperAccount: async (input: {
    name: string;
    platform: PlatformId;
    handle: string;
    externalAccountId?: string;
    niche?: string;
    colorTag?: string;
    mode?: PublishMode;
    publishTarget?: 'direct' | 'inbox';
    accessToken?: string;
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
  }): Promise<{ account: ClipperAccount }> => {
    if (useStandalone) {
      throw new Error('Tambah akun hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/clipper/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  updateClipperAccount: async (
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
    }>,
  ): Promise<{ account: ClipperAccount }> => {
    if (useStandalone) {
      throw new Error('Edit akun hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request(`/api/clipper/accounts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteClipperAccount: async (id: string): Promise<{ deleted: boolean }> => {
    if (useStandalone) {
      throw new Error('Hapus akun hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request(`/api/clipper/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  syncClipperAccountDrive: async (
    id: string,
  ): Promise<ClipperIntakeResult & { account: ClipperAccount }> => {
    if (useStandalone) {
      throw new Error('Sync Google Drive hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request(`/api/clipper/accounts/${encodeURIComponent(id)}/sync-drive`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  syncAllClipperDrives: async (): Promise<{
    syncedAccounts: number;
    totalNewClips: number;
    errors: Array<{ accountId: string; handle: string; error: string }>;
  }> => {
    if (useStandalone) {
      throw new Error('Sync semua folder hanya aktif di Full-Stack Server (Fly.io).');
    }
    return request('/api/clipper/sync-all-drives', { method: 'POST', body: JSON.stringify({}) });
  },

  getAccountDriveHistory: async (
    accountId: string,
  ): Promise<{ files: ClipperProcessedDriveEntry[] }> => {
    if (useStandalone) return { files: [] };
    return request(`/api/clipper/accounts/${encodeURIComponent(accountId)}/drive-history`);
  },

  deleteAccountDriveHistory: async (
    accountId: string,
    driveFileId: string,
  ): Promise<{ deleted: boolean; files: ClipperProcessedDriveEntry[] }> => {
    if (useStandalone) return { deleted: false, files: [] };
    return request(
      `/api/clipper/accounts/${encodeURIComponent(accountId)}/drive-history/${encodeURIComponent(driveFileId)}`,
      { method: 'DELETE' },
    );
  },

  parseMetadataSheet: async (
    file: File,
  ): Promise<{ filename: string; count: number; rows: MetadataSheetRow[] }> => {
    if (useStandalone) {
      throw new Error('Import Excel/CSV hanya aktif di Full-Stack Server (Fly.io).');
    }
    const form = new FormData();
    form.append('sheet', file);
    const res = await fetch('/api/clipper/parse-sheet', { method: 'POST', body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(typeof body?.error === 'string' ? body.error : 'Gagal membaca file Excel/CSV.');
    }
    return res.json() as Promise<{ filename: string; count: number; rows: MetadataSheetRow[] }>;
  },

  intakeBatchClips: async (
    files: File[],
    opts: {
      mode: ClipDistributionMode;
      accountIds: string[];
      actionMode: ClipIntakeActionMode;
      clipMeta?: Array<{ title?: string; description?: string; hashtags?: string }>;
      overrideHashtags?: string;
      overrideCta?: string;
      overrideBrief?: string;
      autoFixVertical?: boolean;
    },
  ): Promise<ClipperIntakeResult> => {
    if (useStandalone) {
      throw new Error('Upload klip batch hanya aktif di Full-Stack Server (Fly.io).');
    }
    const form = new FormData();
    for (const f of files.slice(0, 20)) form.append('videos', f);
    form.append('mode', opts.mode);
    form.append('accountIds', JSON.stringify(opts.accountIds));
    form.append('actionMode', opts.actionMode);
    if (opts.clipMeta) form.append('clipMeta', JSON.stringify(opts.clipMeta));
    if (opts.overrideHashtags !== undefined) form.append('overrideHashtags', opts.overrideHashtags);
    if (opts.overrideCta !== undefined) form.append('overrideCta', opts.overrideCta);
    if (opts.overrideBrief !== undefined) form.append('overrideBrief', opts.overrideBrief);
    if (opts.autoFixVertical !== undefined) form.append('autoFixVertical', String(opts.autoFixVertical));

    const res = await fetch('/api/clipper/intake/batch', { method: 'POST', body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(typeof body?.error === 'string' ? body.error : 'Batch intake gagal.');
    }
    return res.json() as Promise<ClipperIntakeResult>;
  },

  saveGlobalOAuthApp: async (
    platform: 'youtube_shorts' | 'tiktok',
    creds: { clientId?: string; clientSecret?: string },
  ): Promise<{ ok: boolean }> => {
    if (useStandalone) {
      throw new Error('OAuth App hanya dapat disimpan di Full-Stack Server (Fly.io).');
    }
    return request('/api/clipper/oauth-apps', {
      method: 'PUT',
      body: JSON.stringify({ platform, ...creds }),
    });
  },

  getAccountOAuthStart: async (
    platform: PlatformId | 'google' | 'master_drive',
    opts?: {
      accountId?: string;
      returnTo?: 'fleet' | 'intake' | 'schedule' | 'accounts' | 'settings';
      purpose?: 'account' | 'master_drive';
    },
  ): Promise<{
    configured: boolean;
    authorizeUrl: string | null;
    redirectUri: string | null;
    missingEnv: string[];
  }> => {
    if (useStandalone) {
      return {
        configured: false,
        authorizeUrl: null,
        redirectUri: null,
        missingEnv: ['FULL_STACK_SERVER'],
      };
    }
    const params = new URLSearchParams();
    if (opts?.accountId) params.set('accountId', opts.accountId);
    if (opts?.returnTo) params.set('returnTo', opts.returnTo);
    if (opts?.purpose) params.set('purpose', opts.purpose);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request(`/api/oauth/${platform}/start${qs}`);
  },

  subscribeEvents: (onEvent: (evt: StudioEvent) => void): (() => void) => {
    if (useStandalone) {
      return standaloneEngine.subscribe(onEvent);
    }

    let fallbackUnsub: (() => void) | null = null;
    const es = new EventSource('/api/events?skipInitial=1');
    es.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as StudioEvent;
        onEvent(parsed);
      } catch {
        // ignore heartbeat
      }
    };
    es.onerror = () => {
      if (!fallbackUnsub && es.readyState === EventSource.CLOSED) {
        useStandalone = true;
        fallbackUnsub = standaloneEngine.subscribe(onEvent);
      }
    };
    return () => {
      es.close();
      fallbackUnsub?.();
    };
  },
};

function buildStandaloneClipperFleet(): ClipperFleetSnapshot {
  const now = new Date();
  const iso = now.toISOString();
  const nextSlot = new Date(now.getTime() + 2 * 3_600_000).toISOString();
  const accounts = [
    {
      id: 'demo-yt-1',
      name: 'Klip Podcast Motivasi',
      platform: 'youtube_shorts' as PlatformId,
      handle: '@podcast_klip_id',
      externalAccountId: 'UCdemo001',
      niche: 'Podcast & Bisnis',
      colorTag: '#DC2626',
      mode: 'live' as PublishMode,
      paused: false,
      publishTarget: 'direct' as const,
      hasCredentials: true,
      hasRefreshToken: true,
      postingSlots: ['08:00', '13:00', '19:00'],
      timezone: 'Asia/Jakarta',
      jitterMinutes: 10,
      maxPostsPerDay: 3,
      autoWatchEnabled: true,
      driveFolderUrl: 'https://drive.google.com/drive/folders/demoPodcast',
      driveAuthSource: 'master' as DriveAuthSource,
      checkIntervalMin: 15,
      maxPerSync: 5,
      autoFixVertical: true,
      titlePrefix: '',
      descriptionTemplate: '',
      briefHint: 'Hook kuat 3 detik pertama',
      defaultHashtags: '#shorts #podcast #motivasi',
      ctaFooter: 'Subscribe untuk klip harian!',
      lastSyncedAt: iso,
      lastSyncSummary: '3 klip baru masuk jadwal slot (3 zero re-encode).',
      lastSyncError: null,
      createdAt: iso,
      updatedAt: iso,
      metrics: {
        postedToday: 2,
        dailyTarget: 3,
        queuedCount: 9,
        failedCount: 0,
        runwayDays: 3,
        runwayStatus: 'healthy' as const,
        streakDays: 12,
        nextScheduledAt: nextSlot,
        lastPublishedAt: iso,
      },
    },
    {
      id: 'demo-tt-1',
      name: 'Gaming Highlights Daily',
      platform: 'tiktok' as PlatformId,
      handle: '@clutchclips_gg',
      externalAccountId: 'tt_demo002',
      niche: 'Gaming & Esports',
      colorTag: '#0F172A',
      mode: 'live' as PublishMode,
      paused: false,
      publishTarget: 'inbox' as const,
      hasCredentials: true,
      hasRefreshToken: true,
      postingSlots: ['11:00', '16:00', '21:00'],
      timezone: 'Asia/Jakarta',
      jitterMinutes: 15,
      maxPostsPerDay: 3,
      autoWatchEnabled: true,
      driveFolderUrl: 'https://drive.google.com/drive/folders/demoGaming',
      driveAuthSource: 'master' as DriveAuthSource,
      checkIntervalMin: 30,
      maxPerSync: 5,
      autoFixVertical: true,
      titlePrefix: '[CLUTCH]',
      descriptionTemplate: '',
      briefHint: 'Singkat dan hype',
      defaultHashtags: '#fyp #gamingclips',
      ctaFooter: 'Follow buat momen GG tiap hari!',
      lastSyncedAt: iso,
      lastSyncSummary: 'Stok klip tinggal 1 hari lagi.',
      lastSyncError: null,
      createdAt: iso,
      updatedAt: iso,
      metrics: {
        postedToday: 1,
        dailyTarget: 3,
        queuedCount: 3,
        failedCount: 0,
        runwayDays: 1,
        runwayStatus: 'low' as const,
        streakDays: 5,
        nextScheduledAt: nextSlot,
        lastPublishedAt: iso,
      },
    },
    {
      id: 'demo-yt-2',
      name: 'Fakta Unik 60 Detik',
      platform: 'youtube_shorts' as PlatformId,
      handle: '@faktaunik_shorts',
      externalAccountId: '',
      niche: 'Edukasi & Fakta',
      colorTag: '#EA580C',
      mode: 'simulation' as PublishMode,
      paused: false,
      publishTarget: 'direct' as const,
      hasCredentials: false,
      hasRefreshToken: false,
      postingSlots: ['09:00', '18:00'],
      timezone: 'Asia/Jakarta',
      jitterMinutes: 10,
      maxPostsPerDay: 2,
      autoWatchEnabled: false,
      driveFolderUrl: '',
      driveAuthSource: 'master' as DriveAuthSource,
      checkIntervalMin: 15,
      maxPerSync: 3,
      autoFixVertical: true,
      titlePrefix: '',
      descriptionTemplate: '',
      briefHint: '',
      defaultHashtags: '#shorts #faktaunik',
      ctaFooter: '',
      lastSyncedAt: null,
      lastSyncSummary: null,
      lastSyncError: null,
      createdAt: iso,
      updatedAt: iso,
      metrics: {
        postedToday: 0,
        dailyTarget: 2,
        queuedCount: 0,
        failedCount: 0,
        runwayDays: 0,
        runwayStatus: 'empty' as const,
        streakDays: 0,
        nextScheduledAt: null,
        lastPublishedAt: null,
      },
    },
  ];

  return {
    summary: {
      totalAccounts: 3,
      activeAccounts: 3,
      pausedAccounts: 0,
      liveAccounts: 2,
      postedTodayTotal: 3,
      dailyTargetTotal: 8,
      queuedTotal: 12,
      failedTotal: 0,
      lowRunwayAccounts: 1,
      emptyRunwayAccounts: 1,
    },
    accounts,
    queue: [],
    mediaAssets: [],
    recentJobs: [],
    logs: [
      {
        id: 'demo-log-1',
        agentId: null,
        agentName: 'ClipOps',
        level: 'info',
        action: 'demo_mode',
        message: 'Mode Demo Statis (GitHub Pages). Buka server Fly.io untuk upload & OAuth live.',
        createdAt: iso,
      },
    ],
    masterDrive: {
      oauthConfigured: false,
      hasToken: false,
      driveConnected: false,
      needsDriveScope: true,
      apiDisabled: false,
      apiEnableUrl: null,
      accountEmail: null,
      accountName: null,
      youtubeHandle: null,
      authorizeUrl: null,
      redirectUri: null,
      error: 'Demo statis — aktif penuh di Full-Stack Server (Fly.io).',
    },
    oauthApps: {
      google: { configured: false, hasDbOverride: false, redirectUri: '' },
      tiktok: { configured: false, hasDbOverride: false, redirectUri: '' },
    },
    ffmpegAvailable: false,
    publicBaseUrl: '',
    aiStatus: {
      provider: 'demo',
      geminiConfigured: false,
      forceDemoMode: true,
      model: 'gemini-2.5-flash',
      studioClockMinutes: 555,
      dayNumber: 1,
      simulationSpeed: 1,
      ffmpegAvailable: false,
      publicBaseUrl: '',
    },
  };
}

function buildStandaloneClipperMatrix(daysCount: number): ClipperMatrixResponse {
  const fleet = buildStandaloneClipperFleet();
  const base = new Date();
  const days = Array.from({ length: daysCount }, (_, i) => {
    const d = new Date(base.getTime() + i * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  return {
    days,
    rows: fleet.accounts.map((account) => ({
      account,
      cells: days.map((date, idx) => ({
        date,
        slotsTotal: account.metrics.dailyTarget,
        published: idx === 0 ? account.metrics.postedToday : 0,
        scheduled:
          idx < account.metrics.runwayDays
            ? account.metrics.dailyTarget
            : idx === 0
              ? Math.max(0, account.metrics.dailyTarget - account.metrics.postedToday)
              : 0,
        failed: 0,
        items: [],
      })),
    })),
  };
}
