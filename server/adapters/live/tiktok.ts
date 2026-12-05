import fs from 'node:fs';
import type { TikTokCreatorInfo, TikTokPrivacyLevel } from '../../../shared/types.js';
import type { FetchLike, LivePublishContext, LivePublishResponse } from './types.js';

const VALID_PRIVACY_LEVELS: TikTokPrivacyLevel[] = [
  'PUBLIC_TO_EVERYONE',
  'MUTUAL_FOLLOW_FRIENDS',
  'FOLLOWER_OF_CREATOR',
  'SELF_ONLY',
];

/**
 * TikTok Content Posting API v2 — Creator Info Query
 * Required by TikTok Direct Post UX Guidelines before posting directly to a creator's account.
 */
export async function queryTikTokCreatorInfo(
  accessToken: string,
  fetchFn: FetchLike = fetch,
): Promise<TikTokCreatorInfo> {
  const res = await fetchFn('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`TikTok creator_info gagal (${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    data?: {
      creator_username?: string;
      creator_nickname?: string;
      creator_avatar_url?: string;
      privacy_level_options?: string[];
      comment_disabled?: boolean;
      duet_disabled?: boolean;
      stitch_disabled?: boolean;
      max_video_post_duration_sec?: number;
    };
    error?: { code?: string; message?: string };
  };

  if (json.error?.code && json.error.code !== 'ok') {
    throw new Error(`TikTok creator_info error: ${json.error.message || json.error.code}`);
  }

  const data = json.data ?? {};
  const privacyOptions = (data.privacy_level_options ?? ['SELF_ONLY']).filter(
    (p): p is TikTokPrivacyLevel => VALID_PRIVACY_LEVELS.includes(p as TikTokPrivacyLevel),
  );

  return {
    creatorUsername: data.creator_username || '',
    creatorNickname: data.creator_nickname || data.creator_username || 'TikTok Creator',
    creatorAvatarUrl: data.creator_avatar_url || null,
    privacyLevelOptions: privacyOptions.length > 0 ? privacyOptions : ['SELF_ONLY'],
    commentDisabled: Boolean(data.comment_disabled),
    duetDisabled: Boolean(data.duet_disabled),
    stitchDisabled: Boolean(data.stitch_disabled),
    maxVideoPostDurationSec: Number(data.max_video_post_duration_sec) || 600,
  };
}

/**
 * TikTok Content Posting API v2 — Chunked FILE_UPLOAD
 * Supports both Direct Post (`publishTarget: 'direct'`) and Inbox Draft (`publishTarget: 'inbox'`).
 */
export async function publishTikTokVideoLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  if (!ctx.mediaFilePath || !fs.existsSync(ctx.mediaFilePath)) {
    throw new Error('TikTok membutuhkan file video MP4 untuk upload Live.');
  }

  const videoBuf = fs.readFileSync(ctx.mediaFilePath);
  const totalSize = videoBuf.byteLength;
  const maxChunk = 10 * 1024 * 1024; // 10MB chunks
  const chunkSize = Math.min(totalSize, maxChunk);
  const totalChunkCount = Math.max(1, Math.ceil(totalSize / chunkSize));

  const endpoint =
    ctx.publishTarget === 'inbox'
      ? 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/'
      : 'https://open.tiktokapis.com/v2/post/publish/video/init/';

  ctx.onProgress?.(12);

  const ttOpts = ctx.tiktokOptions;
  const privacyLevel: TikTokPrivacyLevel = ttOpts?.privacyLevel ?? 'SELF_ONLY';

  const payload =
    ctx.publishTarget === 'inbox'
      ? {
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalSize,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount,
          },
        }
      : {
          post_info: {
            title: `${ctx.content.caption} ${ctx.content.hashtags.join(' ')}`.trim().slice(0, 2200),
            privacy_level: privacyLevel,
            disable_comment: ttOpts?.allowComment === undefined ? false : !ttOpts.allowComment,
            disable_duet: ttOpts?.allowDuet === undefined ? false : !ttOpts.allowDuet,
            disable_stitch: ttOpts?.allowStitch === undefined ? false : !ttOpts.allowStitch,
            ...(ttOpts?.brandOrganicToggle ? { brand_organic_toggle: true } : {}),
            ...(ttOpts?.brandContentToggle ? { brand_content_toggle: true } : {}),
          },
          source_info: {
            source: 'FILE_UPLOAD',
            video_size: totalSize,
            chunk_size: chunkSize,
            total_chunk_count: totalChunkCount,
          },
        };

  const initRes = await fetcher(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ctx.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(payload),
  });

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`TikTok init gagal (${initRes.status}): ${errText.slice(0, 220)}`);
  }

  const initJson = (await initRes.json()) as {
    data?: { publish_id?: string; upload_url?: string };
    error?: { code?: string; message?: string };
  };

  const publishId = initJson.data?.publish_id;
  const uploadUrl = initJson.data?.upload_url;
  if (!publishId || !uploadUrl) {
    throw new Error(
      `TikTok tidak mengembalikan publish_id/upload_url: ${initJson.error?.message || 'unknown error'}`,
    );
  }

  // Step 2: Upload binary chunks via PUT Content-Range
  for (let i = 0; i < totalChunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(totalSize, start + chunkSize) - 1;
    const slice = videoBuf.subarray(start, end + 1);

    const putRes = await fetcher(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(slice.byteLength),
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      },
      body: slice,
    });

    if (!putRes.ok) {
      const errText = await putRes.text();
      throw new Error(`TikTok upload chunk ${i + 1} gagal (${putRes.status}): ${errText.slice(0, 200)}`);
    }

    const pct = 20 + Math.round(((i + 1) / totalChunkCount) * 65);
    ctx.onProgress?.(pct);
  }

  // Step 3: Fetch publish status
  const statusRes = await fetcher('https://open.tiktokapis.com/v2/post/publish/status/fetch/', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ctx.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({ publish_id: publishId }),
  });

  if (statusRes.ok) {
    const statusJson = (await statusRes.json()) as { data?: { status?: string } };
    if (statusJson.data?.status === 'FAILED') {
      throw new Error('TikTok menolak pemrosesan video (status: FAILED).');
    }
  }

  ctx.onProgress?.(100);

  return {
    externalPostId: publishId,
    permalink: `https://www.tiktok.com/`,
    note:
      ctx.publishTarget === 'inbox'
        ? `Video dikirim ke TikTok Inbox Draft (publish_id: ${publishId}). Buka aplikasi TikTok untuk finalisasi.`
        : `Video diunggah via TikTok Content Posting API v2 (publish_id: ${publishId}).`,
  };
}
