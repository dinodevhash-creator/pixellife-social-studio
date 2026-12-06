import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  Clapperboard,
  FolderSync,
  LayoutGrid,
  Loader2,
  Settings,
  ShieldCheck,
  UploadCloud,
  Users,
} from 'lucide-react';
import type { ClipperFleetSnapshot } from '../shared/types';
import { AccountsManagerPanel } from './components/clipper/AccountsManagerPanel';
import { ClipIntakePanel } from './components/clipper/ClipIntakePanel';
import { ClipperSettingsPanel } from './components/clipper/ClipperSettingsPanel';
import { ConsistencyMatrixPanel } from './components/clipper/ConsistencyMatrixPanel';
import { FleetOverviewPanel } from './components/clipper/FleetOverviewPanel';
import { api } from './lib/api';

type TabId = 'fleet' | 'intake' | 'schedule' | 'accounts' | 'settings';

class ClipOpsErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div
          id="clipops-error-boundary"
          className="ops-card border-rose-300 bg-rose-50 p-4 text-xs text-rose-900"
        >
          <div className="font-extrabold">Terjadi kesalahan saat merender panel:</div>
          <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-[11px]">
            {this.state.error.message}
            {'\n'}
            {this.state.error.stack}
          </pre>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="ops-btn ops-btn-neutral mt-3 text-xs"
          >
            Coba Lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [fleet, setFleet] = useState<ClipperFleetSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('fleet');
  const [toast, setToast] = useState<string | null>(null);
  const [preselectIntakeAccountId, setPreselectIntakeAccountId] = useState<string | null>(null);
  const [editAccountId, setEditAccountId] = useState<string | null>(null);
  const [openCreateSignal, setOpenCreateSignal] = useState(0);
  const [syncingTop, setSyncingTop] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshFleet = useCallback(async () => {
    const data = await api.getClipperFleet();
    setFleet(data);
  }, []);

  // Load initial fleet + handle OAuth return query params + live SSE updates
  useEffect(() => {
    let active = true;
    void api.getClipperFleet().then((data) => {
      if (active) setFleet(data);
    });

    const params = new URLSearchParams(window.location.search);
    const oauthStatus = params.get('oauth');
    const oauthPlatform = params.get('platform');
    const oauthReason = params.get('reason');
    const oauthHandle = params.get('handle');
    const returnTab = params.get('tab');

    if (oauthStatus) {
      const resolvedTab: TabId =
        returnTab === 'fleet' ||
        returnTab === 'intake' ||
        returnTab === 'schedule' ||
        returnTab === 'accounts' ||
        returnTab === 'settings'
          ? returnTab
          : oauthPlatform === 'master_drive'
            ? 'settings'
            : 'accounts';

      setActiveTab(resolvedTab);
      if (oauthStatus === 'connected') {
        const label =
          oauthPlatform === 'master_drive'
            ? 'Master Google Drive'
            : oauthPlatform === 'youtube_shorts'
              ? 'YouTube Shorts'
              : (oauthPlatform || 'Akun').replace('_', ' ');
        showToast(
          oauthHandle
            ? `${label} terhubung (${oauthHandle}) & Mode Live aktif!`
            : `${label} berhasil terhubung!`,
        );
      } else if (oauthStatus === 'error') {
        showToast(`OAuth gagal (${oauthPlatform || 'akun'}): ${oauthReason || 'Cek kredensial.'}`);
      }
      window.history.replaceState({}, '', window.location.pathname);
    }

    const unsubscribe = api.subscribeEvents((evt) => {
      if (
        evt.type === 'state_sync' ||
        evt.type === 'content_update' ||
        evt.type === 'job_update'
      ) {
        void api.getClipperFleet().then((data) => {
          if (active) setFleet(data);
        });
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [showToast]);

  const handleSyncAll = async () => {
    setSyncingTop(true);
    try {
      const res = await api.syncAllClipperDrives();
      const errNote = res.errors.length > 0 ? ` (${res.errors.length} akun error)` : '';
      showToast(
        `Sync Drive selesai: ${res.totalNewClips} klip baru dari ${res.syncedAccounts} akun${errNote}.`,
      );
      await refreshFleet();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync semua folder gagal.');
    } finally {
      setSyncingTop(false);
    }
  };

  if (!fleet) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] p-6">
        <div className="ops-card flex items-center gap-3 px-6 py-4 text-sm font-bold text-slate-800">
          <Loader2 className="h-5 w-5 animate-spin text-orange-600" />
          <span>Memuat ClipOps Fleet...</span>
        </div>
      </div>
    );
  }

  const tabs: Array<{
    id: TabId;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'fleet',
      label: 'Fleet Overview',
      shortLabel: 'Fleet',
      icon: <LayoutGrid className="h-4 w-4" />,
      badge: fleet.summary.emptyRunwayAccounts + fleet.summary.lowRunwayAccounts || undefined,
    },
    {
      id: 'intake',
      label: 'Drop Klip & Antrean',
      shortLabel: 'Drop Klip',
      icon: <UploadCloud className="h-4 w-4" />,
      badge: fleet.summary.queuedTotal || undefined,
    },
    {
      id: 'schedule',
      label: 'Jadwal 7 Hari',
      shortLabel: 'Jadwal',
      icon: <CalendarDays className="h-4 w-4" />,
      badge: fleet.summary.failedTotal || undefined,
    },
    {
      id: 'accounts',
      label: 'Kelola Akun',
      shortLabel: 'Akun',
      icon: <Users className="h-4 w-4" />,
      badge: fleet.summary.totalAccounts || undefined,
    },
    {
      id: 'settings',
      label: 'Pengaturan',
      shortLabel: 'Settings',
      icon: <Settings className="h-4 w-4" />,
    },
  ];

  const isStandalone = api.isStandalone();

  return (
    <div className="min-h-screen bg-[#F4F5F7] pb-20 md:pb-10">
      {/* Top Command Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F172A] text-white">
        <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-600 text-white shadow">
              <Clapperboard className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                  ClipOps
                </h1>
                <span className="hidden rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 sm:inline-block">
                  Multi-Account Clipper
                </span>
                {isStandalone && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                    DEMO
                  </span>
                )}
              </div>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Upload konsisten konten siap tayang • {fleet.summary.activeAccounts} akun aktif •{' '}
                {fleet.summary.postedTodayTotal}/{fleet.summary.dailyTargetTotal} hari ini
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {fleet.masterDrive.driveConnected && (
              <span className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 md:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" />
                Master Drive ON
              </span>
            )}
            <button
              id="btn-top-sync-all"
              type="button"
              disabled={syncingTop || isStandalone}
              onClick={() => void handleSyncAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              {syncingTop ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderSync className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Sync Drive</span>
            </button>
            <button
              id="btn-top-drop-clips"
              type="button"
              onClick={() => {
                setPreselectIntakeAccountId(null);
                setActiveTab('intake');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-orange-500"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>Drop Klip</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto max-w-[1380px] space-y-4 px-3 pt-4 sm:px-5">
        {/* Desktop Navigation Tabs */}
        <nav
          aria-label="Navigasi ClipOps"
          className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm md:flex"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-clipops-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold transition-colors ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active ? 'bg-orange-500 text-white' : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Panel */}
        <main>
          <ClipOpsErrorBoundary key={activeTab}>
            {activeTab === 'fleet' && (
              <FleetOverviewPanel
                fleet={fleet}
                onQuickDropForAccount={(accountId) => {
                  setPreselectIntakeAccountId(accountId);
                  setActiveTab('intake');
                }}
                onEditAccount={(accountId) => {
                  setEditAccountId(accountId);
                  setActiveTab('accounts');
                }}
                onAddAccount={() => {
                  setEditAccountId(null);
                  setOpenCreateSignal((n) => n + 1);
                  setActiveTab('accounts');
                }}
                onTogglePause={async (acc) => {
                  await api.updateClipperAccount(acc.id, { paused: !acc.paused });
                  showToast(
                    !acc.paused
                      ? `${acc.handle} dijeda sementara.`
                      : `${acc.handle} diaktifkan kembali!`,
                  );
                  await refreshFleet();
                }}
                onSyncAccountDrive={async (accountId) => {
                  try {
                    const res = await api.syncClipperAccountDrive(accountId);
                    showToast(
                      res.account.lastSyncSummary || `${res.processedFilesCount} klip baru masuk.`,
                    );
                    await refreshFleet();
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Sync akun gagal.');
                    await refreshFleet();
                  }
                }}
                onSyncAllDrives={handleSyncAll}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'intake' && (
              <ClipIntakePanel
                accounts={fleet.accounts}
                queue={fleet.queue}
                mediaAssets={fleet.mediaAssets}
                preselectedAccountId={preselectIntakeAccountId}
                onRefresh={refreshFleet}
                onNotify={showToast}
              />
            )}

            {activeTab === 'schedule' && (
              <ConsistencyMatrixPanel
                accounts={fleet.accounts}
                recentJobs={fleet.recentJobs}
                onRefreshFleet={refreshFleet}
                onNotify={showToast}
                onQuickDropForAccount={(accountId) => {
                  setPreselectIntakeAccountId(accountId);
                  setActiveTab('intake');
                }}
              />
            )}

            {activeTab === 'accounts' && (
              <AccountsManagerPanel
                accounts={fleet.accounts}
                oauthApps={fleet.oauthApps}
                initialEditAccountId={editAccountId}
                openCreateFormSignal={openCreateSignal}
                onRefresh={refreshFleet}
                onNotify={showToast}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'settings' && (
              <ClipperSettingsPanel
                fleet={fleet}
                onRefresh={refreshFleet}
                onNotify={showToast}
              />
            )}
          </ClipOpsErrorBoundary>
        </main>

        {/* Clean Footer with Legal Links (required for TikTok / Google OAuth review) */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
          <span>
            ClipOps Multi-Account Clipper • FFmpeg {fleet.ffmpegAvailable ? 'Ready' : 'Standby'}
          </span>
          <div className="flex items-center gap-3 font-semibold">
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900">
              Terms of Service
            </a>
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900"
            >
              Privacy Policy
            </a>
          </div>
        </footer>
      </div>

      {/* Fixed Mobile Bottom Navigation (5 clean tabs) */}
      <nav
        aria-label="Navigasi Mobile ClipOps"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-bold transition-colors ${
                  active ? 'text-orange-600' : 'text-slate-500'
                }`}
              >
                {tab.icon}
                <span className="truncate">{tab.shortLabel}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="absolute right-2 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-600 px-1 text-[9px] font-extrabold text-white">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          id="clipops-toast"
          className="fixed bottom-16 left-3 right-3 z-50 rounded-xl border border-slate-700 bg-[#0F172A] px-4 py-2.5 text-xs font-bold text-white shadow-xl md:bottom-5 md:left-auto md:right-5 md:max-w-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
