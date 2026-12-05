import type {
  AnalyticsSnapshot,
  ContentItem,
  InteractionItem,
  MediaAsset,
  PlatformConnection,
  PlatformId,
  PublishMode,
  TikTokPostOptions,
} from '../../shared/types.js';

export interface ValidationResult {
  valid: boolean;
  warnings: string[];
  errors: string[];
}

export interface PublishOptions {
  mediaAsset?: MediaAsset | null;
  mediaFilePath?: string | null;
  accountId?: string;
  publishTarget?: 'direct' | 'inbox';
  publicBaseUrl?: string;
  tiktokOptions?: TikTokPostOptions;
  onProgress?: (pct: number) => void;
}

export interface PublishResult {
  externalPostId: string;
  mode: PublishMode;
  publishedAt: string;
  permalink: string;
  note: string;
}

export interface SocialPlatformAdapter {
  readonly id: PlatformId;
  validate(content: ContentItem, mediaAsset?: MediaAsset | null): ValidationResult;
  publish(
    content: ContentItem,
    connection: PlatformConnection,
    accessToken: string | null,
    options?: PublishOptions,
  ): Promise<PublishResult>;
  simulateEngagement(content: ContentItem): {
    metrics: Omit<AnalyticsSnapshot, 'id' | 'recordedAt'>;
    comments: Array<{
      authorName: string;
      authorHandle: string;
      message: string;
    }>;
  };
  replyToComment(
    interaction: InteractionItem,
    replyText: string,
    connection: PlatformConnection,
    accessToken: string | null,
  ): Promise<{ delivered: boolean; mode: PublishMode; note: string }>;
}
