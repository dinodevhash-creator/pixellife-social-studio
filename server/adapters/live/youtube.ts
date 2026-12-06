import fs from 'node:fs';
import type { LivePublishContext, LivePublishResponse } from './types.js';

/**
 * YouTube Data API v3 Resumable Video Upload
 * Supports YouTube Shorts (vertical <= 60s automatically tagged with #Shorts).
 */
export async function publishYouTubeVideoLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  if (!ctx.mediaFilePath || !fs.existsSync(ctx.mediaFilePath)) {
    throw new Error('YouTube Shorts membutuhkan file video MP4 untuk upload Live.');
  }

  const videoBuf = fs.readFileSync(ctx.mediaFilePath);
  const rawTitle = (ctx.content.topic || ctx.content.hook || 'YouTube Short').trim();
  const hasShortsTag =
    /#shorts\b/i.test(rawTitle) ||
    /#shorts\b/i.test(ctx.content.caption) ||
    ctx.content.hashtags.some((h) => /^#?shorts$/i.test(h.trim()));
  const title = hasShortsTag
    ? rawTitle.slice(0, 100)
    : `${rawTitle.slice(0, 92)} #Shorts`.trim();

  const captionClean = (ctx.content.caption || '').trim();
  const missingHashtags = ctx.content.hashtags
    .map((h) => (h.startsWith('#') ? h : `#${h}`))
    .filter((h) => !captionClean.toLowerCase().includes(h.toLowerCase()));
  const description = [captionClean, missingHashtags.join(' ')]
    .filter(Boolean)
    .join('\n\n')
    .trim();

  ctx.onProgress?.(15);

  // Step 1: Initiate resumable upload session
  const initRes = await fetcher(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ctx.accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuf.byteLength),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify({
        snippet: {
          title: title.slice(0, 100),
          description: description.slice(0, 5000),
          tags: ctx.content.hashtags.map((h) => h.replace(/^#/, '')).slice(0, 15),
          categoryId: '22',
        },
        status: {
          privacyStatus: 'public',
          selfDeclaredMadeForKids: false,
        },
      }),
    },
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube init gagal (${initRes.status}): ${errText.slice(0, 220)}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube API tidak mengembalikan header Location untuk upload resumable.');
  }

  ctx.onProgress?.(45);

  // Step 2: Upload MP4 binary payload
  const putRes = await fetcher(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuf.byteLength),
    },
    body: videoBuf,
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`YouTube binary upload gagal (${putRes.status}): ${errText.slice(0, 220)}`);
  }

  const uploaded = (await putRes.json()) as { id?: string };
  const videoId = uploaded.id;
  if (!videoId) {
    throw new Error('YouTube API tidak mengembalikan video ID.');
  }

  ctx.onProgress?.(100);

  return {
    externalPostId: videoId,
    permalink: `https://youtube.com/shorts/${videoId}`,
    note: `Video berhasil diunggah ke YouTube Shorts (ID: ${videoId}).`,
  };
}
