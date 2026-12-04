import React, { useState } from 'react';
import { Check, KeyRound, Plug, Save, Sliders } from 'lucide-react';
import type {
  AISettingsStatus,
  PlatformConnection,
  PlatformId,
  PublishMode,
} from '../../shared/types';

interface Props {
  ai: AISettingsStatus;
  connections: PlatformConnection[];
  onSaveAISettings: (patch: {
    geminiApiKey?: string;
    model?: string;
    forceDemoMode?: boolean;
    simulationSpeed?: number;
  }) => Promise<void>;
  onUpdateConnection: (
    platform: PlatformId,
    patch: { enabled?: boolean; mode?: PublishMode; handle?: string; accessToken?: string },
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
  const [savedAI, setSavedAI] = useState(false);

  const [tokenInputs, setTokenInputs] = useState<Record<string, string>>({});
  const [handleInputs, setHandleInputs] = useState<Record<string, string>>({});
  const [savedPlatform, setSavedPlatform] = useState<string | null>(null);

  const handleSaveAI = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveAISettings({
      geminiApiKey: geminiApiKey.trim() ? geminiApiKey.trim() : undefined,
      model,
      forceDemoMode,
      simulationSpeed,
    });
    setGeminiApiKey('');
    setSavedAI(true);
    setTimeout(() => setSavedAI(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Gemini AI & Pixel Simulation Settings */}
      <form onSubmit={handleSaveAI} className="pixel-panel p-4 lg:col-span-5">
        <div className="flex items-center justify-between border-b-2 border-[#E5D7C0] pb-2.5">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#D96B27]" />
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Gemini AI & Studio Engine
            </h2>
          </div>
          <button type="submit" className="pixel-btn pixel-btn-sage">
            {savedAI ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{savedAI ? 'Tersimpan' : 'Simpan'}</span>
          </button>
        </div>

        <div className="mt-3 space-y-3 text-xs">
          <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
            <div className="font-bold text-[#2B2118]">
              Status Aktif:{' '}
              <span className={ai.provider === 'gemini' ? 'text-[#3B7A57]' : 'text-[#D96B27]'}>
                {ai.provider === 'gemini' ? 'Gemini API Live' : 'Local Demo AI Engine'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-[#685544]">
              {ai.geminiConfigured
                ? 'GEMINI_API_KEY terdeteksi. Anda bisa beralih antara Gemini Live dan Demo Mode kapan saja.'
                : 'GEMINI_API_KEY belum diisi. Semua agen tetap bekerja penuh menggunakan Local Demo Engine.'}
            </p>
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

      {/* Modular Social Platform Adapters */}
      <div className="pixel-panel p-4 lg:col-span-7">
        <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <Plug className="h-4 w-4 text-[#1E5F8A]" />
          <div>
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Multi-Platform Adapters ({connections.length} Platform)
            </h2>
            <p className="text-xs text-[#685544]">
              Default berjalan di Mode Simulasi. Masukkan token resmi untuk mengaktifkan mode Live.
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-2.5">
          {connections.map((conn) => {
            const handleVal = handleInputs[conn.platform] ?? conn.handle;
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
                      Max {conn.maxChars} chars • {conn.aspectRatio}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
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
                    className="pixel-input text-xs sm:col-span-4"
                    value={handleVal}
                    onChange={(e) =>
                      setHandleInputs((prev) => ({ ...prev, [conn.platform]: e.target.value }))
                    }
                    placeholder="@handle"
                  />
                  <input
                    type="password"
                    className="pixel-input text-xs sm:col-span-5"
                    value={tokenVal}
                    onChange={(e) =>
                      setTokenInputs((prev) => ({ ...prev, [conn.platform]: e.target.value }))
                    }
                    placeholder="OAuth / Access Token (opsional)"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await onUpdateConnection(conn.platform, {
                        handle: handleVal,
                        accessToken: tokenVal || undefined,
                      });
                      setTokenInputs((prev) => ({ ...prev, [conn.platform]: '' }));
                      setSavedPlatform(conn.platform);
                      setTimeout(() => setSavedPlatform(null), 1800);
                    }}
                    className="pixel-btn pixel-btn-neutral sm:col-span-3"
                  >
                    {savedPlatform === conn.platform ? 'Tersimpan!' : 'Simpan Adapter'}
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
