import React, { useState } from 'react';
import { MessageSquare, Reply, Sparkles, Send } from 'lucide-react';
import {
  PLATFORM_META,
  type BrandProfile,
  type ContentItem,
  type InteractionItem,
} from '../../shared/types';

interface Props {
  brand: BrandProfile;
  contents: ContentItem[];
  interactions: InteractionItem[];
  onSimulateComments: (contentId?: string) => Promise<void>;
  onReply: (interactionId: string, customText?: string) => Promise<void>;
}

const SENTIMENT_STYLE: Record<InteractionItem['sentiment'], { label: string; bg: string; fg: string }> = {
  positive: { label: 'Positif', bg: '#E6F4EA', fg: '#2D5A3F' },
  question: { label: 'Pertanyaan', bg: '#E1EFF8', fg: '#1E5F8A' },
  neutral: { label: 'Netral', bg: '#EFE6D5', fg: '#685544' },
  complaint: { label: 'Keluhan', bg: '#FCE8E8', fg: '#B83B3B' },
};

export const FeedAndInboxPanel: React.FC<Props> = ({
  brand,
  contents,
  interactions,
  onSimulateComments,
  onReply,
}) => {
  const published = contents.filter((c) => c.status === 'published');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [simulating, setSimulating] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Simulated Published Feed */}
      <div className="pixel-panel p-4 lg:col-span-6">
        <div className="flex items-center justify-between border-b-2 border-[#E5D7C0] pb-2.5">
          <div>
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Simulated Social Feed ({published.length})
            </h2>
            <p className="text-xs text-[#685544]">
              Preview postingan yang telah dipublikasikan oleh Raka.
            </p>
          </div>
        </div>

        <div className="mt-3 max-h-[540px] space-y-4 overflow-y-auto pr-1">
          {published.map((item) => {
            const meta = PLATFORM_META[item.platform];
            return (
              <div
                key={item.id}
                className="rounded border-2 border-[#D9CBB5] bg-[#FFFDF7] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="shrink-0 rounded border border-[#2B2118] px-2 py-0.5 text-[11px] font-bold text-[#FFFDF7]"
                      style={{ backgroundColor: meta.accentColor }}
                    >
                      {meta.displayName}
                    </span>
                    <span className="truncate text-xs font-bold text-[#2B2118]">{brand.handle}</span>
                  </div>
                  <button
                    type="button"
                    disabled={simulating}
                    onClick={async () => {
                      setSimulating(true);
                      try {
                        await onSimulateComments(item.id);
                      } finally {
                        setSimulating(false);
                      }
                    }}
                    className="pixel-btn pixel-btn-neutral py-1 text-[11px]"
                  >
                    <Sparkles className="h-3 w-3 text-[#D96B27]" />
                    <span>Simulasi Komentar</span>
                  </button>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-12">
                  {item.visualSvg && (
                    <div
                      className="pixel-svg-preview overflow-hidden rounded border-2 border-[#2B2118] sm:col-span-5"
                      dangerouslySetInnerHTML={{ __html: item.visualSvg }}
                    />
                  )}
                  <div className={`min-w-0 ${item.visualSvg ? 'sm:col-span-7' : 'sm:col-span-12'}`}>
                    <p className="break-words whitespace-pre-line text-xs leading-relaxed text-[#2B2118]">
                      {item.caption}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.hashtags.map((tag) => (
                        <span key={tag} className="text-[11px] font-bold text-[#2E6F95]">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {published.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8C7865]">
              Belum ada postingan tayang. Publish konten dari Approval Queue atau Kalender.
            </p>
          )}
        </div>
      </div>

      {/* Auto-Reply Community Inbox */}
      <div className="pixel-panel p-4 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#0F766E]" />
            <div>
              <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                Auto-Reply Inbox ({interactions.length})
              </h2>
              <p className="text-xs text-[#685544]">
                Mila mendeteksi sentimen & membalas komentar sesuai Brand Voice.
              </p>
            </div>
          </div>
          <button
            id="btn-simulate-comments"
            type="button"
            disabled={simulating || published.length === 0}
            onClick={async () => {
              setSimulating(true);
              try {
                await onSimulateComments();
              } finally {
                setSimulating(false);
              }
            }}
            className="pixel-btn pixel-btn-primary w-full sm:w-auto"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{simulating ? 'Memproses...' : 'Simulasi Interaksi Baru'}</span>
          </button>
        </div>

        <div className="mt-3 max-h-[540px] space-y-3 overflow-y-auto pr-1">
          {interactions.map((inter) => {
            const meta = PLATFORM_META[inter.platform];
            const sent = SENTIMENT_STYLE[inter.sentiment];
            const draft = replyDrafts[inter.id] ?? inter.replyText ?? '';

            return (
              <div
                key={inter.id}
                className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#FFFDF7]"
                    style={{ backgroundColor: meta.accentColor }}
                  >
                    {meta.shortName}
                  </span>
                  <span className="font-bold text-[#2B2118]">{inter.authorName}</span>
                  <span className="text-[#8C7865]">{inter.authorHandle}</span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: sent.bg, color: sent.fg }}
                  >
                    {sent.label}
                  </span>
                  <span
                    className={`ml-auto rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      inter.status === 'replied'
                        ? 'bg-[#3B7A57] text-[#FFFDF7]'
                        : 'bg-[#D96B27] text-[#FFFDF7]'
                    }`}
                  >
                    {inter.status}
                  </span>
                </div>

                <p className="mt-2 rounded bg-[#FFFDF7] p-2 text-[#2B2118]">
                  &ldquo;{inter.message}&rdquo;
                </p>

                {inter.status === 'replied' ? (
                  <div className="mt-2 rounded border-l-4 border-[#3B7A57] bg-[#EEF6F0] p-2">
                    <div className="flex items-center gap-1 text-[11px] font-bold text-[#2D5A3F]">
                      <Reply className="h-3 w-3" />
                      <span>Dibalas oleh {inter.repliedByAgent ?? 'Mila'}:</span>
                    </div>
                    <p className="mt-0.5 text-[#2B2118]">{inter.replyText}</p>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      className="pixel-input flex-1 text-xs"
                      placeholder="Kosongkan agar Mila auto-reply dengan AI, atau ketik balasan..."
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [inter.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      disabled={replyingId === inter.id}
                      onClick={async () => {
                        setReplyingId(inter.id);
                        try {
                          await onReply(inter.id, draft || undefined);
                        } finally {
                          setReplyingId(null);
                        }
                      }}
                      className="pixel-btn pixel-btn-sage shrink-0"
                    >
                      <Send className="h-3 w-3" />
                      <span>{draft ? 'Kirim Balasan' : 'Auto-Reply Mila'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
