import React, { useState } from 'react';
import { Calendar, Clock, Send } from 'lucide-react';
import { PLATFORM_META, type ContentItem } from '../../shared/types';

interface Props {
  contents: ContentItem[];
  onPublishNow: (id: string) => Promise<void>;
  onReschedule: (id: string, scheduledAt: string) => Promise<void>;
}

function toLocalDatetimeInput(iso: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 30 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const CalendarPanel: React.FC<Props> = ({ contents, onPublishNow, onReschedule }) => {
  const scheduled = contents
    .filter((c) => c.status === 'scheduled')
    .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
  const published = contents
    .filter((c) => c.status === 'published')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

  const [busyId, setBusyId] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Upcoming Scheduled Queue */}
      <div className="pixel-panel p-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-1 border-b-2 border-[#E5D7C0] pb-2.5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#1E5F8A]" />
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Jadwal Publikasi ({scheduled.length})
            </h2>
          </div>
          <span className="text-xs font-medium text-[#685544]">
            Raka memantau jadwal otomatis tiap 10 detik
          </span>
        </div>

        <div className="mt-3 space-y-3">
          {scheduled.map((item) => {
            const meta = PLATFORM_META[item.platform];
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="rounded border border-[#2B2118] px-2 py-0.5 text-[11px] font-bold text-[#FFFDF7]"
                      style={{ backgroundColor: meta.accentColor }}
                    >
                      {meta.displayName}
                    </span>
                    <span className="break-words text-xs font-extrabold text-[#2B2118]">
                      {item.topic}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[#685544]">{item.caption}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#D96B27]" />
                    <input
                      type="datetime-local"
                      className="pixel-input w-full py-1 text-xs sm:w-auto"
                      defaultValue={toLocalDatetimeInput(item.scheduledAt)}
                      onChange={(e) => {
                        if (e.target.value) {
                          void onReschedule(item.id, new Date(e.target.value).toISOString());
                        }
                      }}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={async () => {
                    setBusyId(item.id);
                    try {
                      await onPublishNow(item.id);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="pixel-btn pixel-btn-primary w-full shrink-0 sm:w-auto"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{busyId === item.id ? 'Mengirim...' : 'Publish Sekarang'}</span>
                </button>
              </div>
            );
          })}

          {scheduled.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8C7865]">
              Belum ada konten terjadwal. Setujui draft di tab <strong>Approval Queue</strong> untuk
              menjadwalkan posting.
            </p>
          )}
        </div>
      </div>

      {/* Published History */}
      <div className="pixel-panel p-4 lg:col-span-5">
        <div className="border-b-2 border-[#E5D7C0] pb-2.5">
          <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
            Riwayat Tayang ({published.length})
          </h2>
        </div>

        <div className="mt-3 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
          {published.map((item) => {
            const meta = PLATFORM_META[item.platform];
            return (
              <div
                key={item.id}
                className="rounded border border-[#D9CBB5] bg-[#FFFDF7] p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-[#FFFDF7]"
                    style={{ backgroundColor: meta.accentColor }}
                  >
                    {meta.shortName}
                  </span>
                  <span className="rounded bg-[#E6F4EA] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#2D5A3F]">
                    {item.publishMode}
                  </span>
                  <span className="ml-auto text-[10px] text-[#8C7865]">
                    {item.publishedAt
                      ? new Date(item.publishedAt).toLocaleString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: 'short',
                        })
                      : ''}
                  </span>
                </div>
                <p className="mt-1 break-words font-bold text-[#2B2118]">{item.topic}</p>
                <p className="mt-0.5 break-all text-[11px] text-[#8C7865]">
                  ID: {item.externalPostId}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
