import React, { useState } from 'react';
import { BarChart3, Eye, Heart, MessageCircle, Share2, Sparkles } from 'lucide-react';
import { PLATFORM_META, type AnalyticsSummary } from '../../shared/types';

interface Props {
  analytics: AnalyticsSummary;
  onGenerateInsight: () => Promise<void>;
}

export const AnalyticsPanel: React.FC<Props> = ({ analytics, onGenerateInsight }) => {
  const [generating, setGenerating] = useState(false);

  const maxImp = Math.max(1, ...analytics.byPlatform.map((p) => p.impressions));

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="pixel-panel p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#685544]">
            <span>Total Impressions</span>
            <Eye className="h-4 w-4 text-[#1E5F8A]" />
          </div>
          <div className="font-pixel mt-2 text-xl font-bold text-[#2B2118]">
            {analytics.totalImpressions.toLocaleString('id-ID')}
          </div>
          <p className="mt-1 text-[11px] text-[#685544]">
            Dari {analytics.publishedCount} konten tayang
          </p>
        </div>

        <div className="pixel-panel p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#685544]">
            <span>Avg Engagement Rate</span>
            <BarChart3 className="h-4 w-4 text-[#3B7A57]" />
          </div>
          <div className="font-pixel mt-2 text-xl font-bold text-[#3B7A57]">
            {analytics.avgEngagementRate}%
          </div>
          <p className="mt-1 text-[11px] text-[#685544]">
            Likes + Comments + Shares + Saves
          </p>
        </div>

        <div className="pixel-panel p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#685544]">
            <span>Total Likes & Shares</span>
            <Heart className="h-4 w-4 text-[#C84B31]" />
          </div>
          <div className="font-pixel mt-2 text-xl font-bold text-[#2B2118]">
            {analytics.totalLikes.toLocaleString('id-ID')}
          </div>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-[#685544]">
            <Share2 className="h-3 w-3" /> {analytics.totalShares} shares • {analytics.totalSaves} saves
          </p>
        </div>

        <div className="pixel-panel p-3.5">
          <div className="flex items-center justify-between text-xs font-bold text-[#685544]">
            <span>Auto-Replied Inbox</span>
            <MessageCircle className="h-4 w-4 text-[#0F766E]" />
          </div>
          <div className="font-pixel mt-2 text-xl font-bold text-[#2B2118]">
            {analytics.repliedCount}
          </div>
          <p className="mt-1 text-[11px] text-[#685544]">
            {analytics.scheduledCount} terjadwal • {analytics.pendingApprovalCount} antrean
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Platform Breakdown */}
        <div className="pixel-panel p-4 lg:col-span-6">
          <h2 className="font-pixel border-b-2 border-[#E5D7C0] pb-2.5 text-sm font-bold text-[#2B2118]">
            Performa per Platform
          </h2>
          <div className="mt-3 space-y-3">
            {analytics.byPlatform.map((row) => {
              const meta = PLATFORM_META[row.platform];
              const pct = Math.max(8, Math.round((row.impressions / maxImp) * 100));
              return (
                <div key={row.platform} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#2B2118]">
                      {meta.displayName} ({row.posts} post)
                    </span>
                    <span className="text-[#685544]">
                      {row.impressions.toLocaleString('id-ID')} imp •{' '}
                      <strong className="text-[#3B7A57]">{row.engagementRate}% ER</strong>
                    </span>
                  </div>
                  <div className="h-4 w-full overflow-hidden rounded border-2 border-[#2B2118] bg-[#EFE6D5]">
                    <div
                      className="h-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: meta.accentColor }}
                    />
                  </div>
                </div>
              );
            })}
            {analytics.byPlatform.length === 0 && (
              <p className="py-8 text-center text-xs text-[#8C7865]">
                Belum ada data metrik platform. Publish konten untuk mulai melihat grafik.
              </p>
            )}
          </div>
        </div>

        {/* Mila AI Growth Analyst Report */}
        <div className="pixel-panel p-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
            <div>
              <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
                Mila&rsquo;s Growth Insight
              </h2>
              <p className="text-xs text-[#685544]">
                Ringkasan performa & rekomendasi strategi minggu depan.
              </p>
            </div>
            <button
              id="btn-generate-insight"
              type="button"
              disabled={generating}
              onClick={async () => {
                setGenerating(true);
                try {
                  await onGenerateInsight();
                } finally {
                  setGenerating(false);
                }
              }}
              className="pixel-btn pixel-btn-sage"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{generating ? 'Menganalisis...' : 'Buat Insight Baru'}</span>
            </button>
          </div>

          {analytics.latestInsight ? (
            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-bold text-[#0F766E]">
                    Top Platform: {analytics.latestInsight.bestPlatform}
                  </span>
                  <span className="text-[10px] text-[#8C7865]">
                    {new Date(analytics.latestInsight.generatedAt).toLocaleTimeString('id-ID')}
                  </span>
                </div>
                <p className="leading-relaxed text-[#2B2118]">{analytics.latestInsight.summary}</p>
              </div>

              <div>
                <h3 className="mb-1.5 font-bold text-[#2B2118]">Rekomendasi Aksi Berikutnya:</h3>
                <ul className="space-y-1.5">
                  {analytics.latestInsight.recommendations.map((rec, i) => (
                    <li
                      key={i}
                      className="rounded border border-[#D9CBB5] bg-[#FFFDF7] px-2.5 py-2 text-[#2B2118]"
                    >
                      <strong className="text-[#D96B27]">{i + 1}.</strong> {rec}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-[#685544]">
              Klik <strong>Buat Insight Baru</strong> agar agen Mila menganalisis performa seluruh
              platform Anda.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
