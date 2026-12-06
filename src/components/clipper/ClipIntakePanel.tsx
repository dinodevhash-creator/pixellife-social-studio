import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FolderSync,
  Layers,
  Loader2,
  Save,
  Send,
  Shuffle,
  Trash2,
  UploadCloud,
  UserCheck,
  Zap,
} from 'lucide-react';
import {
  PLATFORM_META,
  type ClipDistributionMode,
  type ClipIntakeActionMode,
  type ClipperAccountWithMetrics,
  type ContentItem,
  type MediaAsset,
} from '../../../shared/types';
import { api } from '../../lib/api';

interface Props {
  accounts: ClipperAccountWithMetrics[];
  queue: ContentItem[];
  mediaAssets: MediaAsset[];
  preselectedAccountId?: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const DIST_MODES: Array<{
  id: ClipDistributionMode;
  title: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'single',
    title: '1 Akun Target',
    desc: 'Semua klip masuk jadwal akun ini',
    icon: <UserCheck className="h-4 w-4 shrink-0" />,
  },
  {
    id: 'round_robin',
    title: 'Round-Robin (Bagi Rata)',
    desc: 'Bagi klip unik rata ke banyak akun',
    icon: <Shuffle className="h-4 w-4 shrink-0" />,
  },
  {
    id: 'cross_post',
    title: 'Cross-Post (Sebar Sama)',
    desc: '1 klip ke semua akun/platform terpilih',
    icon: <Copy className="h-4 w-4 shrink-0" />,
  },
];

function formatSlot(iso: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const ClipIntakePanel: React.FC<Props> = ({
  accounts,
  queue,
  mediaAssets,
  preselectedAccountId,
  onRefresh,
  onNotify,
}) => {
  const [mode, setMode] = useState<ClipDistributionMode>('round_robin');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionMode, setActionMode] = useState<ClipIntakeActionMode>('schedule_slots');
  const [autoFixVertical, setAutoFixVertical] = useState(true);
  const [overrideHashtags, setOverrideHashtags] = useState('');
  const [overrideCta, setOverrideCta] = useState('');
  const [uploading, setUploading] = useState(false);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [resultBanner, setResultBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);

  // Queue filter & quick inline edit
  const [filterAccountId, setFilterAccountId] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTopic, setEditTopic] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editHashtags, setEditHashtags] = useState('');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedAccountId && accounts.some((a) => a.id === preselectedAccountId)) {
      setMode('single');
      setSelectedIds([preselectedAccountId]);
      return;
    }
    if (selectedIds.length === 0 && accounts.length > 0) {
      setSelectedIds(accounts.filter((a) => !a.paused).map((a) => a.id).slice(0, 5));
      if (accounts.length === 1) setMode('single');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedAccountId, accounts.length]);

  const toggleAccount = (id: string) => {
    if (mode === 'single') {
      setSelectedIds([id]);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id],
    );
  };

  const handleSelectMode = (next: ClipDistributionMode) => {
    setMode(next);
    if (next === 'single' && selectedIds.length > 1) {
      setSelectedIds([selectedIds[0]]);
    } else if (next !== 'single' && selectedIds.length <= 1 && accounts.length > 1) {
      setSelectedIds(accounts.filter((a) => !a.paused).map((a) => a.id));
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []).slice(0, 20);
    if (files.length === 0) return;
    if (selectedIds.length === 0) {
      setResultBanner({ kind: 'err', text: 'Pilih minimal 1 akun klipper target terlebih dahulu.' });
      return;
    }
    setUploading(true);
    setResultBanner(null);
    try {
      const res = await api.intakeBatchClips(files, {
        mode,
        accountIds: selectedIds,
        actionMode,
        overrideHashtags: overrideHashtags.trim() || undefined,
        overrideCta: overrideCta.trim() || undefined,
        autoFixVertical,
      });
      const zeroCount = Math.max(0, res.contents.length - res.reencodedCount);
      const breakdown = res.accountBreakdown.map((b) => `${b.handle} (${b.count})`).join(', ');
      const msg = `${res.processedFilesCount} klip diproses → ${res.contents.length} slot (${zeroCount} zero re-encode): ${breakdown}`;
      setResultBanner({ kind: 'ok', text: msg });
      onNotify(msg);
      await onRefresh();
    } catch (err) {
      setResultBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses batch klip.',
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSyncSelectedDrives = async () => {
    const withDrive = accounts.filter(
      (a) => selectedIds.includes(a.id) && Boolean(a.driveFolderUrl.trim()),
    );
    if (withDrive.length === 0) {
      setResultBanner({
        kind: 'err',
        text: 'Akun yang dipilih belum memiliki link Folder Google Drive. Atur di tab Akun.',
      });
      return;
    }
    setSyncingDrive(true);
    setResultBanner(null);
    try {
      let total = 0;
      const errs: string[] = [];
      for (const acc of withDrive) {
        try {
          const r = await api.syncClipperAccountDrive(acc.id);
          total += r.processedFilesCount;
        } catch (err) {
          errs.push(`${acc.handle}: ${err instanceof Error ? err.message : 'gagal'}`);
        }
      }
      if (errs.length > 0 && total === 0) {
        setResultBanner({ kind: 'err', text: errs.join(' | ') });
      } else {
        const msg = `Sync selesai (${withDrive.length} folder): ${total} klip baru masuk jadwal slot.${
          errs.length > 0 ? ` Catatan: ${errs.join('; ')}` : ''
        }`;
        setResultBanner({ kind: 'ok', text: msg });
        onNotify(msg);
      }
      await onRefresh();
    } finally {
      setSyncingDrive(false);
    }
  };

  const mediaById = new Map(mediaAssets.map((m) => [m.id, m]));
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const filteredQueue =
    filterAccountId === 'all'
      ? queue
      : queue.filter((q) => q.accountId === filterAccountId);

  const startEdit = (item: ContentItem) => {
    setEditingId(item.id);
    setEditTopic(item.topic);
    setEditCaption(item.caption);
    setEditHashtags(item.hashtags.join(' '));
  };

  const saveEdit = async (id: string) => {
    setBusyItemId(id);
    try {
      const hashtags = editHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      await api.updateContent(id, {
        topic: editTopic.trim(),
        caption: editCaption.trim(),
        hashtags,
      });
      setEditingId(null);
      onNotify('Metadata klip berhasil diperbarui.');
      await onRefresh();
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Batch Intake Control */}
      <div className="space-y-4 lg:col-span-5">
        <div id="card-clip-intake" className="ops-card p-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Drop Klip Siap Tayang (1–20 Video)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Persiapan ringan saja (zero re-encode jika sudah 9:16 &amp; ≤59s) lalu otomatis
                masuk slot harian akun pilihan.
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
              <Zap className="h-3 w-3" /> Fast Prep
            </span>
          </div>

          {/* Step 1: Distribution Strategy */}
          <div className="mt-3">
            <label className="mb-1.5 block text-xs font-bold text-slate-700">
              1. Strategi Distribusi Multi-Akun
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {DIST_MODES.map((m) => (
                <button
                  key={m.id}
                  id={`dist-mode-${m.id}`}
                  type="button"
                  onClick={() => handleSelectMode(m.id)}
                  className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                    mode === m.id
                      ? 'border-orange-500 bg-orange-50/70 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  <span className={mode === m.id ? 'text-orange-600' : 'text-slate-400'}>
                    {m.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold">{m.title}</div>
                    <div className="text-[11px] text-slate-500">{m.desc}</div>
                  </div>
                  {mode === m.id && <Check className="h-4 w-4 shrink-0 text-orange-600" />}
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: Target Accounts */}
          <div className="mt-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                2. Pilih Akun Target ({selectedIds.length}/{accounts.length})
              </span>
              {mode !== 'single' && accounts.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedIds.length === accounts.length
                        ? [accounts[0].id]
                        : accounts.map((a) => a.id),
                    )
                  }
                  className="font-bold text-orange-600 hover:underline"
                >
                  {selectedIds.length === accounts.length ? 'Pilih 1 saja' : 'Pilih Semua'}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {accounts.map((acc) => {
                const selected = selectedIds.includes(acc.id);
                const meta = PLATFORM_META[acc.platform];
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAccount(acc.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: acc.colorTag || meta.accentColor }}
                    />
                    <span className="max-w-[140px] truncate">{acc.handle}</span>
                    <span className="text-[10px] opacity-70">{meta.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Action Mode & Overrides */}
          <div className="mt-3.5 grid grid-cols-2 gap-1.5">
            <button
              id="intake-action-slots"
              type="button"
              onClick={() => setActionMode('schedule_slots')}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold ${
                actionMode === 'schedule_slots'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5" />
              <span>Jadwal Slot Harian</span>
            </button>
            <button
              id="intake-action-now"
              type="button"
              onClick={() => setActionMode('publish_now')}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-bold ${
                actionMode === 'publish_now'
                  ? 'border-orange-600 bg-orange-50 text-orange-800'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>Upload Langsung</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              className="ops-input text-xs"
              placeholder="Tambah hashtag (opsional)"
              value={overrideHashtags}
              onChange={(e) => setOverrideHashtags(e.target.value)}
            />
            <input
              type="text"
              className="ops-input text-xs"
              placeholder="CTA override (opsional)"
              value={overrideCta}
              onChange={(e) => setOverrideCta(e.target.value)}
            />
          </div>

          <label className="mt-2.5 flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={autoFixVertical}
              onChange={(e) => setAutoFixVertical(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
            />
            <span>
              <strong className="text-slate-800">Auto-rapikan 9:16 &amp; ≤59s jika perlu</strong> —
              klip yang sudah 9:16 &amp; ≤59s otomatis <strong>0 re-encode</strong>.
            </span>
          </label>

          {/* Dropzone Upload & Sync Drive Buttons */}
          <input
            ref={fileRef}
            id="input-clip-batch-files"
            type="file"
            multiple
            accept="video/mp4,video/quicktime,video/webm"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />

          <div className="mt-3.5 flex flex-col gap-2">
            <button
              id="btn-drop-clip-batch"
              type="button"
              disabled={uploading || syncingDrive || accounts.length === 0}
              onClick={() => fileRef.current?.click()}
              className="ops-btn ops-btn-primary w-full py-2.5 text-xs"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UploadCloud className="h-4 w-4" />
              )}
              <span>
                {uploading
                  ? 'Mengunggah & menjadwalkan klip...'
                  : 'Pilih 1–20 Klip Siap Tayang (HP / PC)'}
              </span>
            </button>

            <button
              id="btn-sync-selected-drives"
              type="button"
              disabled={uploading || syncingDrive || accounts.length === 0}
              onClick={() => void handleSyncSelectedDrives()}
              className="ops-btn ops-btn-neutral w-full py-2 text-xs"
            >
              {syncingDrive ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderSync className="h-3.5 w-3.5" />
              )}
              <span>Tarik Video Baru dari Folder Google Drive</span>
            </button>
          </div>

          {resultBanner && (
            <div
              id="clip-intake-banner"
              className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                resultBanner.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {resultBanner.kind === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span className="min-w-0 break-words">{resultBanner.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Scheduled Queue List */}
      <div className="lg:col-span-7">
        <div className="ops-card p-4">
          <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-orange-600" />
              <h2 className="text-sm font-extrabold text-slate-900">
                Antrean Siap Tayang ({filteredQueue.length})
              </h2>
            </div>

            <select
              id="filter-queue-account"
              className="ops-input w-full py-1 text-xs sm:w-auto"
              value={filterAccountId}
              onChange={(e) => setFilterAccountId(e.target.value)}
            >
              <option value="all">Semua Akun ({queue.length})</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.handle} ({PLATFORM_META[a.platform].shortName})
                </option>
              ))}
            </select>
          </div>

          {filteredQueue.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Belum ada klip di antrean. Pilih video siap tayang di sebelah kiri atau tarik dari
              Google Drive.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {filteredQueue.map((item) => {
                const meta = PLATFORM_META[item.platform];
                const acc = item.accountId ? accountById.get(item.accountId) : undefined;
                const media = item.mediaAssetId ? mediaById.get(item.mediaAssetId) : undefined;
                const isEditing = editingId === item.id;
                const isBusy = busyItemId === item.id;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white"
                          style={{ backgroundColor: acc?.colorTag || meta.accentColor }}
                        >
                          {meta.shortName}
                        </span>
                        <span className="text-xs font-extrabold text-slate-800">
                          {item.accountHandle || acc?.handle || meta.displayName}
                        </span>
                        {media && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200">
                            {media.aspectRatio} • {media.durationSec}s
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                        <CalendarClock className="h-3 w-3" />
                        {formatSlot(item.scheduledAt)}
                      </span>
                    </div>

                    {isEditing ? (
                      <div className="mt-2.5 space-y-2">
                        <input
                          type="text"
                          className="ops-input text-xs"
                          value={editTopic}
                          onChange={(e) => setEditTopic(e.target.value)}
                          placeholder="Judul klip"
                        />
                        <textarea
                          rows={2}
                          className="ops-input text-xs"
                          value={editCaption}
                          onChange={(e) => setEditCaption(e.target.value)}
                          placeholder="Caption"
                        />
                        <input
                          type="text"
                          className="ops-input text-xs"
                          value={editHashtags}
                          onChange={(e) => setEditHashtags(e.target.value)}
                          placeholder="#shorts #tips"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveEdit(item.id)}
                            className="ops-btn ops-btn-emerald py-1 text-xs"
                          >
                            <Save className="h-3.5 w-3.5" />
                            <span>Simpan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="ops-btn ops-btn-neutral py-1 text-xs"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="mt-1.5 text-sm font-bold text-slate-900">{item.topic}</div>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600">{item.caption}</p>
                        {item.hashtags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1 text-[11px] font-semibold text-orange-700">
                            {item.hashtags.slice(0, 8).map((tag) => (
                              <span key={tag}>{tag}</span>
                            ))}
                          </div>
                        )}
                        {item.revisionNotes && (
                          <div className="mt-1.5 rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700">
                            ⚠ {item.revisionNotes}
                          </div>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyItemId(item.id);
                              try {
                                await api.publishContent(item.id);
                                onNotify(`"${item.topic}" berhasil diupload!`);
                                await onRefresh();
                              } catch (err) {
                                onNotify(
                                  `Gagal upload: ${err instanceof Error ? err.message : 'error'}`,
                                );
                                await onRefresh();
                              } finally {
                                setBusyItemId(null);
                              }
                            }}
                            className="ops-btn ops-btn-emerald py-1 text-[11px]"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Send className="h-3 w-3" />
                            )}
                            <span>Upload Sekarang</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="ops-btn ops-btn-neutral py-1 text-[11px]"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyItemId(item.id);
                              try {
                                await api.deleteContent(item.id);
                                onNotify('Klip dihapus dari antrean.');
                                await onRefresh();
                              } finally {
                                setBusyItemId(null);
                              }
                            }}
                            className="ops-btn ops-btn-neutral px-2 py-1 text-[11px] text-rose-600 hover:border-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
