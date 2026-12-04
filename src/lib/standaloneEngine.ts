import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type AISettingsStatus,
  type ActivityLog,
  type AgentState,
  type AnalyticsSnapshot,
  type AnalyticsSummary,
  type BrandProfile,
  type ContentItem,
  type InteractionItem,
  type PlatformConnection,
  type PlatformId,
  type PublishMode,
  type StudioEvent,
  type StudioStateSnapshot,
  type VisualSpec,
} from '../../shared/types';
import { LocalDemoAIEngine } from '../../server/ai/demoEngine';
import { generatePixelCardSvg } from '../../server/visuals/pixelCardGenerator';

const STORAGE_KEY = 'pixellife_social_studio_state_v1';

interface PersistedStandaloneData {
  brand: BrandProfile;
  agents: AgentState[];
  contents: ContentItem[];
  connections: PlatformConnection[];
  interactions: InteractionItem[];
  analyticsSnapshots: AnalyticsSnapshot[];
  latestInsight: AnalyticsSummary['latestInsight'];
  logs: ActivityLog[];
  ai: AISettingsStatus;
  geminiApiKey: string;
}

const SIM_AUDIENCE = [
  { authorName: 'Nadia Putri', authorHandle: '@nadiaptr' },
  { authorName: 'Bagas Wicaksono', authorHandle: '@bagaswck' },
  { authorName: 'Citra Maheswari', authorHandle: '@citramhs' },
  { authorName: 'Fajar Ramadhan', authorHandle: '@fajarrmdhn' },
  { authorName: 'Salsa Kirana', authorHandle: '@salsakrn' },
];

const SIM_COMMENTS: Record<PlatformId, string[]> = {
  x: [
    'Thread-nya daging banget! Langsung aku bookmark buat dicoba besok pagi.',
    'Setuju banget poin kedua, tapi gimana caranya biar konsisten pas lagi padat kerjaan?',
  ],
  instagram: [
    'Visual kartu pixel-nya gemes banget!! Pakai palet warna apa nih?',
    'Baru sadar kebiasaan kecil begini ternyata ngefek banget, makasih tipsnya!',
  ],
  threads: [
    'Akhirnya ada yang bahas ini dengan santai dan nggak menggurui!',
    'Boleh tanya, biasa mulai rutinitasnya jam berapa?',
  ],
  tiktok: [
    'Hook 3 detik awalnya langsung kena! Lanjut part 2 dong kak 🔥',
    'Auto save! Gimana cara atur waktunya biar nggak keteteran?',
  ],
  youtube_shorts: [
    'Singkat, padat, dan langsung bisa dipraktikkan. Subscribed!',
    'Apakah ada template atau checklist yang bisa diunduh?',
  ],
  linkedin: [
    'Insight yang sangat relevan untuk tim kreatif modern. Terima kasih sudah berbagi!',
    'Menarik! Bagaimana tim Anda mengukur konsistensi konten tanpa membuat kreator burnout?',
  ],
  facebook: [
    'Bagus sekali penjelasannya, izin share ke grup komunitas ya!',
    'Kalau untuk usaha kecil yang baru mulai, langkah pertamanya apa ya?',
  ],
};

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function createInitialData(): PersistedStandaloneData {
  const now = new Date().toISOString();
  const publishedAt = new Date(Date.now() - 1000 * 60 * 90).toISOString();
  const scheduledAt = new Date(Date.now() + 1000 * 60 * 45).toISOString();

  const brand: BrandProfile = {
    id: 'default-brand',
    name: 'Kopi Pixel & Kreatif',
    handle: '@kopipixel.id',
    niche: 'Kopi spesialti, gaya hidup kreator indie, dan produktivitas santai',
    targetAudience: 'Gen-Z & milenial kreatif, pekerja remote, pecinta kopi dan game cozy',
    toneOfVoice: 'Hangat, witty, santai, relatable, dan informatif',
    language: 'id',
    contentPillars: [
      'Ritual pagi & racikan kopi',
      'Behind-the-scenes studio kreatif',
      'Tips produktivitas anti-burnout',
      'Cerita komunitas & trivia seru',
    ],
    activePlatforms: ['x', 'instagram', 'tiktok', 'linkedin'],
    autoApprove: false,
    autoReply: true,
    autopilotEnabled: false,
    autopilotIntervalMin: 5,
    updatedAt: now,
  };

  const agents: AgentState[] = [
    {
      id: 'agent-nara',
      name: 'Nara',
      role: 'researcher',
      title: 'Trend Scout',
      bio: 'Memantau tren harian, angle viral, dan topik relevan untuk niche brand.',
      palette: { hair: '#2D1E2F', skin: '#F4C9A5', shirt: '#D96B27', accent: '#F7C948', pants: '#334155' },
      energy: 92,
      mood: 94,
      xp: 45,
      level: 2,
      status: 'idle',
      zone: 'research_desk',
      homeZone: 'research_desk',
      currentThought: 'Siap memindai tren topik hangat hari ini!',
      speechBubble: 'Ada topik seru nih!',
      tasksCompleted: 4,
      updatedAt: now,
    },
    {
      id: 'agent-bima',
      name: 'Bima',
      role: 'copywriter',
      title: 'Story & Copywriter',
      bio: 'Merangkai hook, thread, caption, script video pendek, dan hashtag sesuai persona.',
      palette: { hair: '#4A2C2A', skin: '#E9B990', shirt: '#3B7A57', accent: '#FFFDF6', pants: '#2B2118' },
      energy: 88,
      mood: 90,
      xp: 60,
      level: 2,
      status: 'idle',
      zone: 'writer_desk',
      homeZone: 'writer_desk',
      currentThought: 'Menyiapkan hook yang bikin berhenti scroll.',
      speechBubble: null,
      tasksCompleted: 5,
      updatedAt: now,
    },
    {
      id: 'agent-sora',
      name: 'Sora',
      role: 'designer',
      title: 'Pixel Artist',
      bio: 'Merancang visual kartu konten bergaya pixel-art dan cover 1:1, 16:9, & 9:16.',
      palette: { hair: '#1E3A5F', skin: '#F7D3B5', shirt: '#C84B31', accent: '#FFE49E', pants: '#3E4C59' },
      energy: 86,
      mood: 95,
      xp: 75,
      level: 2,
      status: 'idle',
      zone: 'design_easel',
      homeZone: 'design_easel',
      currentThought: 'Memilih palet warna cozy untuk kartu berikutnya.',
      speechBubble: 'Palet baru siap!',
      tasksCompleted: 4,
      updatedAt: now,
    },
    {
      id: 'agent-raka',
      name: 'Raka',
      role: 'scheduler',
      title: 'Broadcast Ops',
      bio: 'Mengatur kalender tayang, antrean approval, dan publikasi ke semua adapter.',
      palette: { hair: '#2B2118', skin: '#DFAC82', shirt: '#1E5F8A', accent: '#F2C94C', pants: '#1F2937' },
      energy: 91,
      mood: 89,
      xp: 50,
      level: 2,
      status: 'idle',
      zone: 'broadcast_terminal',
      homeZone: 'broadcast_terminal',
      currentThought: 'Semua adapter platform online & siap broadcast.',
      speechBubble: null,
      tasksCompleted: 6,
      updatedAt: now,
    },
    {
      id: 'agent-mila',
      name: 'Mila',
      role: 'analyst',
      title: 'Community & Growth',
      bio: 'Membalas komentar audiens secara otomatis & merangkum insight analitik mingguan.',
      palette: { hair: '#6B3A2A', skin: '#F2C6A0', shirt: '#0F766E', accent: '#FDE6B0', pants: '#2D3748' },
      energy: 90,
      mood: 96,
      xp: 65,
      level: 2,
      status: 'idle',
      zone: 'analytics_lounge',
      homeZone: 'analytics_lounge',
      currentThought: 'Memantau komentar masuk & tren engagement studio.',
      speechBubble: 'Engagement naik!',
      tasksCompleted: 5,
      updatedAt: now,
    },
  ];

  const igVisual: VisualSpec = {
    theme: 'sunset_cozy',
    headline: 'Ritual Kopi 15 Menit Sebelum Deep Work',
    subheadline: 'Cara santai biar fokus tajam tanpa burnout di hari Senin.',
    badgeText: 'COZY ROUTINE',
    mascotIcon: 'coffee',
    aspectRatio: '1:1',
    ctaText: 'Simpan & Coba Besok!',
    accentColor: '#D96B27',
  };
  const xVisual: VisualSpec = {
    theme: 'sunny_day',
    headline: '3 Kesalahan Setup Meja Kerja Kreator',
    subheadline: 'Thread singkat dari studio kami soal pencahayaan & alur kerja.',
    badgeText: 'STUDIO THREAD',
    mascotIcon: 'laptop',
    aspectRatio: '16:9',
    ctaText: 'Baca Thread Lengkap ->',
    accentColor: '#3B7A57',
  };
  const ttVisual: VisualSpec = {
    theme: 'neon_night',
    headline: 'POV: Bikin 1 Konten Sambil Seduh V60',
    subheadline: 'Hook 3 detik + storyboard video pendek siap rekam.',
    badgeText: 'SHORT SCRIPT',
    mascotIcon: 'camera',
    aspectRatio: '9:16',
    ctaText: 'Tonton Sampai Habis!',
    accentColor: '#0F766E',
  };

  const contents: ContentItem[] = [
    {
      id: 'cnt-seed-x-2',
      brandId: 'default-brand',
      platform: 'x',
      format: 'thread',
      topic: '3 Kesalahan Setup Meja Kerja Kreator',
      trendReason: 'Diskusi setup meja kerja minimalis & cozy konsisten mendapat bookmark tinggi di X.',
      viralScore: 85,
      hook: 'Meja kerja estetik tapi bikin cepat pegal? Ini 3 hal yang sering kelewat:',
      caption: 'Meja kerja estetik tapi bikin cepat pegal? Ini 3 hal yang sering kelewat waktu bikin desk setup cozy 👇🧵',
      threadPosts: [
        '1/ Lampu terlalu dingin & menyorot langsung ke mata. Coba tambah warm desk lamp 3000K biar mata santai saat kerja sore.',
        '2/ Semua barang ditaruh di depan keyboard. Sisakan ruang kosong minimal 40% supaya pikiran ikut lega.',
        '3/ Lupa zona jeda: taruh satu benda pengingat istirahat (mug kopi favorit atau tanaman kecil). Setup kamu paling betah di bagian mana?',
      ],
      videoScript: [],
      hashtags: ['#DeskSetup', '#WorkFromCafe', '#Kreator'],
      visualSpec: xVisual,
      visualSvg: generatePixelCardSvg(xVisual, brand.name, 'x'),
      status: 'pending_approval',
      revisionNotes: null,
      scheduledAt: null,
      publishedAt: null,
      externalPostId: null,
      publishMode: 'simulation',
      createdBy: 'Nara, Bima & Sora',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cnt-seed-tt-3',
      brandId: 'default-brand',
      platform: 'tiktok',
      format: 'short_video',
      topic: 'POV: Bikin 1 Konten Sambil Seduh V60',
      trendReason: 'Video proses kreatif berdurasi 30 detik dengan suara ASMR seduh kopi memiliki retention tinggi.',
      viralScore: 91,
      hook: 'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu!',
      caption: 'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu! ☕🎬 Catat 3 langkah cepatnya di akhir video ya.',
      threadPosts: [],
      videoScript: [
        { timecode: '00:00 - 00:03', visual: 'Close-up air panas dituang ke V60 dengan teks hook besar', voiceover: 'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu!' },
        { timecode: '00:04 - 00:15', visual: 'Shot meja studio pixel cozy + catatan 3 pilar topik', voiceover: 'Langkah pertama, ambil 1 pertanyaan paling sering muncul dari audiens kamu minggu ini.' },
        { timecode: '00:16 - 00:28', visual: 'Transisi cepat ubah 1 ide jadi 3 format (X, IG, Shorts)', voiceover: 'Pecah jadi 1 cerita singkat, 1 tips praktis, dan 1 behind-the-scenes. Beres sebelum kopinya dingin!' },
      ],
      hashtags: ['#KontenKreator', '#V60Coffee', '#TipsSosmed', '#PixelLife'],
      visualSpec: ttVisual,
      visualSvg: generatePixelCardSvg(ttVisual, brand.name, 'tiktok'),
      status: 'scheduled',
      revisionNotes: null,
      scheduledAt,
      publishedAt: null,
      externalPostId: null,
      publishMode: 'simulation',
      createdBy: 'Nara, Bima, Sora & Raka',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cnt-seed-ig-1',
      brandId: 'default-brand',
      platform: 'instagram',
      format: 'carousel',
      topic: 'Ritual Kopi 15 Menit Sebelum Deep Work',
      trendReason: 'Tren "slow morning productivity" sedang naik 38% di kalangan pekerja kreatif.',
      viralScore: 89,
      hook: 'Jangan langsung buka chat kerjaan sebelum tegukan kopi pertama!',
      caption: 'Jangan langsung buka chat kerjaan sebelum tegukan kopi pertama! ☕✨\n\nDi studio kami, 15 menit pertama pagi dipakai buat seduh pelan, tulis 3 prioritas utama, lalu baru nyalakan notifikasi.\n\nHasilnya? Fokus lebih tahan lama & kepala nggak cepat penuh. Kamu tim kopi dulu atau langsung buka laptop nih?',
      threadPosts: [],
      videoScript: [],
      hashtags: ['#KopiPagi', '#SlowProductivity', '#KreatorIndie', '#PixelLifeStudio'],
      visualSpec: igVisual,
      visualSvg: generatePixelCardSvg(igVisual, brand.name, 'instagram'),
      status: 'published',
      revisionNotes: null,
      scheduledAt: publishedAt,
      publishedAt,
      externalPostId: 'sim_ig_seed_001',
      publishMode: 'simulation',
      createdBy: 'Nara, Bima & Sora',
      createdAt: publishedAt,
      updatedAt: publishedAt,
    },
  ];

  const connections: PlatformConnection[] = ALL_PLATFORMS.map((platform) => {
    const meta = PLATFORM_META[platform];
    return {
      platform,
      displayName: meta.displayName,
      enabled: true,
      mode: 'simulation',
      handle: brand.handle,
      accountId: '',
      publishTarget: 'direct',
      hasCredentials: false,
      oauthSupported: meta.oauthSupported,
      oauthConfigured: false,
      apiGuide: meta.apiGuide,
      maxChars: meta.maxChars,
      maxVideoSec: meta.maxVideoSec,
      aspectRatio: meta.aspectRatio,
      lastSyncedAt: now,
    };
  });

  const interactions: InteractionItem[] = [
    {
      id: 'int-seed-2',
      contentId: 'cnt-seed-ig-1',
      platform: 'instagram',
      authorName: 'Rendi Pratama',
      authorHandle: '@rendiprtm',
      message: 'Desain kartu pixel-nya lucu banget, bikin feed jadi beda dari yang lain!',
      sentiment: 'positive',
      replyText: null,
      status: 'pending',
      repliedByAgent: null,
      createdAt: now,
      repliedAt: null,
    },
    {
      id: 'int-seed-1',
      contentId: 'cnt-seed-ig-1',
      platform: 'instagram',
      authorName: 'Dina Larasati',
      authorHandle: '@dinalaras',
      message: 'Relate banget! Biasanya pakai biji kopi apa nih buat seduh pagi yang ringan?',
      sentiment: 'question',
      replyText:
        'Halo Dina! Buat pagi yang ringan biasanya kami pakai Arabika Gayo wash atau Bali Kintamani biar wangi citrus & nggak terlalu berat di perut ☕✨ Kamu tim manis atau black coffee nih?',
      status: 'replied',
      repliedByAgent: 'Mila',
      createdAt: publishedAt,
      repliedAt: now,
    },
  ];

  const analyticsSnapshots: AnalyticsSnapshot[] = [
    {
      id: 'an-seed-1',
      contentId: 'cnt-seed-ig-1',
      platform: 'instagram',
      impressions: 4820,
      likes: 394,
      comments: 28,
      shares: 64,
      saves: 142,
      clicks: 95,
      engagementRate: 13.03,
      recordedAt: now,
    },
  ];

  const logs: ActivityLog[] = [
    {
      id: 'log-seed-3',
      agentId: 'agent-mila',
      agentName: 'Mila',
      level: 'success',
      action: 'auto_reply',
      message: 'Mila membalas pertanyaan @dinalaras di Instagram secara otomatis.',
      createdAt: now,
    },
    {
      id: 'log-seed-1',
      agentId: 'agent-nara',
      agentName: 'Nara',
      level: 'info',
      action: 'studio_boot',
      message: 'PixelLife Social Studio (Live Interactive Mode) siap dijalankan di browser!',
      createdAt: now,
    },
  ];

  return {
    brand,
    agents,
    contents,
    connections,
    interactions,
    analyticsSnapshots,
    latestInsight: null,
    logs,
    ai: {
      provider: 'demo',
      geminiConfigured: false,
      forceDemoMode: false,
      model: 'gemini-2.5-flash',
      studioClockMinutes: 9 * 60 + 15,
      dayNumber: 1,
      simulationSpeed: 1,
      ffmpegAvailable: false,
      publicBaseUrl: '',
    },
    geminiApiKey: '',
  };
}

export class StandaloneStudioEngine {
  private data: PersistedStandaloneData;
  private readonly demo = new LocalDemoAIEngine();
  private readonly listeners = new Set<(evt: StudioEvent) => void>();
  private pipelineRunning = false;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private readonly stepDelayMs: number;

  constructor(opts?: { stepDelayMs?: number; skipStorage?: boolean }) {
    this.stepDelayMs = opts?.stepDelayMs ?? 380;
    this.data = this.load(opts?.skipStorage ?? false);
  }

  private load(skipStorage: boolean): PersistedStandaloneData {
    if (!skipStorage && typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return JSON.parse(raw) as PersistedStandaloneData;
        }
      } catch {
        // ignore corrupted storage
      }
    }
    return createInitialData();
  }

  private save(): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      } catch {
        // ignore quota errors
      }
    }
  }

  private emit(type: StudioEvent['type'], payload: unknown): void {
    const evt: StudioEvent = { type, payload, timestamp: new Date().toISOString() };
    this.listeners.forEach((fn) => fn(evt));
  }

  private computeAnalytics(): AnalyticsSummary {
    let totalImpressions = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalShares = 0;
    let totalSaves = 0;
    let erSum = 0;

    const map = new Map<PlatformId, { posts: number; impressions: number; erSum: number; likes: number }>();
    for (const s of this.data.analyticsSnapshots) {
      totalImpressions += s.impressions;
      totalLikes += s.likes;
      totalComments += s.comments;
      totalShares += s.shares;
      totalSaves += s.saves;
      erSum += s.engagementRate;

      const cur = map.get(s.platform) ?? { posts: 0, impressions: 0, erSum: 0, likes: 0 };
      cur.posts += 1;
      cur.impressions += s.impressions;
      cur.erSum += s.engagementRate;
      cur.likes += s.likes;
      map.set(s.platform, cur);
    }

    return {
      totalImpressions,
      totalLikes,
      totalComments,
      totalShares,
      totalSaves,
      avgEngagementRate:
        this.data.analyticsSnapshots.length > 0
          ? Number((erSum / this.data.analyticsSnapshots.length).toFixed(2))
          : 0,
      publishedCount: this.data.contents.filter((c) => c.status === 'published').length,
      scheduledCount: this.data.contents.filter((c) => c.status === 'scheduled').length,
      pendingApprovalCount: this.data.contents.filter((c) => c.status === 'pending_approval').length,
      repliedCount: this.data.interactions.filter((i) => i.status === 'replied').length,
      byPlatform: Array.from(map.entries()).map(([platform, v]) => ({
        platform,
        posts: v.posts,
        impressions: v.impressions,
        likes: v.likes,
        engagementRate: v.posts > 0 ? Number((v.erSum / v.posts).toFixed(2)) : 0,
      })),
      latestInsight: this.data.latestInsight,
    };
  }

  getState(): StudioStateSnapshot {
    return {
      brand: this.data.brand,
      agents: this.data.agents,
      contents: this.data.contents,
      connections: this.data.connections,
      interactions: this.data.interactions,
      analytics: this.computeAnalytics(),
      logs: this.data.logs,
      mediaAssets: [],
      publishJobs: [],
      ai: this.data.ai,
      pipelineRunning: this.pipelineRunning,
    };
  }

  subscribe(listener: (evt: StudioEvent) => void): () => void {
    this.listeners.add(listener);
    if (!this.tickTimer && typeof window !== 'undefined') {
      this.tickTimer = setInterval(() => this.tickClock(), 10_000);
    }
    listener({ type: 'state_sync', payload: this.getState(), timestamp: new Date().toISOString() });
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.tickTimer) {
        clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
    };
  }

  private tickClock(): void {
    const delta = 15 * Math.max(1, this.data.ai.simulationSpeed);
    let mins = this.data.ai.studioClockMinutes + delta;
    let day = this.data.ai.dayNumber;
    if (mins >= 1440) {
      mins %= 1440;
      day += 1;
    }
    this.data.ai = { ...this.data.ai, studioClockMinutes: mins, dayNumber: day };
    for (const a of this.data.agents) {
      if (a.status === 'resting' && a.energy < 100) {
        a.energy = Math.min(100, a.energy + 12);
        if (a.energy >= 85) {
          a.status = 'idle';
          a.zone = a.homeZone;
          a.speechBubble = 'Energi penuh lagi! ⚡';
        }
        this.emit('agent_update', { ...a });
      }
    }
    this.save();
    this.emit('clock_tick', { studioClockMinutes: mins, dayNumber: day });
  }

  private addLog(
    agent: AgentState | null,
    level: ActivityLog['level'],
    action: string,
    message: string,
  ): void {
    const log: ActivityLog = {
      id: uid('log'),
      agentId: agent?.id ?? null,
      agentName: agent?.name ?? null,
      level,
      action,
      message,
      createdAt: new Date().toISOString(),
    };
    this.data.logs = [log, ...this.data.logs].slice(0, 60);
    this.emit('log_added', log);
  }

  private moveAgent(
    role: AgentState['role'],
    zone: AgentState['zone'],
    status: AgentState['status'],
    thought: string,
    speechBubble: string | null,
    deltas?: { energy?: number; mood?: number; xp?: number; tasks?: number },
  ): AgentState {
    const agent = this.data.agents.find((a) => a.role === role)!;
    agent.zone = zone;
    agent.status = status;
    agent.currentThought = thought;
    agent.speechBubble = speechBubble;
    agent.energy = Math.max(0, Math.min(100, agent.energy + (deltas?.energy ?? 0)));
    agent.mood = Math.max(0, Math.min(100, agent.mood + (deltas?.mood ?? 0)));
    agent.xp += deltas?.xp ?? 0;
    while (agent.xp >= agent.level * 100) {
      agent.xp -= agent.level * 100;
      agent.level += 1;
    }
    agent.tasksCompleted += deltas?.tasks ?? 0;
    agent.updatedAt = new Date().toISOString();
    this.emit('agent_update', { ...agent });
    return agent;
  }

  private async pause(ms = this.stepDelayMs): Promise<void> {
    if (ms <= 0) return;
    await new Promise((r) => setTimeout(r, ms));
  }

  private async tryGeminiJson<T>(prompt: string): Promise<T | null> {
    const key = this.data.geminiApiKey.trim();
    if (!key || this.data.ai.forceDemoMode || typeof fetch === 'undefined') return null;
    try {
      const model = this.data.ai.model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.75 },
        }),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = body.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) return null;
      return JSON.parse(text.replace(/^```json\s*/i, '').replace(/\s*```$/, '')) as T;
    } catch {
      return null;
    }
  }

  updateBrand(patch: Partial<BrandProfile>): BrandProfile {
    this.data.brand = {
      ...this.data.brand,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.addLog(null, 'info', 'brand_updated', `Profil brand "${this.data.brand.name}" diperbarui.`);
    this.save();
    this.emit('state_sync', this.getState());
    return this.data.brand;
  }

  sendAgentCoffeeBreak(agentId: string): AgentState {
    const agent = this.data.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error('Agent not found');
    agent.zone = 'coffee_bar';
    agent.status = 'resting';
    agent.energy = Math.min(100, agent.energy + 35);
    agent.mood = Math.min(100, agent.mood + 15);
    agent.currentThought = 'Menyeruput kopi hangat untuk mengisi ulang energi kreatif!';
    agent.speechBubble = 'Coffee break dulu ☕';
    agent.updatedAt = new Date().toISOString();
    this.addLog(agent, 'info', 'coffee_break', `${agent.name} beristirahat di Coffee Bar.`);
    this.save();
    this.emit('agent_update', { ...agent });
    return agent;
  }

  async runPipeline(opts?: { platforms?: PlatformId[]; topicHint?: string }): Promise<{
    items: ContentItem[];
    count: number;
  }> {
    if (this.pipelineRunning) {
      throw new Error('Siklus AI Agent sedang berjalan.');
    }
    this.pipelineRunning = true;
    this.emit('pipeline_status', { running: true });
    const created: ContentItem[] = [];

    try {
      const brand = this.data.brand;
      const platforms =
        opts?.platforms && opts.platforms.length > 0
          ? opts.platforms
          : brand.activePlatforms.slice(0, 3);

      const nara = this.moveAgent(
        'researcher',
        'research_desk',
        'working',
        `Memindai tren hangat untuk niche "${brand.niche}"...`,
        'Riset tren dimulai! 🔍',
      );
      this.addLog(
        nara,
        'info',
        'trend_research',
        `Nara meriset ${platforms.length} ide konten untuk ${platforms.map((p) => PLATFORM_META[p].shortName).join(', ')}.`,
      );
      await this.pause();

      const geminiIdeas = await this.tryGeminiJson<{
        ideas?: Array<{ topic: string; angle: string; trendReason: string; viralScore: number }>;
      }>(
        `Generate ${platforms.length} trend content ideas for brand "${brand.name}" (niche: ${brand.niche}, language: ${brand.language}, topic hint: ${opts?.topicHint || 'none'}) as JSON {"ideas":[{"topic":"...","angle":"...","trendReason":"...","viralScore":85}]}`,
      );
      const ideas =
        geminiIdeas?.ideas && geminiIdeas.ideas.length > 0
          ? geminiIdeas.ideas
          : this.demo.generateTrendIdeas(brand, platforms, opts?.topicHint);

      this.moveAgent(
        'researcher',
        'meeting_table',
        'chatting',
        `Menemukan ${ideas.length} ide segar!`,
        `${ideas.length} ide siap! 💡`,
        { energy: -10, mood: 4, xp: 20, tasks: 1 },
      );
      await this.pause();

      for (let i = 0; i < platforms.length; i++) {
        const platform = platforms[i];
        const idea = ideas[i] ?? ideas[0];
        const meta = PLATFORM_META[platform];

        this.moveAgent(
          'copywriter',
          'writer_desk',
          'working',
          `Menulis copy ${meta.displayName}...`,
          `Menulis ${meta.shortName}... ✍️`,
        );
        await this.pause();

        const copy = this.demo.generatePlatformCopy(brand, idea, platform);
        this.moveAgent(
          'copywriter',
          'design_easel',
          'chatting',
          `Menyerahkan brief visual ${meta.shortName} ke Sora.`,
          `Brief ke Sora!`,
          { energy: -8, mood: 3, xp: 22, tasks: 1 },
        );

        const sora = this.moveAgent(
          'designer',
          'design_easel',
          'working',
          `Merancang visual pixel ${meta.aspectRatio}...`,
          `Bikin visual ${meta.aspectRatio}! 🎨`,
        );
        await this.pause();

        const visualBase = this.demo.generateVisualConcept(brand, idea.topic, copy.hook, platform);
        const visualSpec: VisualSpec = { ...visualBase, aspectRatio: meta.aspectRatio };
        const visualSvg = generatePixelCardSvg(visualSpec, brand.name, platform);

        this.moveAgent(
          'designer',
          'design_easel',
          'working',
          `Visual ${meta.shortName} selesai.`,
          'Kartu pixel beres! ✨',
          { energy: -8, mood: 5, xp: 24, tasks: 1 },
        );

        const now = new Date().toISOString();
        const item: ContentItem = {
          id: uid('cnt'),
          brandId: brand.id,
          platform,
          format: copy.format,
          topic: idea.topic,
          trendReason: idea.trendReason,
          viralScore: idea.viralScore,
          hook: copy.hook,
          caption: copy.caption,
          threadPosts: copy.threadPosts,
          videoScript: copy.videoScript,
          hashtags: copy.hashtags,
          visualSpec,
          visualSvg,
          status: brand.autoApprove ? 'scheduled' : 'pending_approval',
          revisionNotes: null,
          scheduledAt: brand.autoApprove
            ? new Date(Date.now() + (i + 1) * 15 * 60_000).toISOString()
            : null,
          publishedAt: null,
          externalPostId: null,
          publishMode: 'simulation',
          createdBy: 'Nara, Bima & Sora',
          createdAt: now,
          updatedAt: now,
        };

        this.data.contents = [item, ...this.data.contents];
        created.push(item);
        this.emit('content_update', item);
        this.addLog(sora, 'success', 'content_created', `Draft + Visual ${meta.displayName} siap.`);
      }

      this.moveAgent(
        'scheduler',
        'broadcast_terminal',
        'working',
        `Memperbarui antrean dengan ${created.length} konten baru.`,
        'Siap direview! 📋',
        { energy: -6, xp: 18, tasks: 1 },
      );
      await this.pause();

      for (const a of this.data.agents) {
        if (a.energy < 35) {
          this.sendAgentCoffeeBreak(a.id);
        } else {
          a.zone = a.homeZone;
          a.status = 'idle';
          a.speechBubble = null;
          this.emit('agent_update', { ...a });
        }
      }

      return { items: created, count: created.length };
    } finally {
      this.pipelineRunning = false;
      this.save();
      this.emit('pipeline_status', { running: false });
      this.emit('state_sync', this.getState());
    }
  }

  updateContent(id: string, patch: Partial<ContentItem>): ContentItem {
    const idx = this.data.contents.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Content not found');
    const updated: ContentItem = {
      ...this.data.contents[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.data.contents[idx] = updated;
    this.save();
    this.emit('content_update', updated);
    return updated;
  }

  approveContent(id: string, scheduledAt?: string): ContentItem {
    const updated = this.updateContent(id, {
      status: 'scheduled',
      scheduledAt: scheduledAt ?? new Date(Date.now() + 30 * 60_000).toISOString(),
    });
    const raka = this.moveAgent(
      'scheduler',
      'broadcast_terminal',
      'idle',
      `Menjadwalkan konten ${PLATFORM_META[updated.platform].displayName}.`,
      'Terjadwal! 🗓️',
      { energy: -4, xp: 12, tasks: 1 },
    );
    this.addLog(raka, 'success', 'content_scheduled', `Konten ${updated.platform} dijadwalkan.`);
    this.save();
    return updated;
  }

  async reviseContent(id: string, feedback: string): Promise<ContentItem> {
    const existing = this.data.contents.find((c) => c.id === id);
    if (!existing) throw new Error('Content not found');
    const brand = this.data.brand;
    const copy = this.demo.generatePlatformCopy(
      brand,
      {
        topic: existing.topic,
        angle: feedback,
        trendReason: existing.trendReason,
        viralScore: existing.viralScore,
      },
      existing.platform,
      feedback,
    );
    const visualBase = this.demo.generateVisualConcept(brand, existing.topic, copy.hook, existing.platform);
    const visualSpec: VisualSpec = {
      ...visualBase,
      aspectRatio: PLATFORM_META[existing.platform].aspectRatio,
    };
    const visualSvg = generatePixelCardSvg(visualSpec, brand.name, existing.platform);
    const updated = this.updateContent(id, {
      hook: copy.hook,
      caption: copy.caption,
      threadPosts: copy.threadPosts,
      videoScript: copy.videoScript,
      hashtags: copy.hashtags,
      visualSpec,
      visualSvg,
      revisionNotes: feedback,
      status: 'pending_approval',
    });
    const bima = this.moveAgent(
      'copywriter',
      'writer_desk',
      'idle',
      'Revisi selesai!',
      'Revisi beres! ✅',
      { energy: -5, xp: 15, tasks: 1 },
    );
    this.addLog(bima, 'success', 'content_revised', `Bima & Sora merevisi konten ${updated.platform}.`);
    this.save();
    return updated;
  }

  rejectContent(id: string): ContentItem {
    return this.updateContent(id, { status: 'rejected' });
  }

  async publishContent(id: string): Promise<ContentItem> {
    const now = new Date().toISOString();
    const updated = this.updateContent(id, {
      status: 'published',
      publishedAt: now,
      externalPostId: `sim_${uid('post')}`,
      publishMode: 'simulation',
    });
    const raka = this.moveAgent(
      'scheduler',
      'broadcast_terminal',
      'idle',
      `Dipublikasikan ke Simulated Feed ${PLATFORM_META[updated.platform].displayName}.`,
      'Tayang! 🎉',
      { energy: -7, mood: 6, xp: 25, tasks: 1 },
    );
    this.addLog(
      raka,
      'success',
      'content_published',
      `Konten ${PLATFORM_META[updated.platform].displayName} berhasil tayang di Mode Simulasi.`,
    );
    await this.simulateInteractions(updated.id);
    this.save();
    this.emit('state_sync', this.getState());
    return updated;
  }

  async simulateInteractions(contentId?: string): Promise<{ interactions: InteractionItem[] }> {
    const published = this.data.contents.filter((c) => c.status === 'published');
    if (published.length === 0) return { interactions: [] };
    const target = contentId
      ? published.find((c) => c.id === contentId)
      : published[Math.floor(Math.random() * published.length)];
    if (!target) return { interactions: [] };

    const impressions = Math.round((2400 + Math.random() * 3400) * (target.viralScore / 80));
    const likes = Math.round(impressions * 0.08);
    const commentsCount = Math.max(2, Math.round(likes * 0.08));
    const shares = Math.round(likes * 0.14);
    const saves = Math.round(likes * 0.22);
    const engagementRate = Number(
      (((likes + commentsCount + shares + saves) / Math.max(1, impressions)) * 100).toFixed(2),
    );

    const existingSnapIdx = this.data.analyticsSnapshots.findIndex(
      (s) => s.contentId === target.id,
    );
    const snap: AnalyticsSnapshot = {
      id: uid('an'),
      contentId: target.id,
      platform: target.platform,
      impressions,
      likes,
      comments: commentsCount,
      shares,
      saves,
      clicks: Math.round(impressions * 0.02),
      engagementRate,
      recordedAt: new Date().toISOString(),
    };
    if (existingSnapIdx >= 0) {
      this.data.analyticsSnapshots[existingSnapIdx] = snap;
    } else {
      this.data.analyticsSnapshots.push(snap);
    }

    const pool = SIM_COMMENTS[target.platform];
    const start = Math.floor(Math.random() * SIM_AUDIENCE.length);
    const created: InteractionItem[] = [];
    for (let i = 0; i < 2; i++) {
      const user = SIM_AUDIENCE[(start + i) % SIM_AUDIENCE.length];
      const msg = pool[i % pool.length];
      const auto = this.demo.generateAutoReply(this.data.brand, target, {
        authorName: user.authorName,
        message: msg,
      });
      const now = new Date().toISOString();
      const inter: InteractionItem = {
        id: uid('int'),
        contentId: target.id,
        platform: target.platform,
        authorName: user.authorName,
        authorHandle: user.authorHandle,
        message: msg,
        sentiment: auto.sentiment,
        replyText: auto.replyText,
        status: this.data.brand.autoReply ? 'replied' : 'pending',
        repliedByAgent: this.data.brand.autoReply ? 'Mila' : null,
        createdAt: now,
        repliedAt: this.data.brand.autoReply ? now : null,
      };
      this.data.interactions = [inter, ...this.data.interactions].slice(0, 80);
      created.push(inter);
      this.emit('interaction_update', inter);
    }

    const mila = this.moveAgent(
      'analyst',
      'analytics_lounge',
      'idle',
      `Mila memproses ${created.length} komentar baru & menyegarkan analitik.`,
      this.data.brand.autoReply ? 'Auto-reply terkirim! 💚' : 'Draft balasan siap!',
      { energy: -5, mood: 4, xp: 18, tasks: 1 },
    );
    this.addLog(
      mila,
      'success',
      'engagement_processed',
      `Mila memproses ${created.length} komentar baru di ${PLATFORM_META[target.platform].displayName}.`,
    );
    this.save();
    this.emit('state_sync', this.getState());
    return { interactions: created };
  }

  async replyInteraction(id: string, customText?: string): Promise<InteractionItem> {
    const idx = this.data.interactions.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Interaction not found');
    const existing = this.data.interactions[idx];
    const post = this.data.contents.find((c) => c.id === existing.contentId);
    const finalReply =
      customText?.trim() ||
      existing.replyText ||
      (post ? this.demo.generateAutoReply(this.data.brand, post, existing).replyText : 'Terima kasih!');
    const updated: InteractionItem = {
      ...existing,
      replyText: finalReply,
      status: 'replied',
      repliedByAgent: customText ? 'User + Mila' : 'Mila',
      repliedAt: new Date().toISOString(),
    };
    this.data.interactions[idx] = updated;
    this.save();
    this.emit('interaction_update', updated);
    return updated;
  }

  async generateAnalyticsInsight(): Promise<{
    summary: string;
    recommendations: string[];
    bestPlatform: string;
    generatedAt: string;
  }> {
    const summary = this.computeAnalytics();
    const res = this.demo.generateAnalyticsInsight(this.data.brand, summary);
    const stored = { ...res, generatedAt: new Date().toISOString() };
    this.data.latestInsight = stored;
    const mila = this.moveAgent(
      'analyst',
      'analytics_lounge',
      'idle',
      `Insight terbaru siap: platform terbaik adalah ${stored.bestPlatform}.`,
      'Insight baru siap! 🌟',
      { energy: -5, mood: 5, xp: 16, tasks: 1 },
    );
    this.addLog(mila, 'success', 'analytics_insight', `Mila merilis insight terbaru (${stored.bestPlatform}).`);
    this.save();
    this.emit('state_sync', this.getState());
    return stored;
  }

  updateConnection(
    platform: PlatformId,
    patch: {
      enabled?: boolean;
      mode?: PublishMode;
      handle?: string;
      accountId?: string;
      publishTarget?: 'direct' | 'inbox';
      accessToken?: string;
      oauthClientId?: string;
      oauthClientSecret?: string;
    },
  ): PlatformConnection {
    const idx = this.data.connections.findIndex((c) => c.platform === platform);
    if (idx === -1) throw new Error('Connection not found');
    const prev = this.data.connections[idx];
    const updated: PlatformConnection = {
      ...prev,
      enabled: patch.enabled ?? prev.enabled,
      mode: patch.mode ?? prev.mode,
      handle: patch.handle ?? prev.handle,
      accountId: patch.accountId ?? prev.accountId,
      publishTarget: patch.publishTarget ?? prev.publishTarget,
      hasCredentials:
        patch.accessToken !== undefined ? patch.accessToken.trim().length > 0 : prev.hasCredentials,
      lastSyncedAt: new Date().toISOString(),
    };
    this.data.connections[idx] = updated;
    this.save();
    this.emit('state_sync', this.getState());
    return updated;
  }

  updateAISettings(patch: {
    geminiApiKey?: string;
    model?: string;
    forceDemoMode?: boolean;
    simulationSpeed?: number;
    publicBaseUrl?: string;
  }): AISettingsStatus {
    if (patch.geminiApiKey !== undefined) {
      this.data.geminiApiKey = patch.geminiApiKey.trim();
    }
    const geminiConfigured = this.data.geminiApiKey.length > 0;
    const forceDemoMode = patch.forceDemoMode ?? this.data.ai.forceDemoMode;
    this.data.ai = {
      ...this.data.ai,
      geminiConfigured,
      forceDemoMode,
      provider: geminiConfigured && !forceDemoMode ? 'gemini' : 'demo',
      model: patch.model ?? this.data.ai.model,
      simulationSpeed: patch.simulationSpeed ?? this.data.ai.simulationSpeed,
      publicBaseUrl: patch.publicBaseUrl ?? this.data.ai.publicBaseUrl,
    };
    this.save();
    this.emit('state_sync', this.getState());
    return this.data.ai;
  }
}

export const standaloneEngine = new StandaloneStudioEngine();
