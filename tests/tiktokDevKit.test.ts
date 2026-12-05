import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { ContentItem } from '../shared/types.js';
import { publishTikTokVideoLive, queryTikTokCreatorInfo } from '../server/adapters/live/tiktok.js';
import { createStudioApp } from '../server/app.js';
import { buildOAuthStartUrl, refreshTikTokAccessToken } from '../server/auth/oauth.js';

function makeDummyContent(): ContentItem {
  const now = new Date().toISOString();
  return {
    id: 'cnt_tt_test',
    brandId: 'brand_1',
    platform: 'tiktok',
    format: 'short_video',
    topic: 'Test TikTok Compliance',
    trendReason: 'Short video test',
    viralScore: 90,
    hook: 'Hook test',
    caption: 'Caption TikTok compliance test',
    threadPosts: [],
    videoScript: [],
    hashtags: ['#PixelLife', '#TikTokAPI'],
    visualSpec: {
      theme: 'terracotta_warm',
      headline: 'Test',
      subheadline: 'Sub',
      badgeText: 'TT',
      mascotIcon: 'camera',
      aspectRatio: '9:16',
      ctaText: 'Go',
      accentColor: '#0F766E',
    },
    visualSvg: '<svg />',
    mediaAssetId: null,
    status: 'scheduled',
    revisionNotes: null,
    scheduledAt: null,
    publishedAt: null,
    externalPostId: null,
    publishMode: 'live',
    createdBy: 'test',
    createdAt: now,
    updatedAt: now,
  };
}

describe('TikTok Developer Portal Complete Readiness Kit', () => {
  it('validates 1024x1024 PNG app icon header dimensions and file size (<5MB)', () => {
    const iconPath = path.resolve(process.cwd(), 'public/icons/pixellife-app-icon-1024.png');
    expect(fs.existsSync(iconPath)).toBe(true);
    const buf = fs.readFileSync(iconPath);
    // PNG signature + IHDR width/height at offsets 16..24
    expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    expect(width).toBe(1024);
    expect(height).toBe(1024);
    expect(buf.byteLength).toBeLessThan(5 * 1024 * 1024);
  });

  it('serves /terms, /privacy, and dynamic TikTok URL verification file publicly even with Basic Auth enabled', async () => {
    const { app } = createStudioApp({
      dbPath: ':memory:',
      stepDelayMs: 0,
      accessPassword: 'super-secret-studio-pass',
    });

    // Protected API requires auth
    const unauthState = await request(app).get('/api/state');
    expect(unauthState.status).toBe(401);

    // Legal pages MUST be accessible publicly for TikTok reviewers & crawlers
    const termsRes = await request(app).get('/terms');
    expect(termsRes.status).toBe(200);
    expect(termsRes.headers['content-type']).toContain('text/html');
    expect(termsRes.text).toContain('Terms of Service');
    expect(termsRes.text).toContain('PixelLife Social Studio');

    const privacyRes = await request(app).get('/privacy');
    expect(privacyRes.status).toBe(200);
    expect(privacyRes.headers['content-type']).toContain('text/html');
    expect(privacyRes.text).toContain('Privacy Policy');
    expect(privacyRes.text).toContain('TikTok');

    // Save 2 dynamic URL verification files & contact email (authenticated)
    const authHeader = `Basic ${Buffer.from('admin:super-secret-studio-pass').toString('base64')}`;
    const saveRes = await request(app)
      .put('/api/tiktok/verification')
      .set('Authorization', authHeader)
      .send({
        filename: 'tiktokVerifyTest123.txt',
        content: 'tiktok-developers-site-verification=ABC987XYZ',
        contactEmail: 'legal@pixellife.studio',
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.configured).toBe(true);
    expect(saveRes.body.filename).toBe('tiktokVerifyTest123.txt');
    expect(saveRes.body.files).toHaveLength(1);

    const saveRes2 = await request(app)
      .put('/api/tiktok/verification')
      .set('Authorization', authHeader)
      .send({
        filename: 'tiktokSecond456.txt',
        content: 'tiktok-developers-site-verification=SECOND456',
      });
    expect(saveRes2.status).toBe(200);
    expect(saveRes2.body.files).toHaveLength(2);

    // Dynamic verification files MUST be accessible publicly WITHOUT Basic Auth at root AND subpath!
    const verifyRes = await request(app).get('/tiktokVerifyTest123.txt');
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.headers['content-type']).toContain('text/plain');
    expect(verifyRes.text).toBe('tiktok-developers-site-verification=ABC987XYZ');

    const verifyRes2 = await request(app).get('/tiktokSecond456.txt');
    expect(verifyRes2.status).toBe(200);
    expect(verifyRes2.text).toBe('tiktok-developers-site-verification=SECOND456');

    const subpathRes = await request(app).get('/terms/tiktokVerifyTest123.txt');
    expect(subpathRes.status).toBe(200);
    expect(subpathRes.text).toBe('tiktok-developers-site-verification=ABC987XYZ');

    // Delete first file, second remains active
    const delRes = await request(app)
      .put('/api/tiktok/verification')
      .set('Authorization', authHeader)
      .send({ deleteFilename: 'tiktokVerifyTest123.txt' });
    expect(delRes.status).toBe(200);
    expect(delRes.body.files).toHaveLength(1);

    // Updated contact email appears in /terms and /privacy
    const updatedTerms = await request(app).get('/terms');
    expect(updatedTerms.text).toContain('legal@pixellife.studio');
  });

  it('validates ready-to-download TikTok review demo MP4 (<50MB) and POST /api/tiktok/demo-convert', async () => {
    const demoPath = path.resolve(process.cwd(), 'public/demo/pixellife-tiktok-review-demo.mp4');
    expect(fs.existsSync(demoPath)).toBe(true);
    const stat = fs.statSync(demoPath);
    expect(stat.size).toBeGreaterThan(50_000);
    expect(stat.size).toBeLessThan(50 * 1024 * 1024);

    // Test /api/tiktok/demo-convert with a tiny 1s synthetic MP4 from ffmpeg
    const { app } = createStudioApp({ dbPath: ':memory:', stepDelayMs: 0 });
    const convertRes = await request(app)
      .post('/api/tiktok/demo-convert')
      .attach('video', demoPath);
    expect(convertRes.status).toBe(201);
    expect(convertRes.body.url).toMatch(/^\/api\/media\/tiktok-review-demo-.*\.mp4$/);
    expect(convertRes.body.sizeBytes).toBeLessThan(50 * 1024 * 1024);
  }, 60_000);

  it('builds TikTok OAuth start URL with random CSRF state and refreshes TikTok access token', async () => {
    const start1 = buildOAuthStartUrl('tiktok', 'https://pixellife-social-studio-dino.fly.dev', {
      clientId: 'tt_client_key',
      clientSecret: 'tt_client_secret',
    });
    const start2 = buildOAuthStartUrl('tiktok', 'https://pixellife-social-studio-dino.fly.dev', {
      clientId: 'tt_client_key',
      clientSecret: 'tt_client_secret',
    });
    expect(start1.configured).toBe(true);
    expect(start1.authorizeUrl).toContain('scope=user.info.basic%2Cvideo.upload%2Cvideo.publish');
    expect(start1.authorizeUrl).not.toBe(start2.authorizeUrl); // random CSRF state

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: 'tt_fresh_access',
          refresh_token: 'tt_rotated_refresh',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const refreshed = await refreshTikTokAccessToken(
      'tt_old_refresh',
      { clientId: 'tt_key', clientSecret: 'tt_secret' },
      mockFetch as unknown as typeof fetch,
    );
    expect(refreshed.accessToken).toBe('tt_fresh_access');
    expect(refreshed.refreshToken).toBe('tt_rotated_refresh');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://open.tiktokapis.com/v2/oauth/token/',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('queries TikTok creator_info and forwards Direct Post compliance options to video init payload', async () => {
    const creatorFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            creator_username: 'dinopixel',
            creator_nickname: 'Dino Pixel Studio',
            creator_avatar_url: 'https://cdn.example.com/avatar.png',
            privacy_level_options: ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'SELF_ONLY'],
            comment_disabled: false,
            duet_disabled: true,
            stitch_disabled: false,
            max_video_post_duration_sec: 180,
          },
          error: { code: 'ok', message: '' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const creator = await queryTikTokCreatorInfo('tt_token', creatorFetch as unknown as typeof fetch);
    expect(creator.creatorNickname).toBe('Dino Pixel Studio');
    expect(creator.duetDisabled).toBe(true);
    expect(creator.privacyLevelOptions).toEqual([
      'PUBLIC_TO_EVERYONE',
      'MUTUAL_FOLLOW_FRIENDS',
      'SELF_ONLY',
    ]);
    expect(creator.maxVideoPostDurationSec).toBe(180);

    // Test Direct Post init payload includes privacy_level, disable_*, and commercial toggles
    const tmpFile = path.join(os.tmpdir(), `tt-compliance-${Date.now()}.mp4`);
    fs.writeFileSync(tmpFile, Buffer.alloc(1024, 1));
    try {
      const capturedBodies: string[] = [];
      const uploadFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.includes('/video/init/')) {
          capturedBodies.push(String(init?.body ?? ''));
          return new Response(
            JSON.stringify({
              data: {
                publish_id: 'v_pub_compliance_1',
                upload_url: 'https://open-upload.tiktokapis.com/upload/test',
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('open-upload.tiktokapis.com')) {
          return new Response(null, { status: 201 });
        }
        return new Response(JSON.stringify({ data: { status: 'PUBLISH_COMPLETE' } }), {
          status: 200,
        });
      });

      const res = await publishTikTokVideoLive({
        content: makeDummyContent(),
        mediaFilePath: tmpFile,
        accessToken: 'tt_token',
        accountId: 'open_123',
        publishTarget: 'direct',
        publicBaseUrl: 'https://pixellife-social-studio-dino.fly.dev',
        tiktokOptions: {
          privacyLevel: 'PUBLIC_TO_EVERYONE',
          allowComment: true,
          allowDuet: false,
          allowStitch: false,
          brandOrganicToggle: true,
          brandContentToggle: false,
        },
        fetchFn: uploadFetch as unknown as typeof fetch,
      });

      expect(res.externalPostId).toBe('v_pub_compliance_1');
      const initPayload = JSON.parse(capturedBodies[0]);
      expect(initPayload.post_info.privacy_level).toBe('PUBLIC_TO_EVERYONE');
      expect(initPayload.post_info.disable_comment).toBe(false);
      expect(initPayload.post_info.disable_duet).toBe(true);
      expect(initPayload.post_info.disable_stitch).toBe(true);
      expect(initPayload.post_info.brand_organic_toggle).toBe(true);
      expect(initPayload.post_info.brand_content_toggle).toBeUndefined();
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });
});
