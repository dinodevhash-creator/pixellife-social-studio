import { describe, expect, it } from 'vitest';
import { ALL_PLATFORMS, PLATFORM_META, type ContentItem, type PlatformConnection } from '../shared/types.js';
import { PlatformAdapterRegistry } from '../server/adapters/registry.js';

function makeDummyContent(platform: ContentItem['platform'], caption = 'Halo PixelLife Studio!'): ContentItem {
  return {
    id: `cnt-${platform}`,
    brandId: 'default-brand',
    platform,
    format: PLATFORM_META[platform].defaultFormat,
    topic: 'Test Topic',
    trendReason: 'Trending now',
    viralScore: 86,
    hook: 'Hook line',
    caption,
    threadPosts: platform === 'x' ? ['1/ Follow up'] : [],
    videoScript:
      platform === 'tiktok' || platform === 'youtube_shorts'
        ? [{ timecode: '00:00-00:03', visual: 'Desk shot', voiceover: 'Hello!' }]
        : [],
    hashtags: ['#PixelLife'],
    visualSpec: {
      theme: 'sunset_cozy',
      headline: 'Test',
      subheadline: 'Sub',
      badgeText: 'TEST',
      mascotIcon: 'coffee',
      aspectRatio: PLATFORM_META[platform].aspectRatio,
      ctaText: 'Save!',
      accentColor: '#D96B27',
    },
    visualSvg: '<svg></svg>',
    status: 'scheduled',
    revisionNotes: null,
    scheduledAt: null,
    publishedAt: null,
    externalPostId: null,
    publishMode: 'simulation',
    createdBy: 'Team',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe('PlatformAdapterRegistry', () => {
  const registry = new PlatformAdapterRegistry();

  it('registers and validates all 7 social media platforms', async () => {
    expect(registry.listAll()).toHaveLength(7);

    for (const platform of ALL_PLATFORMS) {
      const adapter = registry.get(platform);
      const content = makeDummyContent(platform);
      const validation = adapter.validate(content);
      expect(validation.valid).toBe(true);

      const conn: PlatformConnection = {
        platform,
        displayName: PLATFORM_META[platform].displayName,
        enabled: true,
        mode: 'simulation',
        handle: '@kopipixel',
        accountId: '',
        publishTarget: 'direct',
        hasCredentials: false,
        oauthSupported: PLATFORM_META[platform].oauthSupported,
        oauthConfigured: false,
        apiGuide: PLATFORM_META[platform].apiGuide,
        maxChars: PLATFORM_META[platform].maxChars,
        maxVideoSec: PLATFORM_META[platform].maxVideoSec,
        aspectRatio: PLATFORM_META[platform].aspectRatio,
        lastSyncedAt: null,
      };

      const pub = await adapter.publish(content, conn, null);
      expect(pub.mode).toBe('simulation');
      expect(pub.externalPostId).toContain(`sim_${platform}`);

      const engagement = adapter.simulateEngagement(content);
      expect(engagement.metrics.impressions).toBeGreaterThan(0);
      expect(engagement.comments.length).toBeGreaterThan(0);
    }
  });

  it('rejects captions exceeding X character limit', () => {
    const xAdapter = registry.get('x');
    const longContent = makeDummyContent('x', 'a'.repeat(300));
    const validation = xAdapter.validate(longContent);
    expect(validation.valid).toBe(false);
    expect(validation.errors[0]).toContain('280');
  });

  it('falls back safely to simulation when live mode has no token', async () => {
    const igAdapter = registry.get('instagram');
    const content = makeDummyContent('instagram');
    const liveConn: PlatformConnection = {
      platform: 'instagram',
      displayName: 'Instagram',
      enabled: true,
      mode: 'live',
      handle: '@kopipixel',
      accountId: '',
      publishTarget: 'direct',
      hasCredentials: false,
      oauthSupported: false,
      oauthConfigured: false,
      apiGuide: 'Meta Graph API',
      maxChars: 2200,
      maxVideoSec: 90,
      aspectRatio: '1:1',
      lastSyncedAt: null,
    };

    const res = await igAdapter.publish(content, liveConn, null);
    expect(res.mode).toBe('simulation');
    expect(res.externalPostId).toContain('sim_fallback_instagram');
  });
});
