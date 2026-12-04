import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ContentItem, MediaAsset } from '../shared/types.js';
import { publishFacebookReelsLive, publishInstagramReelsLive } from '../server/adapters/live/meta.js';
import { publishTikTokVideoLive } from '../server/adapters/live/tiktok.js';
import type { FetchLike } from '../server/adapters/live/types.js';
import { publishLinkedInVideoLive, publishXVideoLive } from '../server/adapters/live/xAndLinkedin.js';
import { publishYouTubeVideoLive } from '../server/adapters/live/youtube.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pixellife-live-adapter-'));
const fakeMp4Path = path.join(tmpDir, 'sample.mp4');
fs.writeFileSync(fakeMp4Path, Buffer.from('00000018667479706d703432', 'hex'));

const dummyMedia: MediaAsset = {
  id: 'vid-1',
  filename: 'sample.mp4',
  url: '/api/media/sample.mp4',
  originalName: 'sample.mp4',
  mimeType: 'video/mp4',
  sizeBytes: 12,
  durationSec: 15,
  width: 1080,
  height: 1920,
  aspectRatio: '9:16',
  hasAudio: true,
  sourceType: 'generated',
  parentAssetId: null,
  thumbnailUrl: null,
  createdAt: new Date().toISOString(),
};

const dummyContent: ContentItem = {
  id: 'cnt-1',
  brandId: 'default-brand',
  platform: 'youtube_shorts',
  format: 'short_video',
  topic: 'Seduh V60 30 Detik',
  trendReason: 'Trending',
  viralScore: 90,
  hook: 'Hook!',
  caption: 'Cara cepat seduh V60 pagi hari.',
  threadPosts: [],
  videoScript: [],
  hashtags: ['#V60', '#KopiPagi'],
  visualSpec: {
    theme: 'neon_night',
    headline: 'V60',
    subheadline: 'Sub',
    badgeText: 'SHORT',
    mascotIcon: 'coffee',
    aspectRatio: '9:16',
    ctaText: 'Save',
    accentColor: '#D96B27',
  },
  visualSvg: '<svg></svg>',
  mediaAssetId: 'vid-1',
  status: 'scheduled',
  revisionNotes: null,
  scheduledAt: null,
  publishedAt: null,
  externalPostId: null,
  publishMode: 'live',
  createdBy: 'Team',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('Real Live Video Upload Adapters (HTTP Protocol Verification)', () => {
  it('executes YouTube Data API v3 Resumable Upload (POST init + PUT binary)', async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? 'GET' });
      if (url.includes('uploadType=resumable')) {
        return new Response(null, {
          status: 200,
          headers: { location: 'https://www.googleapis.com/upload/session/yt-123' },
        });
      }
      return new Response(JSON.stringify({ id: 'yt_vid_999' }), { status: 200 });
    };

    const res = await publishYouTubeVideoLive({
      content: dummyContent,
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'yt-token',
      accountId: '',
      publishTarget: 'direct',
      publicBaseUrl: '',
      fetchFn: mockFetch,
    });

    expect(calls).toHaveLength(2);
    expect(calls[0].method).toBe('POST');
    expect(calls[1].method).toBe('PUT');
    expect(res.externalPostId).toBe('yt_vid_999');
    expect(res.permalink).toBe('https://youtube.com/shorts/yt_vid_999');
  });

  it('executes TikTok Content Posting API v2 (init + PUT Content-Range + status fetch)', async () => {
    const calls: string[] = [];
    const mockFetch: FetchLike = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/inbox/video/init/')) {
        return new Response(
          JSON.stringify({
            data: { publish_id: 'tt_pub_1', upload_url: 'https://open-upload.tiktokapis.com/upload/1' },
          }),
          { status: 200 },
        );
      }
      if (url.includes('open-upload.tiktokapis.com')) {
        return new Response(null, { status: 201 });
      }
      return new Response(JSON.stringify({ data: { status: 'PUBLISH_COMPLETE' } }), { status: 200 });
    };

    const res = await publishTikTokVideoLive({
      content: { ...dummyContent, platform: 'tiktok' },
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'tt-token',
      accountId: '',
      publishTarget: 'inbox',
      publicBaseUrl: '',
      fetchFn: mockFetch,
    });

    expect(calls).toHaveLength(3);
    expect(res.externalPostId).toBe('tt_pub_1');
  });

  it('executes Instagram Reels & Facebook Reels Meta Graph API v21.0', async () => {
    const igFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.endsWith('/media')) {
        return new Response(JSON.stringify({ id: 'ig_container_1' }), { status: 200 });
      }
      if (url.includes('fields=status_code')) {
        return new Response(JSON.stringify({ status_code: 'FINISHED' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'ig_reel_888' }), { status: 200 });
    };

    const igRes = await publishInstagramReelsLive({
      content: { ...dummyContent, platform: 'instagram' },
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'meta-token',
      accountId: '178414000001',
      publishTarget: 'direct',
      publicBaseUrl: 'https://studio.example.com',
      fetchFn: igFetch,
    });
    expect(igRes.externalPostId).toBe('ig_reel_888');

    const fbFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('rupload.facebook.com')) {
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ video_id: 'fb_reel_777', success: true }), { status: 200 });
    };

    const fbRes = await publishFacebookReelsLive({
      content: { ...dummyContent, platform: 'facebook' },
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'meta-token',
      accountId: '1000123456',
      publishTarget: 'direct',
      publicBaseUrl: '',
      fetchFn: fbFetch,
    });
    expect(fbRes.externalPostId).toBe('fb_reel_777');
  });

  it('executes X Chunked Media Upload + Tweet v2 and LinkedIn Videos API + Posts API', async () => {
    const xFetch: FetchLike = async (input, init) => {
      const url = String(input);
      const body = String(init?.body ?? '');
      if (url.includes('upload.twitter.com')) {
        if (body.includes('command=INIT')) {
          return new Response(JSON.stringify({ media_id_string: 'media_x_1' }), { status: 202 });
        }
        return new Response(JSON.stringify({ media_id_string: 'media_x_1' }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { id: 'tweet_555' } }), { status: 201 });
    };

    const xRes = await publishXVideoLive({
      content: { ...dummyContent, platform: 'x' },
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'x-token',
      accountId: '',
      publishTarget: 'direct',
      publicBaseUrl: '',
      fetchFn: xFetch,
    });
    expect(xRes.externalPostId).toBe('tweet_555');

    const liFetch: FetchLike = async (input) => {
      const url = String(input);
      if (url.includes('initializeUpload')) {
        return new Response(
          JSON.stringify({
            value: {
              video: 'urn:li:video:123',
              uploadToken: 'tok',
              uploadInstructions: [{ uploadUrl: 'https://li-upload.example/part1', firstByte: 0, lastByte: 11 }],
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('li-upload.example')) {
        return new Response(null, { status: 200, headers: { etag: '"etag-abc"' } });
      }
      if (url.includes('finalizeUpload')) {
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 201, headers: { 'x-restli-id': 'urn:li:share:999' } });
    };

    const liRes = await publishLinkedInVideoLive({
      content: { ...dummyContent, platform: 'linkedin' },
      mediaAsset: dummyMedia,
      mediaFilePath: fakeMp4Path,
      accessToken: 'li-token',
      accountId: 'urn:li:person:abc',
      publishTarget: 'direct',
      publicBaseUrl: '',
      fetchFn: liFetch,
    });
    expect(liRes.externalPostId).toBe('urn:li:share:999');
  });
});
