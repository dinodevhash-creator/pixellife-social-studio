import React, { useEffect, useState } from 'react';
import { Check, Play, Save, Terminal } from 'lucide-react';
import {
  ALL_PLATFORMS,
  PLATFORM_META,
  type ActivityLog,
  type BrandProfile,
  type PlatformId,
} from '../../shared/types';

interface Props {
  brand: BrandProfile;
  logs: ActivityLog[];
  pipelineRunning: boolean;
  onSaveBrand: (patch: Partial<BrandProfile>) => Promise<void>;
  onRunCustomCycle: (platforms: PlatformId[], topicHint: string) => Promise<void>;
}

export const MissionControlPanel: React.FC<Props> = ({
  brand,
  logs,
  pipelineRunning,
  onSaveBrand,
  onRunCustomCycle,
}) => {
  const [name, setName] = useState(brand.name);
  const [handle, setHandle] = useState(brand.handle);
  const [niche, setNiche] = useState(brand.niche);
  const [targetAudience, setTargetAudience] = useState(brand.targetAudience);
  const [toneOfVoice, setToneOfVoice] = useState(brand.toneOfVoice);
  const [language, setLanguage] = useState<'id' | 'en'>(brand.language);
  const [pillarsText, setPillarsText] = useState(brand.contentPillars.join(', '));
  const [activePlatforms, setActivePlatforms] = useState<PlatformId[]>(brand.activePlatforms);
  const [autoApprove, setAutoApprove] = useState(brand.autoApprove);
  const [autoReply, setAutoReply] = useState(brand.autoReply);
  const [topicHint, setTopicHint] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setName(brand.name);
    setHandle(brand.handle);
    setNiche(brand.niche);
    setTargetAudience(brand.targetAudience);
    setToneOfVoice(brand.toneOfVoice);
    setLanguage(brand.language);
    setPillarsText(brand.contentPillars.join(', '));
    setActivePlatforms(brand.activePlatforms);
    setAutoApprove(brand.autoApprove);
    setAutoReply(brand.autoReply);
  }, [brand]);

  const togglePlatform = (p: PlatformId) => {
    setActivePlatforms((prev) =>
      prev.includes(p)
        ? prev.length > 1
          ? prev.filter((x) => x !== p)
          : prev
        : [...prev, p],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const contentPillars = pillarsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSaveBrand({
        name,
        handle,
        niche,
        targetAudience,
        toneOfVoice,
        language,
        contentPillars: contentPillars.length > 0 ? contentPillars : [niche],
        activePlatforms,
        autoApprove,
        autoReply,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Brand Persona & Campaign Brief */}
      <form onSubmit={handleSave} className="pixel-panel p-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <div className="min-w-0">
            <h2 className="font-pixel text-sm font-bold text-[#2B2118]">
              Brand Persona & Mission Brief
            </h2>
            <p className="text-xs text-[#685544]">
              Atur identitas brand agar 5 agen AI menghasilkan konten yang konsisten.
            </p>
          </div>
          <button type="submit" disabled={saving} className="pixel-btn pixel-btn-sage w-full sm:w-auto">
            {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{savedNotice ? 'Tersimpan' : saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Nama Brand</label>
            <input
              id="input-brand-name"
              className="pixel-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Handle Akun</label>
            <input
              className="pixel-input"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              required
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Niche & Fokus Konten</label>
            <input
              id="input-brand-niche"
              className="pixel-input"
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Target Audiens</label>
            <input
              className="pixel-input"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Tone of Voice</label>
            <input
              className="pixel-input"
              value={toneOfVoice}
              onChange={(e) => setToneOfVoice(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">Bahasa Konten</label>
            <select
              className="pixel-input"
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
            >
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#2B2118]">
              Pilar Konten (pisahkan koma)
            </label>
            <input
              className="pixel-input"
              value={pillarsText}
              onChange={(e) => setPillarsText(e.target.value)}
            />
          </div>
        </div>

        {/* Target Platforms */}
        <div className="mt-3">
          <label className="mb-1.5 block text-xs font-bold text-[#2B2118]">
            Target Platform Aktif untuk Siklus Otomatis
          </label>
          <div className="flex flex-wrap gap-1.5">
            {ALL_PLATFORMS.map((p) => {
              const selected = activePlatforms.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePlatform(p)}
                  className={`rounded border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                    selected
                      ? 'border-[#2B2118] bg-[#2B2118] text-[#FFFDF7]'
                      : 'border-[#D9CBB5] bg-[#FFFDF7] text-[#685544] hover:border-[#2B2118]'
                  }`}
                >
                  {PLATFORM_META[p].displayName}
                </button>
              );
            })}
          </div>
        </div>

        {/* Automation Switches */}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2">
            <div>
              <div className="text-xs font-bold text-[#2B2118]">Auto-Approve & Schedule</div>
              <div className="text-[11px] text-[#685544]">
                Lewati antrean review manual (Raka langsung jadwalkan)
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={(e) => setAutoApprove(e.target.checked)}
              className="h-4 w-4 accent-[#3B7A57]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded border-2 border-[#D9CBB5] bg-[#F7F0E3] px-3 py-2">
            <div>
              <div className="text-xs font-bold text-[#2B2118]">Auto-Reply Komentar (Mila)</div>
              <div className="text-[11px] text-[#685544]">
                Otomatis membalas komentar audiens sesuai sentimen
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoReply}
              onChange={(e) => setAutoReply(e.target.checked)}
              className="h-4 w-4 accent-[#3B7A57]"
            />
          </label>
        </div>

        {/* Instant Campaign Launcher */}
        <div className="mt-4 rounded border-2 border-[#2B2118] bg-[#FDEBD3] p-3">
          <label className="mb-1.5 block text-xs font-bold text-[#2B2118]">
            Instruksi / Topik Kampanye Khusus (Opsional)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="input-topic-hint"
              className="pixel-input flex-1"
              placeholder="Contoh: Promo kopi pagi weekend, tips kerja fokus tanpa burnout..."
              value={topicHint}
              onChange={(e) => setTopicHint(e.target.value)}
            />
            <button
              id="btn-launch-campaign"
              type="button"
              disabled={pipelineRunning}
              onClick={() => onRunCustomCycle(activePlatforms, topicHint)}
              className="pixel-btn pixel-btn-primary shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{pipelineRunning ? 'Memproses...' : `Generate (${activePlatforms.length} Platform)`}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Live Studio Activity Log */}
      <div className="pixel-panel flex flex-col p-4 lg:col-span-5">
        <div className="flex items-center gap-2 border-b-2 border-[#E5D7C0] pb-2.5">
          <Terminal className="h-4 w-4 text-[#D96B27]" />
          <h2 className="font-pixel text-sm font-bold text-[#2B2118]">Live Agent Log</h2>
        </div>

        <div className="mt-3 max-h-[430px] flex-1 space-y-2 overflow-y-auto pr-1">
          {logs.map((log) => (
            <div
              key={log.id}
              className="rounded border border-[#D9CBB5] bg-[#F7F0E3] px-2.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#2B2118]">
                  {log.agentName ?? 'Studio System'}
                </span>
                <span className="text-[10px] font-semibold text-[#8C7865]">
                  {new Date(log.createdAt).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 leading-relaxed text-[#4F3F32]">{log.message}</p>
            </div>
          ))}
          {logs.length === 0 && (
            <p className="py-8 text-center text-xs text-[#8C7865]">Belum ada log aktivitas.</p>
          )}
        </div>
      </div>
    </div>
  );
};
