import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderSync,
  Layers,
  Loader2,
  Save,
  Send,
  Shuffle,
  Trash2,
  UploadCloud,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  PLATFORM_META,
  type ClipDistributionMode,
  type ClipIntakeActionMode,
  type ClipperAccountWithMetrics,
  type ContentItem,
  type MediaAsset,
  type MetadataSheetRow,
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

interface StagedClip {
  id: string;
  file: File;
  title: string;
  description: string;
  hashtags: string;
  matchedFromSheet: boolean;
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

function cleanFilenameTitle(filename: string): string {
  const base = filename
    .replace(/\.(mp4|mov|webm|mkv|m4v|avi)$/i, '')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base) return 'Video Siap Tayang';
  return base
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function normalizeFileKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\.(mp4|mov|webm|mkv|m4v|avi)$/i, '')
    .replace(/\s+/g, ' ');
}

function applySheetToClips(
  clips: StagedClip[],
  rows: MetadataSheetRow[],
  matchMode: 'auto' | 'row_order',
): { clips: StagedClip[]; matchedCount: number } {
  if (rows.length === 0) return { clips, matchedCount: 0 };
  const used = new Set<number>();
  let matchedCount = 0;

  const updated = clips.map((clip, idx) => {
    let row: MetadataSheetRow | null = null;
    if (matchMode === 'row_order') {
      if (idx < rows.length && !used.has(idx)) {
        used.add(idx);
        row = rows[idx];
      }
    } else {
      const targetKey = normalizeFileKey(clip.file.name);
      for (let r = 0; r < rows.length; r++) {
        if (used.has(r) || !rows[r].filename.trim()) continue;
        if (normalizeFileKey(rows[r].filename) === targetKey) {
          used.add(r);
          row = rows[r];
          break;
        }
      }
      if (!row && idx < rows.length && !used.has(idx) && !rows[idx].filename.trim()) {
        used.add(idx);
        row = rows[idx];
      }
      if (!row) {
        for (let r = 0; r < rows.length; r++) {
          if (!used.has(r) && !rows[r].filename.trim()) {
            used.add(r);
            row = rows[r];
            break;
          }
        }
      }
    }

    if (!row) return clip;
    matchedCount += 1;
    return {
      ...clip,
      title: row.title || clip.title,
      description: row.description || clip.description,
      hashtags: row.hashtags || clip.hashtags,
      matchedFromSheet: true,
    };
  });

  return { clips: updated, matchedCount };
}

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

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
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

  // Staged local videos & imported Excel/CSV rows
  const [stagedClips, setStagedClips] = useState<StagedClip[]>([]);
  const [sheetRows, setSheetRows] = useState<MetadataSheetRow[]>([]);
  const [sheetName, setSheetName] = useState<string | null>(null);
  const [sheetMatchMode, setSheetMatchMode] = useState<'auto' | 'row_order'>('auto');
  const [parsingSheet, setParsingSheet] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLInputElement>(null);

  // Queue filter & quick inline edit
  const [filterAccountId, setFilterAccountId] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTopic, setEditTopic] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editHashtags, setEditHashtags] = useState('');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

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

  const handlePickVideos = (fileList: FileList | null) => {
    const picked = Array.from(fileList ?? [])
      .slice(0, 20)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (picked.length === 0) return;

    const newClips: StagedClip[] = picked.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      title: cleanFilenameTitle(file.name),
      description: '',
      hashtags: '',
      matchedFromSheet: false,
    }));

    setStagedClips((prev) => {
      const combined = [...prev, ...newClips].slice(0, 20);
      if (sheetRows.length > 0) {
        return applySheetToClips(combined, sheetRows, sheetMatchMode).clips;
      }
      return combined;
    });
    setResultBanner(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleImportSheet = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setParsingSheet(true);
    setResultBanner(null);
    try {
      const parsed = await api.parseMetadataSheet(file);
      setSheetRows(parsed.rows);
      setSheetName(parsed.filename);
      if (stagedClips.length > 0) {
        const applied = applySheetToClips(stagedClips, parsed.rows, sheetMatchMode);
        setStagedClips(applied.clips);
        const msg = `Excel "${parsed.filename}" terbaca (${parsed.count} baris) → ${applied.matchedCount}/${stagedClips.length} video terisi judul & deskripsi!`;
        setResultBanner({ kind: 'ok', text: msg });
        onNotify(msg);
      } else {
        const msg = `Excel "${parsed.filename}" siap (${parsed.count} baris judul & deskripsi). Sekarang pilih video Anda untuk dipasangkan otomatis!`;
        setResultBanner({ kind: 'ok', text: msg });
        onNotify(msg);
      }
    } catch (err) {
      setResultBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.',
      });
    } finally {
      setParsingSheet(false);
      if (sheetRef.current) sheetRef.current.value = '';
    }
  };

  const handleMatchModeChange = (nextMode: 'auto' | 'row_order') => {
    setSheetMatchMode(nextMode);
    if (sheetRows.length > 0 && stagedClips.length > 0) {
      const reset = stagedClips.map((c) => ({
        ...c,
        title: cleanFilenameTitle(c.file.name),
        description: '',
        hashtags: '',
        matchedFromSheet: false,
      }));
      setStagedClips(applySheetToClips(reset, sheetRows, nextMode).clips);
    }
  };

  const sortStagedAZ = () => {
    setStagedClips((prev) => {
      const sorted = prev
        .slice()
        .sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
      return sheetRows.length > 0 ? applySheetToClips(sorted, sheetRows, sheetMatchMode).clips : sorted;
    });
  };

  const moveStaged = (index: number, dir: -1 | 1) => {
    setStagedClips((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = prev.slice();
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const updateStaged = (id: string, patch: Partial<StagedClip>) => {
    setStagedClips((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleSubmitStaged = async () => {
    if (stagedClips.length === 0) {
      setResultBanner({ kind: 'err', text: 'Pilih minimal 1 file video terlebih dahulu.' });
      return;
    }
    if (selectedIds.length === 0) {
      setResultBanner({ kind: 'err', text: 'Pilih minimal 1 akun klipper target terlebih dahulu.' });
      return;
    }
    setUploading(true);
    setResultBanner(null);
    try {
      const res = await api.intakeBatchClips(
        stagedClips.map((c) => c.file),
        {
          mode,
          accountIds: selectedIds,
          actionMode,
          clipMeta: stagedClips.map((c) => ({
            title: c.title.trim() || undefined,
            description: c.description.trim() || undefined,
            hashtags: c.hashtags.trim() || undefined,
          })),
          overrideHashtags: overrideHashtags.trim() || undefined,
          overrideCta: overrideCta.trim() || undefined,
          autoFixVertical,
        },
      );
      const zeroCount = Math.max(0, res.contents.length - res.reencodedCount);
      const breakdown = res.accountBreakdown.map((b) => `${b.handle} (${b.count})`).join(', ');
      const msg = `${res.processedFilesCount} klip diproses → ${res.contents.length} slot (${zeroCount} zero re-encode): ${breakdown}`;
      setResultBanner({ kind: 'ok', text: msg });
      setStagedClips([]);
      onNotify(msg);
      await onRefresh();
    } catch (err) {
      setResultBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses batch klip.',
      });
    } finally {
      setUploading(false);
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
      const summaries: string[] = [];
      const errs: string[] = [];
      for (const acc of withDrive) {
        try {
          const r = await api.syncClipperAccountDrive(acc.id);
          total += r.processedFilesCount;
          if (r.account.lastSyncSummary) summaries.push(`${acc.handle}: ${r.account.lastSyncSummary}`);
        } catch (err) {
          errs.push(`${acc.handle}: ${err instanceof Error ? err.message : 'gagal'}`);
        }
      }
      if (errs.length > 0 && total === 0) {
        setResultBanner({ kind: 'err', text: errs.join(' | ') });
      } else {
        const msg =
          summaries.join(' • ') ||
          `Sync selesai (${withDrive.length} folder): ${total} klip baru masuk jadwal slot.`;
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
    filterAccountId === 'all' ? queue : queue.filter((q) => q.accountId === filterAccountId);
  const visibleQueueIds = filteredQueue.map((q) => q.id);
  const visibleSelectedIds = selectedQueueIds.filter((id) => visibleQueueIds.includes(id));
  const allVisibleSelected =
    visibleQueueIds.length > 0 && visibleSelectedIds.length === visibleQueueIds.length;

  const toggleSelectQueueItem = (id: string) => {
    setConfirmBulkDelete(false);
    setSelectedQueueIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    if (allVisibleSelected) {
      setSelectedQueueIds((prev) => prev.filter((id) => !visibleQueueIds.includes(id)));
    } else {
      setSelectedQueueIds((prev) => Array.from(new Set([...prev, ...visibleQueueIds])));
    }
  };

  const clearQueueSelection = () => {
    setSelectedQueueIds([]);
    setConfirmBulkDelete(false);
  };

  const handleBulkDelete = async () => {
    if (visibleSelectedIds.length === 0 || bulkDeleting) return;
    setBulkDeleting(true);
    try {
      const targetIds = [...visibleSelectedIds];
      const res = await api.bulkDeleteContents(targetIds);
      const deletedSet = new Set(targetIds);
      setSelectedQueueIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      if (editingId && deletedSet.has(editingId)) {
        setEditingId(null);
      }
      setConfirmBulkDelete(false);
      onNotify(`${res.deletedCount} klip dihapus dari antrean.`);
      await onRefresh();
    } catch (err) {
      onNotify(`Gagal menghapus antrean: ${err instanceof Error ? err.message : 'error'}`);
    } finally {
      setBulkDeleting(false);
    }
  };

  const startEdit = (item: ContentItem) => {
    setEditingId(item.id);
    setEditTopic(item.topic);
    setEditCaption(item.caption);
    setEditHashtags(item.hashtags.join(' '));
    setEditScheduledAt(toLocalDatetimeInput(item.scheduledAt));
  };

  const saveEdit = async (id: string) => {
    if (!editTopic.trim()) {
      onNotify('Judul video tidak boleh kosong.');
      return;
    }
    setBusyItemId(id);
    try {
      const hashtags = editHashtags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      const scheduledIso = editScheduledAt ? new Date(editScheduledAt).toISOString() : undefined;
      await api.updateContent(id, {
        topic: editTopic.trim().slice(0, 100),
        caption: editCaption.trim(),
        hashtags,
        ...(scheduledIso ? { scheduledAt: scheduledIso } : {}),
      });
      setEditingId(null);
      onNotify('Judul, deskripsi & jadwal klip tersimpan!');
      await onRefresh();
    } catch (err) {
      onNotify(`Gagal menyimpan: ${err instanceof Error ? err.message : 'error'}`);
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Batch Intake + Excel Import + Staging Editor */}
      <div className="space-y-4 lg:col-span-5">
        <div id="card-clip-intake" className="ops-card p-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Drop Klip Siap Tayang (1–20 Video)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih video lalu edit judul &amp; deskripsi manual atau import langsung dari{' '}
                <strong>Excel (.xlsx / .csv)</strong> sebelum masuk slot jadwal.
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

          {/* Step 3: Excel / CSV Metadata Sheet Import */}
          <div
            id="card-excel-metadata-import"
            className="mt-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                <span>Daftar Judul &amp; Deskripsi dari Excel / CSV</span>
              </div>
              <a
                id="btn-download-sheet-template"
                href="/api/clipper/sheet-template"
                download="clipops-template-judul.xlsx"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
              >
                <Download className="h-3 w-3" />
                <span>Template .xlsx</span>
              </a>
            </div>
            <p className="mt-1 text-[11px] text-emerald-900/80">
              Kolom: <code>filename</code> (opsional), <code>judul</code>, <code>deskripsi</code>,{' '}
              <code>hashtags</code>. Cocokkan otomatis per nama file atau urut baris 1, 2, 3…
            </p>

            <input
              ref={sheetRef}
              id="input-metadata-sheet"
              type="file"
              accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
              onChange={(e) => void handleImportSheet(e.target.files)}
            />

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                id="btn-import-metadata-sheet"
                type="button"
                disabled={parsingSheet}
                onClick={() => sheetRef.current?.click()}
                className="ops-btn ops-btn-emerald flex-1 py-1.5 text-xs"
              >
                {parsingSheet ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                )}
                <span>
                  {sheetName ? `Ganti Excel (${sheetRows.length} baris)` : 'Import Excel / CSV'}
                </span>
              </button>

              <select
                id="select-sheet-match-mode"
                value={sheetMatchMode}
                onChange={(e) => handleMatchModeChange(e.target.value as 'auto' | 'row_order')}
                className="ops-input w-auto py-1.5 text-[11px]"
                title="Cara mencocokkan baris Excel ke video"
              >
                <option value="auto">Auto (Nama File / Baris)</option>
                <option value="row_order">Urut Baris (1→1)</option>
              </select>
            </div>

            {sheetName && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1 text-[11px] text-emerald-800 border border-emerald-200">
                <span className="truncate font-semibold">
                  ✓ {sheetName} ({sheetRows.length} baris siap)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSheetRows([]);
                    setSheetName(null);
                  }}
                  className="text-slate-400 hover:text-rose-600"
                  title="Hapus daftar Excel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Step 4: Action Mode & Overrides */}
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

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              className="ops-input text-xs"
              placeholder="Hashtag tambahan semua klip"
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

          {/* Pick Video Files & Drive Sync */}
          <input
            ref={fileRef}
            id="input-clip-batch-files"
            type="file"
            multiple
            accept="video/mp4,video/quicktime,video/webm"
            className="hidden"
            onChange={(e) => handlePickVideos(e.target.files)}
          />

          <div className="mt-3.5 flex flex-col gap-2">
            <button
              id="btn-drop-clip-batch"
              type="button"
              disabled={uploading || syncingDrive || accounts.length === 0}
              onClick={() => fileRef.current?.click()}
              className={`ops-btn w-full py-2.5 text-xs ${
                stagedClips.length > 0 ? 'ops-btn-neutral' : 'ops-btn-primary'
              }`}
            >
              <UploadCloud className="h-4 w-4" />
              <span>
                {stagedClips.length > 0
                  ? `+ Tambah Video Lagi (${stagedClips.length}/20 dipilih)`
                  : 'Pilih 1–20 Video Siap Tayang (Cek/Edit Judul Dulu)'}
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
              <span>Tarik Video + Excel dari Folder Google Drive</span>
            </button>
          </div>

          {/* Staged Clips Per-Video Title & Description Editor */}
          {stagedClips.length > 0 && (
            <div
              id="staged-clips-editor"
              className="mt-4 space-y-2.5 rounded-xl border border-orange-200 bg-orange-50/40 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-slate-900">
                  Siap Dikirim: {stagedClips.length} Video (Edit Judul &amp; Deskripsi)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={sortStagedAZ}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-slate-500"
                    title="Urutkan file A→Z agar cocok dengan urutan Excel"
                  >
                    <ArrowUpDown className="h-3 w-3" /> A→Z
                  </button>
                  <button
                    type="button"
                    onClick={() => setStagedClips([])}
                    className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                  >
                    Bersihkan
                  </button>
                </div>
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-0.5">
                {stagedClips.map((clip, idx) => (
                  <div
                    key={clip.id}
                    className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-900 text-[10px] font-extrabold text-white">
                          {idx + 1}
                        </span>
                        <span className="truncate font-bold text-slate-700">{clip.file.name}</span>
                        {clip.matchedFromSheet && (
                          <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-800">
                            EXCEL
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStaged(idx, -1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === stagedClips.length - 1}
                          onClick={() => moveStaged(idx, 1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedClips((prev) => prev.filter((c) => c.id !== clip.id))
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 space-y-1.5">
                      <div>
                        <div className="mb-0.5 flex items-center justify-between text-[10px] font-bold text-slate-500">
                          <span>Judul Video (Title YouTube Shorts)</span>
                          <span className={clip.title.length > 95 ? 'text-rose-600' : ''}>
                            {clip.title.length}/100
                          </span>
                        </div>
                        <input
                          type="text"
                          maxLength={100}
                          className="ops-input py-1 text-xs"
                          placeholder="Judul unik untuk video ini..."
                          value={clip.title}
                          onChange={(e) => updateStaged(clip.id, { title: e.target.value })}
                        />
                      </div>

                      <textarea
                        rows={2}
                        className="ops-input py-1 text-xs"
                        placeholder="Deskripsi video (kosong = otomatis variatif sesuai template akun)..."
                        value={clip.description}
                        onChange={(e) => updateStaged(clip.id, { description: e.target.value })}
                      />

                      <input
                        type="text"
                        className="ops-input py-1 text-xs"
                        placeholder="Hashtag khusus video ini (opsional, mis. #shorts #tips)"
                        value={clip.hashtags}
                        onChange={(e) => updateStaged(clip.id, { hashtags: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <button
                id="btn-submit-staged-batch"
                type="button"
                disabled={uploading}
                onClick={() => void handleSubmitStaged()}
                className="ops-btn ops-btn-primary w-full py-2.5 text-xs"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : actionMode === 'publish_now' ? (
                  <Send className="h-4 w-4" />
                ) : (
                  <CalendarClock className="h-4 w-4" />
                )}
                <span>
                  {uploading
                    ? 'Mengunggah & memproses...'
                    : actionMode === 'publish_now'
                      ? `Upload Langsung ${stagedClips.length} Klip Sekarang`
                      : `Jadwalkan ${stagedClips.length} Klip ke Slot Harian`}
                </span>
              </button>
            </div>
          )}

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

      {/* Right: Scheduled Queue List with Full Title/Description/Schedule Inline Editor */}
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
              onChange={(e) => {
                setFilterAccountId(e.target.value);
                setConfirmBulkDelete(false);
              }}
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
              Belum ada klip di antrean. Pilih video siap tayang di sebelah kiri (bisa sekaligus
              import Excel judul &amp; deskripsi) atau tarik dari Google Drive.
            </div>
          ) : (
            <>
              <div
                id="queue-bulk-toolbar"
                className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                  visibleSelectedIds.length > 0
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs font-bold text-slate-700">
                  <input
                    id="checkbox-select-all-queue"
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-rose-600"
                  />
                  <span>
                    {visibleSelectedIds.length === 0
                      ? 'Pilih Semua'
                      : `${visibleSelectedIds.length} dipilih`}
                  </span>
                </label>

                {visibleSelectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!confirmBulkDelete ? (
                      <>
                        <button
                          id="btn-clear-queue-selection"
                          type="button"
                          onClick={clearQueueSelection}
                          className="ops-btn ops-btn-neutral py-1 text-[11px]"
                        >
                          Batal
                        </button>
                        <button
                          id="btn-bulk-delete-queue"
                          type="button"
                          onClick={() => setConfirmBulkDelete(true)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-rose-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Hapus Terpilih ({visibleSelectedIds.length})</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          id="btn-confirm-bulk-delete"
                          type="button"
                          disabled={bulkDeleting}
                          onClick={() => void handleBulkDelete()}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm transition-colors hover:bg-rose-700 disabled:opacity-60"
                        >
                          {bulkDeleting ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span>
                            {bulkDeleting
                              ? 'Menghapus...'
                              : `Yakin Hapus ${visibleSelectedIds.length} Klip?`}
                          </span>
                        </button>
                        <button
                          id="btn-cancel-bulk-delete"
                          type="button"
                          disabled={bulkDeleting}
                          onClick={() => setConfirmBulkDelete(false)}
                          className="ops-btn ops-btn-neutral py-1 text-[11px]"
                        >
                          Batal
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-2.5 space-y-2.5">
                {filteredQueue.map((item) => {
                  const meta = PLATFORM_META[item.platform];
                  const acc = item.accountId ? accountById.get(item.accountId) : undefined;
                  const media = item.mediaAssetId ? mediaById.get(item.mediaAssetId) : undefined;
                  const isEditing = editingId === item.id;
                  const isBusy = busyItemId === item.id;
                  const isSelected = selectedQueueIds.includes(item.id);

                  return (
                    <div
                      key={item.id}
                      data-queue-item={item.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        isSelected
                          ? 'border-rose-300 bg-rose-50/40 ring-1 ring-rose-200/70'
                          : 'border-slate-200 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="checkbox"
                            data-select-queue={item.id}
                            checked={isSelected}
                            onChange={() => toggleSelectQueueItem(item.id)}
                            aria-label={`Pilih klip ${item.topic}`}
                            className="mr-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-rose-600"
                          />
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
                      <div className="mt-2.5 space-y-2 rounded-lg border border-orange-200 bg-white p-3">
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>Judul Video (Title YouTube Shorts)</span>
                            <span className={editTopic.length > 95 ? 'text-rose-600' : 'text-slate-400'}>
                              {editTopic.length}/100
                            </span>
                          </div>
                          <input
                            id={`edit-topic-${item.id}`}
                            type="text"
                            maxLength={100}
                            className="ops-input text-xs"
                            value={editTopic}
                            onChange={(e) => setEditTopic(e.target.value)}
                            placeholder="Judul YouTube Shorts"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-700">
                            Deskripsi Video (Description)
                          </label>
                          <textarea
                            id={`edit-caption-${item.id}`}
                            rows={3}
                            className="ops-input text-xs"
                            value={editCaption}
                            onChange={(e) => setEditCaption(e.target.value)}
                            placeholder="Tulis deskripsi khusus untuk video ini..."
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-slate-700">
                              Hashtag
                            </label>
                            <input
                              type="text"
                              className="ops-input text-xs"
                              value={editHashtags}
                              onChange={(e) => setEditHashtags(e.target.value)}
                              placeholder="#shorts #tips"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-bold text-slate-700">
                              Jam Jadwal Tayang
                            </label>
                            <input
                              type="datetime-local"
                              className="ops-input text-xs"
                              value={editScheduledAt}
                              onChange={(e) => setEditScheduledAt(e.target.value)}
                            />
                          </div>
                        </div>

                        {/* Live YouTube Shorts Metadata Preview */}
                        <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] border border-slate-200">
                          <div className="font-bold uppercase tracking-wide text-[10px] text-slate-400">
                            Preview yang Terkirim ke {meta.displayName}
                          </div>
                          <div className="mt-1 font-extrabold text-slate-900">
                            {editTopic.trim() || '(Judul kosong)'}
                          </div>
                          <div className="mt-0.5 whitespace-pre-line text-slate-600">
                            {[editCaption.trim(), editHashtags.trim()].filter(Boolean).join('\n\n')}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            id={`btn-save-edit-${item.id}`}
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveEdit(item.id)}
                            className="ops-btn ops-btn-emerald py-1.5 text-xs"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Save className="h-3.5 w-3.5" />
                            )}
                            <span>Simpan Perubahan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="ops-btn ops-btn-neutral py-1.5 text-xs"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="mt-1.5 text-sm font-bold text-slate-900">{item.topic}</div>
                        <p className="mt-0.5 line-clamp-2 whitespace-pre-line text-xs text-slate-600">
                          {item.caption}
                        </p>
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
                            <span>Edit Judul &amp; Deskripsi</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyItemId(item.id);
                              try {
                                await api.deleteContent(item.id);
                                setSelectedQueueIds((prev) => prev.filter((id) => id !== item.id));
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
            </>
          )}
        </div>
      </div>
    </div>
  );
};
