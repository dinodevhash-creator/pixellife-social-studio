import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Plug,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Sliders,
  UserCheck,
} from 'lucide-react';
import {
  PLATFORM_META,
  type AISettingsStatus,
  type BrandProfile,
  type GoogleAuthStatus,
  type PlatformConnection,
  type PlatformId,
  type PublishMode,
} from '../../shared/types';
import { api } from '../lib/api';
import { TikTokDeveloperKitCard } from './TikTokDeveloperKitCard';

interface Props {
  brand: BrandProfile;
  ai: AISettingsStatus;
  connections: PlatformConnection[];
  googleAuth?: GoogleAuthStatus | null;
  googleAuthLoading?: boolean;
  onRefreshGoogleAuth?: () => Promise<void>;
  onSaveAISettings: (patch: {
    geminiApiKey?: string;
    model?: string;
    forceDemoMode?: boolean;
    simulationSpeed?: number;
    publicBaseUrl?: string;
  }) => Promise<void>;
  onUpdateConnection: (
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
  ) => Promise<void>;
  onApplyHandleToBrand: (handle: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SettingsPanel: React.FC<Props> = ({
  brand,
  ai,
  connections,
  googleAuth: sharedGoogleAuth,
  googleAuthLoading: sharedGoogleAuthLoading,
  onRefreshGoogleAuth,
  onSaveAISettings,
  onUpdateConnection,
  onApplyHandleToBrand,
  onNotify,
}) => {
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [model, setModel] = useState(ai.model);
  const [forceDemoMode, setForceDemoMode] = useState(ai.forceDemoMode);
  const [simulationSpeed, setSimulationSpeed] = useState(ai.simulationSpeed);
  const [publicBaseUrl, setPublicBaseUrl] = useState(ai.publicBaseUrl);
  const [savedAI, setSavedAI] = useState(false);

  const [tokenInputs, setTokenInputs] = useState<Record<string, string>>({});
  const [handleInputs, setHandleInputs] = useState<Record<string, string>>({});
  const [accountIdInputs, setAccountIdInputs] = useState<Record<string, string>>({});
  const [savedPlatform, setSavedPlatform] = useState<string | null>(null);
  const [syncingPlatform, setSyncingPlatform] = useState<PlatformId | null>(null);

  // Per-platform inline OAuth state
  const [oauthLoading, setOauthLoading] = useState<PlatformId | null>(null);
  const [oauthSetupOpen, setOauthSetupOpen] = useState<Record<string, boolean>>({});
  const [oauthRedirectUris, setOauthRedirectUris] = useState<Record<string, string>>({});
  const [oauthClientIds, setOauthClientIds] = useState<Record<string, string>>({});
  const [oauthClientSecrets, setOauthClientSecrets] = useState<Record<string, string>>({});
  const [oauthErrors, setOauthErrors] = useState<Record<string, string>>({});
  const [copiedUriFor, setCopiedUriFor] = useState<string | null>(null);

  // Unified Google Auth (Drive & YouTube) live status
  const [localGoogleAuth, setLocalGoogleAuth] = useState<GoogleAuthStatus | null>(null);
  const [localGoogleAuthLoading, setLocalGoogleAuthLoading] = useState(false);

  const googleAuth = sharedGoogleAuth ?? localGoogleAuth;
  const googleAuthLoading = sharedGoogleAuthLoading ?? localGoogleAuthLoading;

  const refreshGoogleAuth = useCallback(async () => {
    if (onRefreshGoogleAuth) {
      await onRefreshGoogleAuth();
      return;
    }
    setLocalGoogleAuthLoading(true);
    try {
      const status = await api.getGoogleAuthStatus('settings');
      setLocalGoogleAuth(status);
    } catch {
      // ignore transient error
    } finally {
      setLocalGoogleAuthLoading(false);
    }
  }, [onRefreshGoogleAuth]);

  useEffect(() => {
    if (!sharedGoogleAuth) {
      void refreshGoogleAuth();
    }
  }, [sharedGoogleAuth, refreshGoogleAuth]);

  const handleSaveAI = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAISettings({
      geminiApiKey: geminiApiKey.trim() ? geminiApiKey.trim() : undefined,
      model,
      forceDemoMode,
      simulationSpeed,
      publicBaseUrl,
    });
    setGeminiApiKey('');
    setSavedAI(true);
    setTimeout(() => setSavedAI(false), 2000);
  };

  const getFallbackRedirectUri = (platform: PlatformId) => {
    const base = (
      publicBaseUrl.trim() ||
      ai.publicBaseUrl.trim() ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    ).replace(/\/$/, '');
    return `${base}/api/oauth/${platform}/callback`;
  };

  const handleOAuthConnect = async (platform: PlatformId) => {
    setOauthLoading(platform);
    setOauthErrors((prev) => ({ ...prev, [platform]: '' }));
    try {
      const info = await api.getOAuthStart(platform);
      if (info.redirectUri) {
        setOauthRedirectUris((prev) => ({ ...prev, [platform]: info.redirectUri! }));
      }

      if (info.configured && info.authorizeUrl) {
        // Direct redirect in same window avoids browser popup blocker after async fetch
        window.location.assign(info.authorizeUrl);
        return;
      }

      // Open inline OAuth setup drawer directly inside this platform's card
      setOauthSetupOpen((prev) => ({ ...prev, [platform]: true }));
      if (info.missingEnv.includes('FULL_STACK_SERVER')) {
        setOauthErrors((prev) => ({
          ...prev,
          [platform]:
            'OAuth hanya aktif di Full-Stack Server (Fly.io / localhost), bukan di demo statis GitHub Pages.',
        }));
      }
    } catch (err) {
      setOauthSetupOpen((prev) => ({ ...prev, [platform]: true }));
      setOauthErrors((prev) => ({
        ...prev,
        [platform]:
          err instanceof Error
            ? `Gagal memulai OAuth: ${err.message}`
            : 'Gagal memulai OAuth. Coba muat ulang halaman.',
      }));
    } finally {
      setOauthLoading(null);
    }
  };

  const handleSaveAndConnectOAuth = async (platform: PlatformId) => {
    const clientId = (oauthClientIds[platform] ?? '').trim();
    const clientSecret = (oauthClientSecrets[platform] ?? '').trim();
    if (!clientId || !clientSecret) {
      setOauthErrors((prev) => ({
        ...prev,
        [platform]: 'Isi Client ID dan Client Secret terlebih dahulu.',
      }));
      return;
    }

    setOauthLoading(platform);
    setOauthErrors((prev) => ({ ...prev, [platform]: '' }));
    try {
      await onUpdateConnection(platform, {
        oauthClientId: clientId,
        oauthClientSecret: clientSecret,
      });
      const info = await api.getOAuthStart(platform);
      if (info.configured && info.authorizeUrl) {
        window.location.assign(info.authorizeUrl);
        return;
      }
      setOauthErrors((prev) => ({
        ...prev,
        [platform]: 'Kredensial tersimpan, namun URL OAuth belum siap. Coba klik Connect OAuth lagi.',
      }));
    } catch (err) {
      setOauthErrors((prev) => ({
        ...prev,
        [platform]: err instanceof Error ? err.message : 'Gagal menyimpan kredensial OAuth.',
      }));
    } finally {
      setOauthLoading(null);
    }
  };

  const handleSyncProfile = async (platform: PlatformId) => {
    setSyncingPlatform(platform);
    setOauthErrors((prev) => ({ ...prev, [platform]: '' }));
    try {
      const res = await api.syncConnectionProfile(platform, { syncBrand: false });
      setHandleInputs((prev) => {
        const next = { ...prev };
        delete next[platform];
        return next;
      });
      setAccountIdInputs((prev) => {
        const next = { ...prev };
        delete next[platform];
        return next;
      });
      onNotify(
        `Profil ${PLATFORM_META[platform].displayName} tersinkron: ${res.profile.handle} (${res.profile.accountId})`,
      );
    } catch (err) {
      setOauthErrors((prev) => ({
        ...prev,
        [platform]: err instanceof Error ? err.message : 'Gagal sinkron profil akun.',
      }));
    } finally {
      setSyncingPlatform(null);
    }
  };

  const copyRedirectUri = async (platform: PlatformId, uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUriFor(platform);
      setTimeout(() => setCopiedUriFor(null), 2000);
    } catch {
      // Fallback: user can select text from readonly input
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
      {/* Gemini AI, FFmpeg Status & Public Base URL */}
      <form onSubmit={handleSaveAI} className="pixel-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#D96B27]" />
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              AI, Video & Server Engine
            </h2>
          </div>
          <button type="submit" className="pixel-btn pixel-btn-sage">
            {savedAI ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{savedAI ? 'Tersimpan' : 'Simpan'}</span>
          </button>
        </div>

        <div className="mt-3 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
              <div className="text-[11px] font-bold text-[#685544]">AI Provider</div>
              <div
                className={
                  ai.provider === 'gemini'
                    ? 'font-bold text-[#3B7A57]'
                    : 'font-bold text-[#D96B27]'
                }
              >
                {ai.provider === 'gemini' ? 'Gemini Live' : 'Demo AI Engine'}
              </div>
            </div>
            <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
              <div className="text-[11px] font-bold text-[#685544]">Video Renderer</div>
              <div
                className={
                  ai.ffmpegAvailable ? 'font-bold text-[#3B7A57]' : 'font-bold text-[#B83B3B]'
                }
              >
                {ai.ffmpegAvailable ? 'FFmpeg Ready' : 'FFmpeg Offline'}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 font-bold text-[#2B2118]">
              <KeyRound className="h-3.5 w-3.5 text-[#D96B27]" />
              <span>Gemini API Key (Opsional)</span>
            </label>
            <input
              type="password"
              className="pixel-input"
              placeholder={
                ai.geminiConfigured
                  ? '•••••••• (Sudah terkonfigurasi — isi untuk mengganti)'
                  : 'Masukkan AIza... dari Google AI Studio'
              }
              value={geminiApiKey}
              onChange={(e) => setGeminiApiKey(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block font-bold text-[#2B2118]">Model Gemini</label>
            <select
              className="pixel-input"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash (Cepat & Direkomendasikan)</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro (Kualitas Copy Mendalam)</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash</option>
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 font-bold text-[#2B2118]">
              <Globe className="h-3.5 w-3.5 text-[#1E5F8A]" />
              <span>Public HTTPS Base URL (Untuk Instagram Reels & OAuth)</span>
            </label>
            <input
              className="pixel-input"
              placeholder="https://pixellife-social-studio-dino.fly.dev"
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-[#685544]">
              Dipakai Meta Graph API untuk menarik MP4 Reels & Redirect URI OAuth.
            </p>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded border-2 border-[#D9CBB5] bg-[#FFFDF7] px-3 py-2">
            <div>
              <div className="font-bold text-[#2B2118]">Paksa Mode Demo Lokal</div>
              <div className="text-[11px] text-[#685544]">
                Hemat kuota API saat eksperimen simulasi
              </div>
            </div>
            <input
              type="checkbox"
              checked={forceDemoMode}
              onChange={(e) => setForceDemoMode(e.target.checked)}
              className="h-4 w-4 accent-[#D96B27]"
            />
          </label>

          <div>
            <label className="mb-1 block font-bold text-[#2B2118]">
              Kecepatan Waktu Pixel Life ({simulationSpeed}x)
            </label>
            <input
              type="range"
              min={1}
              max={4}
              value={simulationSpeed}
              onChange={(e) => setSimulationSpeed(Number(e.target.value))}
              className="w-full accent-[#D96B27]"
            />
          </div>
        </div>
      </form>

      <TikTokDeveloperKitCard
        publicBaseUrl={publicBaseUrl || ai.publicBaseUrl}
        onNotify={onNotify}
      />
      </div>

      {/* Right Column: Dedicated Google Auth Card + Modular Social & Video Platform Adapters */}
      <div className="space-y-4 lg:col-span-7">
        {/* Dedicated Google Auth Card (Google Drive & YouTube Shorts) */}
        <div id="card-google-auth" className="pixel-panel border-[#2B2118] bg-[#FFFDF7] p-4">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <HardDrive className="h-4 w-4 shrink-0 text-[#3B7A57]" />
              <div className="min-w-0">
                <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                  Google Auth (Google Drive &amp; YouTube Shorts)
                </h2>
                <p className="text-xs text-[#685544]">
                  1 kali login Google mengaktifkan upload <strong>YouTube Shorts</strong> sekaligus
                  impor file &amp; folder <strong>Google Drive</strong> di Produksi 1-Klik.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={googleAuthLoading}
              onClick={() => void refreshGoogleAuth()}
              className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
            >
              <RefreshCw className={`h-3 w-3 ${googleAuthLoading ? 'animate-spin' : ''}`} />
              <span>Cek Status</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5 text-xs">
              <div className="text-[11px] font-bold text-[#685544]">YouTube Shorts OAuth</div>
              <div
                className={`mt-0.5 font-bold ${
                  googleAuth?.hasToken ? 'text-[#3B7A57]' : 'text-[#D96B27]'
                }`}
              >
                {googleAuth?.hasToken
                  ? `Terhubung${googleAuth.youtubeHandle ? ` (${googleAuth.youtubeHandle})` : ''}`
                  : 'Belum Login'}
              </div>
            </div>

            <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5 text-xs">
              <div className="text-[11px] font-bold text-[#685544]">Izin Google Drive (drive.readonly)</div>
              <div
                className={`mt-0.5 flex items-center gap-1 font-bold ${
                  googleAuth?.driveConnected
                    ? 'text-[#3B7A57]'
                    : googleAuth?.apiDisabled
                      ? 'text-[#B83B3B]'
                      : 'text-[#D96B27]'
                }`}
              >
                {googleAuth?.driveConnected ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      Aktif{googleAuth.accountEmail ? ` (${googleAuth.accountEmail})` : ''}
                    </span>
                  </>
                ) : googleAuth?.apiDisabled ? (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Google Drive API Belum Aktif di GCP</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {googleAuth?.hasToken
                        ? 'Perlu Login Ulang (Izin Drive)'
                        : 'Belum Terhubung'}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {googleAuth?.error && !googleAuth.driveConnected && (
            <div className="mt-2.5 rounded border border-[#D96B27] bg-[#FFF4E5] px-3 py-2 text-[11px] font-semibold text-[#7C3A12]">
              {googleAuth.error}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              id="btn-settings-google-auth"
              type="button"
              disabled={oauthLoading === 'youtube_shorts'}
              onClick={() => void handleOAuthConnect('youtube_shorts')}
              className="pixel-btn pixel-btn-primary w-full py-1.5 text-xs sm:w-auto"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>
                {oauthLoading === 'youtube_shorts'
                  ? 'Membuka Google...'
                  : googleAuth?.driveConnected
                    ? 'Login Ulang / Ganti Akun Google'
                    : googleAuth?.oauthConfigured
                      ? 'Hubungkan Google Auth (Drive & YouTube)'
                      : 'Setup & Hubungkan Google Auth'}
              </span>
            </button>

            {googleAuth?.apiDisabled && googleAuth.apiEnableUrl && (
              <a
                href={googleAuth.apiEnableUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pixel-btn pixel-btn-sage w-full py-1.5 text-xs sm:w-auto"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Aktifkan Google Drive API di GCP</span>
              </a>
            )}

            <button
              type="button"
              onClick={() =>
                setOauthSetupOpen((prev) => ({
                  ...prev,
                  youtube_shorts: !prev.youtube_shorts,
                }))
              }
              className="pixel-btn pixel-btn-neutral w-full py-1.5 text-xs sm:w-auto"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Atur Client ID / Secret</span>
            </button>
          </div>
        </div>

        {/* Modular Social & Video Platform Adapters */}
        <div className="pixel-panel p-4">
        <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <Plug className="h-4 w-4 text-[#1E5F8A]" />
          <div>
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Multi-Platform Video & Social Adapters ({connections.length})
            </h2>
            <p className="text-xs text-[#685544]">
              Default berjalan di Mode Simulasi. Klik <strong>Connect OAuth</strong> (Google /
              TikTok) atau masukkan Access Token lalu pilih <strong>Live API Mode</strong>.
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {connections.map((conn) => {
            const meta = PLATFORM_META[conn.platform];
            const handleVal = handleInputs[conn.platform] ?? conn.handle;
            const accountIdVal = accountIdInputs[conn.platform] ?? conn.accountId;
            const tokenVal = tokenInputs[conn.platform] ?? '';
            const isOAuthBusy = oauthLoading === conn.platform;
            const isSetupOpen = Boolean(oauthSetupOpen[conn.platform]);
            const redirectUri =
              oauthRedirectUris[conn.platform] || getFallbackRedirectUri(conn.platform);
            const cardError = oauthErrors[conn.platform];

            return (
              <div
                key={conn.platform}
                className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#2B2118]">{conn.displayName}</span>
                    <span className="ml-2 text-[11px] text-[#685544]">
                      Max {conn.maxVideoSec}s video • {conn.aspectRatio}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {conn.hasCredentials && (
                      <button
                        id={`btn-sync-profile-${conn.platform}`}
                        type="button"
                        disabled={syncingPlatform === conn.platform}
                        onClick={() => void handleSyncProfile(conn.platform)}
                        className="pixel-btn pixel-btn-sage py-1 text-[11px]"
                        title="Tarik @handle & Channel/Account ID otomatis dari akun yang sudah di-auth"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${syncingPlatform === conn.platform ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {syncingPlatform === conn.platform ? 'Sync...' : 'Sync Profil'}
                        </span>
                      </button>
                    )}
                    {conn.hasCredentials &&
                      conn.handle &&
                      conn.handle !== brand.handle && (
                        <button
                          type="button"
                          onClick={() => void onApplyHandleToBrand(conn.handle)}
                          className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                          title={`Ubah handle Brand Profile menjadi ${conn.handle}`}
                        >
                          <UserCheck className="h-3 w-3 text-[#3B7A57]" />
                          <span>Pakai ke Brand</span>
                        </button>
                      )}
                    {conn.oauthSupported && (
                      <>
                        <button
                          id={`btn-oauth-${conn.platform}`}
                          type="button"
                          disabled={isOAuthBusy}
                          onClick={() => void handleOAuthConnect(conn.platform)}
                          className={`pixel-btn py-1 text-[11px] ${
                            conn.oauthConfigured ? 'pixel-btn-primary' : 'pixel-btn-neutral'
                          }`}
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>
                            {isOAuthBusy
                              ? 'Menghubungkan...'
                              : conn.oauthConfigured
                                ? conn.platform === 'youtube_shorts'
                                  ? 'Google Auth (YT + Drive)'
                                  : 'Connect OAuth'
                                : 'Setup & Connect OAuth'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setOauthSetupOpen((prev) => ({
                              ...prev,
                              [conn.platform]: !prev[conn.platform],
                            }))
                          }
                          title="Atur Client ID & Secret OAuth"
                          className="pixel-btn pixel-btn-neutral px-2 py-1 text-[11px]"
                        >
                          <Settings2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                    {conn.platform === 'tiktok' && (
                      <select
                        className="pixel-input max-w-full w-auto py-1 text-[11px] font-bold"
                        value={conn.publishTarget}
                        onChange={(e) =>
                          void onUpdateConnection(conn.platform, {
                            publishTarget: e.target.value as 'direct' | 'inbox',
                          })
                        }
                      >
                        <option value="inbox">Inbox Draft (Sandbox)</option>
                        <option value="direct">Direct Post</option>
                      </select>
                    )}
                    <select
                      className="pixel-input max-w-full w-auto py-1 text-xs font-bold"
                      value={conn.mode}
                      onChange={(e) =>
                        void onUpdateConnection(conn.platform, {
                          mode: e.target.value as PublishMode,
                        })
                      }
                    >
                      <option value="simulation">Simulation Mode</option>
                      <option value="live">Live API Mode</option>
                    </select>
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        conn.hasCredentials
                          ? 'bg-[#3B7A57] text-[#FFFDF7]'
                          : 'bg-[#E5D7C0] text-[#685544]'
                      }`}
                    >
                      {conn.hasCredentials ? 'Token Ready' : 'No Token'}
                    </span>
                  </div>
                </div>

                <p className="mt-1 break-words text-[11px] text-[#685544]">{conn.apiGuide}</p>

                {/* Inline OAuth Setup Panel directly inside the platform card */}
                {conn.oauthSupported && isSetupOpen && (
                  <div className="mt-2.5 space-y-2 rounded border-2 border-[#D96B27] bg-[#FFF8EE] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#2B2118]">
                        Setup OAuth {conn.displayName} (Langsung dari Dashboard)
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          conn.oauthConfigured
                            ? 'bg-[#3B7A57] text-[#FFFDF7]'
                            : 'bg-[#D96B27] text-[#FFFDF7]'
                        }`}
                      >
                        {conn.oauthConfigured ? 'Client ID Siap' : 'Perlu Client ID & Secret'}
                      </span>
                    </div>

                    {conn.platform === 'youtube_shorts' ? (
                      <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-[#4F3F32]">
                        <li>
                          Buka <strong>Google Cloud Console</strong> → aktifkan{' '}
                          <strong>YouTube Data API v3</strong> &amp;{' '}
                          <strong>Google Drive API</strong>.
                        </li>
                        <li>
                          Buat <strong>OAuth Client ID (Web Application)</strong> lalu tempel{' '}
                          <em>Authorized Redirect URI</em> di bawah ini.
                        </li>
                        <li>
                          Masukkan <strong>Client ID</strong> & <strong>Client Secret</strong> di
                          bawah lalu klik <strong>Simpan & Hubungkan Google</strong>.
                        </li>
                      </ol>
                    ) : (
                      <div className="space-y-2">
                        <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-[#4F3F32]">
                          <li>
                            Buka <strong>TikTok Developer Portal</strong> → tambahkan produk{' '}
                            <strong>Login Kit</strong> &amp; <strong>Content Posting API</strong>.
                          </li>
                          <li>
                            Unggah <strong>App Icon (1024×1024 PNG)</strong>, tempel{' '}
                            <em>Terms/Privacy URL</em> &amp; <em>Redirect URI</em> (lihat juga{' '}
                            <strong>TikTok Developer Portal Kit</strong> di panel kiri).
                          </li>
                          <li>
                            Masukkan <strong>Client Key</strong> &amp; <strong>Client Secret</strong> di
                            bawah lalu klik <strong>Simpan &amp; Hubungkan TikTok</strong>.
                          </li>
                        </ol>
                        <div className="flex flex-wrap items-center gap-2 rounded border border-[#D9CBB5] bg-[#FFFDF7] p-2">
                          <img
                            src="icons/pixellife-app-icon-512.png"
                            alt="PixelLife Icon"
                            className="h-9 w-9 shrink-0 rounded border border-[#2B2118]"
                          />
                          <div className="min-w-0 flex-1 text-[11px] text-[#4F3F32]">
                            <strong className="text-[#2B2118]">App Icon TikTok (1024×1024 PNG)</strong>
                            <div>Siap unggah ke TikTok Developer Portal</div>
                          </div>
                          <a
                            href="icons/pixellife-app-icon-1024.png"
                            download="pixellife-app-icon-1024.png"
                            className="pixel-btn pixel-btn-sage w-full py-1 text-[11px] sm:w-auto"
                          >
                            <Download className="h-3 w-3" />
                            <span>Unduh 1024×1024</span>
                          </a>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#2B2118]">
                        Authorized Redirect URI (Salin & tempel di Console):
                      </label>
                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <input
                          readOnly
                          value={redirectUri}
                          onFocus={(e) => e.target.select()}
                          className="pixel-input min-w-0 flex-1 bg-[#F7F0E3] font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => void copyRedirectUri(conn.platform, redirectUri)}
                          className="pixel-btn pixel-btn-neutral w-full shrink-0 py-1 text-[11px] sm:w-auto"
                        >
                          {copiedUriFor === conn.platform ? (
                            <Check className="h-3 w-3 text-[#3B7A57]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedUriFor === conn.platform ? 'Tersalin!' : 'Salin'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        id={`input-oauth-client-id-${conn.platform}`}
                        className="pixel-input text-xs"
                        placeholder={
                          conn.platform === 'youtube_shorts'
                            ? 'Google OAuth Client ID (...apps.googleusercontent.com)'
                            : 'TikTok Client Key'
                        }
                        value={oauthClientIds[conn.platform] ?? ''}
                        onChange={(e) =>
                          setOauthClientIds((prev) => ({
                            ...prev,
                            [conn.platform]: e.target.value,
                          }))
                        }
                      />
                      <input
                        id={`input-oauth-client-secret-${conn.platform}`}
                        type="password"
                        className="pixel-input text-xs"
                        placeholder={
                          conn.platform === 'youtube_shorts'
                            ? 'Google OAuth Client Secret (GOCSPX-...)'
                            : 'TikTok Client Secret'
                        }
                        value={oauthClientSecrets[conn.platform] ?? ''}
                        onChange={(e) =>
                          setOauthClientSecrets((prev) => ({
                            ...prev,
                            [conn.platform]: e.target.value,
                          }))
                        }
                      />
                    </div>

                    {cardError && (
                      <div className="break-words rounded border border-[#B83B3B] bg-[#FCE8E8] px-2.5 py-1.5 text-[11px] font-bold text-[#B83B3B]">
                        {cardError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setOauthSetupOpen((prev) => ({ ...prev, [conn.platform]: false }))
                        }
                        className="pixel-btn pixel-btn-neutral w-full py-1 text-[11px] sm:w-auto"
                      >
                        Tutup
                      </button>
                      <button
                        type="button"
                        disabled={isOAuthBusy}
                        onClick={() => void handleSaveAndConnectOAuth(conn.platform)}
                        className="pixel-btn pixel-btn-primary w-full py-1 text-[11px] sm:w-auto"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>
                          {isOAuthBusy
                            ? 'Menyimpan...'
                            : conn.platform === 'youtube_shorts'
                              ? 'Simpan & Hubungkan Google'
                              : 'Simpan & Hubungkan TikTok'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {cardError && !isSetupOpen && (
                  <div className="mt-2 break-words rounded border border-[#B83B3B] bg-[#FCE8E8] px-2.5 py-1.5 text-[11px] font-bold text-[#B83B3B]">
                    {cardError}
                  </div>
                )}

                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <input
                    className="pixel-input text-xs sm:col-span-3"
                    value={handleVal}
                    onChange={(e) =>
                      setHandleInputs((prev) => ({ ...prev, [conn.platform]: e.target.value }))
                    }
                    placeholder="@handle"
                  />
                  <input
                    className="pixel-input text-xs sm:col-span-3"
                    value={accountIdVal}
                    onChange={(e) =>
                      setAccountIdInputs((prev) => ({ ...prev, [conn.platform]: e.target.value }))
                    }
                    placeholder={meta.accountIdLabel}
                  />
                  <input
                    type="password"
                    className="pixel-input text-xs sm:col-span-4"
                    value={tokenVal}
                    onChange={(e) =>
                      setTokenInputs((prev) => ({ ...prev, [conn.platform]: e.target.value }))
                    }
                    placeholder="OAuth / Access Token"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateConnection(conn.platform, {
                        handle: handleVal,
                        accountId: accountIdVal,
                        accessToken: tokenVal || undefined,
                      });
                      setTokenInputs((prev) => ({ ...prev, [conn.platform]: '' }));
                      setSavedPlatform(conn.platform);
                      setTimeout(() => setSavedPlatform(null), 1800);
                    }}
                    className="pixel-btn pixel-btn-neutral sm:col-span-2"
                  >
                    {savedPlatform === conn.platform ? 'OK!' : 'Simpan'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
};
