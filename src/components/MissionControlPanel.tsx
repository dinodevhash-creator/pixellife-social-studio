import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  Rocket,
  Save,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  UploadCloud,
  Video,
} from 'lucide-react';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type BrandProfile,
  type GoogleAuthStatus,
  type PlatformId,
  type QuickProduceActionMode,
  type QuickProduceResponse,
} from '../../shared/types';
import { api } from '../lib/api';
import { AutoUploadReadyCard } from './AutoUploadReadyCard';

interface Props {
  brand: BrandProfile;
  logs: ActivityLog[];
  pipelineRunning: boolean;
  googleAuth: GoogleAuthStatus | null;
  googleAuthLoading: boolean;
  onRefreshGoogleAuth: () => Promise<void>;
  onSaveBrand: (patch: Partial<BrandProfile>) => Promise<void>;
  onRunCustomCycle: (platforms: PlatformId[], topicHint: string) => Promise<void>;
  onQuickProduce: (opts: {
    prompt: string;
    driveUrl?: string;
    platforms?: PlatformId[];
    actionMode?: QuickProduceActionMode;
    autoConvert916?: boolean;
  }) => Promise<QuickProduceResponse>;
  onOpenSettings?: () => void;
}

const QUICK_PROMPT_PRESETS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Tips Edukasi 30s',
    prompt:
      'Buat video tips praktis 30 detik yang edukatif dan mudah dipahami untuk anak muda aktif, fokus ke 3 trik cepat yang langsung bisa dicoba hari ini.',
  },
  {
    label: 'Review / Showcase',
    prompt:
      'Buat video review & showcase singkat dengan gaya energik dan persuasif untuk Gen-Z, langsung tunjukkan hasil utama di 3 detik pertama.',
  },
  {
    label: 'Storytelling Santai',
    prompt:
      'Buat video storytelling santai dan hangat di balik layar untuk pekerja muda, relatable dengan rutinitas harian lalu akhiri dengan ajakan komentar.',
  },
  {
    label: 'Promo Singkat',
    prompt:
      'Buat video promo singkat yang menarik perhatian pemilik UMKM & kreator digital dengan hook kuat, manfaat jelas, dan CTA langsung.',
  },
];

function detectDriveUrlKind(raw: string): 'empty' | 'folder' | 'file' | 'invalid' {
  const t = raw.trim();
  if (!t) return 'empty';
  if (/\/folders\/[a-zA-Z0-9_-]{10,}/.test(t)) return 'folder';
  if (
    /\/(?:file\/d|d)\/[a-zA-Z0-9_-]{10,}/.test(t) ||
    /[?&]id=[a-zA-Z0-9_-]{10,}/.test(t) ||
    /^[a-zA-Z0-9_-]{15,}$/.test(t)
  ) {
    return 'file';
  }
  return 'invalid';
}

export const MissionControlPanel: React.FC<Props> = ({
  brand,
  logs,
  pipelineRunning,
  googleAuth,
  googleAuthLoading,
  onRefreshGoogleAuth,
  onSaveBrand,
  onRunCustomCycle,
  onQuickProduce,
  onOpenSettings,
}) => {
  // 1-Click Quick Produce state
  const [quickPrompt, setQuickPrompt] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [actionMode, setActionMode] = useState<QuickProduceActionMode>('approval');
  const [autoConvert916, setAutoConvert916] = useState(true);
  const [quickRunning, setQuickRunning] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [googleAuthConnecting, setGoogleAuthConnecting] = useState(false);
  const [missionMode, setMissionMode] = useState<'auto_upload' | 'quick_produce'>('auto_upload');

  const handleConnectGoogleAuth = async () => {
    setGoogleAuthConnecting(true);
    setQuickError(null);
    try {
      const info = await api.getOAuthStart('google', 'mission');
      if (info.configured && info.authorizeUrl) {
        window.location.assign(info.authorizeUrl);
        return;
      }
      if (onOpenSettings) {
        onOpenSettings();
      } else {
        setQuickError(
          'Client ID & Secret Google OAuth belum diatur. Buka tab Settings → Google Auth untuk mengisinya.',
        );
      }
    } catch (err) {
      setQuickError(
        err instanceof Error ? err.message : 'Gagal memulai Google Auth. Coba lagi.',
      );
    } finally {
      setGoogleAuthConnecting(false);
    }
  };

  // Collapsible manual Brand Persona form state
  const [showManualBrand, setShowManualBrand] = useState(false);
  const [name, setName] = useState(brand.name);
  const [handle, setHandle] = useState(brand.handle);
  const [niche, setNiche] = useState(brand.niche);
  const [targetAudience, setTargetAudience] = useState(brand.targetAudience);
  const [toneOfVoice, setToneOfVoice] = useState(brand.toneOfVoice);
  const [language, setLanguage] = useState<'id' | 'en'>(brand.language);
  const [pillarsText, setPillarsText] = useState(brand.contentPillars.join(', '));
  const [activePlatforms, setActivePlatforms] = useState<PlatformId[]>(brand.activePlatforms);
  const [autoApprove, setAutoApprove] = useState(brand.autoApprove);
  const [autoReply, setAutoReply] = useState(brand.autoReply);
  const [topicHint, setTopicHint] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(brand.name);
    setHandle(brand.handle);
    setNiche(brand.niche);
    setTargetAudience(brand.targetAudience);
    setToneOfVoice(brand.toneOfVoice);
    setLanguage(brand.language);
    setPillarsText(brand.contentPillars.join(', '));
    setActivePlatforms(brand.activePlatforms);
    setAutoApprove(brand.autoApprove);
    setAutoReply(brand.autoReply);
  }, [brand]);

  const togglePlatform = (p: PlatformId) => {
    setActivePlatforms((prev) =>
      prev.includes(p)
        ? prev.length > 1
          ? prev.filter((x) => x !== p)
          : prev
        : [...prev, p],
    );
  };

  const driveKind = detectDriveUrlKind(driveUrl);

  const handleQuickProduceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);

    if (quickPrompt.trim().length < 3) {
      setQuickError('Tulis prompt singkat (atau klik salah satu preset di atas) terlebih dahulu.');
      return;
    }
    if (driveKind === 'invalid') {
      setQuickError(
        'Format link Google Drive tidak valid. Gunakan link file (drive.google.com/file/d/...) atau link folder (drive.google.com/drive/folders/...).',
      );
      return;
    }

    setQuickRunning(true);
    try {
      await onQuickProduce({
        prompt: quickPrompt.trim(),
        driveUrl: driveUrl.trim() || undefined,
        platforms: activePlatforms,
        actionMode,
        autoConvert916,
      });
    } catch (err) {
      setQuickError(err instanceof Error ? err.message : 'Produksi 1-Klik gagal.');
    } finally {
      setQuickRunning(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const contentPillars = pillarsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveBrand({
        name,
        handle,
        niche,
        targetAudience,
        toneOfVoice,
        language,
        contentPillars: contentPillars.length > 0 ? contentPillars : [niche],
        activePlatforms,
        autoApprove,
        autoReply,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const isBusy = quickRunning || pipelineRunning;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Column: Auto-Upload / 1-Click Quick Produce + Collapsible Brand Persona */}
      <div className="space-y-4 lg:col-span-7">
        {/* Mode switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded border-2 border-[#2B2118] bg-[#F7F0E3] p-1">
          <button
            id="tab-mission-auto-upload"
            type="button"
            onClick={() => setMissionMode('auto_upload')}
            className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[11px] font-extrabold transition-colors sm:text-xs ${
              missionMode === 'auto_upload'
                ? 'bg-[#2B2118] text-[#FFFDF7]'
                : 'text-[#685544] hover:bg-[#FDEBD3]'
            }`}
          >
            <UploadCloud className="h-3.5 w-3.5 shrink-0" />
            <span>Auto-Upload Siap Tayang</span>
          </button>
          <button
            id="tab-mission-quick-produce"
            type="button"
            onClick={() => setMissionMode('quick_produce')}
            className={`flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[11px] font-extrabold transition-colors sm:text-xs ${
              missionMode === 'quick_produce'
                ? 'bg-[#2B2118] text-[#FFFDF7]'
                : 'text-[#685544] hover:bg-[#FDEBD3]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Produksi 1-Klik (AI)</span>
          </button>
        </div>

        {missionMode === 'auto_upload' && (
          <AutoUploadReadyCard
            googleAuth={googleAuth}
            googleAuthLoading={googleAuthLoading}
            googleAuthConnecting={googleAuthConnecting}
            onConnectGoogleAuth={() => void handleConnectGoogleAuth()}
            onRefreshGoogleAuth={onRefreshGoogleAuth}
          />
        )}

        {/* Hero Card: 1-Click Prompt + Google Drive Link */}
        {missionMode === 'quick_produce' && (
        <form
          onSubmit={handleQuickProduceSubmit}
          className="pixel-panel border-[#2B2118] bg-[#FFFDF7] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 shrink-0 text-[#D96B27]" />
                <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                  Produksi 1-Klik — Prompt &amp; Link Google Drive
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#685544]">
                Cukup tulis 1 prompt bebas + tempel link file/folder Google Drive → AI langsung isi
                Brand Persona, olah video, dan produksi konten ke platform pilihan Anda.
              </p>
            </div>
            <span className="rounded border border-[#2B2118] bg-[#FDEBD3] px-2 py-0.5 text-[11px] font-extrabold text-[#2B2118]">
              {brand.handle}
            </span>
          </div>

          {/* 1. Free-text Prompt + Presets */}
          <div className="mt-3">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
              <label
                htmlFor="input-quick-prompt"
                className="text-xs font-bold text-[#2B2118]"
              >
                1. Prompt Bebas (Gaya Brand + Topik Video)
              </label>
              <span className="text-[11px] font-semibold text-[#8C7865]">
                Auto-isi Niche, Audiens &amp; Tone
              </span>
            </div>

            <textarea
              id="input-quick-prompt"
              rows={3}
              className="pixel-input min-h-[78px] resize-y"
              placeholder="Contoh: Bikin konten Shorts edukasi produktivitas yang santai dan lucu untuk pekerja muda, highlight 3 trik cepat dari video Drive ini..."
              value={quickPrompt}
              onChange={(e) => {
                setQuickPrompt(e.target.value);
                if (quickError) setQuickError(null);
              }}
            />

            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_PROMPT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setQuickPrompt(preset.prompt);
                    setQuickError(null);
                  }}
                  className="rounded border border-[#C9B79C] bg-[#F7F0E3] px-2 py-0.5 text-[11px] font-bold text-[#4F3F32] transition-colors hover:border-[#2B2118] hover:bg-[#FDEBD3] hover:text-[#2B2118]"
                >
                  + {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Google Drive File / Folder Link */}
          <div className="mt-3">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
              <label
                htmlFor="input-quick-drive-url"
                className="flex items-center gap-1 text-xs font-bold text-[#2B2118]"
              >
                <HardDrive className="h-3.5 w-3.5 text-[#3B7A57]" />
                <span>2. Link File atau Folder Google Drive (Opsional)</span>
              </label>

              {driveKind === 'file' && (
                <span className="inline-flex items-center gap-1 rounded border border-[#3B7A57] bg-[#E6F4EC] px-2 py-0.5 text-[10px] font-extrabold text-[#235339]">
                  <Video className="h-3 w-3" /> Link File Video (Publik / OAuth)
                </span>
              )}
              {driveKind === 'folder' && (
                <span className="inline-flex items-center gap-1 rounded border border-[#1E5F8A] bg-[#E6F0F8] px-2 py-0.5 text-[10px] font-extrabold text-[#154566]">
                  <FolderOpen className="h-3 w-3" /> Link Folder (Ambil Video Terbaru via OAuth)
                </span>
              )}
              {driveKind === 'invalid' && (
                <span className="inline-flex items-center gap-1 rounded border border-[#C84B31] bg-[#FDECE8] px-2 py-0.5 text-[10px] font-extrabold text-[#9A3412]">
                  <AlertCircle className="h-3 w-3" /> Format link Drive belum dikenali
                </span>
              )}
              {driveKind === 'empty' && (
                <span className="text-[10px] font-semibold text-[#8C7865]">
                  Kosong = Auto-Render MP4 9:16 (Sora)
                </span>
              )}
            </div>

            <input
              id="input-quick-drive-url"
              type="url"
              className="pixel-input"
              placeholder="https://drive.google.com/file/d/.../view  atau  https://drive.google.com/drive/folders/..."
              value={driveUrl}
              onChange={(e) => {
                setDriveUrl(e.target.value);
                if (quickError) setQuickError(null);
              }}
            />

            {/* 1-Click Google Auth (Drive & YouTube) Status Bar */}
            <div
              id="mission-google-auth-bar"
              className={`mt-2 flex flex-col gap-2 rounded border-2 px-3 py-2.5 text-[11px] sm:flex-row sm:items-center sm:justify-between ${
                googleAuth?.driveConnected
                  ? 'border-[#3B7A57] bg-[#E6F4EC] text-[#1F4A33]'
                  : googleAuth?.apiDisabled
                    ? 'border-[#D96B27] bg-[#FFF4E5] text-[#7C3A12]'
                    : 'border-[#D9CBB5] bg-[#F7F0E3] text-[#4F3F32]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center">
                {googleAuth?.driveConnected ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3B7A57] sm:mt-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D96B27] sm:mt-0" />
                )}
                <div className="min-w-0 leading-snug">
                  {!googleAuth ? (
                    <span className="font-semibold">Memeriksa status Google Auth (Drive &amp; YouTube)...</span>
                  ) : googleAuth.driveConnected ? (
                    <div className="font-bold">
                      Google Auth Aktif (Drive &amp; YouTube)
                      {googleAuth.accountEmail
                        ? ` • ${googleAuth.accountEmail}`
                        : googleAuth.youtubeHandle
                          ? ` • ${googleAuth.youtubeHandle}`
                          : ''}
                    </div>
                  ) : googleAuth.apiDisabled ? (
                    <div>
                      <span className="font-bold">Google Drive API belum aktif di GCP.</span>{' '}
                      Aktifkan di Google Cloud Console lalu klik Cek Ulang.
                    </div>
                  ) : googleAuth.oauthConfigured ? (
                    <div>
                      <span className="font-bold">
                        {googleAuth.hasToken
                          ? 'Izin Google Drive belum aktif pada akun Google Anda.'
                          : 'Google Auth belum terhubung.'}
                      </span>{' '}
                      Login 1 klik untuk akses link folder &amp; file privat Google Drive.
                    </div>
                  ) : (
                    <div>
                      <span className="font-bold">Google OAuth belum dikonfigurasi.</span> Link
                      file publik (<em>Anyone with the link</em>) tetap bisa dipakai, atau atur
                      Client ID di Settings.
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                {googleAuth?.apiDisabled && googleAuth.apiEnableUrl && (
                  <a
                    href={googleAuth.apiEnableUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pixel-btn pixel-btn-primary flex-1 justify-center py-1.5 text-[11px] sm:flex-none"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Aktifkan Drive API</span>
                  </a>
                )}

                {googleAuth?.oauthConfigured && !googleAuth.apiDisabled && (
                  <button
                    id="btn-mission-google-auth"
                    type="button"
                    disabled={googleAuthConnecting}
                    onClick={() => void handleConnectGoogleAuth()}
                    className={`pixel-btn flex-1 justify-center py-1.5 text-[11px] sm:flex-none ${
                      googleAuth.driveConnected ? 'pixel-btn-neutral' : 'pixel-btn-primary'
                    }`}
                  >
                    {googleAuthConnecting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3 w-3" />
                    )}
                    <span>
                      {googleAuthConnecting
                        ? 'Membuka Google...'
                        : googleAuth.driveConnected
                          ? 'Ganti Akun'
                          : googleAuth.hasToken
                            ? 'Aktifkan Izin Google Drive'
                            : 'Hubungkan Google Auth'}
                    </span>
                  </button>
                )}

                {googleAuth && !googleAuth.oauthConfigured && onOpenSettings && (
                  <button
                    id="btn-mission-google-auth"
                    type="button"
                    onClick={onOpenSettings}
                    className="pixel-btn pixel-btn-neutral flex-1 justify-center py-1.5 text-[11px] sm:flex-none"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Setup Google Auth</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={googleAuthLoading}
                  onClick={() => void onRefreshGoogleAuth()}
                  title="Cek ulang status Google Auth"
                  className="pixel-btn pixel-btn-neutral px-2 py-1.5 text-[11px]"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${googleAuthLoading ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* 3. Target Platforms */}
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-bold text-[#2B2118]">
              3. Target Platform ({activePlatforms.length} dipilih)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_PLATFORMS.map((p) => {
                const selected = activePlatforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePlatform(p)}
                    className={`rounded border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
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
          </div>

          {/* 4. Action Mode & FFmpeg Auto-Format */}
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                4. Tujuan Setelah Produksi
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  id="mode-approval"
                  type="button"
                  onClick={() => setActionMode('approval')}
                  className={`flex items-center justify-center gap-1 rounded border-2 px-2 py-1.5 text-[11px] font-extrabold transition-colors ${
                    actionMode === 'approval'
                      ? 'border-[#2B2118] bg-[#FDEBD3] text-[#2B2118]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5 shrink-0" />
                  <span>Queue</span>
                </button>
                <button
                  id="mode-schedule"
                  type="button"
                  onClick={() => setActionMode('schedule')}
                  className={`flex items-center justify-center gap-1 rounded border-2 px-2 py-1.5 text-[11px] font-extrabold transition-colors ${
                    actionMode === 'schedule'
                      ? 'border-[#2B2118] bg-[#E6F0F8] text-[#154566]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
                  }`}
                >
                  <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                  <span>Jadwal</span>
                </button>
                <button
                  id="mode-publish-now"
                  type="button"
                  onClick={() => setActionMode('publish_now')}
                  className={`flex items-center justify-center gap-1 rounded border-2 px-2 py-1.5 text-[11px] font-extrabold transition-colors ${
                    actionMode === 'publish_now'
                      ? 'border-[#2B2118] bg-[#E6F4EC] text-[#235339]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
                  }`}
                >
                  <Send className="h-3.5 w-3.5 shrink-0" />
                  <span>Publish</span>
                </button>
              </div>
            </div>

            <div className="flex items-end sm:col-span-5">
              <label className="flex w-full cursor-pointer items-center justify-between gap-2 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-2.5 py-1.5">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold text-[#2B2118]">
                    Auto 9:16 &amp; &le;59s
                  </div>
                  <div className="truncate text-[10px] text-[#685544]">
                    Rapikan video via FFmpeg
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoConvert916}
                  onChange={(e) => setAutoConvert916(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#3B7A57]"
                />
              </label>
            </div>
          </div>

          {quickError && (
            <div className="mt-3 flex items-start gap-2 rounded border-2 border-[#C84B31] bg-[#FDECE8] px-3 py-2 text-xs font-semibold text-[#9A3412]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{quickError}</span>
            </div>
          )}

          {/* Primary 1-Click CTA */}
          <div className="mt-4">
            <button
              id="btn-quick-produce"
              type="submit"
              disabled={isBusy}
              className="pixel-btn pixel-btn-primary w-full justify-center py-2.5 text-sm"
            >
              {quickRunning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              <span>
                {quickRunning
                  ? driveUrl.trim()
                    ? 'Mengunduh Drive & Memproduksi Video...'
                    : 'AI Sedang Memproduksi Konten...'
                  : `Produksi Sekarang (1-Klik • ${activePlatforms.length} Platform)`}
              </span>
            </button>
          </div>
        </form>
        )}

        {/* Collapsible Manual Brand Persona & Mission Brief */}
        <div className="pixel-panel overflow-hidden">
          <button
            id="btn-toggle-manual-brand"
            type="button"
            onClick={() => setShowManualBrand((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 bg-[#F7F0E3] px-4 py-3 text-left transition-colors hover:bg-[#EFE4D0]"
          >
            <div className="flex min-w-0 items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#685544]" />
              <div className="min-w-0">
                <div className="font-pixel text-xs font-bold text-[#2B2118]">
                  Detail Brand Persona &amp; Otomasi (Edit Manual)
                </div>
                <div className="truncate text-[11px] text-[#685544]">
                  {brand.name} ({brand.handle}) &bull; {brand.niche}
                </div>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[#C9B79C] bg-[#FFFDF7] px-2 py-0.5 text-[11px] font-bold text-[#4F3F32]">
              <span>{showManualBrand ? 'Tutup' : 'Edit'}</span>
              {showManualBrand ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </span>
          </button>

          {showManualBrand && (
            <form onSubmit={handleSave} className="border-t-2 border-[#E5D7C0] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <p className="text-xs text-[#685544]">
                  Otomatis terisi dari prompt 1-klik di atas — Anda tetap bisa menyunting detailnya
                  secara manual.
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="pixel-btn pixel-btn-sage w-full sm:w-auto"
                >
                  {savedNotice ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {savedNotice ? 'Tersimpan' : saving ? 'Menyimpan...' : 'Simpan Profil'}
                  </span>
                </button>
              </div>

              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">Nama Brand</label>
                  <input
                    id="input-brand-name"
                    className="pixel-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">Handle Akun</label>
                  <input
                    className="pixel-input"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                    Niche &amp; Fokus Konten
                  </label>
                  <input
                    id="input-brand-niche"
                    className="pixel-input"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                    Target Audiens
                  </label>
                  <input
                    className="pixel-input"
                    value={targetAudience}
                    onChange={(e) => setTargetAudience(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                    Tone of Voice
                  </label>
                  <input
                    className="pixel-input"
                    value={toneOfVoice}
                    onChange={(e) => setToneOfVoice(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                    Bahasa Konten
                  </label>
                  <select
                    className="pixel-input"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
                  >
                    <option value="id">Bahasa Indonesia</option>
                    <option value="en">English</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#2B2118]">
                    Pilar Konten (pisahkan koma)
                  </label>
                  <input
                    className="pixel-input"
                    value={pillarsText}
                    onChange={(e) => setPillarsText(e.target.value)}
                  />
                </div>
              </div>

              {/* Automation Switches */}
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2">
                  <div>
                    <div className="text-xs font-bold text-[#2B2118]">
                      Auto-Approve &amp; Schedule
                    </div>
                    <div className="text-[11px] text-[#685544]">
                      Lewati antrean review manual (Raka langsung jadwalkan)
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoApprove}
                    onChange={(e) => setAutoApprove(e.target.checked)}
                    className="h-4 w-4 accent-[#3B7A57]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2">
                  <div>
                    <div className="text-xs font-bold text-[#2B2118]">
                      Auto-Reply Komentar (Mila)
                    </div>
                    <div className="text-[11px] text-[#685544]">
                      Otomatis membalas komentar audiens sesuai sentimen
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoReply}
                    onChange={(e) => setAutoReply(e.target.checked)}
                    className="h-4 w-4 accent-[#3B7A57]"
                  />
                </label>
              </div>

              {/* Classic Instant Campaign Launcher */}
              <div className="mt-4 rounded border-2 border-[#2B2118] bg-[#FDEBD3] p-3">
                <label className="mb-1.5 block text-xs font-bold text-[#2B2118]">
                  Generate Manual Tanpa Ubah Profil (Opsional)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="input-topic-hint"
                    className="pixel-input flex-1"
                    placeholder="Contoh: Promo kopi pagi weekend, tips kerja fokus tanpa burnout..."
                    value={topicHint}
                    onChange={(e) => setTopicHint(e.target.value)}
                  />
                  <button
                    id="btn-launch-campaign"
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRunCustomCycle(activePlatforms, topicHint)}
                    className="pixel-btn pixel-btn-primary shrink-0"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>
                      {pipelineRunning ? 'Memproses...' : `Generate (${activePlatforms.length})`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Live Studio Activity Log */}
      <div className="pixel-panel flex flex-col p-4 lg:col-span-5">
        <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <Terminal className="h-4 w-4 text-[#D96B27]" />
          <h2 className="font-pixel text-sm font-bold text-[#2B2118]">Live Agent Log</h2>
        </div>

        <div className="mt-3 max-h-[500px] flex-1 space-y-2 overflow-y-auto pr-1">
          {logs.map((log) => (
            <div
              key={log.id}
              className="rounded border border-[#D9CBB5] bg-[#F7F0E3] px-2.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#2B2118]">
                  {log.agentName ?? 'Studio System'}
                </span>
                <span className="text-[10px] font-semibold text-[#8C7865]">
                  {new Date(log.createdAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 leading-relaxed text-[#4F3F32]">{log.message}</p>
            </div>
          ))}
          {logs.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8C7865]">Belum ada log aktivitas.</p>
          )}
        </div>
      </div>
    </div>
  );
};
