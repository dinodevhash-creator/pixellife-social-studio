import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface MediaProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  aspectRatio: string;
  hasAudio: boolean;
  sizeBytes: number;
}

let cachedFfmpegAvailable = false;
let inflightFfmpegCheck: Promise<boolean> | null = null;
let lastFfmpegError: string | null = null;
let resolvedFfmpegBin = 'ffmpeg';
let resolvedFfprobeBin = 'ffprobe';

export function getLastFfmpegError(): string | null {
  return lastFfmpegError;
}

async function verifyBinary(candidates: string[]): Promise<string> {
  let lastErr: unknown = null;
  for (const bin of candidates) {
    try {
      await execFileAsync(bin, ['-version'], { timeout: 15_000 });
      return bin;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function checkFfmpegAvailable(): Promise<boolean> {
  if (cachedFfmpegAvailable) return true;
  if (inflightFfmpegCheck) return inflightFfmpegCheck;

  inflightFfmpegCheck = (async () => {
    try {
      resolvedFfmpegBin = await verifyBinary(['ffmpeg', '/usr/bin/ffmpeg']);
      resolvedFfprobeBin = await verifyBinary(['ffprobe', '/usr/bin/ffprobe']);
      cachedFfmpegAvailable = true;
      lastFfmpegError = null;
      return true;
    } catch (err) {
      lastFfmpegError = err instanceof Error ? err.message : String(err);
      console.warn('[ffmpegUtils] FFmpeg availability check failed:', lastFfmpegError);
      return false;
    } finally {
      inflightFfmpegCheck = null;
    }
  })();

  return inflightFfmpegCheck;
}

export function getMediaDir(customDir?: string): string {
  const dir = customDir ?? path.resolve(process.cwd(), 'data', 'media');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function computeAspectLabel(width: number, height: number): string {
  if (!width || !height) return '9:16';
  const ratio = width / height;
  if (Math.abs(ratio - 9 / 16) < 0.12) return '9:16';
  if (Math.abs(ratio - 16 / 9) < 0.15) return '16:9';
  if (Math.abs(ratio - 1) < 0.12) return '1:1';
  if (ratio < 1) return '4:5';
  return `${width}:${height}`;
}

export async function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  const stat = fs.statSync(filePath);
  const { stdout } = await execFileAsync(
    resolvedFfprobeBin,
    [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeout: 15_000 },
  );

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
  const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
  const width = Number(videoStream?.width ?? 0);
  const height = Number(videoStream?.height ?? 0);
  const durationSec = Number(Number(parsed.format?.duration ?? 0).toFixed(2));

  return {
    durationSec,
    width,
    height,
    aspectRatio: computeAspectLabel(width, height),
    hasAudio: Boolean(audioStream),
    sizeBytes: stat.size,
  };
}

export async function extractThumbnail(
  videoPath: string,
  outPngPath: string,
): Promise<boolean> {
  try {
    await execFileAsync(
      resolvedFfmpegBin,
      [
        '-y',
        '-ss',
        '0.5',
        '-i',
        videoPath,
        '-vframes',
        '1',
        '-vf',
        'scale=480:-2',
        outPngPath,
      ],
      { timeout: 15_000 },
    );
    return fs.existsSync(outPngPath);
  } catch {
    return false;
  }
}

export async function svgMarkupToPng(
  svgMarkup: string,
  outPngPath: string,
  width: number,
  height: number,
): Promise<void> {
  const tmpSvg = `${outPngPath}.svg`;
  fs.writeFileSync(tmpSvg, svgMarkup, 'utf8');
  try {
    await execFileAsync(
      'rsvg-convert',
      ['-w', String(width), '-h', String(height), '-o', outPngPath, tmpSvg],
      { timeout: 15_000 },
    );
  } finally {
    if (fs.existsSync(tmpSvg)) fs.unlinkSync(tmpSvg);
  }
}

export async function synthesizeTtsWav(
  text: string,
  language: 'id' | 'en',
  outWavPath: string,
): Promise<boolean> {
  try {
    const voice = language === 'id' ? 'id' : 'en-us';
    await execFileAsync(
      'espeak-ng',
      ['-v', voice, '-s', '150', '-w', outWavPath, text],
      { timeout: 15_000 },
    );
    return fs.existsSync(outWavPath) && fs.statSync(outWavPath).size > 100;
  } catch {
    return false;
  }
}

export function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<void> {
  return execFileAsync(resolvedFfmpegBin, args, { timeout: timeoutMs }).then(() => undefined);
}
