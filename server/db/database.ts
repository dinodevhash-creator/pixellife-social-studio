import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type AgentState,
  type BrandProfile,
  type PlatformId,
  type VisualSpec,
} from '../../shared/types.js';
import { generatePixelCardSvg } from '../visuals/pixelCardGenerator.js';

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath = dbPath ?? path.resolve(process.cwd(), 'data', 'studio.db');
  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  migrate(db);
  seedDefaults(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS brand_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT NOT NULL,
      niche TEXT NOT NULL,
      target_audience TEXT NOT NULL,
      tone_of_voice TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'id',
      content_pillars_json TEXT NOT NULL,
      active_platforms_json TEXT NOT NULL,
      auto_approve INTEGER NOT NULL DEFAULT 0,
      auto_reply INTEGER NOT NULL DEFAULT 1,
      autopilot_enabled INTEGER NOT NULL DEFAULT 0,
      autopilot_interval_min INTEGER NOT NULL DEFAULT 5,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      title TEXT NOT NULL,
      bio TEXT NOT NULL,
      palette_json TEXT NOT NULL,
      energy INTEGER NOT NULL DEFAULT 90,
      mood INTEGER NOT NULL DEFAULT 92,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'idle',
      zone TEXT NOT NULL,
      home_zone TEXT NOT NULL,
      current_thought TEXT NOT NULL,
      speech_bubble TEXT,
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_items (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      format TEXT NOT NULL,
      topic TEXT NOT NULL,
      trend_reason TEXT NOT NULL,
      viral_score INTEGER NOT NULL DEFAULT 80,
      hook TEXT NOT NULL,
      caption TEXT NOT NULL,
      thread_posts_json TEXT NOT NULL,
      video_script_json TEXT NOT NULL,
      hashtags_json TEXT NOT NULL,
      visual_spec_json TEXT NOT NULL,
      visual_svg TEXT NOT NULL,
      status TEXT NOT NULL,
      revision_notes TEXT,
      scheduled_at TEXT,
      published_at TEXT,
      external_post_id TEXT,
      publish_mode TEXT NOT NULL DEFAULT 'simulation',
      created_by TEXT NOT NULL DEFAULT 'Nara & Team',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_connections (
      platform TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'simulation',
      handle TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}',
      last_synced_at TEXT
    );

    CREATE TABLE IF NOT EXISTS interactions (
      id TEXT PRIMARY KEY,
      content_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_handle TEXT NOT NULL,
      message TEXT NOT NULL,
      sentiment TEXT NOT NULL,
      reply_text TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      replied_by_agent TEXT,
      created_at TEXT NOT NULL,
      replied_at TEXT
    );

    CREATE TABLE IF NOT EXISTS analytics_snapshots (
      id TEXT PRIMARY KEY,
      content_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      impressions INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      comments INTEGER NOT NULL DEFAULT 0,
      shares INTEGER NOT NULL DEFAULT 0,
      saves INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      engagement_rate REAL NOT NULL DEFAULT 0,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      agent_id TEXT,
      agent_name TEXT,
      level TEXT NOT NULL DEFAULT 'info',
      action TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS studio_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_sec REAL NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      aspect_ratio TEXT NOT NULL DEFAULT '9:16',
      has_audio INTEGER NOT NULL DEFAULT 1,
      source_type TEXT NOT NULL DEFAULT 'upload',
      parent_asset_id TEXT,
      thumbnail_filename TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publish_jobs (
      id TEXT PRIMARY KEY,
      content_id TEXT NOT NULL,
      media_asset_id TEXT,
      platform TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'simulation',
      status TEXT NOT NULL DEFAULT 'queued',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      external_post_id TEXT,
      permalink TEXT,
      error_message TEXT,
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_drive_files (
      drive_file_id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL DEFAULT '',
      filename TEXT NOT NULL,
      media_asset_id TEXT,
      status TEXT NOT NULL DEFAULT 'prepared',
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clipper_accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      platform TEXT NOT NULL,
      handle TEXT NOT NULL,
      external_account_id TEXT NOT NULL DEFAULT '',
      niche TEXT NOT NULL DEFAULT '',
      color_tag TEXT NOT NULL DEFAULT '#D96B27',
      mode TEXT NOT NULL DEFAULT 'simulation',
      paused INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}',
      posting_slots_json TEXT NOT NULL DEFAULT '["09:00","15:00","20:00"]',
      timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
      jitter_minutes INTEGER NOT NULL DEFAULT 10,
      max_posts_per_day INTEGER NOT NULL DEFAULT 3,
      auto_watch_enabled INTEGER NOT NULL DEFAULT 0,
      drive_folder_url TEXT NOT NULL DEFAULT '',
      drive_auth_source TEXT NOT NULL DEFAULT 'master',
      check_interval_min INTEGER NOT NULL DEFAULT 15,
      max_per_sync INTEGER NOT NULL DEFAULT 5,
      auto_fix_vertical INTEGER NOT NULL DEFAULT 1,
      title_prefix TEXT NOT NULL DEFAULT '',
      description_template TEXT NOT NULL DEFAULT '',
      brief_hint TEXT NOT NULL DEFAULT '',
      default_hashtags TEXT NOT NULL DEFAULT '',
      cta_footer TEXT NOT NULL DEFAULT '',
      last_synced_at TEXT,
      last_sync_summary TEXT,
      last_sync_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clipper_processed_drive_files (
      account_id TEXT NOT NULL,
      drive_file_id TEXT NOT NULL,
      folder_id TEXT NOT NULL DEFAULT '',
      filename TEXT NOT NULL,
      media_asset_id TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      processed_at TEXT NOT NULL,
      PRIMARY KEY (account_id, drive_file_id)
    );
  `);

  // Safe migrations for existing databases
  const cols = db.prepare('PRAGMA table_info(content_items)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'media_asset_id')) {
    db.exec('ALTER TABLE content_items ADD COLUMN media_asset_id TEXT;');
  }
  if (!cols.some((c) => c.name === 'account_id')) {
    db.exec('ALTER TABLE content_items ADD COLUMN account_id TEXT;');
  }
  if (!cols.some((c) => c.name === 'account_handle')) {
    db.exec('ALTER TABLE content_items ADD COLUMN account_handle TEXT;');
  }

  const jobCols = db.prepare('PRAGMA table_info(publish_jobs)').all() as Array<{ name: string }>;
  if (!jobCols.some((c) => c.name === 'account_id')) {
    db.exec('ALTER TABLE publish_jobs ADD COLUMN account_id TEXT;');
  }

  const accCols = db.prepare('PRAGMA table_info(clipper_accounts)').all() as Array<{ name: string }>;
  if (!accCols.some((c) => c.name === 'description_template')) {
    db.exec("ALTER TABLE clipper_accounts ADD COLUMN description_template TEXT NOT NULL DEFAULT '';");
  }

  // Performance indexes for fast snapshots & analytics counts
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_content_items_created ON content_items(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_content_items_status_created ON content_items(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_content_items_account_status ON content_items(account_id, status, scheduled_at);
    CREATE INDEX IF NOT EXISTS idx_interactions_status ON interactions(status);
    CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON activity_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_publish_jobs_created ON publish_jobs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_processed_drive_processed_at ON processed_drive_files(processed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_clipper_processed_account ON clipper_processed_drive_files(account_id, processed_at DESC);
  `);
}

function seedDefaults(db: DatabaseSync): void {
  const now = new Date().toISOString();

  const existingBrand = db
    .prepare('SELECT id FROM brand_profiles WHERE id = ?')
    .get('default-brand') as { id: string } | undefined;

  if (!existingBrand) {
    const defaultBrand: BrandProfile = {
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

    db.prepare(
      `INSERT INTO brand_profiles (
        id, name, handle, niche, target_audience, tone_of_voice, language,
        content_pillars_json, active_platforms_json, auto_approve, auto_reply,
        autopilot_enabled, autopilot_interval_min, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      defaultBrand.id,
      defaultBrand.name,
      defaultBrand.handle,
      defaultBrand.niche,
      defaultBrand.targetAudience,
      defaultBrand.toneOfVoice,
      defaultBrand.language,
      JSON.stringify(defaultBrand.contentPillars),
      JSON.stringify(defaultBrand.activePlatforms),
      defaultBrand.autoApprove ? 1 : 0,
      defaultBrand.autoReply ? 1 : 0,
      defaultBrand.autopilotEnabled ? 1 : 0,
      defaultBrand.autopilotIntervalMin,
      now,
    );
  }

  const agentCount = db.prepare('SELECT COUNT(*) as c FROM agents').get() as { c: number };
  if (agentCount.c === 0) {
    const seedAgents: AgentState[] = [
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

    const insertAgent = db.prepare(`
      INSERT INTO agents (
        id, name, role, title, bio, palette_json, energy, mood, xp, level,
        status, zone, home_zone, current_thought, speech_bubble, tasks_completed, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const a of seedAgents) {
      insertAgent.run(
        a.id,
        a.name,
        a.role,
        a.title,
        a.bio,
        JSON.stringify(a.palette),
        a.energy,
        a.mood,
        a.xp,
        a.level,
        a.status,
        a.zone,
        a.homeZone,
        a.currentThought,
        a.speechBubble,
        a.tasksCompleted,
        a.updatedAt,
      );
    }
  }

  // Seed platform connections
  const insertConn = db.prepare(`
    INSERT OR IGNORE INTO platform_connections (platform, enabled, mode, handle, config_json, last_synced_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const platform of ALL_PLATFORMS) {
    const enabled = ['x', 'instagram', 'tiktok', 'linkedin'].includes(platform) ? 1 : 1;
    insertConn.run(platform, enabled, 'simulation', '@kopipixel.id', '{}', now);
  }

  // Seed initial sample content + analytics + interaction so first load feels alive
  const contentCount = db.prepare('SELECT COUNT(*) as c FROM content_items').get() as { c: number };
  if (contentCount.c === 0) {
    const samplePublishedId = 'cnt-seed-ig-1';
    const samplePendingId = 'cnt-seed-x-2';
    const sampleScheduledId = 'cnt-seed-tt-3';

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

    const insertContent = db.prepare(`
      INSERT INTO content_items (
        id, brand_id, platform, format, topic, trend_reason, viral_score,
        hook, caption, thread_posts_json, video_script_json, hashtags_json,
        visual_spec_json, visual_svg, status, revision_notes, scheduled_at,
        published_at, external_post_id, publish_mode, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const publishedAt = new Date(Date.now() - 1000 * 60 * 90).toISOString();
    const scheduledAt = new Date(Date.now() + 1000 * 60 * 45).toISOString();

    insertContent.run(
      samplePublishedId,
      'default-brand',
      'instagram',
      'carousel',
      'Ritual Kopi 15 Menit Sebelum Deep Work',
      'Tren "slow morning productivity" sedang naik 38% di kalangan pekerja kreatif.',
      89,
      'Jangan langsung buka chat kerjaan sebelum tegukan kopi pertama!',
      'Jangan langsung buka chat kerjaan sebelum tegukan kopi pertama! ☕✨\n\nDi studio kami, 15 menit pertama pagi dipakai buat seduh pelan, tulis 3 prioritas utama, lalu baru nyalakan notifikasi.\n\nHasilnya? Fokus lebih tahan lama & kepala nggak cepat penuh. Kamu tim kopi dulu atau langsung buka laptop nih?',
      JSON.stringify([]),
      JSON.stringify([]),
      JSON.stringify(['#KopiPagi', '#SlowProductivity', '#KreatorIndie', '#PixelLifeStudio']),
      JSON.stringify(igVisual),
      generatePixelCardSvg(igVisual, 'Kopi Pixel & Kreatif', 'instagram'),
      'published',
      null,
      publishedAt,
      publishedAt,
      'sim_ig_seed_001',
      'simulation',
      'Nara, Bima & Sora',
      publishedAt,
      publishedAt,
    );

    insertContent.run(
      samplePendingId,
      'default-brand',
      'x',
      'thread',
      '3 Kesalahan Setup Meja Kerja Kreator',
      'Diskusi setup meja kerja minimalis & cozy konsisten mendapat bookmark tinggi di X.',
      85,
      'Meja kerja estetik tapi bikin cepat pegal? Ini 3 hal yang sering kelewat:',
      'Meja kerja estetik tapi bikin cepat pegal? Ini 3 hal yang sering kelewat waktu bikin desk setup cozy 👇🧵',
      JSON.stringify([
        '1/ Lampu terlalu dingin & menyorot langsung ke mata. Coba tambah warm desk lamp 3000K biar mata santai saat kerja sore.',
        '2/ Semua barang ditaruh di depan keyboard. Sisakan ruang kosong minimal 40% supaya pikiran ikut lega.',
        '3/ Lupa zona jeda: taruh satu benda pengingat istirahat (mug kopi favorit atau tanaman kecil). Setup kamu paling betah di bagian mana?',
      ]),
      JSON.stringify([]),
      JSON.stringify(['#DeskSetup', '#WorkFromCafe', '#Kreator']),
      JSON.stringify(xVisual),
      generatePixelCardSvg(xVisual, 'Kopi Pixel & Kreatif', 'x'),
      'pending_approval',
      null,
      null,
      null,
      null,
      'simulation',
      'Nara, Bima & Sora',
      now,
      now,
    );

    insertContent.run(
      sampleScheduledId,
      'default-brand',
      'tiktok',
      'short_video',
      'POV: Bikin 1 Konten Sambil Seduh V60',
      'Video proses kreatif berdurasi 30 detik dengan suara ASMR seduh kopi memiliki retention tinggi.',
      91,
      'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu!',
      'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu! ☕🎬 Catat 3 langkah cepatnya di akhir video ya.',
      JSON.stringify([]),
      JSON.stringify([
        { timecode: '00:00 - 00:03', visual: 'Close-up air panas dituang ke V60 dengan teks hook besar', voiceover: 'Cuma butuh waktu seduh V60 3 menit buat nemu ide konten seminggu!' },
        { timecode: '00:04 - 00:15', visual: 'Shot meja studio pixel cozy + catatan 3 pilar topik', voiceover: 'Langkah pertama, ambil 1 pertanyaan paling sering muncul dari audiens kamu minggu ini.' },
        { timecode: '00:16 - 00:28', visual: 'Transisi cepat ubah 1 ide jadi 3 format (X, IG, Shorts)', voiceover: 'Pecah jadi 1 cerita singkat, 1 tips praktis, dan 1 behind-the-scenes. Beres sebelum kopinya dingin!' },
      ]),
      JSON.stringify(['#KontenKreator', '#V60Coffee', '#TipsSosmed', '#PixelLife']),
      JSON.stringify(ttVisual),
      generatePixelCardSvg(ttVisual, 'Kopi Pixel & Kreatif', 'tiktok'),
      'scheduled',
      null,
      scheduledAt,
      null,
      null,
      'simulation',
      'Nara, Bima, Sora & Raka',
      now,
      now,
    );

    // Seed analytics for published item
    db.prepare(`
      INSERT INTO analytics_snapshots (
        id, content_id, platform, impressions, likes, comments, shares, saves, clicks, engagement_rate, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'an-seed-1',
      samplePublishedId,
      'instagram',
      4820,
      394,
      28,
      64,
      142,
      95,
      13.03,
      now,
    );

    // Seed interactions
    const insertInter = db.prepare(`
      INSERT INTO interactions (
        id, content_id, platform, author_name, author_handle, message,
        sentiment, reply_text, status, replied_by_agent, created_at, replied_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertInter.run(
      'int-seed-1',
      samplePublishedId,
      'instagram',
      'Dina Larasati',
      '@dinalaras',
      'Relate banget! Biasanya pakai biji kopi apa nih buat seduh pagi yang ringan?',
      'question',
      'Halo Dina! Buat pagi yang ringan biasanya kami pakai Arabika Gayo wash atau Bali Kintamani biar wangi citrus & nggak terlalu berat di perut ☕✨ Kamu tim manis atau black coffee nih?',
      'replied',
      'Mila',
      publishedAt,
      now,
    );

    insertInter.run(
      'int-seed-2',
      samplePublishedId,
      'instagram',
      'Rendi Pratama',
      '@rendiprtm',
      'Desain kartu pixel-nya lucu banget, bikin feed jadi beda dari yang lain!',
      'positive',
      null,
      'pending',
      null,
      now,
      null,
    );

    // Seed initial logs
    const insertLog = db.prepare(`
      INSERT INTO activity_logs (id, agent_id, agent_name, level, action, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertLog.run('log-seed-1', 'agent-nara', 'Nara', 'info', 'studio_boot', 'PixelLife Social Studio online! 5 agen siap bekerja.', now);
    insertLog.run('log-seed-2', 'agent-raka', 'Raka', 'success', 'content_published', `Konten Instagram "${PLATFORM_META.instagram.displayName}" berhasil tayang di Mode Simulasi.`, publishedAt);
    insertLog.run('log-seed-3', 'agent-mila', 'Mila', 'success', 'auto_reply', 'Mila membalas pertanyaan @dinalaras di Instagram secara otomatis.', now);
  }

  // Seed default studio settings
  const insertSetting = db.prepare('INSERT OR IGNORE INTO studio_settings (key, value) VALUES (?, ?)');
  insertSetting.run('force_demo_mode', 'false');
  insertSetting.run('gemini_model', process.env.GEMINI_MODEL || 'gemini-2.5-flash');
  insertSetting.run('studio_clock_minutes', String(9 * 60 + 15)); // 09:15 AM cozy morning
  insertSetting.run('day_number', '1');
  insertSetting.run('simulation_speed', '1');

  // Auto-migrate existing connected accounts into clipper_accounts (zero downtime)
  const clipperCount = db.prepare('SELECT COUNT(*) as c FROM clipper_accounts').get() as {
    c: number;
  };
  if (clipperCount.c === 0) {
    const connRows = db
      .prepare('SELECT platform, mode, handle, config_json, last_synced_at FROM platform_connections')
      .all() as Array<{
      platform: string;
      mode: string;
      handle: string;
      config_json: string;
      last_synced_at: string | null;
    }>;

    const palette = ['#DC2626', '#0F172A', '#D96B27', '#2563EB', '#16A34A', '#7C3AED'];
    const insertClipper = db.prepare(`
      INSERT INTO clipper_accounts (
        id, name, platform, handle, external_account_id, niche, color_tag,
        mode, paused, config_json, posting_slots_json, timezone, jitter_minutes,
        max_posts_per_day, auto_watch_enabled, drive_folder_url, drive_auth_source,
        check_interval_min, max_per_sync, auto_fix_vertical, title_prefix,
        brief_hint, default_hashtags, cta_footer, last_synced_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '["09:00","15:00","20:00"]', 'Asia/Jakarta', 10, 3, 0, '', 'master', 15, 5, 1, '', '', '#shorts', '', ?, ?, ?)
    `);

    let migratedCount = 0;
    for (let idx = 0; idx < connRows.length; idx++) {
      const row = connRows[idx];
      let cfg: Record<string, string> = {};
      try {
        cfg = JSON.parse(row.config_json || '{}') as Record<string, string>;
      } catch {
        cfg = {};
      }
      // Preserve global OAuth app creds if previously stored on platform_connections
      if (
        (row.platform === 'youtube_shorts' || row.platform === 'tiktok') &&
        (cfg.oauthClientId || cfg.oauthClientSecret)
      ) {
        insertSetting.run(
          `oauth_app_${row.platform}`,
          JSON.stringify({
            clientId: cfg.oauthClientId || '',
            clientSecret: cfg.oauthClientSecret || '',
          }),
        );
      }

      const hasToken = Boolean(cfg.accessToken || cfg.refreshToken);
      if (hasToken || row.mode === 'live') {
        const cleanCfg: Record<string, string> = {};
        if (cfg.accessToken) cleanCfg.accessToken = cfg.accessToken;
        if (cfg.refreshToken) cleanCfg.refreshToken = cfg.refreshToken;
        if (cfg.accountId) cleanCfg.accountId = cfg.accountId;
        if (cfg.publishTarget) cleanCfg.publishTarget = cfg.publishTarget;

        const meta = PLATFORM_META[row.platform as PlatformId];
        const accId = `acc-${row.platform.replace('_', '')}-1`;
        insertClipper.run(
          accId,
          row.handle && row.handle !== '@kopipixel.id'
            ? row.handle.replace(/^@/, '')
            : `${meta?.displayName || row.platform} #1`,
          row.platform,
          row.handle || '@klipper_1',
          cfg.accountId || '',
          'Klip Utama',
          meta?.accentColor || palette[idx % palette.length],
          row.mode === 'live' ? 'live' : 'simulation',
          JSON.stringify(cleanCfg),
          row.last_synced_at,
          now,
          now,
        );
        migratedCount += 1;

        // Also seed Master Google Drive credentials from existing YouTube OAuth token
        if (row.platform === 'youtube_shorts' && hasToken) {
          insertSetting.run(
            'master_google_drive',
            JSON.stringify({
              accessToken: cfg.accessToken || '',
              refreshToken: cfg.refreshToken || '',
              handle: row.handle || '',
            }),
          );
        }
      }
    }

    if (migratedCount === 0) {
      insertClipper.run(
        'acc-starter-yt',
        'Channel Shorts Utama',
        'youtube_shorts',
        '@klipper_utama',
        '',
        'Klip Siap Tayang',
        '#DC2626',
        'simulation',
        '{}',
        null,
        now,
        now,
      );
    }
  }
}
