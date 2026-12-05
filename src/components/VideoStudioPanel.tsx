import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CloudDownload,
  Download,
  ExternalLink,
  Film,
  FolderOpen,
  Link2,
  RefreshCw,
  Scissors,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import {
  PLATFORM_META,
  VIDEO_PLATFORMS,
  type AISettingsStatus,
  type BrandProfile,
  type ContentItem,
  type MediaAsset,
  type PlatformConnection,
  type PlatformId,
  type PublishJob,
  type TikTokCreatorInfo,
  type TikTokPrivacyLevel,
  type VideoTransformOptions,
} from '../../shared/types';
import { api } from '../lib/api';

interface Props {
  brand: BrandProfile;
  ai: AISettingsStatus;
  contents: ContentItem[];
  connections: PlatformConnection[];
  mediaAssets: MediaAsset[];
  publishJobs: PublishJob[];
  onNotify: (msg: string) => void;
}

export const VideoStudioPanel: React.FC<Props> = ({
  brand,
  ai,
  contents,
  connections,
  mediaAssets,
  publishJobs,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(
    mediaAssets[0]?.id ?? null,
  );
  const [uploading, setUploading] = useState(false);

  // Auto-generate AI Short form
  const [shortTopic, setShortTopic] = useState('');
  const [selectedScriptContentId, setSelectedScriptContentId] = useState('');
  const [includeVoiceover, setIncludeVoiceover] = useState(true);
  const [generatingShort, setGeneratingShort] = useState(false);

  // FFmpeg Transform form
  const [targetAspect, setTargetAspect] =
    useState<VideoTransformOptions['targetAspect']>('9:16_blur');
  const [trimDurationSec, setTrimDurationSec] = useState<string>('30');
  const [subtitleText, setSubtitleText] = useState('');
  const [watermarkText, setWatermarkText] = useState(brand.handle);
  const [transforming, setTransforming] = useState(false);

  // Multi-Platform Video Distributor
  const [targetPlatforms, setTargetPlatforms] = useState<PlatformId[]>([
    'youtube_shorts',
    'tiktok',
    'instagram',
  ]);
  const [distTopicHint, setDistTopicHint] = useState('');
  const [distributing, setDistributing] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  // TikTok Direct Post UX compliance state
  const [ttCreatorInfo, setTtCreatorInfo] = useState<TikTokCreatorInfo | null>(null);
  const [ttCreatorLoading, setTtCreatorLoading] = useState(false);
  const [ttPrivacy, setTtPrivacy] = useState<TikTokPrivacyLevel | ''>('');
  const [ttAllowComment, setTtAllowComment] = useState(false);
  const [ttAllowDuet, setTtAllowDuet] = useState(false);
  const [ttAllowStitch, setTtAllowStitch] = useState(false);
  const [ttCommercialOn, setTtCommercialOn] = useState(false);
  const [ttBrandOrganic, setTtBrandOrganic] = useState(false);
  const [ttBrandContent, setTtBrandContent] = useState(false);

  // Google Drive Import & Browser state
  const [driveTab, setDriveTab] = useState<'link' | 'browse'>('link');
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [driveImportingId, setDriveImportingId] = useState<string | null>(null);
  const [driveSearchQ, setDriveSearchQ] = useState('');
  const [driveFolderInput, setDriveFolderInput] = useState('');
  const [driveFiles, setDriveFiles] = useState<
    Array<{
      id: string;
      name: string;
      mimeType: string;
      sizeBytes: number;
      modifiedTime: string;
      thumbnailLink: string | null;
      durationSec: number | null;
      width: number | null;
      height: number | null;
    }>
  >([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveNeedsScope, setDriveNeedsScope] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveLoadedOnce, setDriveLoadedOnce] = useState(false);

  const selectedMedia =
    mediaAssets.find((m) => m.id === selectedMediaId) ?? mediaAssets[0] ?? null;

  const scriptContents = contents.filter((c) => c.videoScript.length > 0);
  const isStandalone = api.isStandalone();
  const tiktokConn = connections.find((c) => c.platform === 'tiktok');

  const fetchTikTokCreatorInfo = async () => {
    if (isStandalone || !tiktokConn?.hasCredentials) return;
    setTtCreatorLoading(true);
    try {
      const res = await api.getTikTokCreatorInfo();
      if (res.connected && res.creatorInfo) {
        setTtCreatorInfo(res.creatorInfo);
      }
    } catch {
      // keep silent fallback
    } finally {
      setTtCreatorLoading(false);
    }
  };

  useEffect(() => {
    if (targetPlatforms.includes('tiktok') && tiktokConn?.hasCredentials && !isStandalone) {
      void fetchTikTokCreatorInfo();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiktokConn?.hasCredentials, isStandalone]);

  const handleLoadDriveFiles = async () => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const res = await api.listGoogleDriveFiles({
        q: driveSearchQ.trim() || undefined,
        folder: driveFolderInput.trim() || undefined,
      });
      setDriveFiles(res.files);
      setDriveNeedsScope(res.needsDriveScope);
      setDriveError(res.error ?? null);
      setDriveLoadedOnce(true);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Gagal memuat Google Drive.');
    } finally {
      setDriveLoading(false);
    }
  };

  const handleImportFromDrive = async (fileUrlOrId: string, fileName?: string) => {
    const clean = fileUrlOrId.trim();
    if (!clean) return;
    setDriveImportingId(clean);
    setDriveError(null);
    try {
      const res = await api.importFromGoogleDrive({ fileUrlOrId: clean, fileName });
      setSelectedMediaId(res.asset.id);
      if (clean === driveUrlInput.trim()) setDriveUrlInput('');
      onNotify(
        `Video "${res.asset.originalName}" berhasil diimpor dari Google Drive (${res.asset.aspectRatio}, ${res.asset.durationSec}s)!`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Import Google Drive gagal.';
      setDriveError(msg);
      onNotify(msg);
    } finally {
      setDriveImportingId(null);
    }
  };

  const handleConnectGoogleDriveOAuth = async () => {
    try {
      const info = await api.getOAuthStart('youtube_shorts');
      if (info.configured && info.authorizeUrl) {
        window.location.assign(info.authorizeUrl);
        return;
      }
      setDriveError(
        'Client ID & Client Secret Google belum disetel. Atur dulu di tab Settings & Adapters → YouTube Shorts.',
      );
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Gagal membuka Google OAuth.');
    }
  };

  const togglePlatform = (p: PlatformId) => {
    setTargetPlatforms((prev) =>
      prev.includes(p)
        ? prev.length > 1
          ? prev.filter((x) => x !== p)
          : prev
        : [...prev, p],
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const asset = await api.uploadVideo(file);
      setSelectedMediaId(asset.id);
      onNotify(`Video "${asset.originalName}" berhasil diunggah (${asset.aspectRatio}, ${asset.durationSec}s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload video gagal.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGenerateShort = async () => {
    setGeneratingShort(true);
    try {
      const res = await api.generateShortVideo({
        contentId: selectedScriptContentId || undefined,
        topic: shortTopic.trim() || undefined,
        includeVoiceover,
      });
      setSelectedMediaId(res.asset.id);
      onNotify(
        `Sora selesai merender video MP4 9:16 (${res.asset.durationSec}s, ${res.asset.width}x${res.asset.height})!`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal merender video pendek.');
    } finally {
      setGeneratingShort(false);
    }
  };

  const handleTransform = async () => {
    if (!selectedMedia) return;
    setTransforming(true);
    try {
      const dur = Number(trimDurationSec);
      const asset = await api.transformVideo(selectedMedia.id, {
        targetAspect,
        trimDurationSec: dur > 0 ? dur : undefined,
        subtitleText: subtitleText.trim() || undefined,
        watermarkText: watermarkText.trim() || undefined,
      });
      setSelectedMediaId(asset.id);
      onNotify(`FFmpeg selesai! Hasil: ${asset.aspectRatio} (${asset.durationSec}s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Transformasi FFmpeg gagal.');
    } finally {
      setTransforming(false);
    }
  };

  const handleDistribute = async (publishNow: boolean) => {
    if (!selectedMedia) return;
    const isTikTokDirectLive =
      targetPlatforms.includes('tiktok') &&
      tiktokConn?.mode === 'live' &&
      tiktokConn?.publishTarget === 'direct';

    if (isTikTokDirectLive && !ttPrivacy) {
      onNotify('Pilih Privacy Level TikTok terlebih dahulu sebelum Direct Post.');
      return;
    }
    if (isTikTokDirectLive && ttCommercialOn && !ttBrandOrganic && !ttBrandContent) {
      onNotify('Pilih minimal 1 opsi Commercial Content (Your Brand / Branded Content) untuk TikTok.');
      return;
    }

    setDistributing(true);
    try {
      const res = await api.distributeVideo({
        mediaAssetId: selectedMedia.id,
        platforms: targetPlatforms,
        topicHint: distTopicHint.trim() || undefined,
        publishNow,
        tiktokOptions: targetPlatforms.includes('tiktok')
          ? {
              privacyLevel: (ttPrivacy || 'SELF_ONLY') as TikTokPrivacyLevel,
              allowComment: ttAllowComment,
              allowDuet: ttAllowDuet,
              allowStitch: ttAllowStitch,
              brandOrganicToggle: ttCommercialOn && ttBrandOrganic,
              brandContentToggle: ttCommercialOn && ttBrandContent,
            }
          : undefined,
      });
      onNotify(
        publishNow
          ? `Video disebar ke ${res.contents.length} platform! Cek status di Publish Job Tracker.`
          : `Video dijadwalkan untuk ${res.contents.length} platform di kalender.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Distribusi video gagal.');
    } finally {
      setDistributing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      {isStandalone && (
        <div className="pixel-panel flex items-center gap-3 bg-[#FDEBD3] p-3 text-xs text-[#2B2118]">
          <AlertTriangle className="h-5 w-5 shrink-0 text-[#D96B27]" />
          <div>
            <strong>Mode Static Preview (GitHub Pages):</strong> Render video MP4 (FFmpeg),
            transformasi 9:16, dan upload Live API membutuhkan <strong>Full-Stack Server</strong>{' '}
            (`npm run dev` / `npm start` / Docker). Jalankan di server lokal atau cloud VPS untuk
            menyebar video nyata.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Video Source (Upload + Auto-Generate AI Short + Media Library) */}
        <div className="space-y-4 lg:col-span-5">
          {/* 1. Auto-Generate AI Short 9:16 MP4 */}
          <div className="pixel-panel p-4">
            <div className="flex items-center justify-between border-b-2 border-[#E5D7C0] pb-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#D96B27]" />
                <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                  Auto-Generate Short MP4
                </h2>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                  ai.ffmpegAvailable
                    ? 'bg-[#3B7A57] text-[#FFFDF7]'
                    : 'bg-[#E5D7C0] text-[#685544]'
                }`}
              >
                {ai.ffmpegAvailable ? 'FFmpeg Ready' : 'FFmpeg Offline'}
              </span>
            </div>

            <div className="mt-3 space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-[#2B2118]">
                  Pilih Storyboard AI yang Ada (Opsional)
                </label>
                <select
                  className="pixel-input text-xs"
                  value={selectedScriptContentId}
                  onChange={(e) => setSelectedScriptContentId(e.target.value)}
                >
                  <option value="">-- Buat Script & Render Video Baru --</option>
                  {scriptContents.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{PLATFORM_META[c.platform].shortName}] {c.topic} ({c.videoScript.length} scene)
                    </option>
                  ))}
                </select>
              </div>

              {!selectedScriptContentId && (
                <div>
                  <label className="mb-1 block font-bold text-[#2B2118]">
                    Topik Video Pendek (9:16)
                  </label>
                  <input
                    id="input-short-topic"
                    className="pixel-input text-xs"
                    placeholder="Contoh: 3 tips seduh kopi pagi biar fokus kerja..."
                    value={shortTopic}
                    onChange={(e) => setShortTopic(e.target.value)}
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center justify-between rounded border border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2">
                <span className="font-bold text-[#2B2118]">
                  Sertakan Narasi Suara TTS ({brand.language.toUpperCase()}) + Subtitle
                </span>
                <input
                  type="checkbox"
                  checked={includeVoiceover}
                  onChange={(e) => setIncludeVoiceover(e.target.checked)}
                  className="h-4 w-4 accent-[#3B7A57]"
                />
              </label>

              <button
                id="btn-generate-short-mp4"
                type="button"
                disabled={generatingShort || isStandalone || !ai.ffmpegAvailable}
                onClick={() => void handleGenerateShort()}
                className="pixel-btn pixel-btn-primary w-full"
              >
                <Film className="h-4 w-4" />
                <span>
                  {generatingShort
                    ? 'Sora sedang merender MP4 9:16...'
                    : 'Render Video MP4 9:16 (Sora)'}
                </span>
              </button>
            </div>
          </div>

          {/* 2. Upload Video Sendiri */}
          <div className="pixel-panel p-4">
            <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
              <Upload className="h-4 w-4 text-[#1E5F8A]" />
              <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                Upload Video Sendiri
              </h2>
            </div>

            <div className="mt-3 text-xs">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading || isStandalone}
                onClick={() => fileInputRef.current?.click()}
                className="pixel-btn pixel-btn-neutral w-full border-dashed py-4"
              >
                <Upload className="h-4 w-4 text-[#D96B27]" />
                <span>
                  {uploading
                    ? 'Mengunggah & membaca metadata...'
                    : 'Pilih File Video MP4 / MOV / WEBM (Maks 200MB)'}
                </span>
              </button>
            </div>

            {/* Media Library List */}
            <div className="mt-3">
              <div className="mb-1.5 text-xs font-bold text-[#685544]">
                Media Library ({mediaAssets.length} video)
              </div>
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {mediaAssets.map((m) => {
                  const active = selectedMedia?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMediaId(m.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded border-2 px-2.5 py-2 text-left text-xs transition-all ${
                        active
                          ? 'border-[#2B2118] bg-[#FDEBD3] shadow-[2px_2px_0px_#2B2118]'
                          : 'border-[#D9CBB5] bg-[#FFFDF7] hover:border-[#2B2118]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-bold text-[#2B2118]">{m.originalName}</div>
                        <div className="text-[11px] text-[#685544]">
                          {m.aspectRatio} • {m.width}×{m.height} • {m.durationSec}s •{' '}
                          {(m.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                        </div>
                      </div>
                      <span className="rounded border border-[#2B2118] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#2B2118]">
                        {m.sourceType}
                      </span>
                    </button>
                  );
                })}
                {mediaAssets.length === 0 && (
                  <p className="py-4 text-center text-xs text-[#8C7865]">
                    Belum ada video. Klik <strong>Render Video MP4 9:16</strong>, upload video, atau
                    impor dari Google Drive.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 3. Import dari Google Drive (Link Publik / Browse Drive Pribadi) */}
          <div className="pixel-panel p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
              <div className="flex items-center gap-2">
                <CloudDownload className="h-4 w-4 text-[#3B7A57]" />
                <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                  Import Google Drive
                </h2>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setDriveTab('link')}
                  className={`rounded border-2 px-2 py-0.5 text-[11px] font-bold ${
                    driveTab === 'link'
                      ? 'border-[#2B2118] bg-[#2B2118] text-[#FFFDF7]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544]'
                  }`}
                >
                  <Link2 className="mr-1 inline h-3 w-3" />
                  Link / ID
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDriveTab('browse');
                    if (!driveLoadedOnce && !isStandalone) {
                      void handleLoadDriveFiles();
                    }
                  }}
                  className={`rounded border-2 px-2 py-0.5 text-[11px] font-bold ${
                    driveTab === 'browse'
                      ? 'border-[#2B2118] bg-[#2B2118] text-[#FFFDF7]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544]'
                  }`}
                >
                  <FolderOpen className="mr-1 inline h-3 w-3" />
                  Browse Drive
                </button>
              </div>
            </div>

            {driveTab === 'link' ? (
              <div className="mt-3 space-y-2 text-xs">
                <p className="text-[11px] text-[#685544]">
                  Tempel link Google Drive (<em>Anyone with the link</em> atau file privat jika
                  sudah login Google OAuth):
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="input-gdrive-url"
                    className="pixel-input min-w-0 flex-1 text-xs"
                    placeholder="https://drive.google.com/file/d/.../view"
                    value={driveUrlInput}
                    onChange={(e) => setDriveUrlInput(e.target.value)}
                  />
                  <button
                    id="btn-gdrive-import-link"
                    type="button"
                    disabled={Boolean(driveImportingId) || !driveUrlInput.trim() || isStandalone}
                    onClick={() => void handleImportFromDrive(driveUrlInput)}
                    className="pixel-btn pixel-btn-sage w-full shrink-0 sm:w-auto"
                  >
                    <CloudDownload className="h-3.5 w-3.5" />
                    <span>{driveImportingId === driveUrlInput.trim() ? 'Mengimpor...' : 'Import'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    className="pixel-input text-xs"
                    placeholder="Cari nama video..."
                    value={driveSearchQ}
                    onChange={(e) => setDriveSearchQ(e.target.value)}
                  />
                  <input
                    className="pixel-input text-xs"
                    placeholder="URL / ID Folder Drive (opsional)"
                    value={driveFolderInput}
                    onChange={(e) => setDriveFolderInput(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={driveLoading || isStandalone}
                    onClick={() => void handleLoadDriveFiles()}
                    className="pixel-btn pixel-btn-neutral flex-1 py-1.5 text-xs"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>{driveLoading ? 'Memuat Drive...' : 'Muat Video dari Drive'}</span>
                  </button>
                  {driveNeedsScope && (
                    <button
                      type="button"
                      onClick={() => void handleConnectGoogleDriveOAuth()}
                      className="pixel-btn pixel-btn-primary py-1.5 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Hubungkan Google Drive</span>
                    </button>
                  )}
                </div>

                {driveFiles.length > 0 && (
                  <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                    {driveFiles.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 rounded border border-[#D9CBB5] bg-[#F7F0E3] px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold text-[#2B2118]">{f.name}</div>
                          <div className="text-[10px] text-[#685544]">
                            {(f.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                            {f.durationSec ? ` • ${f.durationSec}s` : ''}
                            {f.width && f.height ? ` • ${f.width}×${f.height}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(driveImportingId)}
                          onClick={() => void handleImportFromDrive(f.id, f.name)}
                          className="pixel-btn pixel-btn-sage shrink-0 py-1 text-[11px]"
                        >
                          {driveImportingId === f.id ? 'Unduh...' : 'Import'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {driveLoadedOnce && !driveLoading && !driveError && driveFiles.length === 0 && (
                  <p className="py-3 text-center text-[11px] text-[#8C7865]">
                    Tidak ditemukan file video yang cocok di Google Drive Anda.
                  </p>
                )}
              </div>
            )}

            {driveError && (
              <div className="mt-2.5 space-y-1.5 rounded border border-[#B83B3B] bg-[#FCE8E8] p-2.5 text-[11px] text-[#B83B3B]">
                <div className="font-bold">{driveError}</div>
                {driveNeedsScope && (
                  <div className="text-[#4F3F32]">
                    Pastikan <strong>Google Drive API</strong> sudah diaktifkan di Google Cloud
                    Console yang sama, lalu klik <strong>Hubungkan Google Drive</strong> untuk
                    memberikan izin baca Drive.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Video Preview, FFmpeg Transform, & Multi-Platform Broadcast */}
        <div className="space-y-4 lg:col-span-7">
          {selectedMedia ? (
            <>
              {/* Video Player & FFmpeg Auto-Transform */}
              <div className="pixel-panel p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Video className="h-4 w-4 text-[#C84B31]" />
                    <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                      Preview & FFmpeg Transform
                    </h2>
                  </div>
                  <a
                    href={selectedMedia.url}
                    download={selectedMedia.originalName}
                    className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh MP4</span>
                  </a>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-12">
                  <div className="flex flex-col items-center justify-center rounded border-2 border-[#2B2118] bg-[#1C1612] p-2 sm:col-span-5">
                    <video
                      key={selectedMedia.id}
                      src={selectedMedia.url}
                      poster={selectedMedia.thumbnailUrl ?? undefined}
                      controls
                      className="max-h-72 w-full rounded object-contain"
                    />
                  </div>

                  <div className="space-y-2.5 text-xs sm:col-span-7">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-bold text-[#2B2118]">
                          Konversi Rasio
                        </label>
                        <select
                          className="pixel-input text-xs"
                          value={targetAspect}
                          onChange={(e) =>
                            setTargetAspect(
                              e.target.value as VideoTransformOptions['targetAspect'],
                            )
                          }
                        >
                          <option value="9:16_blur">9:16 Blur-Pad (Reels/TikTok/Shorts)</option>
                          <option value="9:16_crop">9:16 Center-Crop</option>
                          <option value="1:1">1:1 Square (Feed/LinkedIn)</option>
                          <option value="16:9">16:9 Landscape (X/YouTube)</option>
                          <option value="keep">Pertahankan Rasio Asli</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block font-bold text-[#2B2118]">
                          Trim Maks Durasi (detik)
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={600}
                          className="pixel-input text-xs"
                          value={trimDurationSec}
                          onChange={(e) => setTrimDurationSec(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block font-bold text-[#2B2118]">
                        Watermark Brand (Opsional)
                      </label>
                      <input
                        className="pixel-input text-xs"
                        value={watermarkText}
                        onChange={(e) => setWatermarkText(e.target.value)}
                        placeholder="@kopipixel.id"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block font-bold text-[#2B2118]">
                        Burn-in Subtitle Tambahan (Opsional)
                      </label>
                      <textarea
                        rows={2}
                        className="pixel-input text-xs"
                        value={subtitleText}
                        onChange={(e) => setSubtitleText(e.target.value)}
                        placeholder="Kalimat 1. Kalimat 2. Akan dibakar langsung ke video."
                      />
                    </div>

                    <button
                      id="btn-ffmpeg-transform"
                      type="button"
                      disabled={transforming || isStandalone || !ai.ffmpegAvailable}
                      onClick={() => void handleTransform()}
                      className="pixel-btn pixel-btn-neutral w-full"
                    >
                      <Scissors className="h-3.5 w-3.5 text-[#D96B27]" />
                      <span>
                        {transforming ? 'Memproses FFmpeg...' : 'Terapkan Konversi / Trim / Watermark'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Multi-Platform Broadcast Matrix */}
              <div className="pixel-panel p-4">
                <div className="border-b-2 border-[#E5D7C0] pb-2.5">
                  <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                    Sebar Video ke Multi-Platform
                  </h2>
                  <p className="text-xs text-[#685544]">
                    Bima otomatis membuat judul, caption, & hashtag unik per platform, lalu Raka
                    mengeksekusi upload sesuai mode adapter (Simulation / Live API).
                  </p>
                </div>

                <div className="mt-3 space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {VIDEO_PLATFORMS.map((p) => {
                      const meta = PLATFORM_META[p];
                      const conn = connections.find((c) => c.platform === p);
                      const checked = targetPlatforms.includes(p);
                      const overLimit = selectedMedia.durationSec > meta.maxVideoSec;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => togglePlatform(p)}
                          className={`rounded border-2 p-2 text-left transition-all ${
                            checked
                              ? 'border-[#2B2118] bg-[#FDEBD3] shadow-[2px_2px_0px_#2B2118]'
                              : 'border-[#D9CBB5] bg-[#FFFDF7] hover:border-[#2B2118]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-[#2B2118]">{meta.displayName}</span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                conn?.mode === 'live'
                                  ? 'bg-[#3B7A57] text-[#FFFDF7]'
                                  : 'bg-[#E5D7C0] text-[#685544]'
                              }`}
                            >
                              {conn?.mode ?? 'sim'}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#685544]">
                            Maks {meta.maxVideoSec}s •{' '}
                            {overLimit ? (
                              <span className="font-bold text-[#B83B3B]">Melebihi durasi!</span>
                            ) : (
                              <span className="font-semibold text-[#3B7A57]">Durasi OK</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label className="mb-1 block font-bold text-[#2B2118]">
                      Konteks / Judul Video (Bantu AI Bima menulis caption tepat sasaran)
                    </label>
                    <input
                      className="pixel-input text-xs"
                      value={distTopicHint}
                      onChange={(e) => setDistTopicHint(e.target.value)}
                      placeholder="Contoh: Tutorial seduh V60 30 detik untuk pemula"
                    />
                  </div>

                  {/* TikTok Content Posting API Direct Post Compliance UX */}
                  {targetPlatforms.includes('tiktok') && (
                    <div
                      id="tiktok-direct-post-compliance"
                      className="space-y-2.5 rounded border-2 border-[#0F766E] bg-[#F2FBF9] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-[#2B2118]">
                          <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
                          <span>
                            Pengaturan Posting TikTok (
                            {ttCreatorInfo?.creatorNickname || tiktokConn?.handle || '@tiktok'})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-[#0F766E] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#FFFDF7]">
                            {tiktokConn?.publishTarget === 'inbox' ? 'Inbox Draft' : 'Direct Post'}
                          </span>
                          {tiktokConn?.hasCredentials && (
                            <button
                              type="button"
                              disabled={ttCreatorLoading}
                              onClick={() => void fetchTikTokCreatorInfo()}
                              className="pixel-btn pixel-btn-neutral py-0.5 text-[10px]"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${ttCreatorLoading ? 'animate-spin' : ''}`}
                              />
                              <span>Creator Info</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#2B2118]">
                            Privacy Level TikTok
                          </label>
                          <select
                            id="select-tiktok-privacy"
                            className="pixel-input text-xs"
                            value={ttPrivacy}
                            onChange={(e) =>
                              setTtPrivacy(e.target.value as TikTokPrivacyLevel | '')
                            }
                          >
                            <option value="">-- Pilih Privasi Video --</option>
                            {(
                              ttCreatorInfo?.privacyLevelOptions ?? [
                                'PUBLIC_TO_EVERYONE',
                                'MUTUAL_FOLLOW_FRIENDS',
                                'FOLLOWER_OF_CREATOR',
                                'SELF_ONLY',
                              ]
                            ).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt === 'PUBLIC_TO_EVERYONE'
                                  ? 'Public (Everyone)'
                                  : opt === 'MUTUAL_FOLLOW_FRIENDS'
                                    ? 'Friends (Mutual Followers)'
                                    : opt === 'FOLLOWER_OF_CREATOR'
                                      ? 'Followers Only'
                                      : 'Only Me (Private / Sandbox)'}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-[#2B2118]">
                            Izinkan Interaksi Penonton
                          </label>
                          <div className="flex flex-wrap gap-3 rounded border border-[#D9CBB5] bg-[#FFFDF7] px-2.5 py-2 text-[11px]">
                            <label
                              className={`flex items-center gap-1 font-semibold ${
                                ttCreatorInfo?.commentDisabled
                                  ? 'cursor-not-allowed text-[#9B8B7A]'
                                  : 'cursor-pointer text-[#2B2118]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={Boolean(ttCreatorInfo?.commentDisabled)}
                                checked={ttAllowComment && !ttCreatorInfo?.commentDisabled}
                                onChange={(e) => setTtAllowComment(e.target.checked)}
                                className="accent-[#0F766E]"
                              />
                              <span>Comment</span>
                            </label>
                            <label
                              className={`flex items-center gap-1 font-semibold ${
                                ttCreatorInfo?.duetDisabled
                                  ? 'cursor-not-allowed text-[#9B8B7A]'
                                  : 'cursor-pointer text-[#2B2118]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={Boolean(ttCreatorInfo?.duetDisabled)}
                                checked={ttAllowDuet && !ttCreatorInfo?.duetDisabled}
                                onChange={(e) => setTtAllowDuet(e.target.checked)}
                                className="accent-[#0F766E]"
                              />
                              <span>Duet</span>
                            </label>
                            <label
                              className={`flex items-center gap-1 font-semibold ${
                                ttCreatorInfo?.stitchDisabled
                                  ? 'cursor-not-allowed text-[#9B8B7A]'
                                  : 'cursor-pointer text-[#2B2118]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={Boolean(ttCreatorInfo?.stitchDisabled)}
                                checked={ttAllowStitch && !ttCreatorInfo?.stitchDisabled}
                                onChange={(e) => setTtAllowStitch(e.target.checked)}
                                className="accent-[#0F766E]"
                              />
                              <span>Stitch</span>
                            </label>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 rounded border border-[#D9CBB5] bg-[#FFFDF7] p-2 text-[11px]">
                        <label className="flex cursor-pointer items-center justify-between gap-2 font-bold text-[#2B2118]">
                          <span>Disclose Commercial Content (Promosi / Sponsor)</span>
                          <input
                            type="checkbox"
                            checked={ttCommercialOn}
                            onChange={(e) => setTtCommercialOn(e.target.checked)}
                            className="h-4 w-4 accent-[#0F766E]"
                          />
                        </label>
                        {ttCommercialOn && (
                          <div className="flex flex-wrap gap-3 pt-1">
                            <label className="flex cursor-pointer items-center gap-1.5 text-[#4F3F32]">
                              <input
                                type="checkbox"
                                checked={ttBrandOrganic}
                                onChange={(e) => setTtBrandOrganic(e.target.checked)}
                                className="accent-[#0F766E]"
                              />
                              <span>Your Brand (Promosi produk/bisnis sendiri)</span>
                            </label>
                            <label className="flex cursor-pointer items-center gap-1.5 text-[#4F3F32]">
                              <input
                                type="checkbox"
                                checked={ttBrandContent}
                                onChange={(e) => setTtBrandContent(e.target.checked)}
                                className="accent-[#0F766E]"
                              />
                              <span>Branded Content (Kemitraan berbayar pihak ketiga)</span>
                            </label>
                          </div>
                        )}
                      </div>

                      <p className="text-[11px] font-medium text-[#4F3F32]">
                        By posting, you agree to TikTok&rsquo;s{' '}
                        <a
                          href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-[#0F766E] underline"
                        >
                          Music Usage Confirmation
                        </a>
                        {ttCommercialOn && ttBrandContent ? (
                          <>
                            {' '}
                            and{' '}
                            <a
                              href="https://www.tiktok.com/legal/page/global/bc-policy/en"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-bold text-[#0F766E] underline"
                            >
                              Branded Content Policy
                            </a>
                          </>
                        ) : null}
                        .
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                    <button
                      type="button"
                      disabled={distributing || isStandalone}
                      onClick={() => void handleDistribute(false)}
                      className="pixel-btn pixel-btn-sage w-full sm:w-auto"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>Jadwalkan ({targetPlatforms.length} Platform)</span>
                    </button>
                    <button
                      id="btn-distribute-video-now"
                      type="button"
                      disabled={distributing || isStandalone}
                      onClick={() => void handleDistribute(true)}
                      className="pixel-btn pixel-btn-primary w-full sm:w-auto"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {distributing
                          ? 'Menyebarkan Video...'
                          : `Sebar Sekarang (${targetPlatforms.length} Platform)`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="pixel-panel flex flex-col items-center justify-center p-10 text-center">
              <Film className="h-12 w-12 text-[#D96B27]" />
              <h2 className="font-pixel mt-3 text-sm font-bold text-[#2B2118]">
                Pilih atau Buat Video Pertama Anda
              </h2>
              <p className="mt-1 max-w-md text-xs text-[#685544]">
                Klik <strong>Render Video MP4 9:16 (Sora)</strong> di kiri untuk membuat video
                pendek otomatis dari script AI, atau unggah file <code>.mp4/.mov</code> Anda
                sendiri untuk dikonversi dan disebar ke banyak platform sekaligus.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Real-Time Publish Job Tracker */}
      <div className="pixel-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#E5D7C0] pb-2.5">
          <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
            Publish Job Tracker ({publishJobs.length})
          </h2>
          <span className="text-xs text-[#685544]">
            Progress upload real-time per platform & tombol retry otomatis
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {publishJobs.slice(0, 12).map((job) => {
            const meta = PLATFORM_META[job.platform];
            return (
              <div
                key={job.id}
                className="flex flex-col gap-2.5 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2.5 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded px-2 py-0.5 text-[10px] font-bold text-[#FFFDF7]"
                    style={{ backgroundColor: meta.accentColor }}
                  >
                    {meta.displayName}
                  </span>
                  <span className="rounded border border-[#2B2118] bg-[#FFFDF7] px-1.5 py-0.5 text-[10px] font-bold uppercase">
                    {job.mode}
                  </span>
                  <span
                    className={`font-bold uppercase ${
                      job.status === 'published'
                        ? 'text-[#3B7A57]'
                        : job.status === 'failed'
                          ? 'text-[#B83B3B]'
                          : 'text-[#D96B27]'
                    }`}
                  >
                    {job.status} ({job.progressPct}%)
                  </span>
                </div>

                <div className="w-full min-w-0 sm:min-w-[160px] sm:flex-1">
                  <div className="h-2.5 w-full overflow-hidden rounded border border-[#2B2118] bg-[#FFFDF7]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${job.progressPct}%`,
                        backgroundColor:
                          job.status === 'failed'
                            ? '#B83B3B'
                            : job.status === 'published'
                              ? '#3B7A57'
                              : '#D96B27',
                      }}
                    />
                  </div>
                  {job.errorMessage && (
                    <p className="mt-1 break-words text-[11px] font-semibold text-[#B83B3B]">
                      {job.errorMessage}
                    </p>
                  )}
                </div>

                <div className="flex min-w-0 items-center gap-2">
                  {job.status === 'published' && (
                    <span className="inline-flex min-w-0 items-center gap-1 break-all text-[11px] font-bold text-[#3B7A57]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {job.externalPostId}
                    </span>
                  )}
                  {job.status === 'failed' && (
                    <button
                      type="button"
                      disabled={retryingJobId === job.id}
                      onClick={async () => {
                        setRetryingJobId(job.id);
                        try {
                          await api.retryPublishJob(job.id);
                          onNotify(`Retry job ${meta.displayName} berhasil!`);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : 'Retry gagal.');
                        } finally {
                          setRetryingJobId(null);
                        }
                      }}
                      className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {publishJobs.length === 0 && (
            <p className="py-4 text-center text-xs text-[#8C7865]">
              Belum ada job distribusi. Sebar video atau publish konten untuk melihat riwayat job.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
