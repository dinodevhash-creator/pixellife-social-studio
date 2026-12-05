import type {
  AISettingsStatus,
  AgentState,
  AutoUploadConfig,
  AutoUploadSyncResult,
  BrandProfile,
  ContentItem,
  GoogleAuthStatus,
  InteractionItem,
  MediaAsset,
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
