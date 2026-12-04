import fs from 'node:fs';
import type { LivePublishContext, LivePublishResponse } from './types.js';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

/**
 * Instagram Reels via Meta Graph API v21.0
 * Requires a public HTTPS URL (`publicBaseUrl`) so Meta servers can pull the MP4 video.
 */
export async function publishInstagramReelsLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  if (!ctx.accountId) {
    throw new Error('IG Business Account ID wajib diisi di Settings & Adapters untuk Instagram Reels Live.');
  }
  if (!ctx.mediaAsset) {
    throw new Error('Instagram Reels membutuhkan aset video MP4.');
  }
  if (!ctx.publicBaseUrl || !ctx.publicBaseUrl.startsWith('https://')) {
    throw new Error(
      'Instagram Graph API membutuhkan PUBLIC_BASE_URL (HTTPS publik) agar Meta dapat mengunduh file MP4 Anda.',
    );
  }

  const videoUrl = `${ctx.publicBaseUrl.replace(/\/$/, '')}${ctx.mediaAsset.url}`;
  const caption = `${ctx.content.caption}\n\n${ctx.content.hashtags.join(' ')}`.trim();

  ctx.onProgress?.(20);

  // Step 1: Create Reels media container
  const createRes = await fetcher(`${GRAPH_BASE}/${encodeURIComponent(ctx.accountId)}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      media_type: 'REELS',
      video_url: videoUrl,
      caption: caption.slice(0, 2200),
      share_to_feed: true,
      access_token: ctx.accessToken,
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Instagram container gagal (${createRes.status}): ${errText.slice(0, 220)}`);
  }

  const created = (await createRes.json()) as { id?: string };
  const creationId = created.id;
  if (!creationId) throw new Error('Instagram API tidak mengembalikan creation_id.');

  ctx.onProgress?.(55);

  // Step 2: Check container status
  const statusRes = await fetcher(
    `${GRAPH_BASE}/${encodeURIComponent(creationId)}?fields=status_code&access_token=${encodeURIComponent(ctx.accessToken)}`,
  );
  if (statusRes.ok) {
    const st = (await statusRes.json()) as { status_code?: string };
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') {
      throw new Error(`Instagram video processing gagal (${st.status_code}).`);
    }
  }

  ctx.onProgress?.(80);

  // Step 3: Publish container
  const pubRes = await fetcher(`${GRAPH_BASE}/${encodeURIComponent(ctx.accountId)}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creation_id: creationId,
      access_token: ctx.accessToken,
    }),
  });

  if (!pubRes.ok) {
    const errText = await pubRes.text();
    throw new Error(`Instagram publish gagal (${pubRes.status}): ${errText.slice(0, 220)}`);
  }

  const published = (await pubRes.json()) as { id?: string };
  const mediaId = published.id ?? creationId;

  ctx.onProgress?.(100);

  return {
    externalPostId: mediaId,
    permalink: `https://www.instagram.com/`,
    note: `Instagram Reels berhasil dipublikasikan (media_id: ${mediaId}).`,
  };
}

/**
 * Facebook Reels via Meta Graph API v21.0 (3-phase: start -> binary rupload -> finish)
 */
export async function publishFacebookReelsLive(
  ctx: LivePublishContext,
): Promise<LivePublishResponse> {
  const fetcher = ctx.fetchFn ?? fetch;
  if (!ctx.accountId) {
    throw new Error('Facebook Page ID wajib diisi di Settings & Adapters untuk Facebook Reels Live.');
  }
  if (!ctx.mediaFilePath || !fs.existsSync(ctx.mediaFilePath)) {
    throw new Error('Facebook Reels membutuhkan file video MP4.');
  }

  const videoBuf = fs.readFileSync(ctx.mediaFilePath);
  ctx.onProgress?.(15);

  // Phase 1: Start
  const startRes = await fetcher(`${GRAPH_BASE}/${encodeURIComponent(ctx.accountId)}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      upload_phase: 'start',
      access_token: ctx.accessToken,
    }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(`Facebook Reels start gagal (${startRes.status}): ${errText.slice(0, 220)}`);
  }

  const started = (await startRes.json()) as { video_id?: string; upload_url?: string };
  const videoId = started.video_id;
  if (!videoId) throw new Error('Facebook API tidak mengembalikan video_id.');
  const uploadUrl = started.upload_url ?? `https://rupload.facebook.com/video-upload/v21.0/${videoId}`;

  ctx.onProgress?.(45);

  // Phase 2: Binary upload
  const upRes = await fetcher(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${ctx.accessToken}`,
      offset: '0',
      file_size: String(videoBuf.byteLength),
    },
    body: videoBuf,
  });

  if (!upRes.ok) {
    const errText = await upRes.text();
    throw new Error(`Facebook binary upload gagal (${upRes.status}): ${errText.slice(0, 220)}`);
  }

  ctx.onProgress?.(80);

  // Phase 3: Finish & Publish
  const description = `${ctx.content.caption}\n\n${ctx.content.hashtags.join(' ')}`.trim();
  const finRes = await fetcher(`${GRAPH_BASE}/${encodeURIComponent(ctx.accountId)}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      upload_phase: 'finish',
      video_id: videoId,
      video_state: 'PUBLISHED',
      description: description.slice(0, 4000),
      access_token: ctx.accessToken,
    }),
  });

  if (!finRes.ok) {
    const errText = await finRes.text();
    throw new Error(`Facebook finish gagal (${finRes.status}): ${errText.slice(0, 220)}`);
  }

  ctx.onProgress?.(100);

  return {
    externalPostId: videoId,
    permalink: `https://www.facebook.com/reel/${videoId}`,
    note: `Facebook Reels berhasil dipublikasikan (video_id: ${videoId}).`,
  };
}
