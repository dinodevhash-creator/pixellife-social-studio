import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FetchLike } from '../adapters/live/types.js';
import { makeId } from '../db/repository.js';

export interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  thumbnailLink: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

const MAX_IMPORT_BYTES = 200 * 1024 * 1024; // 200MB safety cap

/**
 * Extracts a Google Drive File ID or Folder ID from common Drive URLs or raw IDs.
 */
export function extractDriveFileId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /file/d/<ID>, /d/<ID>, /folders/<ID>
  const pathMatch = trimmed.match(/\/(?:file\/d|d|folders)\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch?.[1]) return pathMatch[1];

  // Match ?id=<ID> or &id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch?.[1]) return queryMatch[1];

  // Raw Drive ID (alphanumeric, underscore, dash, typically 25-44 chars)
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;

  return null;
}

/**
 * Returns true if the Google Drive URL points to a folder (/folders/<ID>).
 */
export function isDriveFolderUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  return /\/folders\/[a-zA-Z0-9_-]{10,}/.test(trimmed);
}

function escapeDriveQuery(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export interface DriveAuthCheckResult {
  driveConnected: boolean;
  needsDriveScope: boolean;
  apiDisabled: boolean;
  apiEnableUrl: string | null;
  accountEmail: string | null;
  accountName: string | null;
  error: string | null;
}

const DEFAULT_DRIVE_API_ENABLE_URL =
  'https://console.cloud.google.com/apis/library/drive.googleapis.com';

export function parseDriveApiError(
  status: number,
  bodyText: string,
): {
  message: string;
  needsDriveScope: boolean;
  apiDisabled: boolean;
  apiEnableUrl: string | null;
} {
  const lower = bodyText.toLowerCase();
  const isApiDisabled =
    lower.includes('accessnotconfigured') ||
    lower.includes('has not been used in project') ||
    lower.includes('service_disabled') ||
    lower.includes('drive.googleapis.com');

  if (isApiDisabled && !lower.includes('insufficient')) {
    const urlMatch = bodyText.match(/https:\/\/console\.developers\.google\.com\/[^\s"\\]+/);
    return {
      message:
        'Google Drive API belum diaktifkan di project Google Cloud Console Anda. Aktifkan Google Drive API lalu klik Cek Ulang.',
      needsDriveScope: false,
      apiDisabled: true,
      apiEnableUrl: urlMatch?.[0] ?? DEFAULT_DRIVE_API_ENABLE_URL,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('insufficient') ||
    lower.includes('scope')
  ) {
    return {
      message:
        'Izin Google Drive belum aktif pada akun Google Anda. Klik "Hubungkan Google Auth (Drive & YouTube)" untuk login ulang dan memberi izin Google Drive.',
      needsDriveScope: true,
      apiDisabled: false,
      apiEnableUrl: null,
    };
  }

  return {
    message: `Google Drive API gagal (${status}): ${bodyText.slice(0, 160)}`,
    needsDriveScope: false,
    apiDisabled: false,
    apiEnableUrl: null,
  };
}

export async function checkGoogleDriveAuthStatus(
  accessToken: string | null,
  fetchFn?: FetchLike,
): Promise<DriveAuthCheckResult> {
  if (!accessToken) {
    return {
      driveConnected: false,
      needsDriveScope: true,
      apiDisabled: false,
      apiEnableUrl: null,
      accountEmail: null,
      accountName: null,
      error: 'Akun Google belum terhubung.',
    };
  }

  const fetcher = fetchFn ?? fetch;
  try {
    const res = await fetcher(
      'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    );

    if (res.ok) {
      const data = (await res.json()) as {
        user?: { displayName?: string; emailAddress?: string };
      };
      return {
        driveConnected: true,
        needsDriveScope: false,
        apiDisabled: false,
        apiEnableUrl: null,
        accountEmail: data.user?.emailAddress ?? null,
        accountName: data.user?.displayName ?? null,
        error: null,
      };
    }

    const errText = await res.text();
    const parsed = parseDriveApiError(res.status, errText);
    return {
      driveConnected: false,
      needsDriveScope: parsed.needsDriveScope,
      apiDisabled: parsed.apiDisabled,
      apiEnableUrl: parsed.apiEnableUrl,
      accountEmail: null,
      accountName: null,
      error: parsed.message,
    };
  } catch (err) {
    return {
      driveConnected: false,
      needsDriveScope: false,
      apiDisabled: false,
      apiEnableUrl: null,
      accountEmail: null,
      accountName: null,
      error: err instanceof Error ? err.message : 'Gagal memeriksa koneksi Google Drive.',
    };
  }
}

export async function listGoogleDriveVideos(
  accessToken: string,
  opts?: {
    query?: string;
    folder?: string;
    pageSize?: number;
    fetchFn?: FetchLike;
  },
): Promise<GoogleDriveFileItem[]> {
  const fetcher = opts?.fetchFn ?? fetch;
  const clauses = ["mimeType contains 'video/'", 'trashed = false'];

  if (opts?.folder?.trim()) {
    const folderId = extractDriveFileId(opts.folder);
    if (!folderId) {
      throw new Error('Link atau Folder ID Google Drive tidak valid.');
    }
    clauses.push(`'${escapeDriveQuery(folderId)}' in parents`);
  }

  if (opts?.query?.trim()) {
    clauses.push(`name contains '${escapeDriveQuery(opts.query.trim())}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(50, Math.max(1, opts?.pageSize ?? 24))),
    fields:
      'files(id,name,mimeType,size,modifiedTime,thumbnailLink,videoMediaMetadata(width,height,durationMillis))',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetcher(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const errText = await res.text();
    const parsed = parseDriveApiError(res.status, errText);
    const err = new Error(parsed.message) as Error & {
      needsDriveScope?: boolean;
      apiDisabled?: boolean;
      apiEnableUrl?: string | null;
    };
    err.needsDriveScope = parsed.needsDriveScope;
    err.apiDisabled = parsed.apiDisabled;
    err.apiEnableUrl = parsed.apiEnableUrl;
    throw err;
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      thumbnailLink?: string;
      videoMediaMetadata?: {
        width?: number;
        height?: number;
        durationMillis?: string;
      };
    }>;
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes: Number(f.size ?? 0),
    modifiedTime: f.modifiedTime ?? new Date().toISOString(),
    thumbnailLink: f.thumbnailLink ?? null,
    durationSec: f.videoMediaMetadata?.durationMillis
      ? Number((Number(f.videoMediaMetadata.durationMillis) / 1000).toFixed(1))
      : null,
    width: f.videoMediaMetadata?.width ?? null,
    height: f.videoMediaMetadata?.height ?? null,
  }));
}

function parseFilenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = header.match(/filename\*=UTF-8''([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return utf8Match[1];
    }
  }
  const plainMatch = header.match(/filename="?([^";\r\n]+)"?/i);
  return plainMatch?.[1] ?? null;
}

function inferSafeExtension(filename: string, mimeType: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (['.mp4', '.mov', '.webm', '.mkv'].includes(ext)) return ext;
  if (mimeType.includes('quicktime')) return '.mov';
  if (mimeType.includes('webm')) return '.webm';
  if (mimeType.includes('matroska')) return '.mkv';
  return '.mp4';
}

async function streamResponseToDisk(res: Response, destPath: string): Promise<number> {
  if (!res.body) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_IMPORT_BYTES) {
      throw new Error('Ukuran file melebihi batas maksimal 200MB.');
    }
    fs.writeFileSync(destPath, buf);
    return buf.byteLength;
  }

  let written = 0;
  const nodeReadable = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
  nodeReadable.on('data', (chunk: Buffer) => {
    written += chunk.byteLength;
    if (written > MAX_IMPORT_BYTES) {
      nodeReadable.destroy(new Error('Ukuran file melebihi batas maksimal 200MB.'));
    }
  });

  const outStream = fs.createWriteStream(destPath);
  try {
    await pipeline(nodeReadable, outStream);
    return written;
  } catch (err) {
    if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    throw err;
  }
}

export async function downloadGoogleDriveFile(opts: {
  fileId: string;
  destDir: string;
  preferredName?: string;
  accessToken?: string | null;
  fetchFn?: FetchLike;
}): Promise<{
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  method: 'oauth' | 'public_link';
}> {
  const fetcher = opts.fetchFn ?? fetch;
  fs.mkdirSync(opts.destDir, { recursive: true });

  let originalName = opts.preferredName?.trim() || `gdrive-${opts.fileId.slice(0, 8)}.mp4`;
  let mimeType = 'video/mp4';
  let mediaRes: Response | null = null;
  let method: 'oauth' | 'public_link' = 'public_link';

  // Path 1: Try Google Drive API v3 via OAuth if token is available
  if (opts.accessToken) {
    const metaRes = await fetcher(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(opts.fileId)}?fields=id,name,mimeType,size&supportsAllDrives=true`,
      { headers: { Authorization: `Bearer ${opts.accessToken}` } },
    );

    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        name?: string;
        mimeType?: string;
        size?: string;
      };
      if (meta.name) originalName = meta.name;
      if (meta.mimeType) mimeType = meta.mimeType;
      if (meta.size && Number(meta.size) > MAX_IMPORT_BYTES) {
        throw new Error('Ukuran file Google Drive melebihi batas maksimal 200MB.');
      }

      const dlRes = await fetcher(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(opts.fileId)}?alt=media&supportsAllDrives=true`,
        { headers: { Authorization: `Bearer ${opts.accessToken}` } },
      );
      if (dlRes.ok) {
        mediaRes = dlRes;
        method = 'oauth';
      }
    }
  }

  // Path 2: Fallback to Public Link Download (Anyone with the link)
  if (!mediaRes) {
    const publicUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(opts.fileId)}&export=download&confirm=t`;
    const pubRes = await fetcher(publicUrl, { redirect: 'follow' });
    if (!pubRes.ok) {
      throw new Error(
        `Gagal mengunduh dari Google Drive (HTTP ${pubRes.status}). Pastikan akses file "Anyone with the link" atau hubungkan Google Drive OAuth.`,
      );
    }

    const ct = (pubRes.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      throw new Error(
        'File Google Drive bersifat privat atau memerlukan izin akses. Ubah sharing ke "Anyone with the link" atau klik "Hubungkan Google Drive" terlebih dahulu.',
      );
    }

    const dispName = parseFilenameFromDisposition(pubRes.headers.get('content-disposition'));
    if (dispName) originalName = dispName;
    if (ct && !ct.includes('octet-stream')) mimeType = ct.split(';')[0].trim();
    mediaRes = pubRes;
    method = 'public_link';
  }

  const ext = inferSafeExtension(originalName, mimeType);
  const filename = `${makeId('gd')}${ext}`;
  const destPath = path.join(opts.destDir, filename);

  const sizeBytes = await streamResponseToDisk(mediaRes, destPath);
  if (sizeBytes < 32) {
    if (fs.existsSync(destPath)) fs.unlinkSync(destPath);
    throw new Error('File yang diunduh dari Google Drive kosong atau rusak.');
  }

  return { filename, originalName, mimeType, sizeBytes, method };
}

/**
 * Looks for an Excel (.xlsx), CSV (.csv), or Google Sheet inside the given Drive folder
 * and parses it into per-video title/description/hashtag rows. Never throws on missing sheet.
 */
export async function fetchDriveFolderMetadataSheet(
  accessToken: string,
  folderUrl: string,
  fetchFn?: FetchLike,
): Promise<{ sheetName: string; rows: import('../../shared/types.js').MetadataSheetRow[] } | null> {
  const fetcher = fetchFn ?? fetch;
  const folderId = extractDriveFileId(folderUrl);
  if (!folderId) return null;

  const { parseMetadataSheetBuffer } = await import('./metadataSheet.js');
  const q = [
    `'${escapeDriveQuery(folderId)}' in parents`,
    'trashed = false',
    "(mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' or mimeType = 'text/csv' or name contains '.xlsx' or name contains '.csv')",
  ].join(' and ');

  const params = new URLSearchParams({
    q,
    orderBy: 'modifiedTime desc',
    pageSize: '3',
    fields: 'files(id,name,mimeType)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const listRes = await fetcher(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!listRes.ok) return null;

  const listData = (await listRes.json()) as {
    files?: Array<{ id: string; name: string; mimeType: string }>;
  };
  const sheetFile = (listData.files ?? []).find((f) => !f.mimeType?.startsWith('video/'));
  if (!sheetFile) return null;

  const isGoogleSheet = sheetFile.mimeType === 'application/vnd.google-apps.spreadsheet';
  const dlUrl = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetFile.id)}/export?mimeType=text/csv&supportsAllDrives=true`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetFile.id)}?alt=media&supportsAllDrives=true`;

  const dlRes = await fetcher(dlUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!dlRes.ok) return null;

  const buf = Buffer.from(await dlRes.arrayBuffer());
  const rows = await parseMetadataSheetBuffer(
    buf,
    isGoogleSheet ? `${sheetFile.name}.csv` : sheetFile.name,
  );
  if (rows.length === 0) return null;
  return { sheetName: sheetFile.name, rows };
}
