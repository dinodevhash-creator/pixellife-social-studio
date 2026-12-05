import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { TikTokVerificationFileEntry } from '../../shared/types';
import { api } from '../lib/api';
import { TikTokDemoRecorderSection } from './TikTokDemoRecorderSection';

interface Props {
  publicBaseUrl: string;
  onNotify: (msg: string) => void;
}

const APP_DESCRIPTION_EN =
  'PixelLife Social Studio is a collaborative web studio for creators and brands to plan campaigns, edit and format vertical 9:16 short videos, preview captions, and publish or schedule approved videos directly to connected TikTok and social media accounts.';

const SCOPE_EXPLANATION_EN =
  'user.info.basic: Displays the authenticated creator handle, nickname, and open ID inside the studio dashboard. video.upload: Uploads user-approved MP4 short videos as drafts to the creator TikTok Inbox for final review in the TikTok app. video.publish: Publishes user-approved videos directly to TikTok after querying creator_info and collecting explicit privacy level, interaction toggles (comment/duet/stitch), commercial disclosure, and Music Usage Confirmation.';

export const TikTokDeveloperKitCard: React.FC<Props> = ({ publicBaseUrl, onNotify }) => {
  const txtFileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [verifyFilename, setVerifyFilename] = useState('');
  const [verifyContent, setVerifyContent] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [verifyFiles, setVerifyFiles] = useState<TikTokVerificationFileEntry[]>([]);
  const [verifyConfigured, setVerifyConfigured] = useState(false);
  const [savingVerify, setSavingVerify] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const isStandalone = api.isStandalone();

  const resolvedBase = (
    publicBaseUrl.trim() ||
    (typeof window !== 'undefined'
      ? window.location.origin
      : 'https://pixellife-social-studio-dino.fly.dev')
  ).replace(/\/$/, '');

  // Trailing slash is critical for TikTok URL Prefix literal matching!
  const websiteUrlWithSlash = `${resolvedBase}/`;
  const termsUrl = isStandalone ? `${resolvedBase}/terms.html` : `${resolvedBase}/terms`;
  const privacyUrl = isStandalone ? `${resolvedBase}/privacy.html` : `${resolvedBase}/privacy`;
  const redirectUri = `${resolvedBase}/api/oauth/tiktok/callback`;

  const applyVerificationState = (cfg: {
    filename: string;
    content: string;
    contactEmail: string;
    configured: boolean;
    files?: TikTokVerificationFileEntry[];
  }) => {
    setVerifyFilename(cfg.filename);
    setVerifyContent(cfg.content);
    setContactEmail(cfg.contactEmail);
    setVerifyFiles(cfg.files ?? []);
    setVerifyConfigured(cfg.configured);
  };

  useEffect(() => {
    if (isStandalone) return;
    let active = true;
    api
      .getTikTokVerification()
      .then((cfg) => {
        if (!active) return;
        applyVerificationState(cfg);
      })
      .catch(() => {
        // Ignore on initial offline render
      });
    return () => {
      active = false;
    };
  }, [isStandalone]);

  const copyValue = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify(`${label} berhasil disalin!`);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify(`Pilih teks ${label} secara manual untuk menyalin.`);
    }
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVerify(true);
    setVerifyError(null);
    try {
      const updated = await api.saveTikTokVerification({
        filename: verifyFilename.trim() || undefined,
        content: verifyContent.trim() || undefined,
        contactEmail: contactEmail.trim(),
      });
      applyVerificationState(updated);
      onNotify(
        updated.configured
          ? `File verifikasi ${updated.filename} aktif live (${updated.files.length} file)!`
          : 'Pengaturan verifikasi & kontak legal berhasil disimpan.',
      );
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal menyimpan file verifikasi.');
    } finally {
      setSavingVerify(false);
    }
  };

  const handlePickVerificationTxtFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSavingVerify(true);
    setVerifyError(null);
    try {
      const text = (await file.text()).trim();
      setVerifyFilename(file.name);
      setVerifyContent(text);
      const updated = await api.saveTikTokVerification({
        filename: file.name,
        content: text,
        contactEmail: contactEmail.trim(),
      });
      applyVerificationState(updated);
      onNotify(
        `File "${file.name}" terbaca & langsung aktif live! Sekarang klik Verify di TikTok Portal.`,
      );
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal memproses file .txt TikTok.');
    } finally {
      setSavingVerify(false);
      if (txtFileInputRef.current) txtFileInputRef.current.value = '';
    }
  };

  const handleDeleteVerificationFile = async (filename: string) => {
    setSavingVerify(true);
    setVerifyError(null);
    try {
      const updated = await api.saveTikTokVerification({ deleteFilename: filename });
      applyVerificationState(updated);
      onNotify(`File verifikasi "${filename}" dihapus.`);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Gagal menghapus file verifikasi.');
    } finally {
      setSavingVerify(false);
    }
  };

  const copyRows: Array<{
    key: string;
    label: string;
    hint?: string;
    value: string;
    openHref?: string;
    mono?: boolean;
  }> = [
    { key: 'app_name', label: 'App Name', value: 'PixelLife Social Studio' },
    {
      key: 'website',
      label: 'Website URL & URL Prefix (Wajib Akhiran "/")',
      hint: 'Pakai URL persis dengan "/" di akhir di tombol URL properties (Production) DAN di kolom Web → Website URL agar langsung terverifikasi.',
      value: websiteUrlWithSlash,
      openHref: websiteUrlWithSlash,
      mono: true,
    },
    { key: 'terms', label: 'Terms of Service URL', value: termsUrl, openHref: termsUrl, mono: true },
    {
      key: 'privacy',
      label: 'Privacy Policy URL',
      value: privacyUrl,
      openHref: privacyUrl,
      mono: true,
    },
    { key: 'redirect', label: 'Login Kit Redirect URI', value: redirectUri, mono: true },
  ];

  return (
    <div id="tiktok-developer-kit" className="pixel-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
          <div>
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              TikTok Developer Portal Kit
            </h2>
            <p className="text-[11px] text-[#685544]">
              App Icon 1024×1024, URL Legal, Verifikasi `.txt`, &amp; Demo Video MP4 siap pakai.
            </p>
          </div>
        </div>
        <span className="rounded bg-[#0F766E] px-2 py-0.5 text-[10px] font-bold uppercase text-[#FFFDF7]">
          Siap Portal
        </span>
      </div>

      <div className="mt-3 space-y-3 text-xs">
        {/* 1. Downloadable 1024x1024 App Icon */}
        <div className="rounded border-2 border-[#2B2118] bg-[#FFF8EE] p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <img
              src="icons/pixellife-app-icon-512.png"
              alt="PixelLife Social Studio App Icon"
              className="h-16 w-16 shrink-0 rounded border-2 border-[#2B2118] shadow-[2px_2px_0px_#2B2118]"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="font-bold text-[#2B2118]">
                App Icon Resmi (Exact 1024×1024 px PNG)
              </div>
              <p className="text-[11px] text-[#685544]">
                Solid RGB PNG tanpa blur (&lt; 10 KB, syarat TikTok maks 5 MB). Aman untuk masking
                kotak/bulat di TikTok Portal, Google OAuth, &amp; Home Screen HP.
              </p>
              <div className="grid grid-cols-1 gap-2 pt-0.5 sm:flex sm:flex-wrap">
                <a
                  id="btn-download-app-icon-1024"
                  href="icons/pixellife-app-icon-1024.png"
                  download="pixellife-app-icon-1024.png"
                  className="pixel-btn pixel-btn-primary w-full py-1 text-[11px] sm:w-auto"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh 1024×1024 PNG (TikTok)</span>
                </a>
                <a
                  href="icons/pixellife-app-icon-512.png"
                  download="pixellife-app-icon-512.png"
                  className="pixel-btn pixel-btn-neutral w-full py-1 text-[11px] sm:w-auto"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh 512×512 PNG (Google / PWA)</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Copy-Paste Ready Portal Fields */}
        <div className="space-y-2">
          <div className="font-bold text-[#2B2118]">
            Data Pendaftaran &amp; URL Wajib (Salin ke TikTok Developer Portal)
          </div>
          {copyRows.map((row) => (
            <div key={row.key} className="space-y-1">
              <label className="block text-[11px] font-bold text-[#4F3F32]">{row.label}</label>
              <div className="flex flex-col gap-1.5 sm:flex-row">
                <input
                  readOnly
                  value={row.value}
                  onFocus={(e) => e.target.select()}
                  className={`pixel-input min-w-0 flex-1 bg-[#F7F0E3] text-[11px] ${
                    row.mono ? 'font-mono' : 'font-semibold'
                  }`}
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyValue(row.key, row.value, row.label)}
                    className="pixel-btn pixel-btn-neutral flex-1 py-1 text-[11px] sm:flex-none"
                  >
                    {copiedKey === row.key ? (
                      <Check className="h-3 w-3 text-[#3B7A57]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedKey === row.key ? 'Tersalin!' : 'Salin'}</span>
                  </button>
                  {row.openHref && (
                    <a
                      href={row.openHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                      title={`Buka ${row.label}`}
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
              {row.hint && <p className="text-[10.5px] text-[#8C4A1C]">{row.hint}</p>}
            </div>
          ))}
        </div>

        {/* 3. App Description & Scope Review Explanation */}
        <div className="grid grid-cols-1 gap-2 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="font-bold text-[#2B2118]">
              App Description &amp; Products/Scopes Checklist
            </span>
            <span className="rounded bg-[#E5D7C0] px-1.5 py-0.5 text-[10px] font-bold text-[#4F3F32]">
              Login Kit + Content Posting API
            </span>
          </div>
          <p className="break-words text-[11px] text-[#4F3F32]">
            <strong>Scopes:</strong> <code>user.info.basic</code>, <code>video.upload</code>,{' '}
            <code>video.publish</code>
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => void copyValue('desc', APP_DESCRIPTION_EN, 'App Description')}
              className="pixel-btn pixel-btn-neutral w-full py-1 text-[11px]"
            >
              {copiedKey === 'desc' ? (
                <Check className="h-3 w-3 text-[#3B7A57]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedKey === 'desc' ? 'Tersalin!' : 'Salin App Description (EN)'}</span>
            </button>
            <button
              type="button"
              onClick={() => void copyValue('scope', SCOPE_EXPLANATION_EN, 'Scope Explanation')}
              className="pixel-btn pixel-btn-neutral w-full py-1 text-[11px]"
            >
              {copiedKey === 'scope' ? (
                <Check className="h-3 w-3 text-[#3B7A57]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>{copiedKey === 'scope' ? 'Tersalin!' : 'Salin Penjelasan Scope Review'}</span>
            </button>
          </div>
        </div>

        {/* 4. Dynamic URL Ownership Verification File (.txt) — Multi-file + 1-click Upload */}
        <form
          onSubmit={handleSaveVerification}
          className="space-y-2.5 rounded border-2 border-[#0F766E] bg-[#F2FBF9] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold text-[#2B2118]">
              <FileCheck2 className="h-4 w-4 text-[#0F766E]" />
              <span>Verifikasi Kepemilikan URL TikTok (.txt Tanpa Redeploy)</span>
            </div>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                verifyConfigured
                  ? 'bg-[#3B7A57] text-[#FFFDF7]'
                  : 'bg-[#E5D7C0] text-[#685544]'
              }`}
            >
              {verifyConfigured ? `${verifyFiles.length} File Aktif` : 'Belum Diisi'}
            </span>
          </div>

          <p className="text-[11px] text-[#4F3F32]">
            Di TikTok Portal (tab <strong>Production</strong>) klik <strong>URL properties</strong> →
            pilih <strong>URL prefix</strong> → masukkan <code>{websiteUrlWithSlash}</code> → unduh
            file <code>.txt</code> → pilih file tersebut di tombol bawah (otomatis aktif di root &amp;
            subpath!).
          </p>

          <div>
            <input
              ref={txtFileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => void handlePickVerificationTxtFile(e)}
              className="hidden"
            />
            <button
              id="btn-upload-tiktok-verify-txt"
              type="button"
              disabled={savingVerify || isStandalone}
              onClick={() => txtFileInputRef.current?.click()}
              className="pixel-btn pixel-btn-primary w-full py-1.5 text-[11px]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {savingVerify
                  ? 'Mengaktifkan File...'
                  : 'Pilih File .txt dari TikTok (Otomatis Aktif Live)'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-0.5 block text-[11px] font-bold text-[#2B2118]">
                Atau Isi Manual Nama File (.txt)
              </label>
              <input
                id="input-tiktok-verify-filename"
                className="pixel-input font-mono text-xs"
                placeholder="tiktokAbCd123456.txt"
                value={verifyFilename}
                onChange={(e) => setVerifyFilename(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-0.5 block text-[11px] font-bold text-[#2B2118]">
                Email Kontak di Terms &amp; Privacy (Opsional)
              </label>
              <input
                id="input-legal-contact-email"
                type="email"
                className="pixel-input text-xs"
                placeholder="support@domainanda.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="mb-0.5 block text-[11px] font-bold text-[#2B2118]">
              Isi Token File Verifikasi
            </label>
            <input
              id="input-tiktok-verify-content"
              className="pixel-input font-mono text-xs"
              placeholder="tiktok-developers-site-verification=XXXXXXXXXXXX"
              value={verifyContent}
              onChange={(e) => setVerifyContent(e.target.value)}
            />
          </div>

          {verifyError && (
            <div className="break-words rounded border border-[#B83B3B] bg-[#FCE8E8] px-2.5 py-1.5 text-[11px] font-bold text-[#B83B3B]">
              {verifyError}
            </div>
          )}

          <button
            id="btn-save-tiktok-verify"
            type="submit"
            disabled={savingVerify || isStandalone}
            className="pixel-btn pixel-btn-sage w-full py-1 text-[11px] sm:w-auto"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{savingVerify ? 'Menyimpan...' : 'Simpan Manual & Aktifkan'}</span>
          </button>

          {verifyFiles.length > 0 && (
            <div className="space-y-1.5 border-t border-[#C5E3DD] pt-2">
              <div className="text-[11px] font-bold text-[#2B2118]">
                File Verifikasi Aktif di Server ({verifyFiles.length}):
              </div>
              {verifyFiles.map((vf) => (
                <div
                  key={vf.filename}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#C5E3DD] bg-[#FFFDF7] px-2 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono font-bold text-[#2B2118]">{vf.filename}</div>
                    <div className="truncate font-mono text-[10px] text-[#685544]">{vf.content}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={vf.verificationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pixel-btn pixel-btn-neutral py-0.5 text-[10px]"
                      title="Tes buka file verifikasi (200 OK)"
                    >
                      <ExternalLink className="h-3 w-3 text-[#0F766E]" />
                      <span>Tes</span>
                    </a>
                    <button
                      type="button"
                      disabled={savingVerify}
                      onClick={() => void handleDeleteVerificationFile(vf.filename)}
                      className="pixel-btn pixel-btn-danger px-1.5 py-0.5 text-[10px]"
                      title={`Hapus ${vf.filename}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* 5. Demo Video Download + Built-in Sandbox Screen Recorder */}
        <TikTokDemoRecorderSection onNotify={onNotify} />
      </div>
    </div>
  );
};
