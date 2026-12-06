import React, { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Flame,
  FolderSync,
  Loader2,
  Pause,
  Play,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  PLATFORM_META,
  type ClipperAccountWithMetrics,
  type ClipperFleetSnapshot,
} from '../../../shared/types';

interface Props {
  fleet: ClipperFleetSnapshot;
  onQuickDropForAccount: (accountId: string) => void;
  onEditAccount: (accountId: string) => void;
  onAddAccount: () => void;
  onTogglePause: (account: ClipperAccountWithMetrics) => Promise<void>;
  onSyncAccountDrive: (accountId: string) => Promise<void>;
  onSyncAllDrives: () => Promise<void>;
  onOpenSettings: () => void;
}

function formatShortTime(iso: string | null): string {
  if (!iso) return 'Belum terjadwal';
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

export const FleetOverviewPanel: React.FC<Props> = ({
  fleet,
  onQuickDropForAccount,
  onEditAccount,
  onAddAccount,
  onTogglePause,
  onSyncAccountDrive,
  onSyncAllDrives,
  onOpenSettings,
}) => {
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [pausingId, setPausingId] = useState<string | null>(null);

  const { summary, accounts } = fleet;
  const needStockCount = summary.emptyRunwayAccounts + summary.lowRunwayAccounts;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <div className="ops-card p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Akun Aktif</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-900">{summary.activeAccounts}</span>
            <span className="text-xs font-semibold text-slate-500">
              / {summary.totalAccounts} akun ({summary.liveAccounts} live)
            </span>
          </div>
        </div>

        <div className="ops-card p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Tayang Hari Ini</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-emerald-700">
              {summary.postedTodayTotal}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              / {summary.dailyTargetTotal} target harian
            </span>
          </div>
        </div>

        <div className="ops-card p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Antrean Siap Tayang</span>
            <CalendarClock className="h-4 w-4 text-orange-600" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-900">{summary.queuedTotal}</span>
            <span className="text-xs font-semibold text-slate-500">klip terjadwal</span>
          </div>
        </div>

        <div
          className={`ops-card p-3.5 ${
            needStockCount > 0 ? 'border-amber-300 bg-amber-50/50' : ''
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Butuh Stok Klip</span>
            <AlertTriangle
              className={`h-4 w-4 ${needStockCount > 0 ? 'text-amber-600' : 'text-slate-400'}`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`text-2xl font-extrabold ${
                summary.emptyRunwayAccounts > 0
                  ? 'text-rose-600'
                  : summary.lowRunwayAccounts > 0
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {needStockCount}
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {needStockCount === 0
                ? 'semua runway aman'
                : `${summary.emptyRunwayAccounts} habis • ${summary.lowRunwayAccounts} menipis`}
            </span>
          </div>
        </div>
      </div>

      {/* Master Drive quick status banner if not connected */}
      {!fleet.masterDrive.driveConnected && (
        <div className="ops-card flex flex-col gap-2.5 border-amber-200 bg-amber-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <span className="font-bold">Master Google Drive belum aktif.</span> Hubungkan 1 akun
              Google Drive utama agar semua folder klip tiap channel bisa otomatis disinkronkan.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="ops-btn ops-btn-primary w-full shrink-0 py-1.5 text-xs sm:w-auto"
          >
            Setup Master Drive
          </button>
        </div>
      )}

      {/* Action Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-extrabold text-slate-900">
            Armada Akun Klipper ({accounts.length})
          </h2>
          <p className="text-xs text-slate-500">
            Pantau konsistensi upload harian, streak, dan sisa stok klip setiap akun secara
            real-time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-fleet-sync-all"
            type="button"
            disabled={syncingAll}
            onClick={async () => {
              setSyncingAll(true);
              try {
                await onSyncAllDrives();
              } finally {
                setSyncingAll(false);
              }
            }}
            className="ops-btn ops-btn-neutral flex-1 text-xs sm:flex-none"
          >
            {syncingAll ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderSync className="h-3.5 w-3.5" />
            )}
            <span>Sync Semua Drive</span>
          </button>
          <button
            id="btn-fleet-add-account"
            type="button"
            onClick={onAddAccount}
            className="ops-btn ops-btn-dark flex-1 text-xs sm:flex-none"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Akun</span>
          </button>
        </div>
      </div>

      {/* Fleet Account Cards */}
      {accounts.length === 0 ? (
        <div className="ops-card p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-sm font-bold text-slate-900">Belum ada akun klipper</h3>
          <p className="mt-1 text-xs text-slate-500">
            Tambahkan akun YouTube Shorts, TikTok, atau IG Reels pertama Anda untuk mulai jadwal
            konsisten.
          </p>
          <button
            type="button"
            onClick={onAddAccount}
            className="ops-btn ops-btn-primary mt-4 text-xs"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Akun Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((acc) => {
            const meta = PLATFORM_META[acc.platform];
            const { metrics } = acc;
            const pct = Math.min(
              100,
              Math.round((metrics.postedToday / Math.max(1, metrics.dailyTarget)) * 100),
            );
            const runwayBadge =
              metrics.runwayStatus === 'healthy'
                ? {
                    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                    text: `Stok ${metrics.queuedCount} klip • ${metrics.runwayDays} hari aman`,
                  }
                : metrics.runwayStatus === 'low'
                  ? {
                      cls: 'bg-amber-50 text-amber-800 border-amber-200',
                      text: `Menipis • ${metrics.queuedCount} klip (${metrics.runwayDays} hari)`,
                    }
                  : {
                      cls: 'bg-rose-50 text-rose-700 border-rose-200',
                      text: 'Stok Habis (0 klip)',
                    };

            return (
              <article
                key={acc.id}
                data-account-card={acc.id}
                className={`ops-card flex flex-col justify-between p-4 transition-colors ${
                  acc.paused ? 'opacity-70 bg-slate-50' : ''
                }`}
              >
                <div>
                  {/* Top Row: Platform badge + Live/Sim status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold text-white"
                        style={{ backgroundColor: acc.colorTag || meta.accentColor }}
                      >
                        {meta.shortName}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-extrabold text-slate-900">
                          {acc.name}
                        </h3>
                        <div className="truncate text-xs font-semibold text-slate-500">
                          {acc.handle} {acc.niche ? `• ${acc.niche}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {acc.paused ? (
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          PAUSED
                        </span>
                      ) : acc.mode === 'live' && acc.hasCredentials ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" /> LIVE
                        </span>
                      ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          SIMULASI
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Consistency Progress & Streak */}
                  <div className="mt-3.5 rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700">
                        Hari ini: {metrics.postedToday} / {metrics.dailyTarget} video
                      </span>
                      <span className="inline-flex items-center gap-1 font-extrabold text-orange-600">
                        <Flame className="h-3.5 w-3.5" />
                        {metrics.streakDays} hari streak
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                      <span className={`rounded-md border px-2 py-0.5 font-bold ${runwayBadge.cls}`}>
                        {runwayBadge.text}
                      </span>
                      <span className="font-semibold text-slate-500">
                        Slot: {acc.postingSlots.join(', ')}
                      </span>
                    </div>
                  </div>

                  {/* Next Scheduled & Drive Watch Info */}
                  <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Tayang berikutnya:</span>
                      <span className="font-bold text-slate-800">
                        {formatShortTime(metrics.nextScheduledAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Auto-Watch Drive:</span>
                      <span className="truncate font-semibold text-slate-700">
                        {acc.autoWatchEnabled && acc.driveFolderUrl
                          ? `ON (${acc.checkIntervalMin}m • ${acc.driveAuthSource === 'master' ? 'Master' : 'Self'})`
                          : acc.driveFolderUrl
                            ? 'Manual Sync'
                            : 'Belum diatur'}
                      </span>
                    </div>
                    {acc.lastSyncError && (
                      <div className="truncate rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700">
                        ⚠ {acc.lastSyncError}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Quick Actions */}
                <div className="mt-3.5 flex items-center gap-1.5 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => onQuickDropForAccount(acc.id)}
                    className="ops-btn ops-btn-primary flex-1 py-1.5 text-xs"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>+ Klip</span>
                  </button>

                  {acc.driveFolderUrl && (
                    <button
                      type="button"
                      disabled={syncingId === acc.id}
                      onClick={async () => {
                        setSyncingId(acc.id);
                        try {
                          await onSyncAccountDrive(acc.id);
                        } finally {
                          setSyncingId(null);
                        }
                      }}
                      title="Sync folder Google Drive akun ini"
                      className="ops-btn ops-btn-neutral px-2.5 py-1.5 text-xs"
                    >
                      {syncingId === acc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <FolderSync className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={pausingId === acc.id}
                    onClick={async () => {
                      setPausingId(acc.id);
                      try {
                        await onTogglePause(acc);
                      } finally {
                        setPausingId(null);
                      }
                    }}
                    title={acc.paused ? 'Aktifkan kembali akun' : 'Jeda auto-upload akun'}
                    className="ops-btn ops-btn-neutral px-2.5 py-1.5 text-xs"
                  >
                    {acc.paused ? (
                      <Play className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Pause className="h-3.5 w-3.5 text-slate-600" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onEditAccount(acc.id)}
                    title="Edit jadwal, OAuth & template akun"
                    className="ops-btn ops-btn-neutral px-2.5 py-1.5 text-xs"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recent Activity Strip */}
      {fleet.logs.length > 0 && (
        <div className="ops-card p-3.5">
          <div className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">
            Log Operasional Terbaru
          </div>
          <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
            {fleet.logs.slice(0, 8).map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5"
              >
                <span
                  className={`min-w-0 break-words font-medium ${
                    log.level === 'error'
                      ? 'text-rose-700'
                      : log.level === 'warning'
                        ? 'text-amber-800'
                        : log.level === 'success'
                          ? 'text-emerald-800'
                          : 'text-slate-700'
                  }`}
                >
                  {log.message}
                </span>
                <span className="shrink-0 text-[10px] font-semibold text-slate-400">
                  {formatShortTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
