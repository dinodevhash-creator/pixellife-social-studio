import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import {
  PLATFORM_META,
  type ClipperAccountWithMetrics,
  type ClipperMatrixResponse,
  type PublishJob,
} from '../../../shared/types';
import { api } from '../../lib/api';

interface Props {
  accounts: ClipperAccountWithMetrics[];
  recentJobs: PublishJob[];
  onRefreshFleet: () => Promise<void>;
  onNotify: (msg: string) => void;
  onQuickDropForAccount: (accountId: string) => void;
}

function formatDayHeader(dateStr: string): { dow: string; dm: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const dow = dt.toLocaleDateString('id-ID', { weekday: 'short', timeZone: 'UTC' });
  const dm = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  return { dow, dm };
}

function formatJobTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const ConsistencyMatrixPanel: React.FC<Props> = ({
  accounts,
  recentJobs,
  onRefreshFleet,
  onNotify,
  onQuickDropForAccount,
}) => {
  const [matrix, setMatrix] = useState<ClipperMatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);

  const loadMatrix = async () => {
    setLoading(true);
    try {
      const data = await api.getClipperMatrix(7);
      setMatrix(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMatrix();
  }, [accounts.length, recentJobs.length]);

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  return (
    <div className="space-y-4">
      {/* 7-Day Consistency Matrix */}
      <div id="card-consistency-matrix" className="ops-card p-4">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-orange-600" />
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Matriks Konsistensi 7 Hari × Semua Akun
              </h2>
              <p className="text-xs text-slate-500">
                Hijau = slot penuh/tayang, Kuning = baru terisi sebagian, Merah/Kosong = butuh isi
                stok klip.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadMatrix()}
            className="ops-btn ops-btn-neutral w-fit py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Matriks</span>
          </button>
        </div>

        {loading && !matrix ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Memuat matriks 7 hari...</span>
          </div>
        ) : !matrix || matrix.rows.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Tambahkan minimal 1 akun klipper untuk melihat matriks jadwal harian.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="py-2 pr-3">Akun</th>
                  {matrix.days.map((d, idx) => {
                    const { dow, dm } = formatDayHeader(d);
                    return (
                      <th key={d} className="px-1.5 py-2 text-center">
                        <div className={idx === 0 ? 'text-orange-600 font-extrabold' : ''}>
                          {idx === 0 ? 'Hari Ini' : dow}
                        </div>
                        <div className="text-[10px] font-medium text-slate-400">{dm}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.rows.map(({ account, cells }) => {
                  const meta = PLATFORM_META[account.platform];
                  return (
                    <tr key={account.id}>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-extrabold text-white"
                            style={{ backgroundColor: account.colorTag || meta.accentColor }}
                          >
                            {meta.shortName}
                          </span>
                          <div className="min-w-0">
                            <div className="max-w-[150px] truncate font-bold text-slate-900">
                              {account.handle}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {account.metrics.dailyTarget}/hari • {account.metrics.runwayDays}h stok
                            </div>
                          </div>
                        </div>
                      </td>

                      {cells.map((cell) => {
                        const filled = cell.published + cell.scheduled;
                        const target = Math.max(1, cell.slotsTotal);
                        const style =
                          cell.failed > 0
                            ? 'border-rose-300 bg-rose-50 text-rose-800'
                            : filled === 0
                              ? 'border-dashed border-slate-200 bg-slate-50 text-slate-400 hover:border-orange-300'
                              : cell.published >= target
                                ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                                : filled >= target
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-amber-200 bg-amber-50 text-amber-800';
                        return (
                          <td key={cell.date} className="px-1.5 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                if (filled < target) onQuickDropForAccount(account.id);
                              }}
                              title={`${account.handle} (${cell.date}): ${cell.published} tayang, ${cell.scheduled} terjadwal dari target ${target}`}
                              className={`flex w-full flex-col items-center justify-center rounded-lg border py-1.5 transition-colors ${style}`}
                            >
                              <span className="text-xs font-extrabold">
                                {filled}/{target}
                              </span>
                              <span className="text-[9px] font-semibold">
                                {cell.failed > 0
                                  ? `${cell.failed} gagal`
                                  : cell.published > 0 && cell.scheduled === 0
                                    ? 'Tayang'
                                    : filled === 0
                                      ? 'Kosong'
                                      : cell.published > 0
                                        ? `${cell.published}✓ ${cell.scheduled}⏱`
                                        : 'Siap'}
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Publish Job Tracker */}
      <div className="ops-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Riwayat Upload &amp; Publish Jobs ({recentJobs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Pantau status upload live/simulasi semua akun dan retry 1-klik bila ada error API.
            </p>
          </div>
        </div>

        {recentJobs.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Belum ada riwayat upload. Saat klip jatuh tempo atau diupload manual, statusnya tampil
            di sini.
          </div>
        ) : (
          <div className="space-y-2">
            {recentJobs.slice(0, 20).map((job) => {
              const meta = PLATFORM_META[job.platform];
              const acc = job.accountId ? accountById.get(job.accountId) : undefined;
              const isFailed = job.status === 'failed';
              const isPublished = job.status === 'published';

              return (
                <div
                  key={job.id}
                  className={`flex flex-col gap-2 rounded-lg border p-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                    isFailed
                      ? 'border-rose-200 bg-rose-50/50'
                      : isPublished
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isPublished ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : isFailed ? (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      )}
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                        style={{ backgroundColor: acc?.colorTag || meta.accentColor }}
                      >
                        {meta.shortName}
                      </span>
                      <span className="font-bold text-slate-900">
                        {acc?.handle || meta.displayName}
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500 border border-slate-200">
                        {job.mode} • {job.status}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatJobTime(job.updatedAt)}
                      </span>
                    </div>
                    {job.errorMessage && (
                      <div className="mt-1 break-words font-semibold text-rose-700">
                        {job.errorMessage}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {job.permalink && (
                      <a
                        href={job.permalink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ops-btn ops-btn-neutral py-1 text-[11px]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Buka Video</span>
                      </a>
                    )}
                    {isFailed && (
                      <button
                        type="button"
                        disabled={retryingJobId === job.id}
                        onClick={async () => {
                          setRetryingJobId(job.id);
                          try {
                            await api.retryPublishJob(job.id);
                            onNotify('Retry upload berhasil!');
                            await onRefreshFleet();
                            await loadMatrix();
                          } catch (err) {
                            onNotify(
                              `Retry gagal: ${err instanceof Error ? err.message : 'error'}`,
                            );
                            await onRefreshFleet();
                          } finally {
                            setRetryingJobId(null);
                          }
                        }}
                        className="ops-btn ops-btn-primary py-1 text-[11px]"
                      >
                        {retryingJobId === job.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3 w-3" />
                        )}
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
