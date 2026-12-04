import fs from 'node:fs';
import type { LivePublishContext, LivePublishResponse } from './types.js';

/**
 * X (Twitter) Chunked Media Upload (INIT -> APPEND -> FINALIZE) + Tweet v2
 */
export async function publishXVideoLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  let mediaId: string | null = null;

  if (ctx.mediaFilePath && fs.existsSync(ctx.mediaFilePath)) {
    const videoBuf = fs.readFileSync(ctx.mediaFilePath);
    ctx.onProgress?.(15);

    // 1. INIT
    const initParams = new URLSearchParams({
      command: 'INIT',
      total_bytes: String(videoBuf.byteLength),
      media_type: 'video/mp4',
      media_category: 'tweet_video',
    });
    const initRes = await fetcher('https://upload.twitter.com/1.1/media/upload.json', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: initParams.toString(),
    });
    if (!initRes.ok) {
      const errText = await initRes.text();
      throw new Error(`X media INIT gagal (${initRes.status}): ${errText.slice(0, 200)}`);
    }
    const initJson = (await initRes.json()) as { media_id_string?: string };
    mediaId = initJson.media_id_string ?? null;
    if (!mediaId) throw new Error('X media INIT tidak mengembalikan media_id_string.');

    // 2. APPEND (4MB chunks)
    const chunkBytes = 4 * 1024 * 1024;
    const totalChunks = Math.max(1, Math.ceil(videoBuf.byteLength / chunkBytes));
    for (let seg = 0; seg < totalChunks; seg++) {
      const slice = videoBuf.subarray(seg * chunkBytes, (seg + 1) * chunkBytes);
      const appendParams = new URLSearchParams({
        command: 'APPEND',
        media_id: mediaId,
        segment_index: String(seg),
        media_data: slice.toString('base64'),
      });
      const appRes = await fetcher('https://upload.twitter.com/1.1/media/upload.json', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ctx.accessToken}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: appendParams.toString(),
      });
      if (!appRes.ok) {
        const errText = await appRes.text();
        throw new Error(`X media APPEND #${seg} gagal (${appRes.status}): ${errText.slice(0, 200)}`);
      }
      ctx.onProgress?.(20 + Math.round(((seg + 1) / totalChunks) * 50));
    }

    // 3. FINALIZE
    const finParams = new URLSearchParams({
      command: 'FINALIZE',
      media_id: mediaId,
    });
    const finRes = await fetcher('https://upload.twitter.com/1.1/media/upload.json', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: finParams.toString(),
    });
    if (!finRes.ok) {
      const errText = await finRes.text();
      throw new Error(`X media FINALIZE gagal (${finRes.status}): ${errText.slice(0, 200)}`);
    }
  }

  ctx.onProgress?.(85);

  // 4. Create Tweet via API v2
  const tweetBody: Record<string, unknown> = {
    text: ctx.content.caption.slice(0, 280),
  };
  if (mediaId) {
    tweetBody.media = { media_ids: [mediaId] };
  }

  const tweetRes = await fetcher('https://api.x.com/2/tweets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ctx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(tweetBody),
  });
  if (!tweetRes.ok) {
    const errText = await tweetRes.text();
    throw new Error(`X post tweet gagal (${tweetRes.status}): ${errText.slice(0, 220)}`);
  }

  const tweetJson = (await tweetRes.json()) as { data?: { id?: string } };
  const tweetId = tweetJson.data?.id ?? mediaId ?? 'x-post';
  ctx.onProgress?.(100);

  return {
    externalPostId: tweetId,
    permalink: `https://x.com/i/web/status/${tweetId}`,
    note: mediaId
      ? `Video & Tweet berhasil tayang di X (tweet_id: ${tweetId}).`
      : `Tweet berhasil tayang di X (tweet_id: ${tweetId}).`,
  };
}

/**
 * LinkedIn Videos API (initializeUpload -> PUT upload -> finalizeUpload -> POST /rest/posts)
 */
export async function publishLinkedInVideoLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  if (!ctx.accountId) {
    throw new Error('LinkedIn Author URN (mis. urn:li:person:xxxx) wajib diisi di Settings & Adapters.');
  }

  const liHeaders = {
    Authorization: `Bearer ${ctx.accessToken}`,
    'Content-Type': 'application/json',
    'X-Restli-Protocol-Version': '2.0.0',
    'LinkedIn-Version': '202409',
  };

  let videoUrn: string | null = null;

  if (ctx.mediaFilePath && fs.existsSync(ctx.mediaFilePath)) {
    const videoBuf = fs.readFileSync(ctx.mediaFilePath);
    ctx.onProgress?.(15);

    // 1. Initialize upload
    const initRes = await fetcher('https://api.linkedin.com/rest/videos?action=initializeUpload', {
      method: 'POST',
      headers: liHeaders,
      body: JSON.stringify({
        initializeUploadRequest: {
          owner: ctx.accountId,
          fileSizeBytes: videoBuf.byteLength,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      }),
    });
    if (!initRes.ok) {
      const errText = await initRes.text();
      throw new Error(`LinkedIn initializeUpload gagal (${initRes.status}): ${errText.slice(0, 220)}`);
    }

    const initJson = (await initRes.json()) as {
      value?: {
        video?: string;
        uploadToken?: string;
        uploadInstructions?: Array<{ uploadUrl: string; firstByte: number; lastByte: number }>;
      };
    };

    videoUrn = initJson.value?.video ?? null;
    const instructions = initJson.value?.uploadInstructions ?? [];
    if (!videoUrn || instructions.length === 0) {
      throw new Error('LinkedIn tidak mengembalikan video URN / uploadInstructions.');
    }

    // 2. Upload parts & collect ETags
    const uploadedPartIds: string[] = [];
    for (let i = 0; i < instructions.length; i++) {
      const part = instructions[i];
      const slice = videoBuf.subarray(part.firstByte, part.lastByte + 1);
      const putRes = await fetcher(part.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice,
      });
      if (!putRes.ok) {
        throw new Error(`LinkedIn upload part ${i + 1} gagal (${putRes.status}).`);
      }
      const etag = putRes.headers.get('etag')?.replace(/"/g, '') || `etag-${i}`;
      uploadedPartIds.push(etag);
      ctx.onProgress?.(25 + Math.round(((i + 1) / instructions.length) * 45));
    }

    // 3. Finalize upload
    const finRes = await fetcher('https://api.linkedin.com/rest/videos?action=finalizeUpload', {
      method: 'POST',
      headers: liHeaders,
      body: JSON.stringify({
        finalizeUploadRequest: {
          video: videoUrn,
          uploadToken: initJson.value?.uploadToken ?? '',
          uploadedPartIds,
        },
      }),
    });
    if (!finRes.ok) {
      const errText = await finRes.text();
      throw new Error(`LinkedIn finalizeUpload gagal (${finRes.status}): ${errText.slice(0, 220)}`);
    }
  }

  ctx.onProgress?.(85);

  // 4. Create LinkedIn Post
  const postPayload: Record<string, unknown> = {
    author: ctx.accountId,
    commentary: `${ctx.content.caption}\n\n${ctx.content.hashtags.join(' ')}`.trim().slice(0, 3000),
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };
  if (videoUrn) {
    postPayload.content = {
      media: {
        title: ctx.content.topic.slice(0, 120),
        id: videoUrn,
      },
    };
  }

  const postRes = await fetcher('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: liHeaders,
    body: JSON.stringify(postPayload),
  });
  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new Error(`LinkedIn post gagal (${postRes.status}): ${errText.slice(0, 220)}`);
  }

  const postId = postRes.headers.get('x-restli-id') ?? videoUrn ?? 'linkedin-post';
  ctx.onProgress?.(100);

  return {
    externalPostId: postId,
    permalink: `https://www.linkedin.com/feed/update/${encodeURIComponent(postId)}/`,
    note: videoUrn
      ? `Video & Post berhasil tayang di LinkedIn (${postId}).`
      : `Post berhasil tayang di LinkedIn (${postId}).`,
  };
}
