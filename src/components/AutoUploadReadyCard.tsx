import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderSync,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  UploadCloud,
  Zap,
} from 'lucide-react';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type AutoUploadActionMode,
  type AutoUploadConfig,
  type GoogleAuthStatus,
  type PlatformId,
  type ProcessedDriveFile,
} from '../../shared/types';
import { api } from '../lib/api';

interface Props {
  googleAuth: GoogleAuthStatus | null;
  googleAuthLoading: boolean;
  googleAuthConnecting: boolean;
  onConnectGoogleAuth: () => void;
  onRefreshGoogleAuth: () => Promise<void>;
}

const SPACING_OPTIONS = [1, 3, 6, 12, 24];
const INTERVAL_OPTIONS = [15, 30, 60];
const MAX_PER_SYNC_OPTIONS = [1, 3, 5];

const MODE_OPTIONS: Array<{
  id: AutoUploadActionMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'schedule_drip',
    label: 'Jadwal Berurutan',
    hint: 'Disarankan',
    icon: <CalendarClock className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'approval',
    label: 'Cek Dulu di Queue',
    hint: 'Review manual',
    icon: <CheckSquare className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'publish_now',
    label: 'Upload Langsung',
    hint: 'Tanpa jeda',
    icon: <Send className="h-3.5 w-3.5 shrink-0" />,
  },
];

function formatTime(iso: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AutoUploadReadyCard: React.FC<Props> = ({
  googleAuth,
  googleAuthLoading,
  googleAuthConnecting,
  onConnectGoogleAuth,
  onRefreshGoogleAuth,
}) => {
  const [config, setConfig] = useState<AutoUploadConfig | null>(null);
  const [processedFiles, setProcessedFiles] = useState<ProcessedDriveFile[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [standalone] = useState(api.isStandalone());

  // Editable form fields
  const [enabled, setEnabled] = useState(false);
  const [folderUrl, setFolderUrl] = useState('');
  const [platforms, setPlatforms] = useState<PlatformId[]>(['youtube_shorts']);
  const [actionMode, setActionMode] = useState<AutoUploadActionMode>('schedule_drip');
  const [spacingHours, setSpacingHours] = useState(6);
  const [intervalMin, setIntervalMin] = useState(15);
  const [maxPerSync, setMaxPerSync] = useState(3);
  const [autoFixVertical, setAutoFixVertical] = useState(true);
  const [briefHint, setBriefHint] = useState('');
  const [defaultHashtags, setDefaultHashtags] = useState('');
  const [ctaFooter, setCtaFooter] = useState('');

  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const applyConfig = (c: AutoUploadConfig) => {
    setConfig(c);
    setEnabled(c.enabled);
    setFolderUrl(c.driveFolderUrl);
    setPlatforms(c.platforms.length > 0 ? c.platforms : ['youtube_shorts']);
    setActionMode(c.actionMode);
    setSpacingHours(c.postSpacingHours);
    setIntervalMin(c.checkIntervalMin);
    setMaxPerSync(c.maxPerSync);
    setAutoFixVertical(c.autoFixVertical);
    setBriefHint(c.briefHint);
    setDefaultHashtags(c.defaultHashtags);
    setCtaFooter(c.ctaFooter);
  };

  const reload = async () => {
    try {
      const data = await api.getAutoUploadConfig();
      applyConfig(data.config);
      setProcessedFiles(data.processedFiles);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat pengaturan Auto-Upload.');
    }
  };

  useEffect(() => {
    if (!standalone) void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentPatch = (): Partial<AutoUploadConfig> => ({
    driveFolderUrl: folderUrl.trim(),
    platforms,
    actionMode,
    postSpacingHours: spacingHours,
    checkIntervalMin: intervalMin,
    maxPerSync,
    autoFixVertical,
    briefHint,
    defaultHashtags,
    ctaFooter,
  });

  const togglePlatform = (p: PlatformId) => {
    setPlatforms((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p],
    );
  };

  const handleSave = async (nextEnabled = enabled) => {
    setSaving(true);
    setMessage(null);
    try {
      const data = await api.saveAutoUploadConfig({ ...currentPatch(), enabled: nextEnabled });
      applyConfig(data.config);
      setProcessedFiles(data.processedFiles);
      setMessage({
        kind: 'success',
        text: data.config.enabled
          ? `Tersimpan! Auto-Watch ON — folder dicek tiap ${data.config.checkIntervalMin} menit.`
          : 'Pengaturan Auto-Upload tersimpan.',
      });
    } catch (err) {
      if (nextEnabled !== enabled) setEnabled(!nextEnabled);
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal menyimpan.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = () => {
    const next = !enabled;
    setEnabled(next);
    void handleSave(next);
  };

  const handleSyncNow = async () => {
    if (!folderUrl.trim()) {
      setMessage({ kind: 'error', text: 'Tempel link folder Google Drive terlebih dahulu.' });
      return;
    }
    setSyncing(true);
    setMessage(null);
    try {
      // Persist current form first so background sync uses the same settings
      await api.saveAutoUploadConfig({ ...currentPatch(), enabled });
      const result = await api.syncAutoUploadNow();
      applyConfig(result.config);
      setProcessedFiles(result.processedFiles);
      setMessage({
        kind: 'success',
        text: result.config.lastSyncSummary || `${result.processedCount} video diproses.`,
      });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Sync gagal.' });
      void reload();
    } finally {
      setSyncing(false);
    }
  };

  const handleBatchFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []).slice(0, 10);
    if (files.length === 0) return;
    setUploading(true);
    setMessage(null);
    try {
      const result = await api.batchUploadReadyVideos(files, currentPatch());
      const plain = result.processedCount - result.reencodedCount;
      const modeText =
        actionMode === 'schedule_drip'
          ? `dijadwalkan berurutan tiap ${spacingHours} jam`
          : actionMode === 'approval'
            ? 'masuk Approval Queue'
            : 'langsung diupload';
      setMessage({
        kind: 'success',
        text: `${result.processedCount} video ${modeText} (${plain} tanpa re-encode${
          result.reencodedCount > 0 ? `, ${result.reencodedCount} dirapikan 9:16/≤59s` : ''
        }).`,
      });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Batch upload gagal.' });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetHistory = async (driveFileId: string) => {
    try {
      const data = await api.deleteProcessedDriveFile(driveFileId);
      setProcessedFiles(data.processedFiles);
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal reset riwayat.' });
    }
  };

  const busy = saving || syncing || uploading;

  return (
    <div id="card-auto-upload-ready" className="pixel-panel border-[#2B2118] bg-[#FFFDF7] p-4">
      {/* Header */}
      <div className="flex flex-col gap-2 border-b-2 border-[#E5D7C0] pb-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <UploadCloud className="h-4 w-4 shrink-0 text-[#3B7A57]" />
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Auto-Upload Konten Siap Tayang
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#685544]">
            Video sudah jadi? Tidak perlu produksi ulang — sistem hanya melakukan{' '}
            <strong>persiapan sebelum upload</strong> (cek format, judul, caption, hashtag &amp;
            jadwal) lalu upload otomatis.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1 rounded border border-[#3B7A57] bg-[#E6F4EC] px-2 py-0.5 text-[10px] font-extrabold text-[#235339]">
          <Zap className="h-3 w-3" /> Pre-Upload Prep Only
        </span>
      </div>

      {standalone && (
        <div className="mt-3 flex items-start gap-2 rounded border-2 border-[#D96B27] bg-[#FFF4E5] px-3 py-2 text-xs font-semibold text-[#7C3A12]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Mode demo statis: Auto-Upload hanya aktif di Full-Stack Server (Fly.io). Buka
            pixellife-social-studio-dino.fly.dev untuk memakai fitur ini.
          </span>
        </div>
      )}
      {loadError && !standalone && (
        <div className="mt-3 flex items-start gap-2 rounded border-2 border-[#C84B31] bg-[#FDECE8] px-3 py-2 text-xs font-semibold text-[#9A3412]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Sumber 1: Google Drive Auto-Watch */}
      <div className="mt-3 rounded border-2 border-[#D9CBB5] bg-[#FBF7EF] p-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#2B2118]">
            <FolderSync className="h-4 w-4 shrink-0 text-[#1E5F8A]" />
            <span>Sumber 1 — Auto-Watch Folder Google Drive</span>
          </div>
          <button
            id="toggle-auto-upload-enabled"
            type="button"
            disabled={busy || standalone}
            onClick={handleToggleEnabled}
            className={`inline-flex w-fit items-center gap-1.5 rounded border-2 px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
              enabled
                ? 'border-[#3B7A57] bg-[#3B7A57] text-white'
                : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
            }`}
          >
            <span
              className={`inline-block h-2 w-2 rounded-full ${enabled ? 'bg-white' : 'bg-[#C9B79C]'}`}
            />
            Auto-Watch {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <input
          id="input-auto-upload-folder"
          type="url"
          className="pixel-input mt-2"
          placeholder="https://drive.google.com/drive/folders/... (folder berisi video siap tayang)"
          value={folderUrl}
          onChange={(e) => setFolderUrl(e.target.value)}
        />

        {/* Google auth strip */}
        <div
          className={`mt-2 flex flex-col gap-2 rounded border px-2.5 py-2 text-[11px] sm:flex-row sm:items-center sm:justify-between ${
            googleAuth?.driveConnected
              ? 'border-[#3B7A57] bg-[#E6F4EC] text-[#1F4A33]'
              : 'border-[#D9CBB5] bg-[#F7F0E3] text-[#4F3F32]'
          }`}
        >
          <div className="flex min-w-0 items-start gap-1.5 sm:items-center">
            {googleAuth?.driveConnected ? (
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3B7A57] sm:mt-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D96B27] sm:mt-0" />
            )}
            <span className="font-semibold leading-snug">
              {!googleAuth
                ? 'Memeriksa izin Google Drive...'
                : googleAuth.driveConnected
                  ? `Izin Google Drive aktif${googleAuth.youtubeHandle ? ` • ${googleAuth.youtubeHandle}` : ''}`
                  : 'Auto-Watch butuh izin Google Drive (baca saja) — login 1 klik.'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 sm:shrink-0">
            {googleAuth && !googleAuth.driveConnected && (
              <button
                id="btn-auto-upload-google-auth"
                type="button"
                disabled={googleAuthConnecting}
                onClick={onConnectGoogleAuth}
                className="pixel-btn pixel-btn-primary flex-1 justify-center py-1 text-[11px] sm:flex-none"
              >
                {googleAuthConnecting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ExternalLink className="h-3 w-3" />
                )}
                <span>{googleAuth.hasToken ? 'Aktifkan Izin Drive' : 'Hubungkan Google'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={googleAuthLoading}
              onClick={() => void onRefreshGoogleAuth()}
              title="Cek ulang status Google Auth"
              className="pixel-btn pixel-btn-neutral px-2 py-1 text-[11px]"
            >
              <RefreshCw className={`h-3 w-3 ${googleAuthLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-[11px] font-bold text-[#2B2118]">
            Cek folder tiap
            <select
              className="pixel-input mt-1 py-1 text-xs"
              value={intervalMin}
              onChange={(e) => setIntervalMin(Number(e.target.value))}
            >
              {INTERVAL_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} menit
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] font-bold text-[#2B2118]">
            Maks. video / sync
            <select
              className="pixel-input mt-1 py-1 text-xs"
              value={maxPerSync}
              onChange={(e) => setMaxPerSync(Number(e.target.value))}
            >
              {MAX_PER_SYNC_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n} video
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          id="btn-auto-upload-sync"
          type="button"
          disabled={busy || standalone}
          onClick={() => void handleSyncNow()}
          className="pixel-btn pixel-btn-primary mt-2.5 w-full justify-center py-2 text-xs"
        >
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderSync className="h-4 w-4" />}
          <span>{syncing ? 'Mengecek folder & menyiapkan video...' : 'Sync & Siapkan Sekarang'}</span>
        </button>
      </div>

      {/* Sumber 2: Batch local upload */}
      <div className="mt-3 rounded border-2 border-[#D9CBB5] bg-[#FBF7EF] p-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#2B2118]">
          <UploadCloud className="h-4 w-4 shrink-0 text-[#D96B27]" />
          <span>Sumber 2 — Batch Upload Video dari HP / PC (1–10 file)</span>
        </div>
        <input
          ref={fileInputRef}
          id="input-batch-ready-files"
          type="file"
          multiple
          accept="video/mp4,video/quicktime,video/webm"
          className="hidden"
          onChange={(e) => void handleBatchFiles(e.target.files)}
        />
        <button
          id="btn-batch-upload-ready"
          type="button"
          disabled={busy || standalone}
          onClick={() => fileInputRef.current?.click()}
          className="pixel-btn pixel-btn-neutral mt-2 w-full justify-center py-2 text-xs"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
          <span>{uploading ? 'Mengunggah & menyiapkan...' : 'Pilih 1–10 Video Siap Tayang'}</span>
        </button>
      </div>

      {/* Pre-upload prep settings */}
      <div className="mt-3">
        <div className="mb-1.5 text-xs font-bold text-[#2B2118]">
          Persiapan Sebelum Upload (Metadata &amp; Jadwal)
        </div>

        <label className="mb-1 block text-[11px] font-bold text-[#4F3F32]">
          Target Platform ({platforms.length})
        </label>
        <div className="flex flex-wrap gap-1.5">
          {ALL_PLATFORMS.map((p) => {
            const selected = platforms.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => togglePlatform(p)}
                className={`rounded border-2 px-2 py-0.5 text-[11px] font-bold transition-colors ${
                  selected
                    ? 'border-[#2B2118] bg-[#2B2118] text-[#FFFDF7]'
                    : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
                }`}
              >
                {PLATFORM_META[p].displayName}
              </button>
            );
          })}
        </div>

        <label className="mb-1 mt-2.5 block text-[11px] font-bold text-[#4F3F32]">
          Cara Upload
        </label>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          {MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              id={`auto-mode-${m.id}`}
              type="button"
              onClick={() => setActionMode(m.id)}
              className={`flex items-center justify-between gap-1 rounded border-2 px-2 py-1.5 text-left text-[11px] font-extrabold transition-colors sm:flex-col sm:items-start ${
                actionMode === m.id
                  ? 'border-[#2B2118] bg-[#FDEBD3] text-[#2B2118]'
                  : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
              }`}
            >
              <span className="flex items-center gap-1">
                {m.icon}
                {m.label}
              </span>
              <span className="text-[10px] font-semibold opacity-75">{m.hint}</span>
            </button>
          ))}
        </div>

        {actionMode !== 'publish_now' && (
          <label className="mt-2.5 block text-[11px] font-bold text-[#4F3F32]">
            Jeda antar video
            <select
              id="select-auto-upload-spacing"
              className="pixel-input mt-1 py-1 text-xs"
              value={spacingHours}
              onChange={(e) => setSpacingHours(Number(e.target.value))}
            >
              {SPACING_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  Tiap {h} jam
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block text-[11px] font-bold text-[#4F3F32] sm:col-span-2">
            Brief Gaya Caption (Opsional)
            <input
              id="input-auto-upload-brief"
              type="text"
              className="pixel-input mt-1 text-xs"
              placeholder="Contoh: santai, lucu, ajak komentar"
              value={briefHint}
              onChange={(e) => setBriefHint(e.target.value)}
            />
          </label>
          <label className="block text-[11px] font-bold text-[#4F3F32]">
            Hashtag Wajib
            <input
              id="input-auto-upload-hashtags"
              type="text"
              className="pixel-input mt-1 text-xs"
              placeholder="#shorts #tips"
              value={defaultHashtags}
              onChange={(e) => setDefaultHashtags(e.target.value)}
            />
          </label>
          <label className="block text-[11px] font-bold text-[#4F3F32]">
            CTA Penutup (Opsional)
            <input
              id="input-auto-upload-cta"
              type="text"
              className="pixel-input mt-1 text-xs"
              placeholder="Follow untuk tips harian!"
              value={ctaFooter}
              onChange={(e) => setCtaFooter(e.target.value)}
            />
          </label>
        </div>

        <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-2.5 py-2">
          <input
            type="checkbox"
            checked={autoFixVertical}
            onChange={(e) => setAutoFixVertical(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#3B7A57]"
          />
          <span className="min-w-0 text-[11px] leading-snug text-[#4F3F32]">
            <span className="font-bold text-[#2B2118]">
              Auto-rapikan 9:16 &amp; ≤59s hanya jika belum sesuai
            </span>
            <br />
            Video yang sudah 9:16 &amp; ≤59s langsung pakai file asli tanpa re-encode!
          </span>
        </label>

        <button
          id="btn-save-auto-upload"
          type="button"
          disabled={busy || standalone}
          onClick={() => void handleSave()}
          className="pixel-btn pixel-btn-neutral mt-2.5 w-full justify-center py-2 text-xs"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          <span>Simpan Pengaturan Auto-Upload</span>
        </button>
      </div>

      {message && (
        <div
          id="auto-upload-message"
          className={`mt-3 flex items-start gap-2 rounded border-2 px-3 py-2 text-xs font-semibold ${
            message.kind === 'success'
              ? 'border-[#3B7A57] bg-[#E6F4EC] text-[#1F4A33]'
              : 'border-[#C84B31] bg-[#FDECE8] text-[#9A3412]'
          }`}
        >
          {message.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="min-w-0 break-words">{message.text}</span>
        </div>
      )}

      {/* Last sync status + history */}
      {config && (
        <div className="mt-3 rounded border-2 border-dashed border-[#D9CBB5] px-3 py-2 text-[11px] text-[#4F3F32]">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-bold text-[#2B2118]">
              Sync terakhir: {formatTime(config.lastSyncAt)}
            </span>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex w-fit items-center gap-1 font-bold text-[#1E5F8A] hover:underline"
            >
              <History className="h-3 w-3" />
              Riwayat anti-duplikat ({processedFiles.length})
              {showHistory ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
          {config.lastSyncError ? (
            <div className="mt-1 break-words text-[#9A3412]">⚠ {config.lastSyncError}</div>
          ) : config.lastSyncSummary ? (
            <div className="mt-1 break-words">{config.lastSyncSummary}</div>
          ) : (
            <div className="mt-1 text-[#8C7865]">Belum pernah sync.</div>
          )}

          {showHistory && (
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
              {processedFiles.length === 0 && (
                <li className="text-[#8C7865]">Belum ada file Drive yang diproses.</li>
              )}
              {processedFiles.map((f) => (
                <li
                  key={f.driveFileId}
                  className="flex items-center justify-between gap-2 rounded bg-[#F7F0E3] px-2 py-1"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#2B2118]">{f.filename}</div>
                    <div className="text-[10px] text-[#8C7865]">
                      {f.status} • {formatTime(f.processedAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    title="Hapus dari riwayat agar bisa diproses ulang"
                    onClick={() => void handleResetHistory(f.driveFileId)}
                    className="shrink-0 rounded border border-[#D9CBB5] p-1 text-[#685544] hover:border-[#2B2118]"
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
};
