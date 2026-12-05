import type { ContentItem, MediaAsset, TikTokPostOptions } from '../../../shared/types.js';

export type FetchLike = typeof fetch;

export interface LivePublishContext {
  content: ContentItem;
  mediaAsset?: MediaAsset | null;
  mediaFilePath?: string | null;
  accessToken: string;
  accountId: string;
  publishTarget: 'direct' | 'inbox';
  publicBaseUrl: string;
  tiktokOptions?: TikTokPostOptions;
  onProgress?: (pct: number) => void;
  fetchFn?: FetchLike;
}

export interface LivePublishResponse {
  externalPostId: string;
  permalink: string;
  note: string;
}
