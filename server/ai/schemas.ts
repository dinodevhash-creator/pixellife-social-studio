import { z } from 'zod';

export const TrendIdeaSchema = z.object({
  topic: z.string().min(3),
  angle: z.string().min(3),
  trendReason: z.string().min(5),
  viralScore: z.number().min(50).max(99),
});

export const TrendIdeasResponseSchema = z.object({
  ideas: z.array(TrendIdeaSchema).min(1),
});

export const ScriptSceneSchema = z.object({
  timecode: z.string(),
  visual: z.string(),
  voiceover: z.string(),
});

export const PlatformCopySchema = z.object({
  format: z.enum(['post', 'thread', 'carousel', 'short_video']),
  hook: z.string().min(3),
  caption: z.string().min(10),
  threadPosts: z.array(z.string()).default([]),
  videoScript: z.array(ScriptSceneSchema).default([]),
  hashtags: z.array(z.string()).default([]),
});

export const VisualConceptSchema = z.object({
  theme: z.enum([
    'sunny_day',
    'sunset_cozy',
    'neon_night',
    'forest_mint',
    'terracotta_warm',
  ]),
  headline: z.string().min(3),
  subheadline: z.string().min(3),
  badgeText: z.string().min(2),
  mascotIcon: z.enum(['coffee', 'sparkle', 'rocket', 'chart', 'camera', 'heart', 'laptop']),
  ctaText: z.string().min(2),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export const AutoReplySchema = z.object({
  sentiment: z.enum(['positive', 'question', 'neutral', 'complaint']),
  replyText: z.string().min(5),
});

export const AnalyticsInsightSchema = z.object({
  summary: z.string().min(10),
  recommendations: z.array(z.string()).min(1).max(5),
  bestPlatform: z.string(),
});

export const QuickBriefSchema = z.object({
  niche: z.string().min(2).max(240),
  targetAudience: z.string().min(2).max(240),
  toneOfVoice: z.string().min(2).max(160),
  language: z.enum(['id', 'en']),
  contentPillars: z.array(z.string().min(1)).min(1).max(6),
  topicHint: z.string().min(3).max(200),
  brandName: z.string().min(1).max(80).optional(),
  handle: z.string().min(2).max(60).optional(),
});

export type TrendIdea = z.infer<typeof TrendIdeaSchema>;
export type PlatformCopyResult = z.infer<typeof PlatformCopySchema>;
export type VisualConceptResult = z.infer<typeof VisualConceptSchema>;
export type AutoReplyResult = z.infer<typeof AutoReplySchema>;
export type AnalyticsInsightResult = z.infer<typeof AnalyticsInsightSchema>;
export type QuickBriefResult = z.infer<typeof QuickBriefSchema>;
