import React, { useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Download,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PLATFORM_META, type BrandProfile, type ContentItem } from '../../shared/types';
import { downloadSvgAsPng } from '../lib/exportPng';

interface Props {
  brand: BrandProfile;
  contents: ContentItem[];
  onApprove: (id: string, scheduledAt?: string) => Promise<void>;
  onPublishNow: (id: string) => Promise<void>;
  onRevise: (id: string, feedback: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  onUpdateCaption: (id: string, caption: string) => Promise<void>;
  onApproveAll?: (postSpacingHours: number) => Promise<void>;
}

export const ApprovalQueuePanel: React.FC<Props> = ({
  brand,
  contents,
  onApprove,
  onPublishNow,
  onRevise,
  onReject,
  onUpdateCaption,
  onApproveAll,
}) => {
  const pendingItems = contents.filter((c) => c.status === 'pending_approval');
  const [revisionMap, setRevisionMap] = useState<Record<string, string>>({});
  const [editingCaption, setEditingCaption] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approveAllSpacing, setApproveAllSpacing] = useState(6);
  const [approvingAll, setApprovingAll] = useState(false);

  const runBusy = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  if (pendingItems.length === 0) {
    return (
      <div className="pixel-panel p-8 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[#3B7A57]" />
        <h2 className="font-pixel mt-3 text-sm font-bold text-[#2B2118]">
          Antrean Approval Bersih!
        </h2>
        <p className="mt-1 text-xs text-[#685544]">
          Klik tombol <strong>Run AI Cycle</strong> di HUD atas agar Nara, Bima, dan Sora membuat
          paket konten & visual baru untuk Anda tinjau.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {onApproveAll && pendingItems.length >= 1 && (
        <div className="pixel-panel flex flex-col gap-2 border-[#2B2118] bg-[#E6F0F8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-xs text-[#154566]">
            <div className="font-bold">{pendingItems.length} konten menunggu persetujuan</div>
            <div>Setujui semua sekaligus &amp; jadwalkan berurutan agar Raka upload otomatis.</div>
          </div>
          <div className="flex items-center gap-1.5 sm:shrink-0">
            <select
              id="select-approve-all-spacing"
              className="pixel-input w-auto py-1 text-xs"
              value={approveAllSpacing}
              onChange={(e) => setApproveAllSpacing(Number(e.target.value))}
            >
              {[1, 3, 6, 12, 24].map((h) => (
                <option key={h} value={h}>
                  Tiap {h} jam
                </option>
              ))}
            </select>
            <button
              id="btn-approve-all"
              type="button"
              disabled={approvingAll}
              onClick={async () => {
                setApprovingAll(true);
                try {
                  await onApproveAll(approveAllSpacing);
                } finally {
                  setApprovingAll(false);
                }
              }}
              className="pixel-btn pixel-btn-primary flex-1 justify-center py-1.5 text-xs sm:flex-none"
            >
              {approvingAll ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarCheck className="h-3.5 w-3.5" />
              )}
              <span>Jadwalkan Semua Berurutan</span>
            </button>
          </div>
        </div>
      )}
      {pendingItems.map((item) => {
        const meta = PLATFORM_META[item.platform];
        const captionDraft = editingCaption[item.id] ?? item.caption;
        const feedback = revisionMap[item.id] ?? '';
        const isBusy = busyId === item.id;

        return (
          <article key={item.id} className="pixel-panel overflow-hidden">
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2B2118] bg-[#F4EAD8] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded border border-[#2B2118] px-2 py-0.5 text-xs font-bold text-[#FFFDF7]"
                  style={{ backgroundColor: meta.accentColor }}
                >
                  {meta.displayName}
                </span>
                <span className="rounded border border-[#2B2118] bg-[#FFFDF7] px-2 py-0.5 text-[11px] font-bold uppercase text-[#2B2118]">
                  {item.format.replace('_', ' ')} • {item.visualSpec.aspectRatio}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3B7A57]">
                  <Sparkles className="h-3.5 w-3.5" /> Viral Score {item.viralScore}/100
                </span>
              </div>
              <span className="text-xs font-medium text-[#685544]">Oleh {item.createdBy}</span>
            </div>

            <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-12">
              {/* Visual Pixel Card Preview */}
              <div className="flex flex-col items-center justify-between gap-2 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-3 lg:col-span-5">
                <div
                  className="pixel-svg-preview w-full overflow-hidden rounded border-2 border-[#2B2118] bg-[#2B2118]"
                  style={{
                    maxWidth: item.visualSpec.aspectRatio === '9:16' ? '230px' : '100%',
                  }}
                  dangerouslySetInnerHTML={{ __html: item.visualSvg }}
                />
                <div className="flex w-full items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-[#685544]">
                    Tema: {item.visualSpec.theme.replace('_', ' ')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadSvgAsPng(
                        item.visualSvg,
                        `pixellife-${item.platform}-${item.id}.png`,
                      )
                    }
                    className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                  >
                    <Download className="h-3 w-3" />
                    <span>Unduh PNG</span>
                  </button>
                </div>
              </div>

              {/* Platform Mockup Copy & Review Controls */}
              <div className="flex flex-col justify-between gap-3 lg:col-span-7">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#2B2118]">{item.topic}</h3>
                      <p className="text-xs text-[#685544]">{item.trendReason}</p>
                    </div>
                  </div>

                  {/* Platform Preview Box */}
                  <div className="rounded border-2 border-[#D9CBB5] bg-[#FFFDF7] p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#2B2118] bg-[#D96B27] font-bold text-[#FFFDF7]">
                        {brand.name.charAt(0)}
                      </span>
                      <span className="font-bold text-[#2B2118]">{brand.name}</span>
                      <span className="truncate text-[#8C7865]">{brand.handle}</span>
                      <span className="ml-auto text-[11px] font-semibold text-[#685544]">
                        {captionDraft.length}/{meta.maxChars} chars
                      </span>
                    </div>

                    <textarea
                      rows={4}
                      className="pixel-input text-xs leading-relaxed"
                      value={captionDraft}
                      onChange={(e) =>
                        setEditingCaption((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      onBlur={() => {
                        if (captionDraft !== item.caption) {
                          void onUpdateCaption(item.id, captionDraft);
                        }
                      }}
                    />

                    {/* Thread Preview for X */}
                    {item.threadPosts.length > 0 && (
                      <div className="mt-2.5 space-y-1.5 border-l-2 border-[#D96B27] pl-3">
                        <div className="text-[11px] font-bold uppercase text-[#685544]">
                          Lanjutan Thread ({item.threadPosts.length} tweet)
                        </div>
                        {item.threadPosts.map((tp, idx) => (
                          <p key={idx} className="rounded bg-[#F7F0E3] p-2 text-xs text-[#2B2118]">
                            {tp}
                          </p>
                        ))}
                      </div>
                    )}

                    {/* Storyboard Script Preview for TikTok / Shorts */}
                    {item.videoScript.length > 0 && (
                      <div className="mt-2.5 space-y-1.5">
                        <div className="text-[11px] font-bold uppercase text-[#685544]">
                          Storyboard Video Pendek
                        </div>
                        {item.videoScript.map((scene, idx) => (
                          <div
                            key={idx}
                            className="rounded border border-[#E5D7C0] bg-[#F7F0E3] p-2 text-xs"
                          >
                            <span className="font-pixel text-[10px] font-bold text-[#D96B27]">
                              {scene.timecode}
                            </span>
                            <p className="mt-0.5 text-[#685544]">
                              <strong>Visual:</strong> {scene.visual}
                            </p>
                            <p className="text-[#2B2118]">
                              <strong>VO:</strong> &ldquo;{scene.voiceover}&rdquo;
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Hashtags */}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.hashtags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-[#EFE6D5] px-2 py-0.5 text-[11px] font-bold text-[#2E6F95]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Agent Revision Prompt */}
                <div className="space-y-2 border-t-2 border-[#E5D7C0] pt-3">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      className="pixel-input flex-1 text-xs"
                      placeholder="Minta Bima & Sora merevisi? Contoh: Buat lebih lucu & tambahkan promo diskon 20%..."
                      value={feedback}
                      onChange={(e) =>
                        setRevisionMap((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      disabled={isBusy || !feedback.trim()}
                      onClick={() =>
                        runBusy(item.id, async () => {
                          await onRevise(item.id, feedback);
                          setRevisionMap((prev) => ({ ...prev, [item.id]: '' }));
                        })
                      }
                      className="pixel-btn pixel-btn-neutral shrink-0"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Minta Revisi AI</span>
                    </button>
                  </div>

                  {/* Primary Decision Buttons */}
                  <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runBusy(item.id, () => onReject(item.id))}
                      className="pixel-btn pixel-btn-danger w-full sm:w-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Tolak</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runBusy(item.id, () => onApprove(item.id))}
                      className="pixel-btn pixel-btn-sage w-full sm:w-auto"
                    >
                      <CalendarCheck className="h-3.5 w-3.5" />
                      <span>Approve & Jadwalkan</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => runBusy(item.id, () => onPublishNow(item.id))}
                      className="pixel-btn pixel-btn-primary w-full sm:w-auto"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Publish Sekarang</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};
