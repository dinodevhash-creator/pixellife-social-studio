import React, { useState } from 'react';
import { Check, ExternalLink, Globe, KeyRound, Plug, Save, Sliders } from 'lucide-react';
import {
  PLATFORM_META,
  type AISettingsStatus,
  type PlatformConnection,
  type PlatformId,
  type PublishMode,
} from '../../shared/types';
import { api } from '../lib/api';

interface Props {
  ai: AISettingsStatus;
  connections: PlatformConnection[];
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
    },
  ) => Promise<void>;
}

export const SettingsPanel: React.FC<Props> = ({
  ai,
  connections,
  onSaveAISettings,
  onUpdateConnection,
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
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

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

  const handleOAuthConnect = async (platform: PlatformId) => {
    const info = await api.getOAuthStart(platform);
    if (info.configured && info.authorizeUrl) {
      window.open(info.authorizeUrl, '_blank', 'noopener,noreferrer');
    } else {
      setOauthNotice(
        `OAuth ${PLATFORM_META[platform].displayName} membutuhkan env: ${info.missingEnv.join(', ')} di server .env (atau masukkan Access Token langsung di kolom token).`,
      );
      setTimeout(() => setOauthNotice(null), 6000);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Gemini AI, FFmpeg Status & Public Base URL */}
      <form onSubmit={handleSaveAI} className="pixel-panel p-4 lg:col-span-5">
        <div className="flex items-center justify-between border-b-2 border-[#E5D7C0] pb-2.5">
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
              <div className={ai.provider === 'gemini' ? 'font-bold text-[#3B7A57]' : 'font-bold text-[#D96B27]'}>
                {ai.provider === 'gemini' ? 'Gemini Live' : 'Demo AI Engine'}
              </div>
            </div>
            <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
              <div className="text-[11px] font-bold text-[#685544]">Video Renderer</div>
              <div className={ai.ffmpegAvailable ? 'font-bold text-[#3B7A57]' : 'font-bold text-[#B83B3B]'}>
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
              <span>Public HTTPS Base URL (Untuk Instagram Reels Live)</span>
            </label>
            <input
              className="pixel-input"
              placeholder="https://studio-anda.onrender.com"
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-[#685544]">
              Meta Graph API menarik file MP4 Instagram Reels melalui URL publik HTTPS server ini.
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

      {/* Modular Social & Video Platform Adapters */}
      <div className="pixel-panel p-4 lg:col-span-7">
        <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <Plug className="h-4 w-4 text-[#1E5F8A]" />
          <div>
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Multi-Platform Video & Social Adapters ({connections.length})
            </h2>
            <p className="text-xs text-[#685544]">
              Default berjalan di Mode Simulasi. Isi Access Token + Account ID lalu pilih Live API
              Mode untuk unggah video/konten nyata.
            </p>
          </div>
        </div>

        {oauthNotice && (
          <div className="mt-2.5 rounded border-2 border-[#D96B27] bg-[#FDEBD3] p-2.5 text-xs font-semibold text-[#2B2118]">
            {oauthNotice}
          </div>
        )}

        <div className="mt-3 space-y-2.5">
          {connections.map((conn) => {
            const meta = PLATFORM_META[conn.platform];
            const handleVal = handleInputs[conn.platform] ?? conn.handle;
            const accountIdVal = accountIdInputs[conn.platform] ?? conn.accountId;
            const tokenVal = tokenInputs[conn.platform] ?? '';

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
                    {conn.oauthSupported && (
                      <button
                        type="button"
                        onClick={() => void handleOAuthConnect(conn.platform)}
                        className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Connect OAuth</span>
                      </button>
                    )}
                    {conn.platform === 'tiktok' && (
                      <select
                        className="pixel-input w-auto py-1 text-[11px] font-bold"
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
                      className="pixel-input w-auto py-1 text-xs font-bold"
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

                <p className="mt-1 text-[11px] text-[#685544]">{conn.apiGuide}</p>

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
  );
};
