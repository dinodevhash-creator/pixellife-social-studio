import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  FolderSync,
  History,
  KeyRound,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ClipperAccountWithMetrics,
  type ClipperProcessedDriveEntry,
  type DriveAuthSource,
  type GlobalOAuthAppsStatus,
  type PlatformId,
  type PublishMode,
} from '../../../shared/types';
import { api } from '../../lib/api';

interface Props {
  accounts: ClipperAccountWithMetrics[];
  oauthApps: GlobalOAuthAppsStatus;
  initialEditAccountId?: string | null;
  openCreateFormSignal?: number;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenSettings: () => void;
}

const SLOT_PRESETS: Array<{ label: string; slots: string[] }> = [
  { label: '1x/hari', slots: ['19:00'] },
  { label: '2x/hari', slots: ['12:00', '19:00'] },
  { label: '3x/hari', slots: ['09:00', '15:00', '20:00'] },
  { label: '4x/hari', slots: ['08:00', '12:00', '17:00', '21:00'] },
];

const TIMEZONE_OPTIONS = [
  { value: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta, UTC+7)' },
  { value: 'Asia/Makassar', label: 'WITA (Asia/Makassar, UTC+8)' },
  { value: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura, UTC+9)' },
  { value: 'Asia/Singapore', label: 'SGT (Asia/Singapore, UTC+8)' },
  { value: 'UTC', label: 'UTC (UTC+0)' },
];

const COLOR_SWATCHES = ['#DC2626', '#EA580C', '#0F172A', '#2563EB', '#059669', '#7C3AED', '#DB2777'];

export const AccountsManagerPanel: React.FC<Props> = ({
  accounts,
  oauthApps,
  initialEditAccountId,
  openCreateFormSignal,
  onRefresh,
  onNotify,
  onOpenSettings,
}) => {
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<PlatformId>('youtube_shorts');
  const [handle, setHandle] = useState('');
  const [externalAccountId, setExternalAccountId] = useState('');
  const [niche, setNiche] = useState('');
  const [colorTag, setColorTag] = useState('#DC2626');
  const [mode, setMode] = useState<PublishMode>('simulation');
  const [publishTarget, setPublishTarget] = useState<'direct' | 'inbox'>('direct');
  const [accessToken, setAccessToken] = useState('');
  const [postingSlots, setPostingSlots] = useState<string[]>(['09:00', '15:00', '20:00']);
  const [newSlotTime, setNewSlotTime] = useState('12:00');
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [jitterMinutes, setJitterMinutes] = useState(10);
  const [maxPostsPerDay, setMaxPostsPerDay] = useState(3);
  const [autoWatchEnabled, setAutoWatchEnabled] = useState(false);
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  const [driveAuthSource, setDriveAuthSource] = useState<DriveAuthSource>('master');
  const [checkIntervalMin, setCheckIntervalMin] = useState(15);
  const [maxPerSync, setMaxPerSync] = useState(5);
  const [autoFixVertical, setAutoFixVertical] = useState(true);
  const [titlePrefix, setTitlePrefix] = useState('');
  const [descriptionTemplate, setDescriptionTemplate] = useState('');
  const [briefHint, setBriefHint] = useState('');
  const [defaultHashtags, setDefaultHashtags] = useState('#shorts');
  const [ctaFooter, setCtaFooter] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthLoadingId, setOauthLoadingId] = useState<string | null>(null);
  const [historyAccountId, setHistoryAccountId] = useState<string | null>(null);
  const [historyFiles, setHistoryFiles] = useState<ClipperProcessedDriveEntry[]>([]);

  const loadAccountIntoForm = (acc: ClipperAccountWithMetrics) => {
    setEditingId(acc.id);
    setName(acc.name);
    setPlatform(acc.platform);
    setHandle(acc.handle);
    setExternalAccountId(acc.externalAccountId);
    setNiche(acc.niche);
    setColorTag(acc.colorTag);
    setMode(acc.mode);
    setPublishTarget(acc.publishTarget);
    setAccessToken('');
    setPostingSlots(acc.postingSlots);
    setTimezone(acc.timezone);
    setJitterMinutes(acc.jitterMinutes);
    setMaxPostsPerDay(acc.maxPostsPerDay);
    setAutoWatchEnabled(acc.autoWatchEnabled);
    setDriveFolderUrl(acc.driveFolderUrl);
    setDriveAuthSource(acc.driveAuthSource);
    setCheckIntervalMin(acc.checkIntervalMin);
    setMaxPerSync(acc.maxPerSync);
    setAutoFixVertical(acc.autoFixVertical);
    setTitlePrefix(acc.titlePrefix);
    setDescriptionTemplate(acc.descriptionTemplate || '');
    setBriefHint(acc.briefHint);
    setDefaultHashtags(acc.defaultHashtags);
    setCtaFooter(acc.ctaFooter);
    setError(null);
  };

  const openCreateForm = () => {
    setEditingId('new');
    setName('');
    setPlatform('youtube_shorts');
    setHandle('');
    setExternalAccountId('');
    setNiche('');
    setColorTag('#DC2626');
    setMode('simulation');
    setPublishTarget('direct');
    setAccessToken('');
    setPostingSlots(['09:00', '15:00', '20:00']);
    setTimezone('Asia/Jakarta');
    setJitterMinutes(10);
    setMaxPostsPerDay(3);
    setAutoWatchEnabled(false);
    setDriveFolderUrl('');
    setDriveAuthSource('master');
    setCheckIntervalMin(15);
    setMaxPerSync(5);
    setAutoFixVertical(true);
    setTitlePrefix('');
    setDescriptionTemplate('');
    setBriefHint('');
    setDefaultHashtags('#shorts');
    setCtaFooter('');
    setError(null);
  };

  useEffect(() => {
    if (initialEditAccountId) {
      const found = accounts.find((a) => a.id === initialEditAccountId);
      if (found) loadAccountIntoForm(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditAccountId]);

  useEffect(() => {
    if (openCreateFormSignal && openCreateFormSignal > 0) {
      openCreateForm();
    }
  }, [openCreateFormSignal]);

  const handleStartOAuth = async (targetPlatform: PlatformId, accountId: string) => {
    setOauthLoadingId(`${targetPlatform}-${accountId}`);
    try {
      const info = await api.getAccountOAuthStart(targetPlatform, {
        accountId,
        returnTo: 'accounts',
      });
      if (info.configured && info.authorizeUrl) {
        window.location.assign(info.authorizeUrl);
        return;
      }
      onNotify(
        `OAuth App untuk ${PLATFORM_META[targetPlatform].displayName} belum diisi. Atur Client ID & Secret di tab Pengaturan terlebih dahulu.`,
      );
      onOpenSettings();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulai OAuth.');
    } finally {
      setOauthLoadingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !handle.trim()) {
      setError('Nama channel dan @handle wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        platform,
        handle: handle.trim(),
        externalAccountId: externalAccountId.trim(),
        niche: niche.trim(),
        colorTag,
        mode,
        publishTarget,
        ...(accessToken.trim() ? { accessToken: accessToken.trim() } : {}),
        postingSlots,
        timezone,
        jitterMinutes,
        maxPostsPerDay,
        autoWatchEnabled,
        driveFolderUrl: driveFolderUrl.trim(),
        driveAuthSource,
        checkIntervalMin,
        maxPerSync,
        autoFixVertical,
        titlePrefix: titlePrefix.trim(),
        descriptionTemplate: descriptionTemplate.trim(),
        briefHint: briefHint.trim(),
        defaultHashtags: defaultHashtags.trim(),
        ctaFooter: ctaFooter.trim(),
      };

      if (editingId === 'new') {
        const { account } = await api.createClipperAccount(payload);
        onNotify(`Akun baru "${account.name}" (${account.handle}) berhasil ditambahkan!`);
      } else if (editingId) {
        const { account } = await api.updateClipperAccount(editingId, payload);
        onNotify(`Pengaturan "${account.handle}" berhasil disimpan!`);
      }
      setEditingId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (accountId: string) => {
    if (historyAccountId === accountId) {
      setHistoryAccountId(null);
      return;
    }
    setHistoryAccountId(accountId);
    const data = await api.getAccountDriveHistory(accountId);
    setHistoryFiles(data.files);
  };

  const addSlot = () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(newSlotTime)) return;
    if (postingSlots.includes(newSlotTime)) return;
    const next = [...postingSlots, newSlotTime].sort();
    setPostingSlots(next);
    if (maxPostsPerDay < next.length) setMaxPostsPerDay(next.length);
  };

  const removeSlot = (slot: string) => {
    if (postingSlots.length <= 1) return;
    setPostingSlots(postingSlots.filter((s) => s !== slot));
  };

  return (
    <div className="space-y-4">
      {/* Header + 1-Click OAuth Add Buttons */}
      <div className="ops-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Kelola Banyak Akun Klipper ({accounts.length})
          </h2>
          <p className="text-xs text-slate-500">
            Tambah akun YouTube Shorts, TikTok, IG Reels, atau platform lain tanpa batas — tiap akun
            punya OAuth, jadwal harian, folder Drive, dan template caption sendiri.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-oauth-add-youtube"
            type="button"
            disabled={oauthLoadingId === 'youtube_shorts-new'}
            onClick={() => void handleStartOAuth('youtube_shorts', 'new')}
            className="ops-btn ops-btn-primary text-xs"
          >
            {oauthLoadingId === 'youtube_shorts-new' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ExternalLink className="h-3.5 w-3.5" />
            )}
            <span>+ Login Channel YouTube</span>
          </button>

          <button
            id="btn-oauth-add-tiktok"
            type="button"
            disabled={oauthLoadingId === 'tiktok-new'}
            onClick={() => void handleStartOAuth('tiktok', 'new')}
            className="ops-btn ops-btn-dark text-xs"
          >
            {oauthLoadingId === 'tiktok-new' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ExternalLink className="h-3.5 w-3.5" />
            )}
            <span>+ Login Akun TikTok</span>
          </button>

          <button
            id="btn-manual-add-account"
            type="button"
            onClick={openCreateForm}
            className="ops-btn ops-btn-neutral text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Manual</span>
          </button>
        </div>
      </div>

      {/* Create / Edit Account Form */}
      {editingId && (
        <form
          id="form-clipper-account"
          onSubmit={handleSubmit}
          className="ops-card border-orange-300 p-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              {editingId === 'new' ? 'Tambah Akun Klipper Baru' : `Edit Akun: ${handle}`}
            </h3>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Identity */}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-bold text-slate-700">
              Nama Label Akun
              <input
                id="input-acc-name"
                type="text"
                required
                className="ops-input mt-1"
                placeholder="Mis. Klip Podcast #1"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className="text-xs font-bold text-slate-700">
              Platform
              <select
                id="select-acc-platform"
                className="ops-input mt-1"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PlatformId)}
              >
                {ALL_PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_META[p].displayName}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs font-bold text-slate-700">
              Handle / Username
              <input
                id="input-acc-handle"
                type="text"
                required
                className="ops-input mt-1"
                placeholder="@channel_klip"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
              />
            </label>

            <label className="text-xs font-bold text-slate-700">
              Niche / Grup (Opsional)
              <input
                id="input-acc-niche"
                type="text"
                className="ops-input mt-1"
                placeholder="Podcast / Gaming / Fakta"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
              />
            </label>
          </div>

          {/* Color Tag + Mode + Credentials */}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <span className="text-xs font-bold text-slate-700">Warna Label</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColorTag(c)}
                    className={`h-6 w-6 rounded-full border-2 ${
                      colorTag === c ? 'border-slate-900 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <label className="text-xs font-bold text-slate-700">
              Mode Upload
              <select
                className="ops-input mt-1"
                value={mode}
                onChange={(e) => setMode(e.target.value as PublishMode)}
              >
                <option value="live">Live API (Upload Nyata)</option>
                <option value="simulation">Simulasi (Uji Coba)</option>
              </select>
            </label>

            {platform === 'tiktok' ? (
              <label className="text-xs font-bold text-slate-700">
                Target TikTok
                <select
                  className="ops-input mt-1"
                  value={publishTarget}
                  onChange={(e) => setPublishTarget(e.target.value as 'direct' | 'inbox')}
                >
                  <option value="inbox">Inbox Draft (Aman)</option>
                  <option value="direct">Direct Post</option>
                </select>
              </label>
            ) : (
              <label className="text-xs font-bold text-slate-700">
                {PLATFORM_META[platform].accountIdLabel}
                <input
                  type="text"
                  className="ops-input mt-1"
                  placeholder="Otomatis terisi saat OAuth"
                  value={externalAccountId}
                  onChange={(e) => setExternalAccountId(e.target.value)}
                />
              </label>
            )}
          </div>

          {!PLATFORM_META[platform].oauthSupported && (
            <label className="mt-3 block text-xs font-bold text-slate-700">
              Access Token Platform (Disimpan Terenkripsi — kosongkan jika tidak ingin ubah)
              <input
                type="password"
                className="ops-input mt-1"
                placeholder="Tempel token API untuk mode Live..."
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
              />
            </label>
          )}

          {/* Consistent Daily Posting Slots */}
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Clock className="h-4 w-4 text-orange-600" />
                <span>Jadwal Slot Harian Konsisten</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {SLOT_PRESETS.map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setPostingSlots(pr.slots);
                      setMaxPostsPerDay(pr.slots.length);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-orange-500"
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {postingSlots.map((slot) => (
                <span
                  key={slot}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white"
                >
                  {slot}
                  {postingSlots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeSlot(slot)}
                      className="text-slate-300 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}

              <div className="flex items-center gap-1">
                <input
                  type="time"
                  className="ops-input w-auto py-1 text-xs"
                  value={newSlotTime}
                  onChange={(e) => setNewSlotTime(e.target.value)}
                />
                <button
                  type="button"
                  onClick={addSlot}
                  className="ops-btn ops-btn-neutral py-1 text-xs"
                >
                  + Jam
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <label className="text-xs font-bold text-slate-700">
                Zona Waktu
                <select
                  className="ops-input mt-1 text-xs"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold text-slate-700">
                Acak Jam Alami (Jitter)
                <select
                  className="ops-input mt-1 text-xs"
                  value={jitterMinutes}
                  onChange={(e) => setJitterMinutes(Number(e.target.value))}
                >
                  <option value={0}>Tepat waktu (±0 mnt)</option>
                  <option value={5}>Ringan (±5 mnt)</option>
                  <option value={10}>Natural (±10 mnt — Disarankan)</option>
                  <option value={20}>Acak Lebar (±20 mnt)</option>
                </select>
              </label>

              <label className="text-xs font-bold text-slate-700">
                Batas Maks. Upload / Hari
                <input
                  type="number"
                  min={1}
                  max={24}
                  className="ops-input mt-1 text-xs"
                  value={maxPostsPerDay}
                  onChange={(e) => setMaxPostsPerDay(Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            </div>
          </div>

          {/* Per-Account Google Drive Auto-Watch */}
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <FolderSync className="h-4 w-4 text-blue-600" />
                <span>Folder Google Drive Khusus Akun Ini (Opsional)</span>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={autoWatchEnabled}
                  onChange={(e) => setAutoWatchEnabled(e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>Auto-Watch ON</span>
              </label>
            </div>

            <input
              id="input-acc-drive-folder"
              type="url"
              className="ops-input mt-2 text-xs"
              placeholder="https://drive.google.com/drive/folders/... (folder stok klip akun ini)"
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Tip Pro: Taruh file <strong>Excel (.xlsx)</strong>, <strong>.csv</strong>, atau{' '}
              <strong>Google Sheet</strong> berisi kolom <code>filename, judul, deskripsi</code> di
              dalam folder Drive ini — otomatis dibaca &amp; dipasangkan saat Sync!
            </p>

            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="text-xs font-bold text-slate-700">
                Akses Google Drive
                <select
                  className="ops-input mt-1 text-xs"
                  value={driveAuthSource}
                  onChange={(e) => setDriveAuthSource(e.target.value as DriveAuthSource)}
                >
                  <option value="master">Master Google Drive (Bersama)</option>
                  <option value="self">Token Google Akun Ini Sendiri</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                Cek folder tiap
                <select
                  className="ops-input mt-1 text-xs"
                  value={checkIntervalMin}
                  onChange={(e) => setCheckIntervalMin(Number(e.target.value))}
                >
                  <option value={15}>15 menit</option>
                  <option value={30}>30 menit</option>
                  <option value={60}>60 menit</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-700">
                Maks. klip / sync
                <input
                  type="number"
                  min={1}
                  max={20}
                  className="ops-input mt-1 text-xs"
                  value={maxPerSync}
                  onChange={(e) => setMaxPerSync(Math.max(1, Number(e.target.value) || 1))}
                />
              </label>
            </div>
          </div>

          {/* Pre-Upload Metadata Template */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-700">
              Prefix Judul (Opsional)
              <input
                type="text"
                className="ops-input mt-1 text-xs"
                placeholder="Mis. [PODCAST] atau kosong"
                value={titlePrefix}
                onChange={(e) => setTitlePrefix(e.target.value)}
              />
            </label>
            <label className="text-xs font-bold text-slate-700">
              Hashtag Wajib Akun Ini
              <input
                type="text"
                className="ops-input mt-1 text-xs"
                placeholder="#shorts #podcast #klip"
                value={defaultHashtags}
                onChange={(e) => setDefaultHashtags(e.target.value)}
              />
            </label>
            <label className="text-xs font-bold text-slate-700 sm:col-span-2">
              Template Deskripsi Akun (Opsional — mendukung Spintax &amp; variabel)
              <textarea
                id="input-acc-desc-template"
                rows={2}
                className="ops-input mt-1 text-xs"
                placeholder="Contoh: {judul} — {Tonton sampai habis!|Bagian akhirnya paling pecah!|Setuju gak nih?}\n{cta}"
                value={descriptionTemplate}
                onChange={(e) => setDescriptionTemplate(e.target.value)}
              />
              <span className="mt-0.5 block text-[10px] font-medium text-slate-500">
                Variabel: <code>{'{judul}'}</code>, <code>{'{akun}'}</code>, <code>{'{niche}'}</code>,{' '}
                <code>{'{cta}'}</code> • Spintax: <code>{'{opsi A|opsi B|opsi C}'}</code> agar tiap
                video deskripsinya variatif!
              </span>
            </label>
            <label className="text-xs font-bold text-slate-700">
              Catatan / Gaya Caption (Opsional)
              <input
                type="text"
                className="ops-input mt-1 text-xs"
                placeholder="Tampil otomatis jika tanpa template custom"
                value={briefHint}
                onChange={(e) => setBriefHint(e.target.value)}
              />
            </label>
            <label className="text-xs font-bold text-slate-700">
              CTA Penutup (Opsional)
              <input
                type="text"
                className="ops-input mt-1 text-xs"
                placeholder="Subscribe untuk klip harian!"
                value={ctaFooter}
                onChange={(e) => setCtaFooter(e.target.value)}
              />
            </label>
          </div>

          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={autoFixVertical}
              onChange={(e) => setAutoFixVertical(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>
              <strong>Auto-rapikan 9:16 &amp; ≤59s jika belum sesuai</strong> (video yang sudah
              sesuai = <strong>0 re-encode</strong>)
            </span>
          </label>

          {error && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              id="btn-save-clipper-account"
              type="submit"
              disabled={saving}
              className="ops-btn ops-btn-primary text-xs"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{editingId === 'new' ? 'Simpan Akun Baru' : 'Simpan Perubahan'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="ops-btn ops-btn-neutral text-xs"
            >
              Batal
            </button>
          </div>
        </form>
      )}

      {/* Accounts List */}
      <div className="space-y-2.5">
        {accounts.map((acc) => {
          const meta = PLATFORM_META[acc.platform];
          const oauthConfigured =
            acc.platform === 'youtube_shorts'
              ? oauthApps.google.configured
              : acc.platform === 'tiktok'
                ? oauthApps.tiktok.configured
                : false;

          return (
            <div key={acc.id} className="ops-card p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                    style={{ backgroundColor: acc.colorTag || meta.accentColor }}
                  >
                    {meta.shortName}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-extrabold text-slate-900">{acc.name}</h3>
                      <span className="text-xs font-bold text-slate-500">{acc.handle}</span>
                      {acc.hasCredentials && acc.mode === 'live' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                          <ShieldCheck className="h-3 w-3" /> OAuth Live
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          {acc.mode === 'live' ? 'Perlu Login Token' : 'Simulasi'}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        Slot: <strong className="text-slate-700">{acc.postingSlots.join(', ')}</strong>{' '}
                        (±{acc.jitterMinutes}m, maks {acc.maxPostsPerDay}/hari)
                      </span>
                      <span>
                        Drive:{' '}
                        <strong className="text-slate-700">
                          {acc.driveFolderUrl
                            ? acc.autoWatchEnabled
                              ? `Auto-Watch (${acc.checkIntervalMin}m)`
                              : 'Manual'
                            : 'Belum diatur'}
                        </strong>
                      </span>
                      {acc.defaultHashtags && <span>Tag: {acc.defaultHashtags}</span>}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                  {meta.oauthSupported && (
                    <button
                      type="button"
                      disabled={oauthLoadingId === `${acc.platform}-${acc.id}`}
                      onClick={() => void handleStartOAuth(acc.platform, acc.id)}
                      className={`ops-btn py-1.5 text-xs ${
                        acc.hasCredentials ? 'ops-btn-neutral' : 'ops-btn-primary'
                      }`}
                    >
                      {oauthLoadingId === `${acc.platform}-${acc.id}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <KeyRound className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {acc.hasCredentials
                          ? 'Ganti Login'
                          : oauthConfigured
                            ? `Login ${meta.shortName}`
                            : 'Setup OAuth'}
                      </span>
                    </button>
                  )}

                  {acc.driveFolderUrl && (
                    <button
                      type="button"
                      onClick={() => void openHistory(acc.id)}
                      title="Riwayat anti-duplikat Drive akun ini"
                      className="ops-btn ops-btn-neutral px-2.5 py-1.5 text-xs"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => loadAccountIntoForm(acc)}
                    className="ops-btn ops-btn-neutral py-1.5 text-xs"
                  >
                    Edit
                  </button>

                  {accounts.length > 1 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteClipperAccount(acc.id);
                        onNotify(`Akun ${acc.handle} dihapus.`);
                        await onRefresh();
                      }}
                      className="ops-btn ops-btn-neutral px-2.5 py-1.5 text-xs text-rose-600 hover:border-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Per-account Drive Anti-Duplicate History */}
              {historyAccountId === acc.id && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="mb-1.5 font-bold text-slate-700">
                    Riwayat Anti-Duplikat Drive ({historyFiles.length} file)
                  </div>
                  {historyFiles.length === 0 ? (
                    <div className="text-slate-500">Belum ada file Drive yang diproses.</div>
                  ) : (
                    <ul className="max-h-40 space-y-1 overflow-y-auto">
                      {historyFiles.map((f) => (
                        <li
                          key={f.driveFileId}
                          className="flex items-center justify-between gap-2 rounded bg-white px-2 py-1 border border-slate-200"
                        >
                          <span className="truncate font-semibold text-slate-800">{f.filename}</span>
                          <button
                            type="button"
                            title="Reset agar bisa ditarik ulang"
                            onClick={async () => {
                              const r = await api.deleteAccountDriveHistory(acc.id, f.driveFileId);
                              setHistoryFiles(r.files);
                            }}
                            className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
