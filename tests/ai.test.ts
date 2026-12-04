import { describe, expect, it } from 'vitest';
import { ALL_PLATFORMS, type BrandProfile } from '../shared/types.js';
import { AIService } from '../server/ai/provider.js';
import {
  AnalyticsInsightSchema,
  AutoReplySchema,
  PlatformCopySchema,
  TrendIdeaSchema,
  VisualConceptSchema,
} from '../server/ai/schemas.js';

const mockBrand: BrandProfile = {
  id: 'default-brand',
  name: 'Kopi Pixel Studio',
  handle: '@kopipixel',
  niche: 'Kopi spesialti dan gaya hidup kreator',
  targetAudience: 'Pekerja kreatif dan pecinta game indie',
  toneOfVoice: 'Hangat dan witty',
  language: 'id',
  contentPillars: ['Ritual pagi', 'Tips fokus'],
  activePlatforms: ['x', 'instagram', 'tiktok'],
  autoApprove: false,
  autoReply: true,
  autopilotEnabled: false,
  autopilotIntervalMin: 5,
  updatedAt: new Date().toISOString(),
};

describe('AIService & Local Demo Engine Fallback', () => {
  it('defaults to demo mode when GEMINI_API_KEY is empty', () => {
    const ai = new AIService({ apiKey: '', forceDemoMode: false });
    const status = ai.getStatus();
    expect(status.provider).toBe('demo');
    expect(status.geminiConfigured).toBe(false);
  });

  it('generates valid trend ideas, platform copy, and visual concepts for all 7 platforms', async () => {
    const ai = new AIService({ apiKey: '' });
    const { ideas, usedProvider } = await ai.generateTrendIdeas(mockBrand, ALL_PLATFORMS);

    expect(usedProvider).toBe('demo');
    expect(ideas).toHaveLength(ALL_PLATFORMS.length);

    for (let i = 0; i < ALL_PLATFORMS.length; i++) {
      const platform = ALL_PLATFORMS[i];
      const idea = TrendIdeaSchema.parse(ideas[i]);

      const { copy } = await ai.generatePlatformCopy(mockBrand, idea, platform);
      const validCopy = PlatformCopySchema.parse(copy);
      expect(validCopy.caption.length).toBeGreaterThan(10);

      if (platform === 'x') {
        expect(validCopy.threadPosts.length).toBeGreaterThan(0);
      }
      if (platform === 'tiktok' || platform === 'youtube_shorts') {
        expect(validCopy.videoScript.length).toBeGreaterThan(0);
      }

      const { visual } = await ai.generateVisualConcept(
        mockBrand,
        idea.topic,
        validCopy.hook,
        platform,
      );
      VisualConceptSchema.parse(visual);
    }
  });

  it('classifies comment sentiment and drafts contextual auto-replies', async () => {
    const ai = new AIService({ apiKey: '' });
    const dummyPost = {
      id: 'c1',
      topic: 'Ritual Kopi',
      caption: 'Kopi pagi',
    } as never;

    const q = await ai.generateAutoReply(mockBrand, dummyPost, {
      authorName: 'Dina',
      message: 'Gimana cara seduh V60 biar tidak pahit?',
    });
    expect(AutoReplySchema.parse(q.reply).sentiment).toBe('question');

    const p = await ai.generateAutoReply(mockBrand, dummyPost, {
      authorName: 'Rendi',
      message: 'Keren banget desainnya, aku suka!',
    });
    expect(AutoReplySchema.parse(p.reply).sentiment).toBe('positive');

    const c = await ai.generateAutoReply(mockBrand, dummyPost, {
      authorName: 'Budi',
      message: 'Agak kecewa karena prosesnya terasa susah diikuti.',
    });
    expect(AutoReplySchema.parse(c.reply).sentiment).toBe('complaint');
  });

  it('generates structured analytics insights', async () => {
    const ai = new AIService({ apiKey: '' });
    const { insight } = await ai.generateAnalyticsInsight(mockBrand, {
      totalImpressions: 8200,
      totalLikes: 640,
      totalComments: 45,
      totalShares: 92,
      totalSaves: 180,
      avgEngagementRate: 11.6,
      publishedCount: 3,
      scheduledCount: 1,
      pendingApprovalCount: 2,
      repliedCount: 4,
      byPlatform: [
        { platform: 'instagram', posts: 2, impressions: 5400, engagementRate: 12.4, likes: 430 },
        { platform: 'x', posts: 1, impressions: 2800, engagementRate: 10.1, likes: 210 },
      ],
      latestInsight: null,
    });
    const parsed = AnalyticsInsightSchema.parse(insight);
    expect(parsed.bestPlatform).toBe('Instagram');
    expect(parsed.recommendations.length).toBeGreaterThanOrEqual(3);
  });
});
