import React, { useEffect, useRef, useState } from 'react';
import { CircleDot, Download, Film, Square, Video } from 'lucide-react';
import { api } from '../lib/api';

interface Props {
  onNotify: (msg: string) => void;
}

export const TikTokDemoRecorderSection: React.FC<Props> = ({ onNotify }) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [converting, setConverting] = useState(false);
  const [convertedResult, setConvertedResult] = useState<{
    url: string;
    filename: string;
    sizeBytes: number;
    durationSec: number;
  } | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const isStandalone = api.isStandalone();
  const canScreenRecord =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStartRecording = async () => {
    setRecordError(null);
    setConvertedResult(null);
    if (!canScreenRecord) {
      setRecordError(
        'Browser ini tidak mendukung Screen Recording (getDisplayMedia). Gunakan Chrome/Edge di desktop untuk merekam layar Sandbox.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } },
        audio: false,
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stopTimer();
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        if (blob.size < 1000) return;

        setConverting(true);
        try {
          const converted = await api.convertTikTokDemoVideo(blob, 'tiktok-sandbox-recording.webm');
          setConvertedResult(converted);
          onNotify(
            `Rekaman berhasil dikonversi ke MP4 H.264 (${(converted.sizeBytes / (1024 * 1024)).toFixed(2)} MB)!`,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal konversi rekaman ke MP4.';
          setRecordError(msg);
          onNotify(msg);
        } finally {
          setConverting(false);
        }
      };

      // Also stop cleanly if user clicks Chrome's native "Stop sharing" button
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (recorder.state === 'recording') recorder.stop();
        };
      }

      recorder.start(1000);
      setElapsedSec(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      setRecordError(
        err instanceof Error
          ? `Perekaman dibatalkan: ${err.message}`
          : 'Perekaman layar dibatalkan.',
      );
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div id="tiktok-demo-video-section" className="space-y-2.5 rounded border-2 border-[#2B2118] bg-[#FFF8EE] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-[#2B2118]">
          <Film className="h-4 w-4 text-[#D96B27]" />
          <span>Demo Video untuk TikTok App Review (.mp4 &lt; 50 MB)</span>
        </div>
        <span className="rounded bg-[#D96B27] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#FFFDF7]">
          H.264 MP4
        </span>
      </div>

      {/* 1. Ready-to-Download Walkthrough MP4 */}
      <div className="space-y-2 rounded border border-[#D9CBB5] bg-[#FFFDF7] p-2.5">
        <div className="text-[11px] font-bold text-[#2B2118]">
          Opsi A — Demo Video Siap Unduh (1280×720 HD + Narasi Inggris)
        </div>
        <p className="text-[11px] text-[#685544]">
          Menampilkan domain <code>https://pixellife-social-studio-dino.fly.dev/</code>, alur Login
          Kit (<code>user.info.basic</code>), Video Studio 9:16, Content Posting API (
          <code>video.upload</code> &amp; <code>video.publish</code>), serta halaman Terms/Privacy.
        </p>
        <div className="overflow-hidden rounded border-2 border-[#2B2118] bg-[#1C1612]">
          <video
            src="demo/pixellife-tiktok-review-demo.mp4"
            controls
            preload="metadata"
            className="max-h-48 w-full object-contain"
          />
        </div>
        <a
          id="btn-download-tiktok-demo-mp4"
          href="demo/pixellife-tiktok-review-demo.mp4"
          download="pixellife-tiktok-review-demo.mp4"
          className="pixel-btn pixel-btn-primary w-full py-1 text-[11px]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Unduh Demo Video MP4 Siap Upload</span>
        </a>
      </div>

      {/* 2. Live Sandbox Screen Recorder -> Auto-Convert MP4 */}
      <div className="space-y-2 rounded border border-[#D9CBB5] bg-[#F7F0E3] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-[11px] font-bold text-[#2B2118]">
            Opsi B — Rekam Layar Live TikTok Sandbox (Auto-Convert MP4)
          </span>
          {recording && (
            <span className="inline-flex items-center gap-1 rounded bg-[#B83B3B] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#FFFDF7]">
              <CircleDot className="h-3 w-3 animate-pulse" /> REC {formatTimer(elapsedSec)}
            </span>
          )}
        </div>
        <p className="text-[11px] text-[#4F3F32]">
          Disarankan untuk kelulusan App Review tertinggi: rekam layar Anda sendiri saat klik{' '}
          <strong>Connect OAuth → Authorize akun Sandbox TikTok → Upload Video</strong>. Server
          otomatis mengubahnya ke <code>.mp4</code> H.264 &lt; 50 MB!
        </p>

        <ol className="list-decimal space-y-0.5 pl-4 text-[10.5px] text-[#4F3F32]">
          <li>
            Pastikan address bar browser terlihat: <code>https://pixellife-social-studio-dino.fly.dev/</code>
          </li>
          <li>Tunjukkan link <strong>Terms of Service</strong> &amp; <strong>Privacy Policy</strong> di footer.</li>
          <li>Klik <strong>Connect OAuth</strong> pada kartu TikTok → login &amp; klik <strong>Authorize</strong> (Sandbox).</li>
          <li>Kembali ke dashboard (tunjukkan <code>@handle</code> tersinkron untuk <code>user.info.basic</code>).</li>
          <li>
            Buka tab <strong>Video Studio</strong> → pilih Privacy, Comment/Duet/Stitch, Commercial
            Disclosure, tunjukkan teks <em>Music Usage Confirmation</em> → klik <strong>Sebar Sekarang</strong>.
          </li>
        </ol>

        <div className="grid grid-cols-1 gap-2 sm:flex">
          {!recording ? (
            <button
              id="btn-start-sandbox-record"
              type="button"
              disabled={converting || isStandalone || !canScreenRecord}
              onClick={() => void handleStartRecording()}
              className="pixel-btn pixel-btn-sage w-full py-1 text-[11px] sm:w-auto"
            >
              <Video className="h-3.5 w-3.5" />
              <span>
                {converting
                  ? 'Mengonversi ke MP4 H.264...'
                  : 'Mulai Rekam Layar Sandbox (Chrome/Edge)'}
              </span>
            </button>
          ) : (
            <button
              id="btn-stop-sandbox-record"
              type="button"
              onClick={handleStopRecording}
              className="pixel-btn pixel-btn-danger w-full py-1 text-[11px] sm:w-auto"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop &amp; Konversi ke MP4 ({formatTimer(elapsedSec)})</span>
            </button>
          )}
        </div>

        {recordError && (
          <div className="break-words rounded border border-[#B83B3B] bg-[#FCE8E8] px-2 py-1 text-[11px] font-bold text-[#B83B3B]">
            {recordError}
          </div>
        )}

        {convertedResult && (
          <div className="space-y-1.5 rounded border-2 border-[#3B7A57] bg-[#EEF6F0] p-2">
            <div className="text-[11px] font-bold text-[#2D5A3F]">
              Rekaman Sandbox Siap Upload! ({(convertedResult.sizeBytes / (1024 * 1024)).toFixed(2)}{' '}
              MB • {convertedResult.durationSec}s)
            </div>
            <video
              src={convertedResult.url}
              controls
              className="max-h-44 w-full rounded border border-[#2B2118] bg-[#1C1612] object-contain"
            />
            <a
              href={convertedResult.url}
              download={convertedResult.filename}
              className="pixel-btn pixel-btn-primary w-full py-1 text-[11px]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Unduh Rekaman Sandbox (.mp4)</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
