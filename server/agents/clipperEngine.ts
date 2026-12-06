import type {
  ClipDistributionMode,
  ClipIntakeActionMode,
  ClipperAccount,
  ClipperAccountMetrics,
  ClipperAccountWithMetrics,
  ClipperFleetSummary,
  ClipperIntakeResult,
  ClipperMatrixCell,
  ClipperMatrixResponse,
  ContentItem,
  GoogleAuthStatus,
  MediaAsset,
  PublishJob,
  RunwayStatus,
} from '../../shared/types.js';
import type { FetchLike } from '../adapters/live/types.js';
import {
  buildOAuthStartUrl,
  refreshYouTubeAccessToken,
  resolveOAuthCreds,
} from '../auth/oauth.js';
import {
  checkGoogleDriveAuthStatus,
  downloadGoogleDriveFile,
  extractDriveFileId,
  listGoogleDriveVideos,
} from '../video/googleDrive.js';
import { cleanTitleFromFilename, parseExtraHashtags } from './autoUploader.js';
import type { StudioOrchestrator } from './orchestrator.js';

export function normalizePostingSlots(slots: string[]): string[] {
  const valid = slots
    .map((s) => s.trim())
    .filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
  const unique = Array.from(new Set(valid)).sort();
  return unique.length > 0 ? unique : ['09:00', '15:00', '20:00'];
}

function safeTimeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Jakarta' }).format(new Date());
    return tz || 'Asia/Jakarta';
  } catch {
    return 'Asia/Jakarta';
  }
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const tz = safeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const h = get('hour') === 24 ? 0 : get('hour');
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
  return asUtc - date.getTime();
}

export function localDateTimeToUtcMs(dateStr: string, hhmm: string, timeZone: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const offset1 = getTimeZoneOffsetMs(new Date(naiveUtc), timeZone);
  const guess = naiveUtc - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(guess), timeZone);
  return naiveUtc - offset2;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export interface SlotComputationResult {
  scheduledAt: string;
  slotKey: string;
  dateStr: string;
}

/**
 * Consistent Slot Calculator: finds the next open daily slot for a clipper account,
 * respecting timezone, maxPostsPerDay, existing scheduled/published posts, and natural jitter.
 */
export function computeNextAccountSlot(
  account: ClipperAccount,
  existingItems: ContentItem[],
  opts?: {
    nowMs?: number;
    usedSlotKeys?: Set<string>;
    usedDateCounts?: Map<string, number>;
    disableJitter?: boolean;
  },
): SlotComputationResult {
  const nowMs = opts?.nowMs ?? Date.now();
  const tz = safeTimeZone(account.timezone);
  const slots = normalizePostingSlots(account.postingSlots);
  const maxPerDay = Math.max(1, account.maxPostsPerDay);
  const usedKeys = opts?.usedSlotKeys ?? new Set<string>();

  const dateCounts = new Map<string, number>(opts?.usedDateCounts ?? []);
  const occupiedTimestamps: number[] = [];

  for (const item of existingItems) {
    if (item.status !== 'scheduled' && item.status !== 'published') continue;
    const tsIso = item.status === 'published' ? item.publishedAt || item.scheduledAt : item.scheduledAt;
    if (!tsIso) continue;
    const ms = Date.parse(tsIso);
    if (!Number.isFinite(ms)) continue;
    occupiedTimestamps.push(ms);
    const dStr = formatDateInTimeZone(new Date(ms), tz);
    dateCounts.set(dStr, (dateCounts.get(dStr) ?? 0) + 1);
  }

  const todayStr = formatDateInTimeZone(new Date(nowMs), tz);
  const jitter = opts?.disableJitter ? 0 : Math.max(0, Math.min(30, account.jitterMinutes));

  for (let dayOffset = 0; dayOffset <= 120; dayOffset++) {
    const dateStr = addDaysToDateStr(todayStr, dayOffset);
    if ((dateCounts.get(dateStr) ?? 0) >= maxPerDay) continue;

    for (const slot of slots) {
      const slotKey = `${dateStr}@${slot}`;
      if (usedKeys.has(slotKey)) continue;

      const baseUtcMs = localDateTimeToUtcMs(dateStr, slot, tz);
      if (baseUtcMs <= nowMs + 60_000) continue;

      // Avoid colliding with an already scheduled/published post within ±25 minutes
      const collides = occupiedTimestamps.some((t) => Math.abs(t - baseUtcMs) < 25 * 60_000);
      if (collides) continue;

      const deltaMin =
        jitter > 0 ? Math.floor(Math.random() * (jitter * 2 + 1)) - jitter : 0;
      const finalMs = Math.max(nowMs + 60_000, baseUtcMs + deltaMin * 60_000);

      usedKeys.add(slotKey);
      if (opts?.usedDateCounts) {
        opts.usedDateCounts.set(dateStr, (opts.usedDateCounts.get(dateStr) ?? 0) + 1);
      }
      return {
        scheduledAt: new Date(finalMs).toISOString(),
        slotKey,
        dateStr,
      };
    }
  }

  // Fallback far future if 120 days are completely full
  const fallbackMs = nowMs + 121 * 86_400_000;
  return {
    scheduledAt: new Date(fallbackMs).toISOString(),
    slotKey: `fallback@${fallbackMs}`,
    dateStr: formatDateInTimeZone(new Date(fallbackMs), tz),
  };
}

export function computeAccountMetrics(
  account: ClipperAccount,
  accountItems: ContentItem[],
  accountJobs: PublishJob[],
  nowMs = Date.now(),
): ClipperAccountMetrics {
  const tz = safeTimeZone(account.timezone);
  const todayStr = formatDateInTimeZone(new Date(nowMs), tz);
  const slots = normalizePostingSlots(account.postingSlots);
  const dailyTarget = Math.min(Math.max(1, account.maxPostsPerDay), Math.max(1, slots.length));

  const publishedDates = new Set<string>();
  let postedToday = 0;
  let queuedCount = 0;
  let nextScheduledMs = Infinity;
  let lastPublishedMs = 0;

  for (const item of accountItems) {
    if (item.status === 'published') {
      const iso = item.publishedAt || item.updatedAt;
      const ms = Date.parse(iso);
      if (Number.isFinite(ms)) {
        const d = formatDateInTimeZone(new Date(ms), tz);
        publishedDates.add(d);
        if (d === todayStr) postedToday += 1;
        if (ms > lastPublishedMs) lastPublishedMs = ms;
      }
    } else if (item.status === 'scheduled') {
      queuedCount += 1;
      if (item.scheduledAt) {
        const ms = Date.parse(item.scheduledAt);
        if (Number.isFinite(ms) && ms < nextScheduledMs) nextScheduledMs = ms;
      }
    }
  }

  // Calculate consecutive upload streak (starting from today if posted today, else yesterday)
  let streakDays = 0;
  let cursor = publishedDates.has(todayStr) ? todayStr : addDaysToDateStr(todayStr, -1);
  while (publishedDates.has(cursor)) {
    streakDays += 1;
    cursor = addDaysToDateStr(cursor, -1);
  }

  const failedCount = accountJobs.filter((j) => j.status === 'failed').length;
  const runwayDays = Math.floor(queuedCount / dailyTarget);
  const runwayStatus: RunwayStatus =
    queuedCount === 0 ? 'empty' : runwayDays < 2 ? 'low' : 'healthy';

  return {
    postedToday,
    dailyTarget,
    queuedCount,
    failedCount,
    runwayDays,
    runwayStatus,
    streakDays,
    nextScheduledAt: Number.isFinite(nextScheduledMs) ? new Date(nextScheduledMs).toISOString() : null,
    lastPublishedAt: lastPublishedMs > 0 ? new Date(lastPublishedMs).toISOString() : null,
  };
}

export function buildFleetSummary(accounts: ClipperAccountWithMetrics[]): ClipperFleetSummary {
  let activeAccounts = 0;
  let pausedAccounts = 0;
  let liveAccounts = 0;
  let postedTodayTotal = 0;
  let dailyTargetTotal = 0;
  let queuedTotal = 0;
  let failedTotal = 0;
  let lowRunwayAccounts = 0;
  let emptyRunwayAccounts = 0;

  for (const acc of accounts) {
    if (acc.paused) pausedAccounts += 1;
    else activeAccounts += 1;
    if (acc.mode === 'live' && acc.hasCredentials) liveAccounts += 1;
    postedTodayTotal += acc.metrics.postedToday;
    if (!acc.paused) dailyTargetTotal += acc.metrics.dailyTarget;
    queuedTotal += acc.metrics.queuedCount;
    failedTotal += acc.metrics.failedCount;
    if (!acc.paused) {
      if (acc.metrics.runwayStatus === 'empty') emptyRunwayAccounts += 1;
      else if (acc.metrics.runwayStatus === 'low') lowRunwayAccounts += 1;
    }
  }

  return {
    totalAccounts: accounts.length,
    activeAccounts,
    pausedAccounts,
    liveAccounts,
    postedTodayTotal,
    dailyTargetTotal,
    queuedTotal,
    failedTotal,
    lowRunwayAccounts,
    emptyRunwayAccounts,
  };
}

export function buildFleetMatrix(
  accounts: ClipperAccountWithMetrics[],
  allItems: ContentItem[],
  daysCount = 7,
  nowMs = Date.now(),
): ClipperMatrixResponse {
  const baseTz = accounts[0]?.timezone || 'Asia/Jakarta';
  const todayStr = formatDateInTimeZone(new Date(nowMs), baseTz);
  const days = Array.from({ length: Math.max(1, Math.min(14, daysCount)) }, (_, i) =>
    addDaysToDateStr(todayStr, i),
  );

  const rows = accounts.map((account) => {
    const tz = safeTimeZone(account.timezone);
    const accItems = allItems.filter((it) => it.accountId === account.id);
    const cells: ClipperMatrixCell[] = days.map((date) => {
      const dayItems = accItems.filter((it) => {
        const iso = it.status === 'published' ? it.publishedAt || it.scheduledAt : it.scheduledAt;
        if (!iso) return false;
        const ms = Date.parse(iso);
        if (!Number.isFinite(ms)) return false;
        return formatDateInTimeZone(new Date(ms), tz) === date;
      });
      const published = dayItems.filter((i) => i.status === 'published').length;
      const scheduled = dayItems.filter((i) => i.status === 'scheduled').length;
      const failed = dayItems.filter((i) => Boolean(i.revisionNotes?.startsWith('Gagal'))).length;
      return {
        date,
        slotsTotal: account.metrics.dailyTarget,
        published,
        scheduled,
        failed,
        items: dayItems,
      };
    });
    return { account, cells };
  });

  return { days, rows };
}

export class ClipperEngine {
  private readonly syncingAccounts = new Set<string>();
  private readonly lastAutoCheckByAccount = new Map<string, number>();

  constructor(
    private readonly orchestrator: StudioOrchestrator,
    private readonly driveFetchFn?: FetchLike,
  ) {}

  private get repo() {
    return this.orchestrator.repo;
  }

  getAccountsWithMetrics(nowMs = Date.now()): ClipperAccountWithMetrics[] {
    const accounts = this.repo.listClipperAccounts();
    const allItems = this.repo.listClipperContents(500);
    const allJobs = this.repo.listPublishJobs(120);
    return accounts.map((acc) => {
      const accItems = allItems.filter((i) => i.accountId === acc.id);
      const accJobs = allJobs.filter((j) => j.accountId === acc.id);
      return {
        ...acc,
        metrics: computeAccountMetrics(acc, accItems, accJobs, nowMs),
      };
    });
  }

  getMatrix(days = 7): ClipperMatrixResponse {
    const accounts = this.getAccountsWithMetrics();
    const allItems = this.repo.listClipperContents(500);
    return buildFleetMatrix(accounts, allItems, days);
  }

  async getFreshMasterGoogleToken(): Promise<string | null> {
    const sec = this.repo.getMasterGoogleDriveSecrets();
    let token = sec.accessToken;
    if (sec.refreshToken) {
      const oauthCreds = this.repo.getGlobalOAuthAppCreds('youtube_shorts');
      try {
        token = await refreshYouTubeAccessToken(sec.refreshToken, {
          clientId: oauthCreds.clientId,
          clientSecret: oauthCreds.clientSecret,
        });
        this.repo.saveMasterGoogleDriveSecrets({ accessToken: token });
      } catch (err) {
        console.warn('[ClipperEngine] Master Google Drive token refresh warning:', err);
      }
    }
    return token;
  }

  async getFreshAccountDriveToken(account: ClipperAccount): Promise<string | null> {
    if (account.driveAuthSource === 'self' && account.platform === 'youtube_shorts') {
      const sec = this.repo.getClipperAccountSecrets(account.id);
      let token = sec.accessToken;
      if (sec.refreshToken) {
        const oauthCreds = this.repo.getGlobalOAuthAppCreds('youtube_shorts');
        try {
          token = await refreshYouTubeAccessToken(sec.refreshToken, {
            clientId: oauthCreds.clientId,
            clientSecret: oauthCreds.clientSecret,
          });
          this.repo.updateClipperAccount(account.id, { accessToken: token });
        } catch (err) {
          console.warn(`[ClipperEngine] Account ${account.handle} token refresh warning:`, err);
        }
      }
      if (token) return token;
    }
    return this.getFreshMasterGoogleToken();
  }

  async getMasterDriveStatus(baseUrl: string): Promise<GoogleAuthStatus> {
    const oauthCreds = this.repo.getGlobalOAuthAppCreds('youtube_shorts');
    const resolved = resolveOAuthCreds('youtube_shorts', {
      clientId: oauthCreds.clientId,
      clientSecret: oauthCreds.clientSecret,
    });
    const oauthInfo = buildOAuthStartUrl('youtube_shorts', baseUrl, resolved, {
      returnTo: 'settings',
      purpose: 'master_drive',
    });
    const sec = this.repo.getMasterGoogleDriveSecrets();
    const token = await this.getFreshMasterGoogleToken();

    if (!token) {
      return {
        oauthConfigured: oauthInfo.configured,
        hasToken: false,
        driveConnected: false,
        needsDriveScope: true,
        apiDisabled: false,
        apiEnableUrl: null,
        accountEmail: null,
        accountName: null,
        youtubeHandle: sec.handle,
        authorizeUrl: oauthInfo.authorizeUrl,
        redirectUri: oauthInfo.redirectUri,
        error: oauthInfo.configured
          ? 'Master Google Drive belum terhubung. Klik "Hubungkan Master Drive" 1 klik.'
          : 'Client ID & Secret Google OAuth belum diatur di tab Pengaturan.',
      };
    }

    const driveCheck = await checkGoogleDriveAuthStatus(token, this.driveFetchFn);
    return {
      oauthConfigured: oauthInfo.configured,
      hasToken: true,
      driveConnected: driveCheck.driveConnected,
      needsDriveScope: driveCheck.needsDriveScope,
      apiDisabled: driveCheck.apiDisabled,
      apiEnableUrl: driveCheck.apiEnableUrl,
      accountEmail: driveCheck.accountEmail,
      accountName: driveCheck.accountName,
      youtubeHandle: sec.handle,
      authorizeUrl: oauthInfo.authorizeUrl,
      redirectUri: oauthInfo.redirectUri,
      error: driveCheck.error,
    };
  }

  private async prepareAssetForAccount(
    asset: MediaAsset,
    account: ClipperAccount,
    opts: {
      actionMode: ClipIntakeActionMode;
      existingItems: ContentItem[];
      usedSlotKeys: Set<string>;
      usedDateCounts: Map<string, number>;
      overrideHashtags?: string;
      overrideCta?: string;
      overrideBrief?: string;
      autoFixVertical?: boolean;
      disableJitter?: boolean;
    },
  ): Promise<{ finalAsset: MediaAsset; reencoded: boolean; content: ContentItem; jobs: PublishJob[] }> {
    const shouldAutoFix = opts.autoFixVertical ?? account.autoFixVertical;
    const needsVertical = asset.aspectRatio !== '9:16';
    const needsShortsTrim = account.platform === 'youtube_shorts' && asset.durationSec > 59;

    let finalAsset = asset;
    let reencoded = false;
    if (
      shouldAutoFix &&
      (needsVertical || needsShortsTrim) &&
      (await this.orchestrator.ensureFfmpegStatus())
    ) {
      try {
        finalAsset = await this.orchestrator.transformVideo(asset.id, {
          targetAspect: needsVertical ? '9:16_blur' : 'keep',
          ...(needsShortsTrim ? { trimStartSec: 0, trimDurationSec: 59 } : {}),
        });
        reencoded = true;
      } catch (err) {
        console.warn('[ClipperEngine] Auto-fix skipped, using original file:', err);
      }
    }

    const baseTitle = cleanTitleFromFilename(asset.originalName);
    const topicHint = account.titlePrefix.trim()
      ? `${account.titlePrefix.trim()} ${baseTitle}`
      : baseTitle;

    const scheduledAt =
      opts.actionMode === 'schedule_slots'
        ? computeNextAccountSlot(account, opts.existingItems, {
            usedSlotKeys: opts.usedSlotKeys,
            usedDateCounts: opts.usedDateCounts,
            disableJitter: opts.disableJitter,
          }).scheduledAt
        : undefined;

    const mergedHashtags = parseExtraHashtags(
      [account.defaultHashtags, opts.overrideHashtags].filter(Boolean).join(' '),
    );
    const mergedCta = (opts.overrideCta?.trim() || account.ctaFooter.trim()) || undefined;
    const mergedBrief = (opts.overrideBrief?.trim() || account.briefHint.trim()) || undefined;

    const { contents, jobs } = await this.orchestrator.distributeVideoToPlatforms({
      mediaAssetId: finalAsset.id,
      platforms: [account.platform],
      topicHint,
      actionMode: opts.actionMode === 'publish_now' ? 'publish_now' : 'schedule',
      scheduledAt,
      briefHint: mergedBrief,
      extraHashtags: mergedHashtags,
      ctaFooter: mergedCta,
      accountId: account.id,
      accountHandle: account.handle,
      publishMode: account.mode,
    });

    const content = contents[0];
    if (content) opts.existingItems.push(content);
    return { finalAsset, reencoded, content, jobs };
  }

  async intakeBatchClips(
    files: Array<{ filename: string; originalName: string; mimetype: string }>,
    opts: {
      mode: ClipDistributionMode;
      accountIds: string[];
      actionMode?: ClipIntakeActionMode;
      overrideHashtags?: string;
      overrideCta?: string;
      overrideBrief?: string;
      autoFixVertical?: boolean;
      disableJitter?: boolean;
    },
  ): Promise<ClipperIntakeResult> {
    if (files.length === 0) throw new Error('Pilih minimal 1 video siap tayang.');
    const accounts = opts.accountIds
      .map((id) => this.repo.getClipperAccount(id))
      .filter((a): a is ClipperAccount => Boolean(a));
    if (accounts.length === 0) throw new Error('Pilih minimal 1 akun klipper target.');

    const actionMode: ClipIntakeActionMode = opts.actionMode ?? 'schedule_slots';
    const targetAccounts = opts.mode === 'single' ? [accounts[0]] : accounts;

    // Register each uploaded video file once (reuse media asset across accounts in cross_post!)
    const assets: MediaAsset[] = [];
    for (const file of files) {
      const asset = await this.orchestrator.registerUploadedVideo({
        filename: file.filename,
        originalName: file.originalName,
        mimeType: file.mimetype,
      });
      assets.push(asset);
    }

    // Track per-account slot cursors so multiple clips never collide on the same slot
    const stateByAccount = new Map<
      string,
      { existingItems: ContentItem[]; usedSlotKeys: Set<string>; usedDateCounts: Map<string, number> }
    >();
    const breakdownMap = new Map<
      string,
      { accountId: string; handle: string; platform: ClipperAccount['platform']; count: number }
    >();
    for (const acc of targetAccounts) {
      stateByAccount.set(acc.id, {
        existingItems: this.repo.listContentsByAccount(acc.id, 300),
        usedSlotKeys: new Set<string>(),
        usedDateCounts: new Map<string, number>(),
      });
      breakdownMap.set(acc.id, {
        accountId: acc.id,
        handle: acc.handle,
        platform: acc.platform,
        count: 0,
      });
    }

    const contents: ContentItem[] = [];
    const jobs: PublishJob[] = [];
    let reencodedCount = 0;

    for (let i = 0; i < assets.length; i++) {
      const asset = assets[i];
      const assignees =
        opts.mode === 'cross_post'
          ? targetAccounts
          : opts.mode === 'round_robin'
            ? [targetAccounts[i % targetAccounts.length]]
            : [targetAccounts[0]];

      for (const acc of assignees) {
        const st = stateByAccount.get(acc.id)!;
        const prepared = await this.prepareAssetForAccount(asset, acc, {
          actionMode,
          existingItems: st.existingItems,
          usedSlotKeys: st.usedSlotKeys,
          usedDateCounts: st.usedDateCounts,
          overrideHashtags: opts.overrideHashtags,
          overrideCta: opts.overrideCta,
          overrideBrief: opts.overrideBrief,
          autoFixVertical: opts.autoFixVertical,
          disableJitter: opts.disableJitter,
        });
        if (prepared.reencoded) reencodedCount += 1;
        if (prepared.content) contents.push(prepared.content);
        jobs.push(...prepared.jobs);
        breakdownMap.get(acc.id)!.count += 1;
      }
    }

    const scheduledCount = contents.filter((c) => c.status === 'scheduled').length;
    const publishedCount = contents.filter((c) => c.status === 'published').length;
    const accountBreakdown = Array.from(breakdownMap.values()).filter((b) => b.count > 0);

    this.repo.addLog(
      null,
      'ClipOps',
      'success',
      'clipper_batch_intake',
      `${files.length} klip masuk (${opts.mode}) → ${contents.length} slot ke ${accountBreakdown.length} akun (${
        contents.length - reencodedCount
      } zero re-encode).`,
    );
    this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());

    return {
      mode: opts.mode,
      actionMode,
      processedFilesCount: files.length,
      reencodedCount,
      scheduledCount,
      publishedCount,
      skippedDuplicateCount: 0,
      accountBreakdown,
      contents,
      jobs,
    };
  }

  async syncAccountDrive(
    accountId: string,
    opts?: { disableJitter?: boolean },
  ): Promise<ClipperIntakeResult & { account: ClipperAccount }> {
    const account = this.repo.getClipperAccount(accountId);
    if (!account) throw new Error(`Akun tidak ditemukan: ${accountId}`);
    if (this.syncingAccounts.has(accountId)) {
      throw new Error(`Sync untuk ${account.handle} sedang berjalan.`);
    }
    this.syncingAccounts.add(accountId);

    try {
      const folderUrl = account.driveFolderUrl.trim();
      if (!folderUrl) {
        throw new Error(`Folder Google Drive untuk ${account.handle} belum diisi.`);
      }
      const folderId = extractDriveFileId(folderUrl);
      if (!folderId) {
        throw new Error(`Format link folder Google Drive pada ${account.handle} tidak dikenali.`);
      }

      const token = await this.getFreshAccountDriveToken(account);
      if (!token) {
        const err = new Error(
          `Belum ada koneksi Google Drive untuk ${account.handle}. Hubungkan Master Google Drive di Pengaturan atau login Google di akun ini.`,
        ) as Error & { needsDriveScope?: boolean };
        err.needsDriveScope = true;
        throw err;
      }

      const files = await listGoogleDriveVideos(token, {
        folder: folderUrl,
        pageSize: 30,
        fetchFn: this.driveFetchFn,
      });
      const unprocessed = files.filter(
        (f) => !this.repo.isAccountDriveFileProcessed(account.id, f.id),
      );
      const skippedDuplicateCount = files.length - unprocessed.length;
      const batch = unprocessed
        .slice()
        .reverse()
        .slice(0, Math.max(1, account.maxPerSync));

      const existingItems = this.repo.listContentsByAccount(account.id, 300);
      const usedSlotKeys = new Set<string>();
      const usedDateCounts = new Map<string, number>();
      const contents: ContentItem[] = [];
      const jobs: PublishJob[] = [];
      let reencodedCount = 0;

      for (const file of batch) {
        const downloaded = await downloadGoogleDriveFile({
          fileId: file.id,
          destDir: this.orchestrator.mediaDir,
          preferredName: file.name,
          accessToken: token,
          fetchFn: this.driveFetchFn,
        });
        const asset = await this.orchestrator.registerUploadedVideo({
          filename: downloaded.filename,
          originalName: downloaded.originalName,
          mimeType: downloaded.mimeType,
        });
        const prepared = await this.prepareAssetForAccount(asset, account, {
          actionMode: 'schedule_slots',
          existingItems,
          usedSlotKeys,
          usedDateCounts,
          disableJitter: opts?.disableJitter,
        });
        if (prepared.reencoded) reencodedCount += 1;
        if (prepared.content) contents.push(prepared.content);
        jobs.push(...prepared.jobs);
        this.repo.markAccountDriveFileProcessed({
          accountId: account.id,
          driveFileId: file.id,
          folderId,
          filename: file.name,
          mediaAssetId: prepared.finalAsset.id,
          status: 'scheduled',
          processedAt: new Date().toISOString(),
        });
      }

      const summary =
        batch.length === 0
          ? skippedDuplicateCount > 0
            ? `Tidak ada video baru (${skippedDuplicateCount} sudah diproses).`
            : 'Folder kosong / belum ada video.'
          : `${batch.length} klip baru masuk jadwal slot (${batch.length - reencodedCount} zero re-encode${
              skippedDuplicateCount > 0 ? `, ${skippedDuplicateCount} duplikat dilewati` : ''
            }).`;

      const updatedAccount = this.repo.updateClipperAccount(account.id, {
        lastSyncedAt: new Date().toISOString(),
        lastSyncSummary: summary,
        lastSyncError: null,
      });
      this.repo.addLog(
        null,
        'ClipOps',
        'success',
        'clipper_drive_sync',
        `[${account.handle}] ${summary}`,
      );
      this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());

      return {
        account: updatedAccount,
        mode: 'single',
        actionMode: 'schedule_slots',
        processedFilesCount: batch.length,
        reencodedCount,
        scheduledCount: contents.length,
        publishedCount: 0,
        skippedDuplicateCount,
        accountBreakdown:
          contents.length > 0
            ? [{ accountId: account.id, handle: account.handle, platform: account.platform, count: contents.length }]
            : [],
        contents,
        jobs,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.repo.updateClipperAccount(account.id, {
        lastSyncedAt: new Date().toISOString(),
        lastSyncError: msg,
      });
      this.repo.addLog(null, 'ClipOps', 'warning', 'clipper_drive_sync_failed', `[${account.handle}] ${msg}`);
      this.orchestrator.emitEvent('state_sync', this.orchestrator.getSnapshot());
      throw err;
    } finally {
      this.syncingAccounts.delete(accountId);
    }
  }

  async syncAllActiveDrives(): Promise<{
    syncedAccounts: number;
    totalNewClips: number;
    errors: Array<{ accountId: string; handle: string; error: string }>;
  }> {
    const candidates = this.repo
      .listClipperAccounts()
      .filter((a) => !a.paused && Boolean(a.driveFolderUrl.trim()));
    let syncedAccounts = 0;
    let totalNewClips = 0;
    const errors: Array<{ accountId: string; handle: string; error: string }> = [];

    for (const acc of candidates) {
      try {
        const res = await this.syncAccountDrive(acc.id);
        syncedAccounts += 1;
        totalNewClips += res.processedFilesCount;
      } catch (err) {
        errors.push({
          accountId: acc.id,
          handle: acc.handle,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { syncedAccounts, totalNewClips, errors };
  }

  /** Called by StudioScheduler on every tick; never throws. */
  async syncDueAccountsIfNeeded(): Promise<void> {
    const candidates = this.repo
      .listClipperAccounts()
      .filter((a) => !a.paused && a.autoWatchEnabled && Boolean(a.driveFolderUrl.trim()));
    const now = Date.now();
    for (const acc of candidates) {
      if (this.syncingAccounts.has(acc.id)) continue;
      const intervalMs = Math.max(5, acc.checkIntervalMin) * 60_000;
      const lastMs = Math.max(
        this.lastAutoCheckByAccount.get(acc.id) ?? 0,
        acc.lastSyncedAt ? Date.parse(acc.lastSyncedAt) || 0 : 0,
      );
      if (now - lastMs < intervalMs) continue;
      this.lastAutoCheckByAccount.set(acc.id, now);
      try {
        await this.syncAccountDrive(acc.id);
      } catch (err) {
        console.warn(
          `[ClipperEngine] Auto-watch sync failed for ${acc.handle}:`,
          err instanceof Error ? err.message : err,
        );
      }
      // Sync at most 1 account per scheduler tick to keep RAM/CPU smooth on Fly.io
      break;
    }
  }
}
