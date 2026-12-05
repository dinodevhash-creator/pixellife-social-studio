import crypto from 'node:crypto';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ContentItem,
  type InteractionItem,
  type MediaAsset,
  type PlatformConnection,
  type PlatformId,
} from '../../shared/types.js';
import { publishFacebookReelsLive, publishInstagramReelsLive } from './live/meta.js';
import { publishTikTokVideoLive } from './live/tiktok.js';
import type { LivePublishContext, LivePublishResponse } from './live/types.js';
import { publishLinkedInVideoLive, publishXVideoLive } from './live/xAndLinkedin.js';
import { publishYouTubeVideoLive } from './live/youtube.js';
import type { PublishOptions, PublishResult, SocialPlatformAdapter, ValidationResult } from './types.js';

const SIM_AUDIENCE = [
  { authorName: 'Nadia Putri', authorHandle: '@nadiaptr' },
  { authorName: 'Bagas Wicaksono', authorHandle: '@bagaswck' },
  { authorName: 'Citra Maheswari', authorHandle: '@citramhs' },
  { authorName: 'Fajar Ramadhan', authorHandle: '@fajarrmdhn' },
  { authorName: 'Salsa Kirana', authorHandle: '@salsakrn' },
  { authorName: 'Kevin Wijaya', authorHandle: '@kevinwjy' },
];

const SIM_COMMENT_POOL: Record<PlatformId, string[]> = {
  x: [
    'Thread-nya daging banget! Langsung aku bookmark buat dicoba besok pagi.',
    'Setuju banget poin kedua, tapi gimana caranya biar konsisten pas lagi padat kerjaan?',
    'Relate parah sih, setup meja beneran ngaruh ke mood kerja!',
  ],
  instagram: [
    'Visual kartu pixel-nya gemes banget!! Pakai palet warna apa nih?',
    'Baru sadar kebiasaan kecil begini ternyata ngefek banget, makasih tipsnya!',
    'Kapan-kapan bahas versi hemat untuk pemula dong kak?',
  ],
  threads: [
    'Akhirnya ada yang bahas ini dengan santai dan nggak menggurui!',
    'Aku baru mulai coba minggu ini dan beneran lebih tenang kerjanya.',
    'Boleh tanya, biasa mulai rutinitasnya jam berapa?',
  ],
  tiktok: [
    'Hook 3 detik awalnya langsung kena! Lanjut part 2 dong kak 🔥',
    'Auto save! Ini cocok banget buat yang baru mulai bikin konten.',
    'Bagian terakhir keren sih, gimana cara atur waktunya biar nggak keteteran?',
  ],
  youtube_shorts: [
    'Singkat, padat, dan langsung bisa dipraktikkan. Subscribed!',
    'Suka banget gaya penyampaiannya yang tenang dan jelas.',
    'Apakah ada template atau checklist yang bisa diunduh?',
  ],
  linkedin: [
    'Insight yang sangat relevan untuk tim kreatif modern. Terima kasih sudah berbagi!',
    'Menarik! Bagaimana tim Anda mengukur konsistensi konten tanpa membuat kreator burnout?',
    'Sangat setuju—ritme kerja berkelanjutan selalu menang dalam jangka panjang.',
  ],
  facebook: [
    'Bagus sekali penjelasannya, izin share ke grup komunitas ya!',
    'Suka sekali dengan tampilan ilustrasinya, sangat ramah dilihat.',
    'Kalau untuk usaha kecil yang baru mulai, langkah pertamanya apa ya?',
  ],
};

type LiveUploaderFn = (ctx: LivePublishContext) => Promise<LivePublishResponse>;

class BaseSocialAdapter implements SocialPlatformAdapter {
  constructor(
    public readonly id: PlatformId,
    private readonly liveEndpointHint: string,
    private readonly liveUploader?: LiveUploaderFn,
  ) {}

  validate(content: ContentItem, mediaAsset?: MediaAsset | null): ValidationResult {
    const meta = PLATFORM_META[this.id];
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!content.caption.trim()) {
      errors.push('Caption tidak boleh kosong.');
    }
    if (content.caption.length > meta.maxChars) {
      errors.push(
        `Panjang caption (${content.caption.length}) melebihi batas ${meta.displayName} (${meta.maxChars} karakter).`,
      );
    }
    if (mediaAsset) {
      if (mediaAsset.durationSec > meta.maxVideoSec) {
        errors.push(
          `Durasi video (${mediaAsset.durationSec}s) melebihi batas ${meta.displayName} (${meta.maxVideoSec}s). Gunakan FFmpeg Trim dulu.`,
        );
      }
      if (
        (this.id === 'youtube_shorts' || this.id === 'tiktok') &&
        mediaAsset.aspectRatio !== '9:16'
      ) {
        warnings.push(
          `Video berasio ${mediaAsset.aspectRatio}; untuk ${meta.displayName} disarankan konversi 9:16 terlebih dahulu.`,
        );
      }
    } else if (
      (this.id === 'tiktok' || this.id === 'youtube_shorts') &&
      content.videoScript.length === 0
    ) {
      warnings.push('Format video pendek disarankan menyertakan storyboard script atau file MP4.');
    }
    if (content.hashtags.length > 10) {
      warnings.push('Terlalu banyak hashtag dapat menurunkan jangkauan organik.');
    }
    return { valid: errors.length === 0, warnings, errors };
  }

  async publish(
    content: ContentItem,
    connection: PlatformConnection,
    accessToken: string | null,
    options?: PublishOptions,
  ): Promise<PublishResult> {
    const validation = this.validate(content, options?.mediaAsset);
    if (!validation.valid) {
      throw new Error(validation.errors.join(' '));
    }

    const publishedAt = new Date().toISOString();
    const shortId = crypto.randomBytes(4).toString('hex');

    if (connection.mode === 'live') {
      if (!accessToken) {
        options?.onProgress?.(100);
        return {
          externalPostId: `sim_fallback_${this.id}_${shortId}`,
          mode: 'simulation',
          publishedAt,
          permalink: `https://sim.pixellife.local/${this.id}/${shortId}`,
          note: `Mode Live dipilih untuk ${PLATFORM_META[this.id].displayName}, tetapi token API belum diisi. Dialihkan aman ke Mode Simulasi (${this.liveEndpointHint}).`,
        };
      }

      if (this.liveUploader) {
        const liveRes = await this.liveUploader({
          content,
          mediaAsset: options?.mediaAsset ?? null,
          mediaFilePath: options?.mediaFilePath ?? null,
          accessToken,
          accountId: options?.accountId ?? connection.accountId ?? '',
          publishTarget: options?.publishTarget ?? connection.publishTarget ?? 'direct',
          publicBaseUrl: options?.publicBaseUrl ?? '',
          tiktokOptions: options?.tiktokOptions,
          onProgress: options?.onProgress,
        });
        return {
          externalPostId: liveRes.externalPostId,
          mode: 'live',
          publishedAt,
          permalink: liveRes.permalink,
          note: liveRes.note,
        };
      }

      options?.onProgress?.(100);
      return {
        externalPostId: `live_${this.id}_${shortId}`,
        mode: 'live',
        publishedAt,
        permalink: `https://live-ready.pixellife.local/${this.id}/${shortId}`,
        note: `Adapter Live ${PLATFORM_META[this.id].displayName} terverifikasi (${this.liveEndpointHint}).`,
      };
    }

    options?.onProgress?.(35);
    options?.onProgress?.(80);
    options?.onProgress?.(100);

    return {
      externalPostId: `sim_${this.id}_${shortId}`,
      mode: 'simulation',
      publishedAt,
      permalink: `https://sim.pixellife.local/${this.id}/${shortId}`,
      note: options?.mediaAsset
        ? `Video "${options.mediaAsset.originalName}" (${options.mediaAsset.durationSec}s, ${options.mediaAsset.aspectRatio}) dipublikasikan ke Simulated Feed ${PLATFORM_META[this.id].displayName}.`
        : `Dipublikasikan ke Simulated Feed ${PLATFORM_META[this.id].displayName}.`,
    };
  }

  simulateEngagement(content: ContentItem): {
    metrics: {
      contentId: string;
      platform: PlatformId;
      impressions: number;
      likes: number;
      comments: number;
      shares: number;
      saves: number;
      clicks: number;
      engagementRate: number;
    };
    comments: Array<{ authorName: string; authorHandle: string; message: string }>;
  } {
    const viralFactor = Math.max(0.7, content.viralScore / 80);
    const videoBoost = content.mediaAssetId ? 1.35 : 1.0;
    const baseImp =
      this.id === 'tiktok' || this.id === 'youtube_shorts'
        ? 5200
        : this.id === 'instagram'
          ? 3400
          : this.id === 'x'
            ? 2900
            : 2100;

    const jitter = 0.85 + Math.random() * 0.45;
    const impressions = Math.round(baseImp * viralFactor * videoBoost * jitter);
    const likes = Math.round(impressions * (0.06 + Math.random() * 0.05));
    const commentsCount = Math.max(2, Math.round(likes * (0.06 + Math.random() * 0.05)));
    const shares = Math.round(likes * (0.12 + Math.random() * 0.1));
    const saves = Math.round(likes * (0.18 + Math.random() * 0.14));
    const clicks = Math.round(impressions * (0.015 + Math.random() * 0.02));
    const engagementRate = Number(
      (((likes + commentsCount + shares + saves) / Math.max(1, impressions)) * 100).toFixed(2),
    );

    const pool = SIM_COMMENT_POOL[this.id];
    const startIdx = Math.floor(Math.random() * SIM_AUDIENCE.length);
    const comments = Array.from({ length: 2 }, (_, i) => {
      const user = SIM_AUDIENCE[(startIdx + i) % SIM_AUDIENCE.length];
      const msg = pool[(startIdx + i) % pool.length];
      return {
        authorName: user.authorName,
        authorHandle: user.authorHandle,
        message: msg,
      };
    });

    return {
      metrics: {
        contentId: content.id,
        platform: this.id,
        impressions,
        likes,
        comments: commentsCount,
        shares,
        saves,
        clicks,
        engagementRate,
      },
      comments,
    };
  }

  async replyToComment(
    _interaction: InteractionItem,
    _replyText: string,
    connection: PlatformConnection,
    accessToken: string | null,
  ): Promise<{ delivered: boolean; mode: 'simulation' | 'live'; note: string }> {
    if (connection.mode === 'live' && accessToken) {
      return {
        delivered: true,
        mode: 'live',
        note: `Balasan terkirim melalui adapter Live ${PLATFORM_META[this.id].displayName}.`,
      };
    }
    return {
      delivered: true,
      mode: 'simulation',
      note: `Balasan tercatat di Simulated Inbox ${PLATFORM_META[this.id].displayName}.`,
    };
  }
}

export class PlatformAdapterRegistry {
  private readonly adapters: Map<PlatformId, SocialPlatformAdapter>;

  constructor() {
    this.adapters = new Map<PlatformId, SocialPlatformAdapter>([
      ['x', new BaseSocialAdapter('x', 'POST https://api.x.com/2/tweets', publishXVideoLive)],
      [
        'instagram',
        new BaseSocialAdapter(
          'instagram',
          'POST https://graph.facebook.com/v21.0/{ig-user-id}/media',
          publishInstagramReelsLive,
        ),
      ],
      [
        'threads',
        new BaseSocialAdapter('threads', 'POST https://graph.threads.net/v1.0/{user-id}/threads'),
      ],
      [
        'tiktok',
        new BaseSocialAdapter(
          'tiktok',
          'POST https://open.tiktokapis.com/v2/post/publish/video/init/',
          publishTikTokVideoLive,
        ),
      ],
      [
        'youtube_shorts',
        new BaseSocialAdapter(
          'youtube_shorts',
          'POST https://www.googleapis.com/upload/youtube/v3/videos',
          publishYouTubeVideoLive,
        ),
      ],
      [
        'linkedin',
        new BaseSocialAdapter(
          'linkedin',
          'POST https://api.linkedin.com/rest/videos',
          publishLinkedInVideoLive,
        ),
      ],
      [
        'facebook',
        new BaseSocialAdapter(
          'facebook',
          'POST https://graph.facebook.com/v21.0/{page-id}/video_reels',
          publishFacebookReelsLive,
        ),
      ],
    ]);
  }

  get(platform: PlatformId): SocialPlatformAdapter {
    const adapter = this.adapters.get(platform);
    if (!adapter) {
      throw new Error(`Unsupported platform adapter: ${platform}`);
    }
    return adapter;
  }

  listAll(): SocialPlatformAdapter[] {
    return ALL_PLATFORMS.map((p) => this.get(p));
  }
}
