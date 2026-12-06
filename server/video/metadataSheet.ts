import ExcelJS from 'exceljs';
import type { MetadataSheetRow } from '../../shared/types.js';

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function normalizeFilenameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\.(mp4|mov|webm|mkv|m4v|avi)$/i, '')
    .replace(/\s+/g, ' ');
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((r) => String((r as { text?: unknown }).text ?? '')).join('').trim();
    }
    if (typeof obj.text === 'string') return obj.text.trim();
    if (obj.result !== undefined) return cellToString(obj.result);
  }
  return String(val).trim();
}

/**
 * RFC-4180 CSV/TSV parser supporting quoted newlines, escaped quotes,
 * and automatic comma vs semicolon delimiter detection (common in Indonesian Excel exports).
 */
export function parseCsvRows(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const commas = (firstLine.match(/,/g) ?? []).length;
  const semis = (firstLine.match(/;/g) ?? []).length;
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const delimiter = tabs > commas && tabs >= semis ? '\t' : semis > commas ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

function mapRawGridToMetadataRows(grid: string[][]): MetadataSheetRow[] {
  if (grid.length === 0) return [];
  const headerCells = grid[0].map(normalizeHeader);

  const findCol = (aliases: string[]): number =>
    headerCells.findIndex((h) => aliases.includes(h));

  let fileCol = findCol([
    'filename',
    'file',
    'file_name',
    'nama_file',
    'video',
    'video_file',
    'clip',
    'klip',
  ]);
  let titleCol = findCol([
    'judul',
    'title',
    'judul_video',
    'video_title',
    'judul_short',
    'judul_shorts',
    'headline',
  ]);
  let descCol = findCol([
    'deskripsi',
    'description',
    'caption',
    'isi_deskripsi',
    'video_description',
    'desc',
  ]);
  let hashCol = findCol(['hashtags', 'hashtag', 'tag', 'tags', 'tagar']);

  const hasRecognizedHeader = titleCol >= 0 || descCol >= 0 || fileCol >= 0;
  const startRow = hasRecognizedHeader ? 1 : 0;

  // If user uploaded a headerless sheet, infer columns cleanly:
  // 2 cols: [judul, deskripsi]; 3+ cols: [filename, judul, deskripsi, hashtags?]
  if (!hasRecognizedHeader) {
    if (grid[0].length === 2) {
      titleCol = 0;
      descCol = 1;
    } else if (grid[0].length >= 3) {
      fileCol = 0;
      titleCol = 1;
      descCol = 2;
      if (grid[0].length >= 4) hashCol = 3;
    } else {
      titleCol = 0;
    }
  }

  const out: MetadataSheetRow[] = [];
  for (let i = startRow; i < grid.length; i++) {
    const r = grid[i];
    const filename = fileCol >= 0 ? (r[fileCol] ?? '').trim() : '';
    const title = titleCol >= 0 ? (r[titleCol] ?? '').trim() : '';
    const description = descCol >= 0 ? (r[descCol] ?? '').trim() : '';
    const hashtags = hashCol >= 0 ? (r[hashCol] ?? '').trim() : '';
    if (!filename && !title && !description && !hashtags) continue;
    out.push({ filename, title, description, hashtags });
  }
  return out;
}

export async function parseMetadataSheetBuffer(
  buffer: Buffer,
  filenameOrMime: string,
): Promise<MetadataSheetRow[]> {
  const lower = filenameOrMime.toLowerCase();
  const isCsv =
    lower.endsWith('.csv') ||
    lower.endsWith('.tsv') ||
    lower.endsWith('.txt') ||
    lower.includes('text/csv') ||
    lower.includes('text/plain');

  if (isCsv) {
    const grid = parseCsvRows(buffer.toString('utf8'));
    return mapRawGridToMetadataRows(grid);
  }

  // Excel (.xlsx) via ExcelJS
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = wb.worksheets[0];
  if (!sheet) return [];

  const grid: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const vals = row.values;
    if (!Array.isArray(vals)) return;
    // ExcelJS row.values is 1-indexed (vals[0] is undefined)
    const cells = vals.slice(1).map((v) => cellToString(v));
    if (cells.some((c) => c.length > 0)) {
      grid.push(cells);
    }
  });

  return mapRawGridToMetadataRows(grid);
}

export async function buildMetadataTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Daftar Judul & Deskripsi');

  ws.columns = [
    { header: 'filename', key: 'filename', width: 28 },
    { header: 'judul', key: 'judul', width: 46 },
    { header: 'deskripsi', key: 'deskripsi', width: 64 },
    { header: 'hashtags', key: 'hashtags', width: 32 },
  ];

  ws.getRow(1).font = { bold: true };
  ws.addRow({
    filename: 'klip_01.mp4',
    judul: 'Trik Fokus 3 Menit yang Jarang Diketahui',
    deskripsi:
      'Coba terapkan cara simpel ini tiap pagi biar kerjaan beres lebih cepat. Kamu tim kerja pagi atau malam? Tulis di komentar!',
    hashtags: '#shorts #produktivitas #tips',
  });
  ws.addRow({
    filename: '',
    judul: 'Kenapa Kebiasaan Kecil Lebih Penting dari Motivasi',
    deskripsi:
      'Kosongkan kolom filename jika ingin dicocokkan otomatis sesuai urutan baris (baris 2 = video ke-2).',
    hashtags: '#shorts #mindset #konsisten',
  });

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

/**
 * Matches a spreadsheet metadata row to a video either by filename (exact / without extension)
 * or by sequential row order, tracking used row indexes so rows aren't reused across clips.
 */
export function matchSheetRowForVideo(
  rows: MetadataSheetRow[],
  videoFilename: string,
  videoIndex: number,
  usedRowIndexes: Set<number>,
  mode: 'auto' | 'row_order' = 'auto',
): MetadataSheetRow | null {
  if (rows.length === 0) return null;

  if (mode === 'row_order') {
    if (videoIndex < rows.length && !usedRowIndexes.has(videoIndex)) {
      usedRowIndexes.add(videoIndex);
      return rows[videoIndex];
    }
    return null;
  }

  // Pass 1: Match by filename (case-insensitive, extension-agnostic)
  const targetKey = normalizeFilenameKey(videoFilename);
  for (let i = 0; i < rows.length; i++) {
    if (usedRowIndexes.has(i)) continue;
    const rowFile = rows[i].filename.trim();
    if (!rowFile) continue;
    if (normalizeFilenameKey(rowFile) === targetKey) {
      usedRowIndexes.add(i);
      return rows[i];
    }
  }

  // Pass 2: Fallback to matching positional row if it has no explicit filename for another file
  if (videoIndex < rows.length && !usedRowIndexes.has(videoIndex) && !rows[videoIndex].filename.trim()) {
    usedRowIndexes.add(videoIndex);
    return rows[videoIndex];
  }

  // Pass 3: Next unused row that doesn't specify a different filename
  for (let i = 0; i < rows.length; i++) {
    if (usedRowIndexes.has(i)) continue;
    if (!rows[i].filename.trim()) {
      usedRowIndexes.add(i);
      return rows[i];
    }
  }

  return null;
}
