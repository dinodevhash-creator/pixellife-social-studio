import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  HardDrive,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ClipperFleetSnapshot } from '../../../shared/types';
import { api } from '../../lib/api';
import { TikTokDeveloperKitCard } from '../TikTokDeveloperKitCard';

interface Props {
  fleet: ClipperFleetSnapshot;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const ClipperSettingsPanel: React.FC<Props> = ({ fleet, onRefresh, onNotify }) => {
  const [connectingMaster, setConnectingMaster] = useState(false);
  const [refreshingMaster, setRefreshingMaster] = useState(false);

  // Global OAuth App creds
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [tiktokClientKey, setTiktokClientKey] = useState('');
  const [tiktokClientSecret, setTiktokClientSecret] = useState('');
  const [savingOAuth, setSavingOAuth] = useState<'google' | 'tiktok' | null>(null);

  // Gemini & Public URL
  const [geminiKey, setGeminiKey] = useState('');
  const [publicBaseUrl, setPublicBaseUrl] = useState(fleet.publicBaseUrl || '');
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [copiedUri, setCopiedUri] = useState<string | null>(null);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUri(text);
      setTimeout(() => setCopiedUri(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleConnectMasterDrive = async () => {
    setConnectingMaster(true);
    try {
      const info = await api.getAccountOAuthStart('master_drive', {
        returnTo: 'settings',
        purpose: 'master_drive',
      });
      if (info.configured && info.authorizeUrl) {
        window.location.assign(info.authorizeUrl);
        return;
      }
      onNotify('Isi Google OAuth Client ID & Secret di bawah ini terlebih dahulu.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghubungkan Master Drive.');
    } finally {
      setConnectingMaster(false);
    }
  };

  const { masterDrive, oauthApps } = fleet;

  return (
    <div className="space-y-4">
      {/* 1. Master Google Drive Auth */}
      <div id="card-master-google-drive" className="ops-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                masterDrive.driveConnected
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              <HardDrive className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Master Google Drive (Sumber Klip Bersama)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hubungkan 1 akun Google Drive utama untuk membaca folder klip milik banyak akun
                channel sekaligus (YouTube, TikTok, IG, dll.).
              </p>
              <div className="mt-1.5 text-xs font-bold">
                {masterDrive.driveConnected ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Terhubung{masterDrive.accountEmail ? ` • ${masterDrive.accountEmail}` : ''}
                    {masterDrive.youtubeHandle ? ` (${masterDrive.youtubeHandle})` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {masterDrive.error || 'Belum terhubung'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            {masterDrive.apiDisabled && masterDrive.apiEnableUrl && (
              <a
                href={masterDrive.apiEnableUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ops-btn ops-btn-primary text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Aktifkan Drive API</span>
              </a>
            )}
            <button
              id="btn-connect-master-drive"
              type="button"
              disabled={connectingMaster}
              onClick={() => void handleConnectMasterDrive()}
              className={`ops-btn text-xs ${
                masterDrive.driveConnected ? 'ops-btn-neutral' : 'ops-btn-primary'
              }`}
            >
              {connectingMaster ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ExternalLink className="h-3.5 w-3.5" />
              )}
              <span>
                {masterDrive.driveConnected ? 'Ganti Akun Master Drive' : 'Hubungkan Master Drive'}
              </span>
            </button>
            <button
              type="button"
              disabled={refreshingMaster}
              onClick={async () => {
                setRefreshingMaster(true);
                try {
                  await onRefresh();
                } finally {
                  setRefreshingMaster(false);
                }
              }}
              className="ops-btn ops-btn-neutral px-2.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingMaster ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Global OAuth App Credentials (1 App for Unlimited Accounts) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Google OAuth App */}
        <div className="ops-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-red-600" />
              <h3 className="text-sm font-extrabold text-slate-900">
                Google OAuth App (YouTube + Drive)
              </h3>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                oauthApps.google.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {oauthApps.google.configured ? 'Terkonfigurasi' : 'Belum Diatur'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Cukup isi 1 kali — dipakai untuk login banyak channel YouTube berbeda + Master Drive.
          </p>

          {oauthApps.google.redirectUri && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] border border-slate-200">
              <code className="truncate text-slate-700">{oauthApps.google.redirectUri}</code>
              <button
                type="button"
                onClick={() => void copyText(oauthApps.google.redirectUri)}
                className="shrink-0 font-bold text-orange-600 hover:underline"
              >
                {copiedUri === oauthApps.google.redirectUri ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          )}

          <div className="mt-2.5 space-y-2">
            <input
              type="text"
              className="ops-input text-xs"
              placeholder="Google Client ID (opsional jika sudah di env Fly.io)"
              value={googleClientId}
              onChange={(e) => setGoogleClientId(e.target.value)}
            />
            <input
              type="password"
              className="ops-input text-xs"
              placeholder="Google Client Secret"
              value={googleClientSecret}
              onChange={(e) => setGoogleClientSecret(e.target.value)}
            />
            <button
              type="button"
              disabled={savingOAuth === 'google'}
              onClick={async () => {
                setSavingOAuth('google');
                try {
                  await api.saveGlobalOAuthApp('youtube_shorts', {
                    clientId: googleClientId,
                    clientSecret: googleClientSecret,
                  });
                  setGoogleClientId('');
                  setGoogleClientSecret('');
                  onNotify('Kredensial Google OAuth App disimpan!');
                  await onRefresh();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menyimpan.');
                } finally {
                  setSavingOAuth(null);
                }
              }}
              className="ops-btn ops-btn-neutral text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan Google App</span>
            </button>
          </div>
        </div>

        {/* TikTok OAuth App */}
        <div className="ops-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-900" />
              <h3 className="text-sm font-extrabold text-slate-900">TikTok OAuth App</h3>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                oauthApps.tiktok.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {oauthApps.tiktok.configured ? 'Terkonfigurasi' : 'Belum Diatur'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Cukup isi 1 kali — bisa dipakai login banyak akun TikTok klipper secara terpisah.
          </p>

          {oauthApps.tiktok.redirectUri && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] border border-slate-200">
              <code className="truncate text-slate-700">{oauthApps.tiktok.redirectUri}</code>
              <button
                type="button"
                onClick={() => void copyText(oauthApps.tiktok.redirectUri)}
                className="shrink-0 font-bold text-orange-600 hover:underline"
              >
                {copiedUri === oauthApps.tiktok.redirectUri ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          )}

          <div className="mt-2.5 space-y-2">
            <input
              type="text"
              className="ops-input text-xs"
              placeholder="TikTok Client Key"
              value={tiktokClientKey}
              onChange={(e) => setTiktokClientKey(e.target.value)}
            />
            <input
              type="password"
              className="ops-input text-xs"
              placeholder="TikTok Client Secret"
              value={tiktokClientSecret}
              onChange={(e) => setTiktokClientSecret(e.target.value)}
            />
            <button
              type="button"
              disabled={savingOAuth === 'tiktok'}
              onClick={async () => {
                setSavingOAuth('tiktok');
                try {
                  await api.saveGlobalOAuthApp('tiktok', {
                    clientId: tiktokClientKey,
                    clientSecret: tiktokClientSecret,
                  });
                  setTiktokClientKey('');
                  setTiktokClientSecret('');
                  onNotify('Kredensial TikTok OAuth App disimpan!');
                  await onRefresh();
                } catch (err) {
                  onNotify(err instanceof Error ? err.message : 'Gagal menyimpan.');
                } finally {
                  setSavingOAuth(null);
                }
              }}
              className="ops-btn ops-btn-neutral text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan TikTok App</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. General: Gemini AI (Optional) & Public Base URL */}
      <div className="ops-card p-4">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-orange-600" />
          <h3 className="text-sm font-extrabold text-slate-900">
            Domain Publik &amp; Gemini AI Caption (Opsional)
          </h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-xs font-bold text-slate-700">
            Public Base URL (untuk OAuth &amp; IG Reels pull)
            <input
              type="url"
              className="ops-input mt-1 text-xs"
              placeholder="https://pixellife-social-studio-dino.fly.dev"
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
            />
          </label>
          <label className="text-xs font-bold text-slate-700">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-orange-500" />
              Gemini API Key ({fleet.aiStatus.geminiConfigured ? 'Aktif' : 'Template Lokal'})
            </span>
            <input
              type="password"
              className="ops-input mt-1 text-xs"
              placeholder="Opsional — kosongkan untuk pakai template cepat"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
          </label>
        </div>
        <button
          type="button"
          disabled={savingGeneral}
          onClick={async () => {
            setSavingGeneral(true);
            try {
              await api.updateAISettings({
                publicBaseUrl: publicBaseUrl.trim(),
                ...(geminiKey.trim() ? { geminiApiKey: geminiKey.trim() } : {}),
              });
              setGeminiKey('');
              onNotify('Pengaturan umum berhasil disimpan!');
              await onRefresh();
            } finally {
              setSavingGeneral(false);
            }
          }}
          className="ops-btn ops-btn-neutral mt-3 text-xs"
        >
          <Save className="h-3.5 w-3.5" />
          <span>Simpan Pengaturan Umum</span>
        </button>
      </div>

      {/* 4. Preserved TikTok Developer Portal Readiness Kit */}
      <TikTokDeveloperKitCard publicBaseUrl={fleet.publicBaseUrl} onNotify={onNotify} />
    </div>
  );
};
