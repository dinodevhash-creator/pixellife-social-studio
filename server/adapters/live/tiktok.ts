import fs from 'node:fs';
import type { LivePublishContext, LivePublishResponse } from './types.js';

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
            privacy_level: 'SELF_ONLY',
            disable_duet: false,
            disable_comment: false,
            disable_stitch: false,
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
