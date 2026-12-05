import {
  PLATFORM_META,
  type AnalyticsSummary,
  type BrandProfile,
  type ContentItem,
  type InteractionItem,
  type PlatformId,
} from '../../shared/types.js';
import { LocalDemoAIEngine } from './demoEngine.js';
import { GeminiAIClient } from './geminiClient.js';
import {
  AnalyticsInsightSchema,
  AutoReplySchema,
  PlatformCopySchema,
  QuickBriefSchema,
  TrendIdeasResponseSchema,
  VisualConceptSchema,
  type AnalyticsInsightResult,
  type AutoReplyResult,
  type PlatformCopyResult,
  type QuickBriefResult,
  type TrendIdea,
  type VisualConceptResult,
} from './schemas.js';

export class AIService {
  private readonly demo = new LocalDemoAIEngine();
  private readonly gemini: GeminiAIClient;
  private forceDemoMode: boolean;

  constructor(opts?: { apiKey?: string; model?: string; forceDemoMode?: boolean }) {
    this.gemini = new GeminiAIClient(
      opts?.apiKey ?? process.env.GEMINI_API_KEY ?? '',
      opts?.model ?? process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
    );
    this.forceDemoMode = opts?.forceDemoMode ?? false;
  }

  configure(opts: { apiKey?: string; model?: string; forceDemoMode?: boolean }): void {
    if (opts.apiKey !== undefined) {
      this.gemini.setConfig(opts.apiKey, opts.model);
    } else if (opts.model) {
      this.gemini.setConfig(
        this.gemini.isConfigured() ? (process.env.GEMINI_API_KEY ?? '') : '',
        opts.model,
      );
    }
    if (opts.forceDemoMode !== undefined) {
      this.forceDemoMode = opts.forceDemoMode;
    }
  }

  setApiKey(apiKey: string, model?: string): void {
    this.gemini.setConfig(apiKey, model);
  }

  setForceDemoMode(force: boolean): void {
    this.forceDemoMode = force;
  }

  getStatus(): {
    provider: 'gemini' | 'demo';
    geminiConfigured: boolean;
    forceDemoMode: boolean;
    model: string;
  } {
    const geminiConfigured = this.gemini.isConfigured();
    const useGemini = geminiConfigured && !this.forceDemoMode;
    return {
      provider: useGemini ? 'gemini' : 'demo',
      geminiConfigured,
      forceDemoMode: this.forceDemoMode,
      model: this.gemini.getModel(),
    };
  }

  private shouldUseGemini(): boolean {
    return this.gemini.isConfigured() && !this.forceDemoMode;
  }

  async generateTrendIdeas(
    brand: BrandProfile,
    platforms: PlatformId[],
    topicHint?: string,
  ): Promise<{ ideas: TrendIdea[]; usedProvider: 'gemini' | 'demo' }> {
    if (this.shouldUseGemini()) {
      try {
        const lang = brand.language === 'en' ? 'English' : 'Bahasa Indonesia';
        const prompt = `You are Nara, a social media trend scout in PixelLife Social Studio.
Brand: ${brand.name} (${brand.handle})
Niche: ${brand.niche}
Audience: ${brand.targetAudience}
Tone: ${brand.toneOfVoice}
Pillars: ${brand.contentPillars.join(', ')}
Topic focus (optional): ${topicHint || 'Choose fresh timely ideas'}
Target platforms (${platforms.length}): ${platforms.map((p) => PLATFORM_META[p].displayName).join(', ')}
Language: ${lang}

Generate exactly ${platforms.length} distinct trend-aligned content ideas as JSON:
{
  "ideas": [
    { "topic": "short catchy topic", "angle": "unique angle", "trendReason": "why it resonates now", "viralScore": 85 }
  ]
}`;
        const res = await this.gemini.generateJson(prompt, TrendIdeasResponseSchema);
        return { ideas: res.ideas, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini trend ideation failed, falling back to demo engine:', err);
      }
    }
    return {
      ideas: this.demo.generateTrendIdeas(brand, platforms, topicHint),
      usedProvider: 'demo',
    };
  }

  async generatePlatformCopy(
    brand: BrandProfile,
    idea: TrendIdea,
    platform: PlatformId,
    revisionNotes?: string,
  ): Promise<{ copy: PlatformCopyResult; usedProvider: 'gemini' | 'demo' }> {
    if (this.shouldUseGemini()) {
      try {
        const meta = PLATFORM_META[platform];
        const lang = brand.language === 'en' ? 'English' : 'Bahasa Indonesia';
        const prompt = `You are Bima, a social media copywriter in PixelLife Social Studio.
Brand: ${brand.name} (${brand.handle})
Tone: ${brand.toneOfVoice}
Audience: ${brand.targetAudience}
Platform: ${meta.displayName} (max chars: ${meta.maxChars}, preferred format: ${meta.defaultFormat})
Topic: ${idea.topic}
Angle: ${idea.angle}
Language: ${lang}
${revisionNotes ? `User revision feedback to apply: ${revisionNotes}` : ''}

Return strictly valid JSON:
{
  "format": "${meta.defaultFormat}",
  "hook": "scroll-stopping opening line",
  "caption": "full post copy respecting platform limits",
  "threadPosts": ["only populate 2-3 follow-up tweets if platform is x, else []"],
  "videoScript": [{"timecode": "00:00-00:03", "visual": "...", "voiceover": "..."} // only if short_video, else []],
  "hashtags": ["#Tag1", "#Tag2", "#Tag3"]
}`;
        const copy = await this.gemini.generateJson(prompt, PlatformCopySchema);
        return { copy, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini copywriting failed, falling back to demo engine:', err);
      }
    }
    return {
      copy: this.demo.generatePlatformCopy(brand, idea, platform, revisionNotes),
      usedProvider: 'demo',
    };
  }

  async generateVisualConcept(
    brand: BrandProfile,
    topic: string,
    hook: string,
    platform: PlatformId,
  ): Promise<{ visual: VisualConceptResult; usedProvider: 'gemini' | 'demo' }> {
    if (this.shouldUseGemini()) {
      try {
        const lang = brand.language === 'en' ? 'English' : 'Bahasa Indonesia';
        const prompt = `You are Sora, a cozy Pixel-Art visual designer in PixelLife Social Studio.
Create a Pixel Card visual concept for:
Brand: ${brand.name}
Platform: ${PLATFORM_META[platform].displayName}
Topic: ${topic}
Hook: ${hook}
Language: ${lang}

Return strictly valid JSON:
{
  "theme": "sunny_day | sunset_cozy | neon_night | forest_mint | terracotta_warm",
  "headline": "max 42 chars bold title",
  "subheadline": "max 80 chars supporting line",
  "badgeText": "max 18 chars short retro badge",
  "mascotIcon": "coffee | sparkle | rocket | chart | camera | heart | laptop",
  "ctaText": "max 24 chars call to action",
  "accentColor": "#D96B27"
}`;
        const visual = await this.gemini.generateJson(prompt, VisualConceptSchema);
        return { visual, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini visual concept failed, falling back to demo engine:', err);
      }
    }
    return {
      visual: this.demo.generateVisualConcept(brand, topic, hook, platform),
      usedProvider: 'demo',
    };
  }

  async generateAutoReply(
    brand: BrandProfile,
    post: ContentItem,
    comment: Pick<InteractionItem, 'authorName' | 'message'>,
  ): Promise<{ reply: AutoReplyResult; usedProvider: 'gemini' | 'demo' }> {
    if (this.shouldUseGemini()) {
      try {
        const lang = brand.language === 'en' ? 'English' : 'Bahasa Indonesia';
        const prompt = `You are Mila, Community Manager for ${brand.name} (${brand.handle}).
Tone: ${brand.toneOfVoice}
Language: ${lang}
Original Post Topic: ${post.topic}
Original Caption: ${post.caption}
Incoming Comment from ${comment.authorName}: "${comment.message}"

Classify sentiment and draft a warm, concise reply. Return strictly valid JSON:
{
  "sentiment": "positive | question | neutral | complaint",
  "replyText": "concise natural reply under 240 chars"
}`;
        const reply = await this.gemini.generateJson(prompt, AutoReplySchema);
        return { reply, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini auto-reply failed, falling back to demo engine:', err);
      }
    }
    return {
      reply: this.demo.generateAutoReply(brand, post, comment),
      usedProvider: 'demo',
    };
  }

  async generateAnalyticsInsight(
    brand: BrandProfile,
    summary: AnalyticsSummary,
  ): Promise<{ insight: AnalyticsInsightResult; usedProvider: 'gemini' | 'demo' }> {
    if (this.shouldUseGemini()) {
      try {
        const lang = brand.language === 'en' ? 'English' : 'Bahasa Indonesia';
        const prompt = `You are Mila, Growth Analyst for ${brand.name}.
Language: ${lang}
Metrics: ${JSON.stringify(summary)}

Return strictly valid JSON:
{
  "summary": "2-sentence executive summary",
  "recommendations": ["actionable tip 1", "actionable tip 2", "actionable tip 3"],
  "bestPlatform": "platform name"
}`;
        const insight = await this.gemini.generateJson(prompt, AnalyticsInsightSchema);
        return { insight, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini analytics insight failed, falling back to demo engine:', err);
      }
    }
    return {
      insight: this.demo.generateAnalyticsInsight(brand, summary),
      usedProvider: 'demo',
    };
  }

  async parseQuickBriefFromPrompt(
    userPrompt: string,
    currentBrand: BrandProfile,
  ): Promise<{ brief: QuickBriefResult; usedProvider: 'gemini' | 'demo' }> {
    const hasExplicitHandle = /(?:^|\s)@[a-zA-Z0-9._-]{2,40}/.test(userPrompt);

    if (this.shouldUseGemini()) {
      try {
        const prompt = `You are Nara, Brand Strategist in PixelLife Social Studio.
Parse the user's free-text 1-click brief into a clean Brand Persona & campaign topic JSON.

Current Brand (for fallback context only):
- Name: ${currentBrand.name}
- Handle: ${currentBrand.handle}
- Niche: ${currentBrand.niche}
- Audience: ${currentBrand.targetAudience}
- Tone: ${currentBrand.toneOfVoice}
- Language: ${currentBrand.language}

User 1-Click Prompt:
"""
${userPrompt.replace(/https?:\/\/\S+/gi, '[link]').trim()}
"""

Rules:
- Detect language ("id" for Indonesian, "en" for English) matching the user's prompt.
- Extract a sharp "niche", "targetAudience", "toneOfVoice", 3-4 concise "contentPillars", and a catchy "topicHint" for today's video/content.
- NEVER include "handle" unless the user explicitly wrote an @handle in their prompt.
- Only include "brandName" if the user explicitly named a new brand/channel.

Return strictly valid JSON:
{
  "niche": "concise niche",
  "targetAudience": "target audience",
  "toneOfVoice": "tone of voice",
  "language": "id",
  "contentPillars": ["Pillar 1", "Pillar 2", "Pillar 3"],
  "topicHint": "specific video/content topic from the prompt"
}`;
        const parsed = await this.gemini.generateJson(prompt, QuickBriefSchema);
        const safeBrief: QuickBriefResult = {
          ...parsed,
          handle: hasExplicitHandle ? parsed.handle : undefined,
        };
        return { brief: safeBrief, usedProvider: 'gemini' };
      } catch (err) {
        console.warn('[AIService] Gemini quick-brief parse failed, falling back to demo engine:', err);
      }
    }

    return {
      brief: this.demo.parseQuickBriefFromPrompt(userPrompt, currentBrand),
      usedProvider: 'demo',
    };
  }
}
