import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Calendar,
  CheckSquare,
  Compass,
  Film,
  MessageSquare,
  Settings,
} from 'lucide-react';
import type {
  AgentState,
  BrandProfile,
  ContentItem,
  GoogleAuthStatus,
  InteractionItem,
  MediaAsset,
  PlatformId,
  PublishJob,
  StudioEvent,
  StudioStateSnapshot,
} from '../shared/types';
import { AgentRosterBar } from './components/AgentRosterBar';
import { MissionControlPanel } from './components/MissionControlPanel';
import { TopHud } from './components/TopHud';
import { PixelStudioCanvas } from './game/PixelStudioCanvas';
import { api } from './lib/api';

const VideoStudioPanel = lazy(() =>
  import('./components/VideoStudioPanel').then((m) => ({ default: m.VideoStudioPanel })),
);
const ApprovalQueuePanel = lazy(() =>
  import('./components/ApprovalQueuePanel').then((m) => ({ default: m.ApprovalQueuePanel })),
);
const CalendarPanel = lazy(() =>
  import('./components/CalendarPanel').then((m) => ({ default: m.CalendarPanel })),
);
const FeedAndInboxPanel = lazy(() =>
  import('./components/FeedAndInboxPanel').then((m) => ({ default: m.FeedAndInboxPanel })),
);
const AnalyticsPanel = lazy(() =>
  import('./components/AnalyticsPanel').then((m) => ({ default: m.AnalyticsPanel })),
);
const SettingsPanel = lazy(() =>
  import('./components/SettingsPanel').then((m) => ({ default: m.SettingsPanel })),
);

type TabId = 'mission' | 'video' | 'approval' | 'calendar' | 'feed' | 'analytics' | 'settings';

export function App() {
  const [state, setState] = useState<StudioStateSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('mission');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>('agent-nara');
  const [toast, setToast] = useState<string | null>(null);
  const [googleAuth, setGoogleAuth] = useState<GoogleAuthStatus | null>(null);
  const [googleAuthLoading, setGoogleAuthLoading] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const refreshGoogleAuth = useCallback(async (returnTo: 'mission' | 'video' | 'settings' = 'mission') => {
    setGoogleAuthLoading(true);
    try {
      const status = await api.getGoogleAuthStatus(returnTo);
      setGoogleAuth(status);
    } catch {
      // keep previous status if transient error
    } finally {
      setGoogleAuthLoading(false);
    }
  }, []);

  const refreshState = useCallback(async () => {
    const snap = await api.getState();
    setState(snap);
  }, []);

  useEffect(() => {
    void refreshState();
    void refreshGoogleAuth('mission');

    // Detect OAuth redirect result from Google / TikTok callback
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oauthStatus = params.get('oauth');
      const oauthPlatform = params.get('platform') || 'OAuth';
      const oauthHandle = params.get('handle');
      const oauthReason = params.get('reason');
      const returnTab = params.get('tab');
      const resolvedTab: TabId =
        returnTab === 'mission' || returnTab === 'video' || returnTab === 'settings'
          ? returnTab
          : 'settings';

      if (oauthStatus === 'connected') {
        setActiveTab(resolvedTab);
        const label =
          oauthPlatform === 'youtube_shorts'
            ? 'Google (YouTube Shorts & Google Drive)'
            : oauthPlatform.replace('_', ' ');
        showToast(
          oauthHandle
            ? `Akun ${label} (${oauthHandle}) berhasil terhubung & Mode Live aktif!`
            : `Akun ${label} berhasil terhubung & Mode Live aktif!`,
        );
        window.history.replaceState({}, '', window.location.pathname);
      } else if (oauthStatus === 'error') {
        setActiveTab(resolvedTab);
        showToast(
          `Koneksi OAuth gagal (${oauthReason || 'dibatalkan'}). Periksa Redirect URI & Client ID/Secret.`,
        );
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    const unsubscribe = api.subscribeEvents((evt: StudioEvent) => {
      setState((prev) => {
        if (evt.type === 'state_sync') {
          return evt.payload as StudioStateSnapshot;
        }
        if (!prev) return prev;

        if (evt.type === 'agent_update') {
          const updated = evt.payload as AgentState;
          return {
            ...prev,
            agents: prev.agents.map((a) => (a.id === updated.id ? updated : a)),
          };
        }
        if (evt.type === 'content_update') {
          const updated = evt.payload as ContentItem;
          const exists = prev.contents.some((c) => c.id === updated.id);
          return {
            ...prev,
            contents: exists
              ? prev.contents.map((c) => (c.id === updated.id ? updated : c))
              : [updated, ...prev.contents],
          };
        }
        if (evt.type === 'interaction_update') {
          const updated = evt.payload as InteractionItem;
          const exists = prev.interactions.some((i) => i.id === updated.id);
          return {
            ...prev,
            interactions: exists
              ? prev.interactions.map((i) => (i.id === updated.id ? updated : i))
              : [updated, ...prev.interactions],
          };
        }
        if (evt.type === 'media_update') {
          const asset = evt.payload as MediaAsset;
          const exists = prev.mediaAssets.some((m) => m.id === asset.id);
          return {
            ...prev,
            mediaAssets: exists
              ? prev.mediaAssets.map((m) => (m.id === asset.id ? asset : m))
              : [asset, ...prev.mediaAssets],
          };
        }
        if (evt.type === 'job_update') {
          const job = evt.payload as PublishJob;
          const exists = prev.publishJobs.some((j) => j.id === job.id);
          return {
            ...prev,
            publishJobs: exists
              ? prev.publishJobs.map((j) => (j.id === job.id ? job : j))
              : [job, ...prev.publishJobs],
          };
        }
        if (evt.type === 'log_added') {
          const log = evt.payload as StudioStateSnapshot['logs'][number];
          return {
            ...prev,
            logs: [log, ...prev.logs].slice(0, 60),
          };
        }
        if (evt.type === 'pipeline_status') {
          const p = evt.payload as { running: boolean };
          return { ...prev, pipelineRunning: p.running };
        }
        if (evt.type === 'clock_tick') {
          const clock = evt.payload as { studioClockMinutes: number; dayNumber: number };
          return {
            ...prev,
            ai: {
              ...prev.ai,
              studioClockMinutes: clock.studioClockMinutes,
              dayNumber: clock.dayNumber,
            },
          };
        }
        return prev;
      });
    });

    return () => unsubscribe();
  }, [refreshState]);

  const handleRunCycle = async (platforms?: PlatformId[], topicHint?: string) => {
    try {
      const res = await api.runPipeline({ platforms, topicHint });
      showToast(`Tim agen selesai membuat ${res.count} paket konten & visual baru!`);
      setActiveTab('approval');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menjalankan siklus agen.');
    }
  };

  if (!state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#EFE6D5] p-6">
        <div className="pixel-panel px-6 py-5 text-center">
          <div className="font-pixel text-sm font-bold text-[#2B2118]">
            Memuat PixelLife Social Studio...
          </div>
          <p className="mt-1 text-xs text-[#685544]">Membangunkan 5 AI Agent di ruang studio</p>
        </div>
      </div>
    );
  }

  const pendingCount = state.analytics.pendingApprovalCount;
  const scheduledCount = state.analytics.scheduledCount;
  const pendingInboxCount = state.interactions.filter((i) => i.status === 'pending').length;

  const tabs: Array<{
    id: TabId;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'mission', label: 'Mission Control', shortLabel: 'Mission', icon: <Compass className="h-4 w-4" /> },
    {
      id: 'video',
      label: 'Video Studio',
      shortLabel: 'Video',
      icon: <Film className="h-4 w-4" />,
      badge: state.mediaAssets.length,
    },
    {
      id: 'approval',
      label: 'Approval Queue',
      shortLabel: 'Queue',
      icon: <CheckSquare className="h-4 w-4" />,
      badge: pendingCount,
    },
    {
      id: 'calendar',
      label: 'Calendar',
      shortLabel: 'Jadwal',
      icon: <Calendar className="h-4 w-4" />,
      badge: scheduledCount,
    },
    {
      id: 'feed',
      label: 'Feed & Auto-Reply',
      shortLabel: 'Inbox',
      icon: <MessageSquare className="h-4 w-4" />,
      badge: pendingInboxCount,
    },
    { id: 'analytics', label: 'Analytics', shortLabel: 'Analitik', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings & Adapters', shortLabel: 'Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#EFE6D5] pb-24 md:pb-12">
      <div className="mx-auto max-w-7xl space-y-3 px-2.5 py-3 sm:space-y-4 sm:px-5 sm:py-4">
        <TopHud
          brand={state.brand}
          ai={state.ai}
          pipelineRunning={state.pipelineRunning}
          onRunCycle={() => void handleRunCycle()}
          onToggleAutopilot={async () => {
            await api.updateBrand({ autopilotEnabled: !state.brand.autopilotEnabled });
            showToast(
              !state.brand.autopilotEnabled
                ? 'Autopilot aktif! Agen akan memproduksi konten berkala.'
                : 'Autopilot dimatikan.',
            );
          }}
        />

        <section className="space-y-2.5 sm:space-y-3" aria-label="Virtual Pixel Life Studio">
          <PixelStudioCanvas
            agents={state.agents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={(id) => setSelectedAgentId(id)}
            clockMinutes={state.ai.studioClockMinutes}
            pipelineRunning={state.pipelineRunning}
          />

          <AgentRosterBar
            agents={state.agents}
            selectedAgentId={selectedAgentId}
            onSelectAgent={(id) => setSelectedAgentId(id)}
            onCoffeeBreak={async (id) => {
              const updated = await api.sendAgentCoffeeBreak(id);
              showToast(`${updated.name} sedang menikmati kopi! Energi sekarang ${updated.energy}%.`);
            }}
          />
        </section>

        {/* Desktop & Tablet Tab Bar */}
        <nav className="hidden flex-wrap gap-2 md:flex" aria-label="Command Center Tabs">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`tab-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`pixel-btn ${active ? 'pixel-btn-primary' : 'pixel-btn-neutral'}`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={`ml-0.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active
                        ? 'bg-[#2B2118] text-[#FFFDF7]'
                        : 'bg-[#D96B27] text-[#FFFDF7]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <main>
          <Suspense
            fallback={
              <div className="pixel-panel p-6 text-center text-xs font-bold text-[#685544]">
                Memuat panel...
              </div>
            }
          >
            {activeTab === 'mission' && (
              <MissionControlPanel
                brand={state.brand}
                logs={state.logs}
                pipelineRunning={state.pipelineRunning}
                googleAuth={googleAuth}
                googleAuthLoading={googleAuthLoading}
                onRefreshGoogleAuth={() => refreshGoogleAuth('mission')}
                onSaveBrand={async (patch: Partial<BrandProfile>) => {
                  await api.updateBrand(patch);
                  showToast('Profil brand berhasil diperbarui.');
                }}
                onRunCustomCycle={async (platforms, topicHint) => {
                  await handleRunCycle(platforms, topicHint || undefined);
                }}
                onQuickProduce={async (opts) => {
                  try {
                    const res = await api.quickProduce(opts);
                    const drivePart = res.driveSourceName
                      ? ` • Video Drive "${res.driveSourceName}"${res.autoConverted916 ? ' (auto 9:16)' : ''}`
                      : '';
                    const destLabel =
                      res.actionMode === 'publish_now'
                        ? 'dipublikasikan'
                        : res.actionMode === 'schedule'
                          ? 'dijadwalkan di Calendar'
                          : 'masuk Approval Queue';
                    showToast(
                      `Produksi 1-Klik selesai! ${res.contents.length} konten ${destLabel}${drivePart}.`,
                    );
                    if (res.actionMode === 'approval') {
                      setActiveTab('approval');
                    } else if (res.actionMode === 'schedule') {
                      setActiveTab('calendar');
                    } else {
                      setActiveTab(res.jobs.length > 0 ? 'video' : 'feed');
                    }
                    return res;
                  } catch (err) {
                    const msg =
                      err instanceof Error ? err.message : 'Produksi 1-Klik gagal diproses.';
                    showToast(`Gagal: ${msg}`);
                    throw err;
                  }
                }}
                onOpenSettings={() => setActiveTab('settings')}
              />
            )}

            {activeTab === 'video' && (
              <VideoStudioPanel
                brand={state.brand}
                ai={state.ai}
                contents={state.contents}
                connections={state.connections}
                mediaAssets={state.mediaAssets}
                publishJobs={state.publishJobs}
                onNotify={showToast}
              />
            )}

            {activeTab === 'approval' && (
              <ApprovalQueuePanel
                brand={state.brand}
                contents={state.contents}
                onApprove={async (id, scheduledAt) => {
                  await api.approveContent(id, scheduledAt);
                  showToast('Konten disetujui & masuk kalender tayang!');
                }}
                onApproveAll={async (postSpacingHours) => {
                  try {
                    const res = await api.approveAllPending(postSpacingHours);
                    showToast(
                      `${res.count} konten dijadwalkan berurutan tiap ${postSpacingHours} jam — Raka akan upload otomatis!`,
                    );
                  } catch (err) {
                    showToast(
                      `Gagal menjadwalkan semua: ${err instanceof Error ? err.message : 'Terjadi kesalahan.'}`,
                    );
                  }
                }}
                onPublishNow={async (id) => {
                  try {
                    await api.publishContent(id);
                    showToast('Konten berhasil dipublikasikan! Mila mulai memantau komentar.');
                  } catch (err) {
                    showToast(
                      `Gagal publish: ${err instanceof Error ? err.message : 'Terjadi kesalahan.'}`,
                    );
                  }
                }}
                onRevise={async (id, feedback) => {
                  await api.reviseContent(id, feedback);
                  showToast('Bima & Sora selesai merevisi konten sesuai catatan Anda.');
                }}
                onReject={async (id) => {
                  await api.rejectContent(id);
                  showToast('Draft konten ditolak.');
                }}
                onUpdateCaption={async (id, caption) => {
                  await api.updateContent(id, { caption });
                  showToast('Perubahan caption tersimpan.');
                }}
              />
            )}

            {activeTab === 'calendar' && (
              <CalendarPanel
                contents={state.contents}
                mediaAssets={state.mediaAssets}
                totalScheduledCount={state.analytics.scheduledCount}
                onPublishNow={async (id) => {
                  try {
                    await api.publishContent(id);
                    showToast('Konten terjadwal berhasil dipublikasikan!');
                  } catch (err) {
                    showToast(
                      `Gagal publish: ${err instanceof Error ? err.message : 'Terjadi kesalahan.'}`,
                    );
                  }
                }}
                onReschedule={async (id, scheduledAt) => {
                  await api.updateContent(id, { scheduledAt });
                  showToast('Jadwal publikasi diperbarui.');
                }}
                onAttachMedia={async (id, mediaAssetId) => {
                  await api.updateContent(id, { mediaAssetId });
                  showToast(
                    mediaAssetId
                      ? 'Video MP4 ditautkan ke jadwal publikasi!'
                      : 'Video MP4 dilepas (akan auto-render saat publish).',
                  );
                }}
                onDelete={async (id) => {
                  await api.deleteContent(id);
                  showToast('Jadwal dihapus dari kalender.');
                }}
                onClearScheduled={async () => {
                  const res = await api.clearScheduledContents();
                  showToast(`Berhasil membersihkan ${res.deletedCount} jadwal dari kalender!`);
                }}
              />
            )}

            {activeTab === 'feed' && (
              <FeedAndInboxPanel
                brand={state.brand}
                contents={state.contents}
                interactions={state.interactions}
                onSimulateComments={async (contentId) => {
                  const res = await api.simulateInteractions(contentId);
                  showToast(
                    `${res.interactions.length} interaksi audiens baru diterima & diproses oleh Mila!`,
                  );
                }}
                onReply={async (id, customText) => {
                  await api.replyInteraction(id, customText);
                  showToast('Balasan komentar berhasil dikirim!');
                }}
              />
            )}

            {activeTab === 'analytics' && (
              <AnalyticsPanel
                analytics={state.analytics}
                onGenerateInsight={async () => {
                  await api.generateAnalyticsInsight();
                  showToast('Mila selesai menyusun laporan insight terbaru!');
                }}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPanel
                brand={state.brand}
                ai={state.ai}
                connections={state.connections}
                googleAuth={googleAuth}
                googleAuthLoading={googleAuthLoading}
                onRefreshGoogleAuth={() => refreshGoogleAuth('settings')}
                onSaveAISettings={async (patch) => {
                  await api.updateAISettings(patch);
                  showToast('Pengaturan AI, Video & Server disimpan.');
                }}
                onUpdateConnection={async (platform, patch) => {
                  await api.updateConnection(platform, patch);
                  if (platform === 'youtube_shorts') {
                    void refreshGoogleAuth('settings');
                  }
                  showToast(`Adapter ${platform.toUpperCase()} diperbarui.`);
                }}
                onApplyHandleToBrand={async (handle) => {
                  await api.updateBrand({ handle });
                  showToast(`Handle Brand Profile diperbarui menjadi ${handle}!`);
                }}
                onNotify={showToast}
              />
            )}
          </Suspense>
        </main>

        {/* Always-visible official legal footer (required by TikTok Developer Portal App Review) */}
        <footer className="flex flex-wrap items-center justify-between gap-2 rounded border-2 border-[#D9CBB5] bg-[#FFFDF7]/90 px-3 py-2 text-[11px] text-[#685544]">
          <span className="font-semibold text-[#4F3F32]">
            PixelLife Social Studio &bull; Autonomous Social &amp; Video Studio
          </span>
          <div className="flex flex-wrap items-center gap-3 font-bold">
            <a
              href={api.isStandalone() ? 'terms.html' : '/terms'}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#D96B27] underline-offset-2 hover:text-[#2B2118]"
            >
              Terms of Service
            </a>
            <a
              href={api.isStandalone() ? 'privacy.html' : '/privacy'}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-[#D96B27] underline-offset-2 hover:text-[#2B2118]"
            >
              Privacy Policy
            </a>
          </div>
        </footer>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        id="mobile-bottom-nav"
        aria-label="Mobile Bottom Navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#2B2118] bg-[#FFFDF7] shadow-[0_-2px_0px_#2B2118] md:hidden"
      >
        <div className="no-scrollbar flex items-stretch justify-between gap-0.5 overflow-x-auto px-1 py-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`mobile-tab-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex min-w-[50px] flex-1 flex-col items-center justify-center gap-0.5 rounded px-1 py-1.5 text-[10px] font-bold transition-colors ${
                  active
                    ? 'bg-[#D96B27] text-[#FFFDF7] shadow-[inset_0_0_0_1.5px_#2B2118]'
                    : 'text-[#4F3F32] active:bg-[#EFE6D5]'
                }`}
              >
                <span className="relative">
                  {tab.icon}
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`absolute -top-1.5 -right-2.5 min-w-[15px] rounded-full border border-[#2B2118] px-1 text-center text-[9px] leading-tight font-extrabold ${
                        active
                          ? 'bg-[#2B2118] text-[#FFFDF7]'
                          : 'bg-[#D96B27] text-[#FFFDF7]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </span>
                <span className="truncate">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {toast && (
        <div
          role="status"
          className="fixed right-3 bottom-20 left-3 z-50 rounded border-2 border-[#2B2118] bg-[#2B2118] px-4 py-2.5 text-xs font-bold text-[#FFFDF7] shadow-[3px_3px_0px_#D96B27] md:right-4 md:bottom-4 md:left-auto"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
