import {
  PLATFORM_META,
  type AnalyticsSummary,
  type BrandProfile,
  type ContentItem,
  type InteractionItem,
  type PlatformId,
} from '../../shared/types.js';
import type {
  AnalyticsInsightResult,
  AutoReplyResult,
  PlatformCopyResult,
  QuickBriefResult,
  TrendIdea,
  VisualConceptResult,
} from './schemas.js';

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length];
}

function hashStr(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function toHashtag(raw: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  return cleaned ? `#${cleaned}` : '#PixelLifeStudio';
}

export class LocalDemoAIEngine {
  generateTrendIdeas(
    brand: BrandProfile,
    platforms: PlatformId[],
    topicHint?: string,
  ): TrendIdea[] {
    const isEn = brand.language === 'en';
    const seed = hashStr(`${brand.name}-${brand.niche}-${Date.now()}`);
    const pillars = brand.contentPillars.length > 0 ? brand.contentPillars : [brand.niche];

    return platforms.map((platform, idx) => {
      const pillar = topicHint?.trim() || pick(pillars, seed + idx);
      const templatesId = [
        {
          topic: `${pillar}: Rahasia Ritual Harian Versi ${brand.name}`,
          angle: 'Cerita personal yang hangat dengan langkah praktis 3 menit',
          trendReason: `Konten "daily cozy routine" di ${PLATFORM_META[platform].displayName} sedang tinggi tingkat save & share-nya.`,
        },
        {
          topic: `3 Hal yang Bikin ${pillar} Jadi Lebih Menyenangkan`,
          angle: 'Listicle singkat yang mudah dibaca & memancing diskusi komentar',
          trendReason: `Audiens ${brand.targetAudience} sangat menyukai tips praktis anti-ribet.`,
        },
        {
          topic: `Behind The Scenes: Cara Kami Meracik ${pillar}`,
          angle: 'Transparansi proses kreatif yang autentik dan relatable',
          trendReason: `Format storytelling di balik layar meningkatkan trust hingga 2.1x di ${PLATFORM_META[platform].displayName}.`,
        },
        {
          topic: `Mitos vs Fakta Seputar ${pillar}`,
          angle: 'Hook kontras ringan untuk menghentikan scroll di 2 detik pertama',
          trendReason: 'Topik edukasi ringan dengan format perbandingan memicu banyak balasan organik.',
        },
      ];

      const templatesEn = [
        {
          topic: `${pillar}: The Cozy Daily Routine at ${brand.name}`,
          angle: 'Warm behind-the-scenes narrative with 3 actionable takeaways',
          trendReason: `Slow-living and cozy craft stories are trending on ${PLATFORM_META[platform].displayName}.`,
        },
        {
          topic: `3 Small Upgrades That Transform ${pillar}`,
          angle: 'Scannable listicle built for bookmarks and shares',
          trendReason: `High save-rate format for ${brand.targetAudience}.`,
        },
        {
          topic: `Inside Our Studio: How We Approach ${pillar}`,
          angle: 'Honest creator-first perspective with clear takeaway',
          trendReason: 'Authentic process posts consistently outperform polished ads.',
        },
      ];

      const chosen = pick(isEn ? templatesEn : templatesId, seed + idx * 3);
      return {
        ...chosen,
        viralScore: 78 + ((seed + idx * 7) % 19),
      };
    });
  }

  generatePlatformCopy(
    brand: BrandProfile,
    idea: TrendIdea,
    platform: PlatformId,
    revisionNotes?: string,
  ): PlatformCopyResult {
    const isEn = brand.language === 'en';
    const meta = PLATFORM_META[platform];
    const baseTags = [
      toHashtag(brand.name),
      toHashtag(brand.niche.split(',')[0] || 'Creative'),
      toHashtag(meta.shortName + 'Content'),
      '#PixelLifeStudio',
    ];
    const revSuffix = revisionNotes
      ? isEn
        ? `\n\n(Refined focus: ${revisionNotes})`
        : `\n\n✨ Catatan spesial: ${revisionNotes}`
      : '';

    if (platform === 'x') {
      const hook = isEn
        ? `Most people overcomplicate ${idea.topic}. Here is our simpler take:`
        : `Banyak orang bikin "${idea.topic}" jadi ribet. Padahal ada cara yang jauh lebih santai 👇🧵`;
      return {
        format: 'thread',
        hook,
        caption: `${hook}${revSuffix}`.slice(0, 275),
        threadPosts: isEn
          ? [
              `1/ Start small: focus on one habit that fits ${brand.targetAudience} without draining energy.`,
              `2/ Keep the ${brand.toneOfVoice} vibe — consistency beats perfection every single week.`,
              `3/ Try it tomorrow and tell ${brand.handle} what changed for you!`,
            ]
          : [
              `1/ Mulai dari langkah kecil yang cocok untuk ${brand.targetAudience} tanpa bikin capek di awal.`,
              `2/ Pegang prinsip sederhana: konsisten santai jauh lebih kuat daripada heboh sehari lalu berhenti.`,
              `3/ Coba praktikkan besok pagi, lalu mention ${brand.handle} gimana rasanya!`,
            ],
        videoScript: [],
        hashtags: baseTags.slice(0, 3),
      };
    }

    if (platform === 'tiktok' || platform === 'youtube_shorts') {
      const hook = isEn
        ? `Stop scrolling if you want an easier way to enjoy ${idea.topic}!`
        : `Jangan scroll dulu kalau kamu pengen ${idea.topic} yang anti-ribet!`;
      return {
        format: 'short_video',
        hook,
        caption: isEn
          ? `${hook} Watch till the end for our 3-step studio breakdown.${revSuffix}`
          : `${hook} Tonton sampai detik terakhir buat lihat 3 langkah simpel versi ${brand.name}! 🎬✨${revSuffix}`,
        threadPosts: [],
        videoScript: isEn
          ? [
              { timecode: '00:00 - 00:03', visual: 'Fast zoom into pixel studio desk with bold hook text', voiceover: hook },
              { timecode: '00:04 - 00:15', visual: 'Split-screen showing before/after routine', voiceover: `Here is how ${brand.name} keeps ${idea.angle} effortless every day.` },
              { timecode: '00:16 - 00:30', visual: 'Cozy reveal + on-screen checklist + CTA banner', voiceover: `Save this clip and comment which step you will try first!` },
            ]
          : [
              { timecode: '00:00 - 00:03', visual: 'Close-up estetik meja studio + teks hook besar di tengah layar', voiceover: hook },
              { timecode: '00:04 - 00:16', visual: 'Cut cepat 3 klip proses nyata sesuai sudut pandang: ' + idea.angle, voiceover: `Di ${brand.name}, kami fokus ke 3 hal kecil yang dampaknya paling terasa buat ${brand.targetAudience}.` },
              { timecode: '00:17 - 00:30', visual: 'Hasil akhir + overlay ringkasan checklist & ajakan komentar', voiceover: `Simpan video ini biar nggak lupa, dan tulis di komentar kamu paling suka tips nomor berapa!` },
            ],
        hashtags: baseTags,
      };
    }

    if (platform === 'linkedin') {
      const hook = isEn
        ? `A quiet lesson we learned about ${idea.topic}:`
        : `Satu pelajaran kecil yang mengubah cara tim ${brand.name} melihat "${idea.topic}":`;
      return {
        format: 'post',
        hook,
        caption: isEn
          ? `${hook}\n\n${idea.angle}.\n\nFor ${brand.targetAudience}, sustainable habits matter more than short bursts of hype. Three principles we apply daily:\n• Keep workflows human and clear\n• Document small wins transparently\n• Listen closely to community feedback\n\nWhat is one routine your team swears by?${revSuffix}`
          : `${hook}\n\nSering kali kita mengejar hasil cepat, padahal untuk ${brand.targetAudience}, ritme yang berkelanjutan jauh lebih berdampak.\n\n3 prinsip yang kami pegang setiap minggu:\n• Mulai dari masalah nyata yang paling sering ditanyakan komunitas\n• Sampaikan dengan gaya ${brand.toneOfVoice}\n• Evaluasi pelan-pelan dari percakapan di kolom komentar\n\nKalau di tim atau keseharian kamu, kebiasaan kecil apa yang paling membantu?${revSuffix}`,
        threadPosts: [],
        videoScript: [],
        hashtags: baseTags,
      };
    }

    if (platform === 'threads') {
      const hook = isEn
        ? `Unpopular cozy opinion about ${idea.topic}:`
        : `Opini santai hari ini soal ${idea.topic}:`;
      return {
        format: 'post',
        hook,
        caption: isEn
          ? `${hook} You don't need a complicated setup—just start with what feels good today and iterate with your community. Agree or disagree?${revSuffix}`
          : `${hook} Nggak perlu nunggu semuanya sempurna dulu buat mulai. Yang penting ritmenya nyaman dan konsisten bareng komunitas ☕✨ Setuju nggak?${revSuffix}`.slice(
              0,
              490,
            ),
        threadPosts: [],
        videoScript: [],
        hashtags: baseTags.slice(0, 2),
      };
    }

    // Instagram & Facebook
    const hook = isEn
      ? `Ever wondered why ${idea.topic} feels so good when done right?`
      : `Pernah ngerasa "${idea.topic}" itu bikin hari jadi jauh lebih enak dijalani? ✨`;
    return {
      format: platform === 'instagram' ? 'carousel' : 'post',
      hook,
      caption: isEn
        ? `${hook}\n\n${idea.angle}. Built for ${brand.targetAudience} with our signature ${brand.toneOfVoice} touch.\n\nTap save for later and share your favorite tip in the comments!${revSuffix}`
        : `${hook}\n\n${idea.angle}. Dirancang khusus buat ${brand.targetAudience} dengan gaya ${brand.toneOfVoice}.\n\n📌 Simpan postingan ini buat referensi minggu ini, dan ceritakan versi kamu di kolom komentar ya!${revSuffix}`,
      threadPosts: [],
      videoScript: [],
      hashtags: baseTags,
    };
  }

  generateVisualConcept(
    brand: BrandProfile,
    topic: string,
    hook: string,
    platform: PlatformId,
  ): VisualConceptResult {
    const seed = hashStr(`${topic}-${platform}`);
    const themes: VisualConceptResult['theme'][] = [
      'sunset_cozy',
      'sunny_day',
      'forest_mint',
      'terracotta_warm',
      'neon_night',
    ];
    const icons: VisualConceptResult['mascotIcon'][] = [
      'coffee',
      'sparkle',
      'rocket',
      'chart',
      'camera',
      'heart',
      'laptop',
    ];
    const accents = ['#D96B27', '#3B7A57', '#1E5F8A', '#C84B31', '#0F766E'];

    const isShort = platform === 'tiktok' || platform === 'youtube_shorts';
    const isEn = brand.language === 'en';

    return {
      theme: isShort ? 'neon_night' : pick(themes, seed),
      headline: topic.slice(0, 48),
      subheadline: hook.slice(0, 88),
      badgeText: isShort ? 'SHORT SCRIPT' : PLATFORM_META[platform].shortName + ' EDITION',
      mascotIcon: isShort ? 'camera' : pick(icons, seed + 1),
      ctaText: isEn ? 'Save & Join the Chat!' : 'Simpan & Komen Yuk!',
      accentColor: pick(accents, seed + 2),
    };
  }

  generateAutoReply(
    brand: BrandProfile,
    _post: ContentItem,
    comment: Pick<InteractionItem, 'authorName' | 'message'>,
  ): AutoReplyResult {
    const lower = comment.message.toLowerCase();
    const isEn = brand.language === 'en';
    const firstName = comment.authorName.split(' ')[0] || 'Teman';

    if (lower.includes('?') || lower.includes('gimana') || lower.includes('bagaimana') || lower.includes('apa') || lower.includes('how') || lower.includes('price') || lower.includes('berapa')) {
      return {
        sentiment: 'question',
        replyText: isEn
          ? `Hey ${firstName}! Great question — we keep things simple at ${brand.name}. Happy to share the full breakdown or DM you the exact steps if you'd like!`
          : `Halo ${firstName}! Pertanyaan bagus banget 🙌 Di ${brand.name}, kami biasanya mulai dari langkah paling simpel dulu biar langsung terasa hasilnya. Mau kami share detail panduannya di DM atau di thread berikutnya?`,
      };
    }

    if (lower.includes('mahal') || lower.includes('susah') || lower.includes('kecewa') || lower.includes('jelek') || lower.includes('slow') || lower.includes('bad') || lower.includes('issue')) {
      return {
        sentiment: 'complaint',
        replyText: isEn
          ? `Thanks for being honest with us, ${firstName}. We hear you and want to make this better—could you share a bit more detail so our team at ${brand.name} can fix it right away?`
          : `Terima kasih masukannya, ${firstName} 🙏 Kami benar-benar menghargai feedback jujur kamu. Boleh cerita sedikit bagian mana yang paling bikin kurang nyaman supaya tim ${brand.name} bisa langsung perbaiki?`,
      };
    }

    if (lower.includes('keren') || lower.includes('lucu') || lower.includes('suka') || lower.includes('bagus') || lower.includes('love') || lower.includes('great') || lower.includes('relate')) {
      return {
        sentiment: 'positive',
        replyText: isEn
          ? `Thank you so much, ${firstName}! Comments like yours keep our pixel studio energized ✨ What topic should we craft next?`
          : `Makasih banyak ${firstName}! Komentar hangat begini bikin seluruh tim studio kami makin semangat ✨ Ada topik seru lain yang pengen kamu lihat minggu depan?`,
      };
    }

    return {
      sentiment: 'neutral',
      replyText: isEn
        ? `Appreciate you dropping by, ${firstName}! Always fun chatting with our community at ${brand.name}.`
        : `Terima kasih sudah mampir, ${firstName}! Senang banget bisa ngobrol bareng di sini ☕✨`,
    };
  }

  generateAnalyticsInsight(
    brand: BrandProfile,
    summary: AnalyticsSummary,
  ): AnalyticsInsightResult {
    const isEn = brand.language === 'en';
    const sorted = [...summary.byPlatform].sort((a, b) => b.engagementRate - a.engagementRate);
    const top = sorted[0];
    const bestPlatform = top ? PLATFORM_META[top.platform].displayName : 'Instagram';

    if (isEn) {
      return {
        bestPlatform,
        summary: `${brand.name} generated ${summary.totalImpressions.toLocaleString()} impressions across ${summary.publishedCount} published posts with an average engagement rate of ${summary.avgEngagementRate}%. ${bestPlatform} currently leads audience interaction.`,
        recommendations: [
          `Double down on ${bestPlatform} with 2 additional cozy storytelling posts this week.`,
          'Turn top-performing questions from the Auto-Reply Inbox into 30-second TikTok/Shorts scripts.',
          'Keep posting during morning coffee hours (08:30 - 10:00) where save rates peak.',
        ],
      };
    }

    return {
      bestPlatform,
      summary: `${brand.name} meraih total ${summary.totalImpressions.toLocaleString('id-ID')} impresi dari ${summary.publishedCount} konten tayang dengan rata-rata engagement rate ${summary.avgEngagementRate}%. Performa tertinggi saat ini datang dari ${bestPlatform}.`,
      recommendations: [
        `Perbanyak 2 konten lanjutan di ${bestPlatform} menggunakan gaya storytelling hangat & kartu pixel.`,
        'Ubah pertanyaan audiens dari Inbox Auto-Reply menjadi ide script video pendek 30 detik untuk TikTok & YouTube Shorts.',
        'Jadwalkan publikasi utama di jam santai pagi (08:30–10:00) atau sore (17:00–19:00) untuk memaksimalkan save & komentar.',
      ],
    };
  }

  parseQuickBriefFromPrompt(prompt: string, currentBrand: BrandProfile): QuickBriefResult {
    // Strip URLs (in case user pasted a Google Drive link directly inside the prompt)
    const withoutUrls = prompt.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();
    const cleanPrompt = withoutUrls || prompt.trim() || currentBrand.niche;
    const lower = cleanPrompt.toLowerCase();

    // Detect explicit @handle mention (preserve currentBrand.handle otherwise!)
    const handleMatch = cleanPrompt.match(/(?:^|\s)(@[a-zA-Z0-9._-]{2,40})/);
    const explicitHandle = handleMatch?.[1];

    // Detect language (Indonesian vs English)
    const idMarkers = [
      'buat', 'bikin', 'untuk', 'tentang', 'dengan', 'konten', 'santai', 'lucu',
      'edukasi', 'promo', 'anak', 'muda', 'karyawan', 'umkm', 'yang', 'dari',
      'dan', 'video', 'singkat', 'harian', 'tips', 'gaya', 'bahasa', 'indonesia',
    ];
    const enMarkers = [
      'create', 'make', 'about', 'for', 'with', 'audience', 'casual', 'funny',
      'professional', 'educational', 'short', 'daily', 'storytelling', 'english',
      'marketing', 'tutorial', 'creators', 'brand', 'showcase',
    ];
    const words = lower.split(/[^a-z0-9-]+/).filter(Boolean);
    const idScore = words.filter((w) => idMarkers.includes(w)).length;
    const enScore = words.filter((w) => enMarkers.includes(w)).length;
    const language: 'id' | 'en' =
      lower.includes('bahasa inggris') || lower.includes('in english')
        ? 'en'
        : lower.includes('bahasa indonesia')
          ? 'id'
          : enScore > 0 && (idScore === 0 || enScore >= idScore + 2)
            ? 'en'
            : 'id';
    const isEn = language === 'en';

    // Detect tone of voice
    let toneOfVoice = currentBrand.toneOfVoice;
    if (/(lucu|humor|komedi|receh|funny|witty|playful|memorable)/.test(lower)) {
      toneOfVoice = isEn ? 'Witty, playful & relatable' : 'Lucu, santai & relatable';
    } else if (/(profesional|formal|bisnis|elegan|corporate|b2b|professional|executive)/.test(lower)) {
      toneOfVoice = isEn ? 'Professional, concise & credible' : 'Profesional, ringkas & kredibel';
    } else if (/(edukasi|edukatif|tips|tutorial|panduan|cara|how-to|educational|guide)/.test(lower)) {
      toneOfVoice = isEn ? 'Educational, practical & easy to follow' : 'Edukatif, praktis & mudah dipahami';
    } else if (/(promo|diskon|jualan|launch|penawaran|produk|sale|offer|review|showcase)/.test(lower)) {
      toneOfVoice = isEn ? 'Persuasive, energetic & clear' : 'Persuasif, energik & to-the-point';
    } else if (/(cerita|storytelling|vlog|santai|cozy|harian|casual|warm|daily)/.test(lower)) {
      toneOfVoice = isEn ? 'Warm, cozy storytelling & authentic' : 'Hangat, storytelling santai & personal';
    }

    // Detect target audience
    let targetAudience = currentBrand.targetAudience;
    if (/(gen[\s-]?z|anak muda|mahasiswa|pelajar|remaja|young adult)/.test(lower)) {
      targetAudience = isEn ? 'Gen-Z & active short-video viewers' : 'Gen-Z & anak muda aktif di media sosial';
    } else if (/(umkm|pebisnis|founder|entrepreneur|bisnis|jualan|business owner|smb)/.test(lower)) {
      targetAudience = isEn ? 'Small business owners, founders & creators' : 'Pemilik UMKM, pebisnis & kreator digital';
    } else if (/(pekerja|karyawan|kantoran|wfh|remote|profesional|worker|office)/.test(lower)) {
      targetAudience = isEn ? 'Young professionals & busy remote workers' : 'Pekerja muda & profesional sibuk';
    } else if (/(ibu|orang tua|keluarga|parenting|rumah tangga|family|parents)/.test(lower)) {
      targetAudience = isEn ? 'Young families & modern parents' : 'Keluarga muda & orang tua modern';
    } else if (/(gamer|gaming|tech|developer|coding|ai|gadget|software)/.test(lower)) {
      targetAudience = isEn ? 'Tech enthusiasts, gamers & digital creators' : 'Tech enthusiast, kreator & komunitas digital';
    } else if (/(kopi|kuliner|makanan|minuman|cafe|coffee|food|foodie)/.test(lower)) {
      targetAudience = isEn ? 'Coffee lovers & culinary explorers' : 'Pecinta kopi, kuliner & gaya hidup santai';
    }

    // Strip common command prefixes to derive crisp niche & topicHint
    const strippedTopic = cleanPrompt
      .replace(
        /^(tolong\s+)?(buatkan|buat|bikin|bikinkan|produksi|generate|create|make)\s+(konten|video|shorts|reels|tiktok|postingan|post)?\s*(tentang|soal|untuk|about|for)?\s*/i,
        '',
      )
      .replace(/@[a-zA-Z0-9._-]{2,40}/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const rawTopic = strippedTopic.length >= 3 ? strippedTopic : cleanPrompt;
    const topicHint = rawTopic.charAt(0).toUpperCase() + rawTopic.slice(1, 160);
    const niche = rawTopic.split(/[.,;\n]/)[0].trim().slice(0, 140) || currentBrand.niche;
    const capitalizedNiche = niche.charAt(0).toUpperCase() + niche.slice(1);

    // Build 3-4 concise content pillars
    const pillarCandidates = new Set<string>();
    const shortFocus = capitalizedNiche.split(/\s+/).slice(0, 4).join(' ');
    if (shortFocus.length >= 2) pillarCandidates.add(shortFocus);
    if (/(tips|edukasi|tutorial|cara|guide)/.test(lower)) {
      pillarCandidates.add(isEn ? 'Quick Practical Tips' : 'Tips Praktis 30 Detik');
    }
    if (/(review|showcase|produk|unboxing|demo)/.test(lower)) {
      pillarCandidates.add(isEn ? 'Product Showcase & Review' : 'Review & Showcase Produk');
    }
    if (/(promo|diskon|jualan|offer)/.test(lower)) {
      pillarCandidates.add(isEn ? 'Special Offers & CTA' : 'Promo & Penawaran Spesial');
    }
    if (/(story|cerita|bts|behind|vlog|harian|daily)/.test(lower)) {
      pillarCandidates.add(isEn ? 'Behind The Scenes' : 'Behind The Scenes');
    }
    const defaults = isEn
      ? ['Short Video Hooks', 'Audience Q&A', 'Daily Highlights']
      : ['Tips Praktis', 'Storytelling Singkat', 'Highlight Harian'];
    for (const d of defaults) {
      if (pillarCandidates.size >= 4) break;
      pillarCandidates.add(d);
    }

    return {
      niche: capitalizedNiche,
      targetAudience,
      toneOfVoice,
      language,
      contentPillars: Array.from(pillarCandidates).slice(0, 5),
      topicHint,
      ...(explicitHandle ? { handle: explicitHandle } : {}),
    };
  }
}
