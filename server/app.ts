import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ALL_PLATFORMS, type ContentItem, type MediaAsset, type PlatformId, type PublishJob, type StudioEvent } from '../shared/types.js';
import type { FetchLike } from './adapters/live/types.js';
import { PlatformAdapterRegistry } from './adapters/registry.js';
import { queryTikTokCreatorInfo } from './adapters/live/tiktok.js';
import { StudioOrchestrator } from './agents/orchestrator.js';
import { AutoUploadService } from './agents/autoUploader.js';
import {
  buildFleetSummary,
  ClipperEngine,
  normalizePostingSlots,
} from './agents/clipperEngine.js';
import { AIService } from './ai/provider.js';
import {
  buildOAuthStartUrl,
  exchangeOAuthCode,
  parseOAuthReturnTab,
  parseOAuthState,
  refreshTikTokAccessToken,
  refreshYouTubeAccessToken,
  resolveOAuthCreds,
  type OAuthPurpose,
  type OAuthReturnTab,
} from './auth/oauth.js';
import { fetchAuthenticatedProfile } from './auth/profileSync.js';
import { createDatabase } from './db/database.js';
import { makeId, StudioRepository } from './db/repository.js';
import { renderPrivacyPolicyHtml, renderTermsOfServiceHtml } from './legal/pages.js';
import { getLastFfmpegError, probeMedia, runFfmpeg } from './video/ffmpegUtils.js';
import {
  checkGoogleDriveAuthStatus,
  downloadGoogleDriveFile,
  extractDriveFileId,
  isDriveFolderUrl,
  listGoogleDriveVideos,
} from './video/googleDrive.js';
import {
  buildMetadataTemplateXlsx,
  parseMetadataSheetBuffer,
} from './video/metadataSheet.js';
import { generatePixelCardSvg } from './visuals/pixelCardGenerator.js';

export interface AppContext {
  app: Express;
  orchestrator: StudioOrchestrator;
  repo: StudioRepository;
  ai: AIService;
  autoUploader: AutoUploadService;
  clipperEngine: ClipperEngine;
}

const PlatformEnum = z.enum(ALL_PLATFORMS as [PlatformId, ...PlatformId[]]);

const BrandUpdateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  handle: z.string().min(1).max(60).optional(),
  niche: z.string().min(2).max(300).optional(),
  targetAudience: z.string().min(2).max(300).optional(),
  toneOfVoice: z.string().min(2).max(200).optional(),
  language: z.enum(['id', 'en']).optional(),
  contentPillars: z.array(z.string().min(1)).max(10).optional(),
  activePlatforms: z.array(PlatformEnum).min(1).optional(),
  autoApprove: z.boolean().optional(),
  autoReply: z.boolean().optional(),
  autopilotEnabled: z.boolean().optional(),
  autopilotIntervalMin: z.number().int().min(1).max(1440).optional(),
});

export function createStudioApp(opts?: {
  dbPath?: string;
  mediaDir?: string;
  stepDelayMs?: number;
  apiKey?: string;
  accessPassword?: string;
  driveFetchFn?: FetchLike;
}): AppContext {
  const db = createDatabase(opts?.dbPath);
  const repo = new StudioRepository(db);

  const savedForceDemo = repo.getSetting('force_demo_mode') === 'true';
  const savedModel = repo.getSetting('gemini_model') || process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const savedApiKey = repo.getSetting('gemini_api_key') || opts?.apiKey || process.env.GEMINI_API_KEY || '';

  const ai = new AIService({
    apiKey: savedApiKey,
    model: savedModel,
    forceDemoMode: savedForceDemo,
  });

  const adapters = new PlatformAdapterRegistry();
  const orchestrator = new StudioOrchestrator(repo, ai, adapters, {
    stepDelayMs: opts?.stepDelayMs,
    mediaDir: opts?.mediaDir,
  });
  const autoUploader = new AutoUploadService(orchestrator, opts?.driveFetchFn);
  const clipperEngine = new ClipperEngine(orchestrator, opts?.driveFetchFn);

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, orchestrator.mediaDir),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '.mp4').toLowerCase() || '.mp4';
        const safeExt = ['.mp4', '.mov', '.webm', '.mkv'].includes(ext) ? ext : '.mp4';
        cb(null, `${makeId('up')}${safeExt}`);
      },
    }),
    limits: { fileSize: 200 * 1024 * 1024 },
  });

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const getTikTokVerificationState = () => {
    const fileMap = new Map<string, string>();
    const rawList = repo.getSetting('tiktok_verify_files');
    if (rawList) {
      try {
        const parsed = JSON.parse(rawList) as Array<{ filename?: string; content?: string }>;
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            const fn = String(entry?.filename ?? '').trim();
            const ct = String(entry?.content ?? '').trim();
            if (fn && ct) fileMap.set(fn, ct);
          }
        }
      } catch {
        // ignore malformed setting
      }
    }

    const legacyFilename = (repo.getSetting('tiktok_verify_filename') || '').trim();
    const legacyContent = (repo.getSetting('tiktok_verify_content') || '').trim();
    if (legacyFilename && legacyContent && !fileMap.has(legacyFilename)) {
      fileMap.set(legacyFilename, legacyContent);
    }

    const envFilename = (process.env.TIKTOK_SITE_VERIFICATION_FILE || '').trim();
    const envContent = (process.env.TIKTOK_SITE_VERIFICATION_CONTENT || '').trim();
    if (envFilename && envContent && !fileMap.has(envFilename)) {
      fileMap.set(envFilename, envContent);
    }

    const files = Array.from(fileMap.entries()).map(([filename, content]) => ({
      filename,
      content,
    }));
    const primary = files[files.length - 1] ?? { filename: '', content: '' };

    const contactEmail = (
      repo.getSetting('legal_contact_email') ||
      process.env.LEGAL_CONTACT_EMAIL ||
      ''
    ).trim();
    return {
      filename: primary.filename,
      content: primary.content,
      contactEmail,
      files,
    };
  };

  const findMatchingVerificationFile = (reqPath: string) => {
    const clean = reqPath.replace(/^\/+/, '');
    if (!clean || !clean.endsWith('.txt')) return null;
    const baseName = path.posix.basename(clean);
    const { files } = getTikTokVerificationState();
    return files.find((f) => f.filename === baseName) ?? null;
  };

  const resolvePublicBaseUrl = (req: Request) =>
    (
      repo.getSetting('public_base_url') ||
      process.env.PUBLIC_BASE_URL ||
      `${req.protocol}://${req.get('host')}`
    ).replace(/\/$/, '');

  // Optional Basic Auth guard for public cloud servers (Fly.io)
  const configuredPassword = (
    opts?.accessPassword ??
    process.env.STUDIO_ACCESS_PASSWORD ??
    ''
  ).trim();

  if (configuredPassword) {
    app.use((req, res, next) => {
      const isPublicVerificationFile =
        req.method === 'GET' && Boolean(findMatchingVerificationFile(req.path));

      // Allow Fly.io health check, Meta Reels video pulls, OAuth callbacks,
      // official Terms/Privacy legal pages, public app icons/demo, and TikTok URL verification files
      if (
        req.path === '/api/health' ||
        isPublicVerificationFile ||
        (req.method === 'GET' && req.path.startsWith('/api/media/')) ||
        (req.method === 'GET' && /^\/api\/oauth\/[^/]+\/callback$/.test(req.path)) ||
        (req.method === 'GET' &&
          (req.path === '/terms' ||
            req.path === '/privacy' ||
            req.path === '/terms.html' ||
            req.path === '/privacy.html' ||
            req.path === '/manifest.webmanifest' ||
            req.path.startsWith('/icons/') ||
            req.path.startsWith('/demo/')))
      ) {
        return next();
      }

      const authHeader = req.headers.authorization || '';
      if (authHeader.startsWith('Basic ')) {
        const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
        const sep = decoded.indexOf(':');
        const providedPass = sep >= 0 ? decoded.slice(sep + 1) : '';
        const a = Buffer.from(providedPass);
        const b = Buffer.from(configuredPassword);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return next();
        }
      }

      res.setHeader('WWW-Authenticate', 'Basic realm="PixelLife Social Studio"');
      res.status(401).json({ error: 'Authentication required' });
    });
  }

  // Official public Legal pages required by TikTok Developer Portal & Google OAuth
  app.get(['/terms', '/terms.html'], (req, res) => {
    const { contactEmail } = getTikTokVerificationState();
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(
        renderTermsOfServiceHtml({
          siteUrl: resolvePublicBaseUrl(req),
          contactEmail,
        }),
      );
  });

  app.get(['/privacy', '/privacy.html'], (req, res) => {
    const { contactEmail } = getTikTokVerificationState();
    res
      .status(200)
      .type('text/html; charset=utf-8')
      .send(
        renderPrivacyPolicyHtml({
          siteUrl: resolvePublicBaseUrl(req),
          contactEmail,
        }),
      );
  });

  // Health
  app.get('/api/health', async (_req, res) => {
    const ffmpegAvailable = await orchestrator.ensureFfmpegStatus();
    res.json({
      ok: true,
      service: 'pixellife-social-studio',
      ffmpegAvailable,
      ...(ffmpegAvailable ? {} : { ffmpegError: getLastFfmpegError() }),
    });
  });

  // Full snapshot (non-blocking FFmpeg check + bounded payload)
  app.get('/api/state', (_req, res) => {
    orchestrator.triggerFfmpegCheckInBackground();
    res.setHeader('Cache-Control', 'no-store');
    res.json(orchestrator.getSnapshot());
  });

  // Real-time SSE stream
  app.get('/api/events', (req: Request, res: Response) => {
    orchestrator.triggerFfmpegCheckInBackground();
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (evt: StudioEvent) => {
      res.write(`data: ${JSON.stringify(evt)}\n\n`);
    };

    if (req.query.skipInitial !== '1') {
      send({
        type: 'state_sync',
        payload: orchestrator.getSnapshot(),
        timestamp: new Date().toISOString(),
      });
    } else {
      res.write(': connected\n\n');
    }

    const listener = (evt: StudioEvent) => send(evt);
    orchestrator.on('studio_event', listener);

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      orchestrator.off('studio_event', listener);
    });
  });

  // Brand Profile
  app.put('/api/brand', (req, res) => {
    const parsed = BrandUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const updated = repo.updateBrand(parsed.data);
    repo.addLog(null, null, 'info', 'brand_updated', `Profil brand "${updated.name}" diperbarui.`);
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json(updated);
  });

  // Agent Coffee Break
  app.post('/api/agents/:id/coffee-break', (req, res) => {
    try {
      const updated = orchestrator.sendAgentToCoffeeBreak(req.params.id);
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Agent not found' });
    }
  });

  // Run full multi-agent content pipeline
  app.post('/api/pipeline/run', async (req, res) => {
    const schema = z.object({
      platforms: z.array(PlatformEnum).optional(),
      topicHint: z.string().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const items = await orchestrator.runContentCycle(parsed.data);
      res.status(201).json({ items, count: items.length });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Pipeline failed' });
    }
  });

  // ===================== VIDEO & MEDIA STUDIO =====================
  app.get('/api/media', (_req, res) => {
    res.json(repo.listMediaAssets());
  });

  // Stream video/thumbnail safely with HTTP Range (206) support
  app.get('/api/media/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const fullPath = path.join(orchestrator.mediaDir, safeName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Media file not found' });
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType =
      ext === '.png'
        ? 'image/png'
        : ext === '.webm'
          ? 'video/webm'
          : ext === '.mov'
            ? 'video/quicktime'
            : 'video/mp4';

    const stat = fs.statSync(fullPath);
    const range = req.headers.range;
    if (range && contentType.startsWith('video/')) {
      const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(startStr, 10);
      const end = endStr ? parseInt(endStr, 10) : stat.size - 1;
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
      });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Content-Type': contentType,
      });
      fs.createReadStream(fullPath).pipe(res);
    }
  });

  app.post('/api/media/upload', upload.single('video'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'File video (field "video") wajib diunggah.' });
      return;
    }
    try {
      const asset = await orchestrator.registerUploadedVideo({
        filename: req.file.filename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
      });
      res.status(201).json(asset);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Upload gagal' });
    }
  });

  // ===== Auto-Upload Konten Siap Tayang (Pre-Upload Prep Only) =====
  const AutoUploadPatchSchema = z.object({
    enabled: z.boolean().optional(),
    driveFolderUrl: z.string().trim().max(600).optional(),
    platforms: z.array(PlatformEnum).min(1).optional(),
    actionMode: z.enum(['schedule_drip', 'approval', 'publish_now']).optional(),
    postSpacingHours: z.number().min(0.25).max(168).optional(),
    checkIntervalMin: z.number().int().min(5).max(1440).optional(),
    maxPerSync: z.number().int().min(1).max(10).optional(),
    autoFixVertical: z.boolean().optional(),
    briefHint: z.string().max(500).optional(),
    defaultHashtags: z.string().max(300).optional(),
    ctaFooter: z.string().max(300).optional(),
  });

  const autoUploadErrorBody = (err: unknown, fallback: string) => {
    const e = err as { needsDriveScope?: boolean; apiDisabled?: boolean; apiEnableUrl?: string | null };
    return {
      error: err instanceof Error ? err.message : fallback,
      needsDriveAuth: Boolean(e?.needsDriveScope),
      apiDisabled: Boolean(e?.apiDisabled),
      apiEnableUrl: e?.apiEnableUrl ?? null,
    };
  };

  app.get('/api/auto-upload/config', (_req, res) => {
    res.json({
      config: repo.getAutoUploadConfig(),
      processedFiles: repo.listProcessedDriveFiles(30),
      syncRunning: autoUploader.isSyncRunning(),
    });
  });

  app.put('/api/auto-upload/config', (req, res) => {
    const parsed = AutoUploadPatchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pengaturan Auto-Upload tidak valid.' });
      return;
    }
    if (parsed.data.driveFolderUrl && !extractDriveFileId(parsed.data.driveFolderUrl)) {
      res.status(400).json({ error: 'Format link folder Google Drive tidak dikenali.' });
      return;
    }
    if (parsed.data.enabled && !(parsed.data.driveFolderUrl ?? repo.getAutoUploadConfig().driveFolderUrl).trim()) {
      res.status(400).json({ error: 'Tempel link folder Google Drive sebelum mengaktifkan Auto-Watch.' });
      return;
    }
    const config = repo.saveAutoUploadConfig(parsed.data);
    repo.addLog(
      null,
      'Raka',
      'info',
      'auto_upload_config',
      `Pengaturan Auto-Upload disimpan (Auto-Watch ${config.enabled ? 'ON' : 'OFF'}, mode ${config.actionMode}).`,
    );
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json({ config, processedFiles: repo.listProcessedDriveFiles(30) });
  });

  app.post('/api/auto-upload/sync-now', async (req, res) => {
    const parsed = AutoUploadPatchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input sync tidak valid.' });
      return;
    }
    try {
      const result = await autoUploader.syncDriveFolder({ overrideConfig: parsed.data });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json(autoUploadErrorBody(err, 'Sync Auto-Upload gagal.'));
    }
  });

  app.post('/api/auto-upload/batch-upload', upload.array('videos', 10), async (req, res) => {
    const files =
      (req.files as
        | Array<{ filename: string; originalname: string; mimetype: string; path: string }>
        | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Pilih 1–10 file video (field "videos").' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, string | undefined>;
    const raw: Record<string, unknown> = {};
    if (body.platforms) {
      try {
        raw.platforms = JSON.parse(body.platforms);
      } catch {
        raw.platforms = body.platforms.split(',').map((p) => p.trim()).filter(Boolean);
      }
    }
    if (body.actionMode) raw.actionMode = body.actionMode;
    if (body.postSpacingHours) raw.postSpacingHours = Number(body.postSpacingHours);
    if (body.autoFixVertical !== undefined) raw.autoFixVertical = body.autoFixVertical === 'true';
    if (body.briefHint !== undefined) raw.briefHint = body.briefHint;
    if (body.defaultHashtags !== undefined) raw.defaultHashtags = body.defaultHashtags;
    if (body.ctaFooter !== undefined) raw.ctaFooter = body.ctaFooter;

    const parsed = AutoUploadPatchSchema.safeParse(raw);
    if (!parsed.success) {
      for (const f of files) {
        try {
          fs.unlinkSync(f.path);
        } catch {
          // ignore cleanup errors
        }
      }
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Pengaturan batch tidak valid.' });
      return;
    }
    try {
      const result = await autoUploader.prepareBatchUploadedFiles(
        files.map((f) => ({ filename: f.filename, originalName: f.originalname, mimetype: f.mimetype })),
        parsed.data,
      );
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json(autoUploadErrorBody(err, 'Batch upload gagal.'));
    }
  });

  app.delete('/api/auto-upload/history/:driveFileId', (req, res) => {
    const deleted = repo.deleteProcessedDriveFile(req.params.driveFileId);
    res.json({ deleted, processedFiles: repo.listProcessedDriveFiles(30) });
  });

  app.post('/api/content/approve-all', (req, res) => {
    const schema = z.object({ postSpacingHours: z.number().min(0.25).max(168).optional() });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'postSpacingHours tidak valid.' });
      return;
    }
    const spacingHours = parsed.data.postSpacingHours ?? (repo.getAutoUploadConfig().postSpacingHours || 6);
    const spacingMs = spacingHours * 3_600_000;
    const pending = repo.listPendingApprovalContents();
    const latest = repo.getLatestScheduledAt();
    const latestMs = latest ? Date.parse(latest) || 0 : 0;
    let slotMs = Math.max(Date.now(), latestMs) + spacingMs;
    const items: ContentItem[] = [];
    try {
      for (const item of pending) {
        items.push(orchestrator.approveAndSchedule(item.id, new Date(slotMs).toISOString()));
        slotMs += spacingMs;
      }
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      res.json({ count: items.length, items });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menjadwalkan semua.' });
    }
  });

  app.post('/api/media/:id/transform', async (req, res) => {
    const schema = z.object({
      targetAspect: z.enum(['keep', '9:16_blur', '9:16_crop', '1:1', '16:9']),
      trimStartSec: z.number().min(0).optional(),
      trimDurationSec: z.number().min(1).max(600).optional(),
      subtitleText: z.string().max(1500).optional(),
      watermarkText: z.string().max(60).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const asset = await orchestrator.transformVideo(req.params.id, parsed.data);
      res.status(201).json(asset);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Transformasi gagal' });
    }
  });

  app.post('/api/media/generate-short', async (req, res) => {
    const schema = z.object({
      contentId: z.string().optional(),
      topic: z.string().max(160).optional(),
      includeVoiceover: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const result = await orchestrator.generateShortVideo(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Generate video gagal' });
    }
  });

  // Helper to get a fresh Google access token from the YouTube/Google OAuth connection
  const getFreshGoogleToken = async (): Promise<string | null> => {
    const secrets = repo.getConnectionSecrets('youtube_shorts');
    let token = secrets.accessToken;
    if (secrets.refreshToken) {
      try {
        token = await refreshYouTubeAccessToken(secrets.refreshToken, {
          clientId: secrets.oauthClientId,
          clientSecret: secrets.oauthClientSecret,
        });
        repo.updateConnection('youtube_shorts', { accessToken: token });
      } catch (err) {
        console.warn('[GoogleDrive] Token refresh warning:', err);
      }
    }
    return token;
  };

  app.get('/api/gdrive/files', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
    const token = await getFreshGoogleToken();

    if (!token) {
      res.json({
        connected: false,
        needsDriveScope: true,
        files: [],
        error: 'Hubungkan Google OAuth (YouTube Shorts / Google Drive) untuk menjelajah folder Drive pribadi.',
      });
      return;
    }

    try {
      const files = await listGoogleDriveVideos(token, { query: q, folder });
      res.json({ connected: true, needsDriveScope: false, files });
    } catch (err) {
      const needsDriveScope = Boolean(
        err && typeof err === 'object' && 'needsDriveScope' in err && (err as { needsDriveScope?: boolean }).needsDriveScope,
      );
      res.json({
        connected: !needsDriveScope,
        needsDriveScope,
        files: [],
        error: err instanceof Error ? err.message : 'Gagal membaca Google Drive.',
      });
    }
  });

  app.post('/api/gdrive/import', async (req, res) => {
    const schema = z.object({
      fileUrlOrId: z.string().min(4).max(500),
      fileName: z.string().max(180).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Masukkan link atau File ID Google Drive yang valid.' });
      return;
    }

    const fileId = extractDriveFileId(parsed.data.fileUrlOrId);
    if (!fileId) {
      res.status(400).json({
        error: 'Format link Google Drive tidak dikenali. Tempel URL file Drive atau File ID.',
      });
      return;
    }

    try {
      const token = await getFreshGoogleToken();
      const downloaded = await downloadGoogleDriveFile({
        fileId,
        destDir: orchestrator.mediaDir,
        preferredName: parsed.data.fileName,
        accessToken: token,
      });

      const asset = await orchestrator.registerUploadedVideo({
        filename: downloaded.filename,
        originalName: downloaded.originalName,
        mimeType: downloaded.mimeType,
      });

      repo.addLog(
        null,
        'Sora',
        'success',
        'gdrive_imported',
        `Video "${asset.originalName}" diimpor dari Google Drive (${downloaded.method === 'oauth' ? 'Drive OAuth' : 'Public Link'}).`,
      );
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      res.status(201).json({ asset, method: downloaded.method });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengimpor file dari Google Drive.',
      });
    }
  });

  // 1-Click Quick Produce: Free-text prompt + optional Google Drive file/folder link
  app.post('/api/pipeline/quick-produce', async (req, res) => {
    const schema = z.object({
      prompt: z.string().trim().min(3, 'Tulis prompt singkat minimal 3 karakter.').max(1200),
      driveUrl: z.string().trim().max(600).optional().default(''),
      platforms: z.array(PlatformEnum).min(1).optional(),
      actionMode: z.enum(['approval', 'schedule', 'publish_now']).optional().default('approval'),
      autoConvert916: z.boolean().optional().default(true),
    });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Input Produksi 1-Klik tidak valid.',
      });
      return;
    }

    const { prompt, actionMode, autoConvert916 } = parsed.data;
    // Also detect if user pasted a Google Drive link directly inside the prompt box
    let effectiveDriveUrl = parsed.data.driveUrl.trim();
    if (!effectiveDriveUrl) {
      const embeddedDrive = prompt.match(/https?:\/\/drive\.google\.com\/\S+/i);
      if (embeddedDrive?.[0]) {
        effectiveDriveUrl = embeddedDrive[0].replace(/[),.;]+$/, '');
      }
    }

    try {
      const currentBrand = repo.getBrand();
      const targetPlatforms: PlatformId[] =
        parsed.data.platforms && parsed.data.platforms.length > 0
          ? parsed.data.platforms
          : currentBrand.activePlatforms.length > 0
            ? currentBrand.activePlatforms
            : ['youtube_shorts'];

      const { brief, usedProvider } = await ai.parseQuickBriefFromPrompt(prompt, currentBrand);

      const updatedBrand = repo.updateBrand({
        niche: brief.niche,
        targetAudience: brief.targetAudience,
        toneOfVoice: brief.toneOfVoice,
        language: brief.language,
        contentPillars: brief.contentPillars,
        activePlatforms: targetPlatforms,
        ...(brief.brandName ? { name: brief.brandName } : {}),
        ...(brief.handle ? { handle: brief.handle } : {}),
      });

      repo.addLog(
        null,
        'Nara',
        'info',
        'quick_brief_parsed',
        `Brief 1-Klik dibaca (${usedProvider === 'gemini' ? 'Gemini AI' : 'Smart Parser'}): "${brief.topicHint}" untuk ${targetPlatforms.length} platform.`,
      );

      let mediaAsset: MediaAsset | null = null;
      let autoConverted916 = false;
      let usedDriveMethod: 'oauth' | 'public_link' | 'folder_oauth' | null = null;
      let driveSourceName: string | null = null;
      let contents: ContentItem[] = [];
      let jobs: PublishJob[] = [];

      if (effectiveDriveUrl) {
        const extractedId = extractDriveFileId(effectiveDriveUrl);
        if (!extractedId) {
          res.status(400).json({
            error:
              'Format link Google Drive tidak dikenali. Tempel URL file video (drive.google.com/file/d/...) atau folder (drive.google.com/drive/folders/...).',
          });
          return;
        }

        const token = await getFreshGoogleToken();
        const isFolder = isDriveFolderUrl(effectiveDriveUrl);
        let targetFileId = extractedId;
        let preferredName: string | undefined;

        if (isFolder) {
          if (!token) {
            res.status(400).json({
              error:
                'Link Folder Google Drive memerlukan koneksi Google OAuth (Settings → YouTube Shorts / Google Drive). Atau tempel link langsung ke file video yang dibagikan "Anyone with the link".',
            });
            return;
          }
          const folderVideos = await listGoogleDriveVideos(token, {
            folder: effectiveDriveUrl,
            pageSize: 10,
            fetchFn: opts?.driveFetchFn,
          });
          if (folderVideos.length === 0) {
            res.status(400).json({
              error:
                'Tidak ditemukan file video (MP4/MOV/WebM) di dalam folder Google Drive tersebut.',
            });
            return;
          }
          targetFileId = folderVideos[0].id;
          preferredName = folderVideos[0].name;
        }

        const downloaded = await downloadGoogleDriveFile({
          fileId: targetFileId,
          destDir: orchestrator.mediaDir,
          preferredName,
          accessToken: token,
          fetchFn: opts?.driveFetchFn,
        });

        const uploadedAsset = await orchestrator.registerUploadedVideo({
          filename: downloaded.filename,
          originalName: downloaded.originalName,
          mimeType: downloaded.mimeType,
        });

        usedDriveMethod = isFolder ? 'folder_oauth' : downloaded.method;
        driveSourceName = uploadedAsset.originalName;
        mediaAsset = uploadedAsset;

        repo.addLog(
          null,
          'Sora',
          'success',
          'gdrive_imported',
          `Video "${uploadedAsset.originalName}" diimpor via Produksi 1-Klik (${
            isFolder
              ? 'Folder Drive OAuth'
              : downloaded.method === 'oauth'
                ? 'Drive OAuth'
                : 'Public Link'
          }).`,
        );

        const needsShortsTrim =
          targetPlatforms.includes('youtube_shorts') && uploadedAsset.durationSec > 59;
        const needsVertical = uploadedAsset.aspectRatio !== '9:16';

        if (autoConvert916 && (needsVertical || needsShortsTrim) && (await orchestrator.ensureFfmpegStatus())) {
          try {
            mediaAsset = await orchestrator.transformVideo(uploadedAsset.id, {
              targetAspect: needsVertical ? '9:16_blur' : 'keep',
              ...(needsShortsTrim ? { trimStartSec: 0, trimDurationSec: 59 } : {}),
            });
            autoConverted916 = true;
          } catch (transformErr) {
            console.warn('[quick-produce] Auto 9:16 transform skipped:', transformErr);
          }
        }

        const distResult = await orchestrator.distributeVideoToPlatforms({
          mediaAssetId: mediaAsset.id,
          platforms: targetPlatforms,
          topicHint: brief.topicHint,
          actionMode,
          publishNow: actionMode === 'publish_now',
        });
        contents = distResult.contents;
        jobs = distResult.jobs;
      } else {
        const created = await orchestrator.runContentCycle({
          platforms: targetPlatforms,
          topicHint: brief.topicHint,
        });

        if (actionMode === 'approval') {
          contents = created.map((item) =>
            item.status === 'pending_approval'
              ? item
              : repo.updateContent(item.id, { status: 'pending_approval', scheduledAt: null }),
          );
        } else if (actionMode === 'schedule') {
          contents = created.map((item, idx) =>
            item.status === 'scheduled'
              ? item
              : orchestrator.approveAndSchedule(
                  item.id,
                  new Date(Date.now() + (idx + 1) * 15 * 60_000).toISOString(),
                ),
          );
        } else {
          for (const item of created) {
            const { content: pubContent, job } = await orchestrator.publishContentWithJob(item.id);
            contents.push(pubContent);
            jobs.push(job);
            if (!mediaAsset && pubContent.mediaAssetId) {
              mediaAsset = repo.getMediaAsset(pubContent.mediaAssetId) ?? null;
            }
          }
        }
      }

      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      res.status(201).json({
        brand: updatedBrand,
        brief,
        mediaAsset,
        autoConverted916,
        usedDriveMethod,
        driveSourceName,
        actionMode,
        contents,
        jobs,
      });
    } catch (err) {
      const needsDriveAuth = Boolean(
        err &&
          typeof err === 'object' &&
          'needsDriveScope' in err &&
          (err as { needsDriveScope?: boolean }).needsDriveScope,
      );
      const apiDisabled = Boolean(
        err &&
          typeof err === 'object' &&
          'apiDisabled' in err &&
          (err as { apiDisabled?: boolean }).apiDisabled,
      );
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Produksi 1-Klik gagal diproses.',
        ...(needsDriveAuth ? { needsDriveAuth: true } : {}),
        ...(apiDisabled ? { apiDisabled: true } : {}),
      });
    }
  });

  app.post('/api/video/distribute', async (req, res) => {
    const schema = z.object({
      mediaAssetId: z.string().min(1),
      platforms: z.array(PlatformEnum).min(1),
      topicHint: z.string().max(200).optional(),
      publishNow: z.boolean().optional(),
      scheduledAt: z.string().optional(),
      tiktokOptions: z
        .object({
          privacyLevel: z
            .enum([
              'PUBLIC_TO_EVERYONE',
              'MUTUAL_FOLLOW_FRIENDS',
              'FOLLOWER_OF_CREATOR',
              'SELF_ONLY',
            ])
            .optional(),
          allowComment: z.boolean().optional(),
          allowDuet: z.boolean().optional(),
          allowStitch: z.boolean().optional(),
          brandOrganicToggle: z.boolean().optional(),
          brandContentToggle: z.boolean().optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      const result = await orchestrator.distributeVideoToPlatforms(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Distribusi video gagal' });
    }
  });

  app.get('/api/jobs', (_req, res) => {
    res.json(repo.listPublishJobs(60));
  });

  app.post('/api/jobs/:id/retry', async (req, res) => {
    try {
      const result = await orchestrator.retryPublishJob(req.params.id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Retry job gagal' });
    }
  });

  const parseReturnToParam = (raw: unknown): OAuthReturnTab | undefined => {
    if (
      raw === 'fleet' ||
      raw === 'intake' ||
      raw === 'schedule' ||
      raw === 'accounts' ||
      raw === 'settings' ||
      raw === 'mission' ||
      raw === 'video'
    ) {
      return raw;
    }
    return undefined;
  };

  const resolveRequestBaseUrl = (req: Request): string =>
    (
      repo.getSetting('public_base_url') ||
      process.env.PUBLIC_BASE_URL ||
      `${req.protocol}://${req.get('host')}`
    ).replace(/\/$/, '');

  // Master Google Drive status (shared Drive auth across all clipper accounts)
  app.get('/api/oauth/master-drive/status', async (req, res) => {
    try {
      const status = await clipperEngine.getMasterDriveStatus(resolveRequestBaseUrl(req));
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal cek Master Drive' });
    }
  });

  // Unified Google Auth (YouTube Shorts + Google Drive) status check
  app.get('/api/oauth/google/status', async (req, res) => {
    const returnTo = parseReturnToParam(req.query.returnTo);
    const baseUrl = resolveRequestBaseUrl(req);
    const globalCreds = repo.getGlobalOAuthAppCreds('youtube_shorts');
    const secrets = repo.getConnectionSecrets('youtube_shorts');
    const conn = repo.getConnection('youtube_shorts');
    const oauthInfo = buildOAuthStartUrl(
      'youtube_shorts',
      baseUrl,
      {
        clientId: globalCreds.clientId || secrets.oauthClientId,
        clientSecret: globalCreds.clientSecret || secrets.oauthClientSecret,
      },
      { returnTo },
    );

    const token = await getFreshGoogleToken();
    const driveStatus = await checkGoogleDriveAuthStatus(token, opts?.driveFetchFn);

    res.json({
      oauthConfigured: oauthInfo.configured,
      hasToken: Boolean(token),
      driveConnected: driveStatus.driveConnected,
      needsDriveScope: driveStatus.needsDriveScope,
      apiDisabled: driveStatus.apiDisabled,
      apiEnableUrl: driveStatus.apiEnableUrl,
      accountEmail: driveStatus.accountEmail,
      accountName: driveStatus.accountName,
      youtubeHandle: conn.handle || null,
      authorizeUrl: oauthInfo.authorizeUrl,
      redirectUri: oauthInfo.redirectUri,
      error: driveStatus.error,
    });
  });

  // OAuth2 endpoints for Google (YouTube + Drive) & TikTok — multi-account ready!
  app.get('/api/oauth/:platform/start', (req, res) => {
    const rawPlatform =
      req.params.platform === 'google' || req.params.platform === 'master_drive'
        ? 'youtube_shorts'
        : req.params.platform;
    const parsedPlatform = PlatformEnum.safeParse(rawPlatform);
    if (!parsedPlatform.success) {
      res.status(400).json({ error: 'Platform tidak valid' });
      return;
    }
    const returnTo = parseReturnToParam(req.query.returnTo);
    const accountId =
      typeof req.query.accountId === 'string' && req.query.accountId.trim()
        ? req.query.accountId.trim()
        : undefined;
    const purpose: OAuthPurpose =
      req.params.platform === 'master_drive' || req.query.purpose === 'master_drive'
        ? 'master_drive'
        : 'account';
    const baseUrl = resolveRequestBaseUrl(req);
    const globalCreds =
      parsedPlatform.data === 'youtube_shorts' || parsedPlatform.data === 'tiktok'
        ? repo.getGlobalOAuthAppCreds(parsedPlatform.data)
        : null;
    const secrets = repo.getConnectionSecrets(parsedPlatform.data);
    const info = buildOAuthStartUrl(
      parsedPlatform.data,
      baseUrl,
      {
        clientId: globalCreds?.clientId || secrets.oauthClientId,
        clientSecret: globalCreds?.clientSecret || secrets.oauthClientSecret,
      },
      { returnTo, accountId, purpose },
    );
    res.json(info);
  });

  app.get('/api/oauth/:platform/callback', async (req, res) => {
    const rawPlatform = req.params.platform === 'google' ? 'youtube_shorts' : req.params.platform;
    const parsedPlatform = PlatformEnum.safeParse(rawPlatform);
    const oauthErr = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const rawState = typeof req.query.state === 'string' ? req.query.state : undefined;
    const parsedState = parseOAuthState(rawState);
    const returnTab = parsedState.returnTo ?? parseOAuthReturnTab(rawState);
    const tabQuery = returnTab ? `&tab=${returnTab}` : '';

    if (!parsedPlatform.success) {
      res.redirect(`/?oauth=error&reason=invalid_platform${tabQuery}`);
      return;
    }
    if (oauthErr) {
      res.redirect(
        `/?oauth=error&platform=${parsedPlatform.data}&reason=${encodeURIComponent(oauthErr)}${tabQuery}`,
      );
      return;
    }
    if (!code) {
      res.redirect(`/?oauth=error&platform=${parsedPlatform.data}&reason=missing_code${tabQuery}`);
      return;
    }
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const globalCreds =
        parsedPlatform.data === 'youtube_shorts' || parsedPlatform.data === 'tiktok'
          ? repo.getGlobalOAuthAppCreds(parsedPlatform.data)
          : null;
      const secrets = repo.getConnectionSecrets(parsedPlatform.data);
      const tokens = await exchangeOAuthCode(parsedPlatform.data, code, baseUrl, {
        clientId: globalCreds?.clientId || secrets.oauthClientId,
        clientSecret: globalCreds?.clientSecret || secrets.oauthClientSecret,
      });

      let syncedHandle: string | undefined;
      let syncedAccountId: string | undefined;
      let syncedDisplayName: string | undefined;
      try {
        const profile = await fetchAuthenticatedProfile(parsedPlatform.data, tokens.accessToken);
        syncedHandle = profile.handle;
        syncedAccountId = profile.accountId;
        syncedDisplayName = profile.displayName;
      } catch (profErr) {
        console.warn('[OAuth Callback] Profile sync skipped:', profErr);
      }

      // Case 1: Master Google Drive connection
      if (parsedState.purpose === 'master_drive') {
        repo.saveMasterGoogleDriveSecrets({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          handle: syncedHandle ?? null,
        });
        repo.addLog(
          null,
          'ClipOps',
          'success',
          'master_drive_connected',
          `Master Google Drive terhubung${syncedHandle ? ` (${syncedHandle})` : ''}! Semua folder akun kini bisa disinkronkan.`,
        );
        orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
        const handleQuery = syncedHandle ? `&handle=${encodeURIComponent(syncedHandle)}` : '';
        res.redirect(`/?oauth=connected&platform=master_drive${handleQuery}${tabQuery || '&tab=settings'}`);
        return;
      }

      // Case 2: Multi-account clipper OAuth (specific accountId or 'new')
      if (parsedState.accountId) {
        if (parsedState.accountId === 'new') {
          const created = repo.createClipperAccount({
            name: syncedDisplayName || syncedHandle?.replace(/^@/, '') || `${parsedPlatform.data} Baru`,
            platform: parsedPlatform.data,
            handle: syncedHandle || `@${parsedPlatform.data}_baru`,
            externalAccountId: syncedAccountId || '',
            mode: 'live',
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
          });
          repo.addLog(
            null,
            'ClipOps',
            'success',
            'clipper_account_connected',
            `Akun baru ${created.handle} (${parsedPlatform.data}) berhasil dihubungkan via OAuth!`,
          );
        } else if (repo.getClipperAccount(parsedState.accountId)) {
          const existingAcc = repo.getClipperAccount(parsedState.accountId)!;
          repo.updateClipperAccount(parsedState.accountId, {
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            mode: 'live',
            ...(syncedHandle ? { handle: syncedHandle } : {}),
            ...(syncedAccountId ? { externalAccountId: syncedAccountId } : {}),
            ...(syncedDisplayName &&
            (existingAcc.name === 'Channel Shorts Utama' || existingAcc.handle === '@klipper_utama')
              ? { name: syncedDisplayName }
              : {}),
          });
          repo.addLog(
            null,
            'ClipOps',
            'success',
            'clipper_account_connected',
            `Akun ${syncedHandle || existingAcc.handle} (${parsedPlatform.data}) berhasil terhubung & Mode Live aktif!`,
          );
        }

        // Seed Master Drive automatically if YouTube OAuth succeeded and Master Drive has no token yet
        if (parsedPlatform.data === 'youtube_shorts') {
          const masterSec = repo.getMasterGoogleDriveSecrets();
          if (!masterSec.accessToken && !masterSec.refreshToken) {
            repo.saveMasterGoogleDriveSecrets({
              accessToken: tokens.accessToken,
              refreshToken: tokens.refreshToken,
              handle: syncedHandle ?? null,
            });
          }
        }

        orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
        const handleQuery = syncedHandle ? `&handle=${encodeURIComponent(syncedHandle)}` : '';
        res.redirect(
          `/?oauth=connected&platform=${parsedPlatform.data}&accountId=${encodeURIComponent(parsedState.accountId)}${handleQuery}${tabQuery || '&tab=accounts'}`,
        );
        return;
      }

      // Case 3: Legacy single-platform connection update (backward compatible)
      repo.updateConnection(parsedPlatform.data, {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        handle: syncedHandle,
        accountId: syncedAccountId,
        mode: 'live',
      });
      if (parsedPlatform.data === 'youtube_shorts') {
        repo.saveMasterGoogleDriveSecrets({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          handle: syncedHandle ?? null,
        });
      }

      // Also update matching starter clipper account if it doesn't have credentials yet
      const matchingStarter = repo
        .listClipperAccounts()
        .find((a) => a.platform === parsedPlatform.data && !a.hasCredentials);
      if (matchingStarter) {
        repo.updateClipperAccount(matchingStarter.id, {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          mode: 'live',
          ...(syncedHandle ? { handle: syncedHandle } : {}),
          ...(syncedAccountId ? { externalAccountId: syncedAccountId } : {}),
          ...(syncedDisplayName ? { name: syncedDisplayName } : {}),
        });
      }

      // Automatically sync Brand Profile handle/name if still using starter default
      if (syncedHandle) {
        const currentBrand = repo.getBrand();
        if (currentBrand.handle === '@kopipixel.id') {
          repo.updateBrand({
            handle: syncedHandle,
            ...(currentBrand.name === 'Kopi Pixel & Kreatif' && syncedDisplayName
              ? { name: syncedDisplayName }
              : {}),
          });
        }
      }

      repo.addLog(
        null,
        'Raka',
        'success',
        'oauth_connected',
        syncedHandle
          ? `OAuth ${parsedPlatform.data} terhubung ke ${syncedHandle} (${syncedAccountId}) & Mode Live aktif!`
          : `OAuth ${parsedPlatform.data} berhasil terhubung dan Mode Live diaktifkan!`,
      );
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      const handleQuery = syncedHandle ? `&handle=${encodeURIComponent(syncedHandle)}` : '';
      res.redirect(`/?oauth=connected&platform=${parsedPlatform.data}${handleQuery}${tabQuery}`);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      res.redirect(
        `/?oauth=error&platform=${parsedPlatform.data}&reason=${encodeURIComponent(reason)}${tabQuery}`,
      );
    }
  });

  // ===== ClipOps Multi-Account Clipper API =====
  const ClipperAccountCreateSchema = z.object({
    name: z.string().trim().min(1, 'Nama akun wajib diisi.').max(80),
    platform: PlatformEnum,
    handle: z.string().trim().min(1, 'Handle akun wajib diisi.').max(80),
    externalAccountId: z.string().trim().max(120).optional(),
    niche: z.string().trim().max(120).optional(),
    colorTag: z.string().trim().max(24).optional(),
    mode: z.enum(['simulation', 'live']).optional(),
    paused: z.boolean().optional(),
    publishTarget: z.enum(['direct', 'inbox']).optional(),
    accessToken: z.string().max(4000).optional(),
    refreshToken: z.string().max(4000).optional(),
    postingSlots: z.array(z.string().trim()).min(1).max(24).optional(),
    timezone: z.string().trim().max(64).optional(),
    jitterMinutes: z.number().int().min(0).max(30).optional(),
    maxPostsPerDay: z.number().int().min(1).max(24).optional(),
    autoWatchEnabled: z.boolean().optional(),
    driveFolderUrl: z.string().trim().max(600).optional(),
    driveAuthSource: z.enum(['master', 'self']).optional(),
    checkIntervalMin: z.number().int().min(5).max(1440).optional(),
    maxPerSync: z.number().int().min(1).max(20).optional(),
    autoFixVertical: z.boolean().optional(),
    titlePrefix: z.string().max(80).optional(),
    descriptionTemplate: z.string().max(1500).optional(),
    briefHint: z.string().max(500).optional(),
    defaultHashtags: z.string().max(300).optional(),
    ctaFooter: z.string().max(300).optional(),
  });

  const ClipperAccountPatchSchema = ClipperAccountCreateSchema.partial().extend({
    clearCredentials: z.boolean().optional(),
  });

  app.get('/api/clipper/fleet', async (req, res) => {
    try {
      const baseUrl = resolveRequestBaseUrl(req);
      const accounts = clipperEngine.getAccountsWithMetrics();
      const summary = buildFleetSummary(accounts);
      const allClipperItems = repo.listClipperContents(250);
      const queue = allClipperItems.filter(
        (c) => c.status === 'scheduled' || c.status === 'pending_approval',
      );
      const googleApp = repo.getGlobalOAuthAppCreds('youtube_shorts');
      const tiktokApp = repo.getGlobalOAuthAppCreds('tiktok');
      const resolvedGoogle = resolveOAuthCreds('youtube_shorts', googleApp);
      const resolvedTikTok = resolveOAuthCreds('tiktok', tiktokApp);
      const masterDrive = await clipperEngine.getMasterDriveStatus(baseUrl);

      res.json({
        summary,
        accounts,
        queue,
        mediaAssets: repo.listMediaAssets().slice(0, 60),
        recentJobs: repo.listPublishJobs(60),
        logs: repo.listLogs(40),
        masterDrive,
        oauthApps: {
          google: {
            configured: Boolean(resolvedGoogle.clientId && resolvedGoogle.clientSecret),
            hasDbOverride: googleApp.hasDbOverride,
            redirectUri: `${baseUrl}/api/oauth/youtube_shorts/callback`,
          },
          tiktok: {
            configured: Boolean(resolvedTikTok.clientId && resolvedTikTok.clientSecret),
            hasDbOverride: tiktokApp.hasDbOverride,
            redirectUri: `${baseUrl}/api/oauth/tiktok/callback`,
          },
        },
        ffmpegAvailable: orchestrator.isFfmpegAvailable(),
        publicBaseUrl: repo.getSetting('public_base_url') ?? process.env.PUBLIC_BASE_URL ?? '',
        aiStatus: ai.getStatus(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat fleet.' });
    }
  });

  app.get('/api/clipper/accounts', (_req, res) => {
    res.json({ accounts: clipperEngine.getAccountsWithMetrics() });
  });

  app.post('/api/clipper/accounts', (req, res) => {
    const parsed = ClipperAccountCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Data akun tidak valid.' });
      return;
    }
    const data = parsed.data;
    if (data.driveFolderUrl && !extractDriveFileId(data.driveFolderUrl)) {
      res.status(400).json({ error: 'Format link folder Google Drive tidak dikenali.' });
      return;
    }
    const created = repo.createClipperAccount({
      ...data,
      postingSlots: data.postingSlots ? normalizePostingSlots(data.postingSlots) : undefined,
    });
    repo.addLog(null, 'ClipOps', 'success', 'clipper_account_created', `Akun baru ditambahkan: ${created.name} (${created.handle}).`);
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.status(201).json({ account: created });
  });

  app.patch('/api/clipper/accounts/:id', (req, res) => {
    const parsed = ClipperAccountPatchSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Update akun tidak valid.' });
      return;
    }
    if (parsed.data.driveFolderUrl && !extractDriveFileId(parsed.data.driveFolderUrl)) {
      res.status(400).json({ error: 'Format link folder Google Drive tidak dikenali.' });
      return;
    }
    try {
      const updated = repo.updateClipperAccount(req.params.id, {
        ...parsed.data,
        ...(parsed.data.postingSlots
          ? { postingSlots: normalizePostingSlots(parsed.data.postingSlots) }
          : {}),
      });
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      res.json({ account: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Akun tidak ditemukan.' });
    }
  });

  app.delete('/api/clipper/accounts/:id', (req, res) => {
    const deleted = repo.deleteClipperAccount(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json({ deleted: true });
  });

  app.get('/api/clipper/accounts/:id/drive-history', (req, res) => {
    res.json({ files: repo.listAccountProcessedDriveFiles(req.params.id, 40) });
  });

  app.delete('/api/clipper/accounts/:id/drive-history/:driveFileId', (req, res) => {
    const deleted = repo.deleteAccountProcessedDriveFile(req.params.id, req.params.driveFileId);
    res.json({ deleted, files: repo.listAccountProcessedDriveFiles(req.params.id, 40) });
  });

  app.post('/api/clipper/accounts/:id/sync-drive', async (req, res) => {
    try {
      const disableJitter = req.body?.disableJitter === true;
      const result = await clipperEngine.syncAccountDrive(req.params.id, { disableJitter });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json(autoUploadErrorBody(err, 'Sync folder akun gagal.'));
    }
  });

  app.post('/api/clipper/sync-all-drives', async (_req, res) => {
    try {
      const result = await clipperEngine.syncAllActiveDrives();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Sync semua folder gagal.' });
    }
  });

  app.post('/api/clipper/intake/batch', upload.array('videos', 20), async (req, res) => {
    const files =
      (req.files as
        | Array<{ filename: string; originalname: string; mimetype: string; path: string }>
        | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'Pilih 1–20 file video siap tayang (field "videos").' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, string | undefined>;
    let accountIds: string[] = [];
    if (body.accountIds) {
      try {
        const parsed = JSON.parse(body.accountIds);
        if (Array.isArray(parsed)) accountIds = parsed.map(String);
      } catch {
        accountIds = body.accountIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const modeSchema = z.enum(['single', 'round_robin', 'cross_post']);
    const actionSchema = z.enum(['schedule_slots', 'publish_now']);
    const mode = modeSchema.safeParse(body.mode || 'single');
    const actionMode = actionSchema.safeParse(body.actionMode || 'schedule_slots');

    if (!mode.success || !actionMode.success || accountIds.length === 0) {
      for (const f of files) {
        try {
          fs.unlinkSync(f.path);
        } catch {
          // ignore
        }
      }
      res.status(400).json({ error: 'Pilih minimal 1 akun target & mode distribusi yang valid.' });
      return;
    }

    let clipMeta: Array<{ title?: string; description?: string; hashtags?: string }> | undefined;
    if (body.clipMeta) {
      try {
        const parsedMeta = JSON.parse(body.clipMeta);
        if (Array.isArray(parsedMeta)) {
          clipMeta = parsedMeta.map((m) => ({
            title: typeof m?.title === 'string' ? m.title : undefined,
            description: typeof m?.description === 'string' ? m.description : undefined,
            hashtags: typeof m?.hashtags === 'string' ? m.hashtags : undefined,
          }));
        }
      } catch {
        // ignore malformed clipMeta
      }
    }

    try {
      const result = await clipperEngine.intakeBatchClips(
        files.map((f) => ({ filename: f.filename, originalName: f.originalname, mimetype: f.mimetype })),
        {
          mode: mode.data,
          accountIds,
          actionMode: actionMode.data,
          clipMeta,
          overrideHashtags: body.overrideHashtags,
          overrideCta: body.overrideCta,
          overrideBrief: body.overrideBrief,
          autoFixVertical:
            body.autoFixVertical !== undefined ? body.autoFixVertical === 'true' : undefined,
          disableJitter: body.disableJitter === 'true',
        },
      );
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Batch intake gagal.' });
    }
  });

  const sheetUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
  });

  app.get('/api/clipper/sheet-template', async (_req, res) => {
    try {
      const buf = await buildMetadataTemplateXlsx();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="clipops-template-judul.xlsx"',
      );
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat template.' });
    }
  });

  app.post('/api/clipper/parse-sheet', sheetUpload.single('sheet'), async (req, res) => {
    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({ error: 'Unggah file Excel (.xlsx) atau CSV (.csv) pada field "sheet".' });
      return;
    }
    try {
      const rows = await parseMetadataSheetBuffer(
        file.buffer,
        file.originalname || file.mimetype || 'sheet.xlsx',
      );
      if (rows.length === 0) {
        res.status(400).json({
          error:
            'Tidak ditemukan baris judul/deskripsi di file tersebut. Gunakan kolom "filename", "judul", "deskripsi", "hashtags".',
        });
        return;
      }
      res.json({
        filename: file.originalname,
        count: rows.length,
        rows,
      });
    } catch (err) {
      res.status(400).json({
        error: `Gagal membaca file Excel/CSV: ${err instanceof Error ? err.message : 'Format tidak didukung.'}`,
      });
    }
  });

  app.get('/api/clipper/matrix', (req, res) => {
    const days = Math.max(1, Math.min(14, Number(req.query.days ?? 7) || 7));
    res.json(clipperEngine.getMatrix(days));
  });

  app.put('/api/clipper/oauth-apps', (req, res) => {
    const schema = z.object({
      platform: z.enum(['youtube_shorts', 'tiktok']),
      clientId: z.string().max(400).optional(),
      clientSecret: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Kredensial OAuth App tidak valid.' });
      return;
    }
    repo.saveGlobalOAuthAppCreds(parsed.data.platform, {
      clientId: parsed.data.clientId,
      clientSecret: parsed.data.clientSecret,
    });
    repo.addLog(
      null,
      'ClipOps',
      'info',
      'oauth_app_saved',
      `Kredensial OAuth App global untuk ${parsed.data.platform} disimpan.`,
    );
    res.json({ ok: true });
  });

  // 1-click Profile Sync for already-authenticated connections
  app.post('/api/connections/:platform/sync-profile', async (req, res) => {
    const parsedPlatform = PlatformEnum.safeParse(req.params.platform);
    if (!parsedPlatform.success) {
      res.status(400).json({ error: 'Platform tidak valid' });
      return;
    }

    const platform = parsedPlatform.data;
    const secrets = repo.getConnectionSecrets(platform);
    let token = secrets.accessToken;

    if (platform === 'youtube_shorts' && secrets.refreshToken) {
      try {
        token = await refreshYouTubeAccessToken(secrets.refreshToken, {
          clientId: secrets.oauthClientId,
          clientSecret: secrets.oauthClientSecret,
        });
        repo.updateConnection(platform, { accessToken: token });
      } catch (refreshErr) {
        console.warn('[sync-profile] YouTube token refresh warning:', refreshErr);
      }
    } else if (platform === 'tiktok' && secrets.refreshToken) {
      try {
        const refreshed = await refreshTikTokAccessToken(secrets.refreshToken, {
          clientId: secrets.oauthClientId,
          clientSecret: secrets.oauthClientSecret,
        });
        token = refreshed.accessToken;
        repo.updateConnection(platform, {
          accessToken: refreshed.accessToken,
          ...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
        });
      } catch (refreshErr) {
        console.warn('[sync-profile] TikTok token refresh warning:', refreshErr);
      }
    }

    if (!token) {
      res.status(400).json({ error: `Belum ada Access Token / OAuth aktif untuk ${platform}.` });
      return;
    }

    try {
      const profile = await fetchAuthenticatedProfile(platform, token);
      const updatedConnection = repo.updateConnection(platform, {
        handle: profile.handle,
        accountId: profile.accountId,
      });

      const syncBrand = req.body?.syncBrand === true;
      const currentBrand = repo.getBrand();
      let updatedBrand = currentBrand;
      if (syncBrand || currentBrand.handle === '@kopipixel.id') {
        updatedBrand = repo.updateBrand({
          handle: profile.handle,
          ...(syncBrand || currentBrand.name === 'Kopi Pixel & Kreatif'
            ? { name: profile.displayName }
            : {}),
        });
      }

      repo.addLog(
        null,
        'Raka',
        'success',
        'profile_synced',
        `Profil ${updatedConnection.displayName} disinkronkan: ${profile.handle} (${profile.accountId}).`,
      );
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
      res.json({ profile, connection: updatedConnection, brand: updatedBrand });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan profil akun.',
      });
    }
  });

  // TikTok Developer URL Ownership Verification & Legal Contact Settings (multi-file)
  const formatVerificationResponse = (req: Request) => {
    const state = getTikTokVerificationState();
    const baseUrl = resolvePublicBaseUrl(req);
    const files = state.files.map((f) => ({
      filename: f.filename,
      content: f.content,
      verificationUrl: `${baseUrl}/${f.filename}`,
    }));
    const configured = files.length > 0;
    return {
      filename: state.filename,
      content: state.content,
      contactEmail: state.contactEmail,
      verificationUrl: configured ? `${baseUrl}/${state.filename}` : null,
      configured,
      files,
    };
  };

  app.get('/api/tiktok/verification', (req, res) => {
    res.json(formatVerificationResponse(req));
  });

  app.put('/api/tiktok/verification', (req, res) => {
    const schema = z.object({
      filename: z
        .string()
        .trim()
        .max(120)
        .refine(
          (val) => val === '' || /^[a-zA-Z0-9._-]+\.txt$/.test(val),
          'Nama file verifikasi harus berupa file .txt tanpa spasi/slash (contoh: tiktokAbc123.txt).',
        )
        .optional(),
      content: z.string().trim().max(500).optional(),
      deleteFilename: z.string().trim().max(120).optional(),
      contactEmail: z.string().trim().max(160).optional(),
    });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Input tidak valid.' });
      return;
    }

    const current = getTikTokVerificationState();
    const fileMap = new Map<string, string>(current.files.map((f) => [f.filename, f.content]));

    if (parsed.data.deleteFilename) {
      fileMap.delete(parsed.data.deleteFilename);
      if (repo.getSetting('tiktok_verify_filename') === parsed.data.deleteFilename) {
        repo.setSetting('tiktok_verify_filename', '');
        repo.setSetting('tiktok_verify_content', '');
      }
    }

    if (parsed.data.filename && parsed.data.content) {
      fileMap.set(parsed.data.filename, parsed.data.content);
      repo.setSetting('tiktok_verify_filename', parsed.data.filename);
      repo.setSetting('tiktok_verify_content', parsed.data.content);
    }

    const nextFiles = Array.from(fileMap.entries()).map(([filename, content]) => ({
      filename,
      content,
    }));
    repo.setSetting('tiktok_verify_files', JSON.stringify(nextFiles));

    if (parsed.data.contactEmail !== undefined) {
      repo.setSetting('legal_contact_email', parsed.data.contactEmail);
    }

    const response = formatVerificationResponse(req);

    repo.addLog(
      null,
      'Raka',
      'info',
      'tiktok_verification_updated',
      response.configured
        ? `File verifikasi URL TikTok aktif (${response.files.length} file, terbaru: ${response.filename}).`
        : 'Pengaturan verifikasi TikTok & kontak legal diperbarui.',
    );

    res.json(response);
  });

  // Convert browser screen recording (WebM/MOV/MP4) to TikTok-compliant H.264 MP4 (<50MB)
  app.post('/api/tiktok/demo-convert', upload.single('video'), async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'File rekaman layar tidak ditemukan.' });
      return;
    }
    const inputPath = req.file.path;
    const outFilename = `tiktok-review-demo-${makeId('mp4')}.mp4`;
    const outPath = path.join(orchestrator.mediaDir, outFilename);
    try {
      const ffmpegOk = await orchestrator.ensureFfmpegStatus();
      if (!ffmpegOk) {
        throw new Error('FFmpeg tidak tersedia di server untuk konversi MP4.');
      }
      await runFfmpeg(
        [
          '-y',
          '-i',
          inputPath,
          '-vf',
          "scale='min(1280,iw)':-2",
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '25',
          '-maxrate',
          '2200k',
          '-bufsize',
          '4400k',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '96k',
          '-movflags',
          '+faststart',
          outPath,
        ],
        180_000,
      );
      const stat = fs.statSync(outPath);
      const meta = await probeMedia(outPath).catch(() => ({
        durationSec: 0,
        width: 1280,
        height: 720,
        hasAudio: false,
        aspectRatio: '16:9',
      }));
      res.status(201).json({
        url: `/api/media/${outFilename}`,
        filename: outFilename,
        sizeBytes: stat.size,
        durationSec: meta.durationSec,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengonversi rekaman ke MP4.',
      });
    } finally {
      try {
        if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);
      } catch {
        // ignore temp cleanup failure
      }
    }
  });

  // TikTok Creator Info Query (required for Direct Post UX compliance)
  app.get('/api/tiktok/creator-info', async (_req, res) => {
    const secrets = repo.getConnectionSecrets('tiktok');
    let token = secrets.accessToken;

    if (secrets.refreshToken) {
      try {
        const refreshed = await refreshTikTokAccessToken(secrets.refreshToken, {
          clientId: secrets.oauthClientId,
          clientSecret: secrets.oauthClientSecret,
        });
        token = refreshed.accessToken;
        repo.updateConnection('tiktok', {
          accessToken: refreshed.accessToken,
          ...(refreshed.refreshToken ? { refreshToken: refreshed.refreshToken } : {}),
        });
      } catch (refreshErr) {
        console.warn('[tiktok/creator-info] token refresh warning:', refreshErr);
      }
    }

    if (!token) {
      res.json({
        connected: false,
        creatorInfo: null,
        error: 'Belum terhubung ke TikTok OAuth.',
      });
      return;
    }

    try {
      const creatorInfo = await queryTikTokCreatorInfo(token);
      res.json({ connected: true, creatorInfo });
    } catch (err) {
      res.json({
        connected: false,
        creatorInfo: null,
        error: err instanceof Error ? err.message : 'Gagal membaca creator_info TikTok.',
      });
    }
  });

  // ===================== CONTENT CRUD & APPROVAL =====================
  app.get('/api/content', (_req, res) => {
    res.json(repo.listContents());
  });

  app.delete('/api/content/scheduled/clear', (_req, res) => {
    const deletedCount = repo.clearScheduledContents();
    repo.addLog(
      null,
      'Raka',
      'info',
      'scheduled_cleared',
      `Membersihkan ${deletedCount} jadwal publikasi lama dari kalender.`,
    );
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json({ deletedCount });
  });

  app.delete('/api/content/:id', (req, res) => {
    const removed = repo.deleteContent(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Konten tidak ditemukan.' });
      return;
    }
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json({ deleted: true, id: req.params.id });
  });

  app.post('/api/content/bulk-delete', (req, res) => {
    const schema = z.object({
      ids: z.array(z.string().trim().min(1)).min(1, 'Pilih minimal 1 klip untuk dihapus.').max(200),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Daftar ID klip tidak valid.',
      });
      return;
    }
    const deletedCount = repo.deleteContentsByIds(parsed.data.ids);
    if (deletedCount > 0) {
      repo.addLog(
        null,
        'ClipOps',
        'info',
        'queue_bulk_deleted',
        `${deletedCount} klip dihapus sekaligus dari Antrean Siap Tayang.`,
      );
      orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    }
    res.json({ deletedCount, deletedIds: parsed.data.ids });
  });

  app.patch('/api/content/:id', (req, res) => {
    const existing = repo.getContent(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Content not found' });
      return;
    }
    const schema = z.object({
      topic: z.string().trim().min(1).max(120).optional(),
      hook: z.string().optional(),
      caption: z.string().optional(),
      hashtags: z.array(z.string()).optional(),
      mediaAssetId: z.string().nullable().optional(),
      scheduledAt: z.string().nullable().optional(),
      visualSpec: z
        .object({
          theme: z.enum(['sunny_day', 'sunset_cozy', 'neon_night', 'forest_mint', 'terracotta_warm']),
          headline: z.string(),
          subheadline: z.string(),
          badgeText: z.string(),
          mascotIcon: z.enum(['coffee', 'sparkle', 'rocket', 'chart', 'camera', 'heart', 'laptop']),
          aspectRatio: z.enum(['1:1', '16:9', '9:16']),
          ctaText: z.string(),
          accentColor: z.string(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const brand = repo.getBrand();
    const nextSpec = parsed.data.visualSpec ?? existing.visualSpec;
    const visualSvg = parsed.data.visualSpec
      ? generatePixelCardSvg(nextSpec, brand.name, existing.platform)
      : existing.visualSvg;

    const updated = repo.updateContent(req.params.id, {
      ...parsed.data,
      ...(parsed.data.topic && parsed.data.hook === undefined ? { hook: parsed.data.topic } : {}),
      visualSpec: nextSpec,
      visualSvg,
    });
    orchestrator.emitEvent('content_update', updated);
    res.json(updated);
  });

  app.post('/api/content/:id/approve', (req, res) => {
    try {
      const scheduledAt =
        typeof req.body?.scheduledAt === 'string' ? req.body.scheduledAt : undefined;
      const updated = orchestrator.approveAndSchedule(req.params.id, scheduledAt);
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
    }
  });

  app.post('/api/content/:id/revise', async (req, res) => {
    const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback.trim() : '';
    if (!feedback) {
      res.status(400).json({ error: 'Catatan revisi tidak boleh kosong.' });
      return;
    }
    try {
      const updated = await orchestrator.reviseContent(req.params.id, feedback);
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Revision failed' });
    }
  });

  app.post('/api/content/:id/publish', async (req, res) => {
    try {
      const updated = await orchestrator.publishContentNow(req.params.id);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Publish failed' });
    }
  });

  app.post('/api/content/:id/reject', (req, res) => {
    try {
      const updated = orchestrator.rejectContent(req.params.id);
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Not found' });
    }
  });

  // Interactions & Auto-Reply
  app.get('/api/interactions', (_req, res) => {
    res.json(repo.listInteractions());
  });

  app.post('/api/interactions/simulate', async (req, res) => {
    const contentId =
      typeof req.body?.contentId === 'string' ? req.body.contentId : undefined;
    const created = await orchestrator.simulateIncomingEngagementForPost(contentId);
    res.status(201).json({ interactions: created });
  });

  app.post('/api/interactions/:id/reply', async (req, res) => {
    try {
      const replyText =
        typeof req.body?.replyText === 'string' ? req.body.replyText : undefined;
      const updated = await orchestrator.replyToInteraction(req.params.id, replyText);
      res.json(updated);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Reply failed' });
    }
  });

  // Analytics
  app.get('/api/analytics', (_req, res) => {
    res.json(repo.getAnalyticsSummary());
  });

  app.post('/api/analytics/insight', async (_req, res) => {
    const insight = await orchestrator.generateAnalyticsInsight();
    res.json(insight);
  });

  // Platform Connections
  app.put('/api/connections/:platform', (req, res) => {
    const parsedPlatform = PlatformEnum.safeParse(req.params.platform);
    if (!parsedPlatform.success) {
      res.status(400).json({ error: 'Invalid platform' });
      return;
    }
    const schema = z.object({
      enabled: z.boolean().optional(),
      mode: z.enum(['simulation', 'live']).optional(),
      handle: z.string().min(1).max(60).optional(),
      accountId: z.string().max(120).optional(),
      publishTarget: z.enum(['direct', 'inbox']).optional(),
      accessToken: z.string().optional(),
      oauthClientId: z.string().max(300).optional(),
      oauthClientSecret: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    const updated = repo.updateConnection(parsedPlatform.data, parsed.data);
    repo.addLog(
      null,
      null,
      'info',
      'connection_updated',
      `Adapter ${updated.displayName} diatur ke mode ${updated.mode.toUpperCase()}.`,
    );
    orchestrator.emitEvent('state_sync', orchestrator.getSnapshot());
    res.json(updated);
  });

  // AI & Simulation Settings
  app.put('/api/settings/ai', (req, res) => {
    const schema = z.object({
      geminiApiKey: z.string().optional(),
      model: z.string().min(2).max(80).optional(),
      forceDemoMode: z.boolean().optional(),
      simulationSpeed: z.number().int().min(1).max(4).optional(),
      publicBaseUrl: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    if (parsed.data.geminiApiKey !== undefined) {
      repo.setSetting('gemini_api_key', parsed.data.geminiApiKey.trim());
      ai.setApiKey(parsed.data.geminiApiKey.trim(), parsed.data.model);
    }
    if (parsed.data.model !== undefined) {
      repo.setSetting('gemini_model', parsed.data.model);
      const currentKey = repo.getSetting('gemini_api_key') || process.env.GEMINI_API_KEY || '';
      ai.setApiKey(currentKey, parsed.data.model);
    }
    if (parsed.data.forceDemoMode !== undefined) {
      repo.setSetting('force_demo_mode', String(parsed.data.forceDemoMode));
      ai.setForceDemoMode(parsed.data.forceDemoMode);
    }
    if (parsed.data.simulationSpeed !== undefined) {
      repo.setSetting('simulation_speed', String(parsed.data.simulationSpeed));
    }
    if (parsed.data.publicBaseUrl !== undefined) {
      repo.setSetting('public_base_url', parsed.data.publicBaseUrl.trim());
    }

    const snapshot = orchestrator.getSnapshot();
    orchestrator.emitEvent('state_sync', snapshot);
    res.json(snapshot.ai);
  });

  // Dynamic TikTok Developer URL ownership verification files (root & nested subpaths, e.g. /tiktokXXXX.txt or /terms/tiktokXXXX.txt)
  app.get(/\/[^/]+\.txt$/, (req, res, next) => {
    const matched = findMatchingVerificationFile(req.path);
    if (matched) {
      res.status(200).type('text/plain; charset=utf-8').send(matched.content);
      return;
    }
    next();
  });

  // Serve built frontend in production with smart HTTP caching
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (normalized.includes('/icons/') || normalized.includes('/demo/')) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          } else if (normalized.endsWith('/index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return { app, orchestrator, repo, ai, autoUploader, clipperEngine };
}
