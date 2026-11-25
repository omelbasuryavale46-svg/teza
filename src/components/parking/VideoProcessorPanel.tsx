// ============================================================
// Panel upload video, kalibrasi, dan pemantauan pemrosesan.
// Panel untuk upload video, mulai/hentikan pemrosesan,
// dan menampilkan status CV secara real-time.
// ============================================================

import { useRef, useState } from 'react';
import {
  Film, Square, Upload, AlertCircle,
  CheckCircle2, Loader2, Clock
} from 'lucide-react';
import { useVideoSession } from '../../hooks/useVideoSession';
import { formatProgress } from '../../utils/helpers';
import { getProcessingFrameUrl, getProcessingStreamUrl } from '../../services/parkingService';
import type { AreaParkir, ParkingSlot } from '../../types/parking';
import SlotCalibrationEditor from './SlotCalibrationEditor';

interface VideoProcessorPanelProps {
  areas?: AreaParkir[];
  slots: ParkingSlot[];
}

export default function VideoProcessorPanel({ areas = [], slots }: VideoProcessorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const {
    status, isStarting, isStopping, error,
    start, stop,
  } = useVideoSession();

  const isRunning  = status?.is_running ?? false;
  const progress   = status?.progress_pct ?? 0;
  const videoName  = selectedFile?.name ?? status?.video_path ?? null;
  const frameCount = status?.frame_count ?? 0;
  const totalFrames = status?.total_frames ?? 0;
  const cvError    = status?.error ?? null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectionError(null);
    if (file.size > 500 * 1024 * 1024) {
      setSelectionError('Ukuran video melebihi batas 500 MB.');
    } else {
      setSelectedFile(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200">
        <div className="flex items-center gap-2">
          <Film size={15} className="text-zinc-500" />
          <p className="text-sm font-semibold text-zinc-900">Pemrosesan Video</p>
        </div>
        {/* Status indicator */}
        <div className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium ${
          isRunning
            ? 'bg-blue-500/10 border-blue-500/30 text-blue-500'
            : 'bg-zinc-100 border-zinc-200 text-zinc-500'
        }`}>
          {isRunning
            ? <><Loader2 size={10} className="animate-spin" /> {status?.stop_requested ? 'Menghentikan' : 'Berjalan'}</>
            : <><Clock size={10} /> Idle</>
          }
        </div>
      </div>

      {/* Preview area */}
      <div className="relative aspect-video bg-zinc-50 flex flex-col items-center justify-center gap-3">
        {/* Corner decorations */}
        <div className="absolute top-3 left-3 w-6 h-6 border-t-2 border-l-2 border-zinc-300 rounded-tl" />
        <div className="absolute top-3 right-3 w-6 h-6 border-t-2 border-r-2 border-zinc-300 rounded-tr" />
        <div className="absolute bottom-3 left-3 w-6 h-6 border-b-2 border-l-2 border-zinc-300 rounded-bl" />
        <div className="absolute bottom-3 right-3 w-6 h-6 border-b-2 border-r-2 border-zinc-300 rounded-br" />

        {isRunning ? (
          <img
            src={getProcessingStreamUrl()}
            alt="Live stream pemantauan deteksi kendaraan dan batas slot"
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : status?.has_frame && !selectedFile ? (
          <img
            src={getProcessingFrameUrl(frameCount)}
            alt="Frame video dengan hasil deteksi kendaraan dan batas slot"
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : isRunning ? (
          <>
            {/* Processing animation */}
            <div className="w-14 h-14 rounded-full bg-blue-50 border border-blue-200 flex items-center justify-center">
              <Loader2 size={24} className="text-blue-500 animate-spin" />
            </div>
            <div className="text-center px-4">
              <p className="text-sm font-medium text-zinc-700">Memproses video…</p>
              <p className="text-xs text-zinc-400 mt-0.5 truncate max-w-[180px]">{videoName}</p>
            </div>
            {/* Progress bar */}
            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-zinc-200">
              <div
                className="h-full bg-blue-500 transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            {/* Frame counter */}
            <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 bg-black/60 rounded-full border border-blue-500/40">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
              <span className="text-[10px] font-mono text-blue-300 font-medium">
                {formatProgress(frameCount, totalFrames)}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className={`w-14 h-14 rounded-full flex items-center justify-center border ${
              cvError ? 'bg-red-50 border-red-200' : 'bg-white border-zinc-200'
            }`}>
              {cvError
                ? <AlertCircle size={24} className="text-red-400" />
                : <Film size={24} className="text-zinc-400" />
              }
            </div>
            <div className="text-center px-4">
              <p className="text-sm font-medium text-zinc-600">
                {cvError ? 'Terjadi kesalahan' : 'Belum ada video'}
              </p>
              <p className="text-xs text-zinc-400 mt-0.5">
                {cvError ?? 'Pilih file video rekaman untuk memulai pemrosesan'}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Controls */}
      <div className="px-4 py-3 border-t border-zinc-200 space-y-2">
        {/* Error message */}
        {(error || selectionError) && (
          <div className="flex items-start gap-2 p-2 bg-red-50 border border-red-200 rounded-lg">
            <AlertCircle size={13} className="text-red-500 shrink-0 mt-0.5" />
            <p className="text-[11px] text-red-600">{error ?? selectionError}</p>
          </div>
        )}

        {/* File info jika selesai */}
        {!isRunning && status?.id_sesi && !error && !cvError && (
          <div className="flex items-center gap-1.5 p-2 bg-emerald-50 border border-emerald-200 rounded-lg">
            <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
            <p className="text-[11px] text-emerald-700 truncate">
              Sesi #{status.id_sesi} selesai — {frameCount.toLocaleString('id-ID')} frame diproses
            </p>
          </div>
        )}

        {/* Buttons */}
        <div className="flex gap-2">
          {!isRunning ? (
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isStarting}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-zinc-900 hover:bg-zinc-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              {isStarting
                ? <><Loader2 size={13} className="animate-spin" /> Mengunggah…</>
                : <><Upload size={13} /> Pilih video rekaman</>
              }
            </button>
          ) : (
            <button
              onClick={stop}
              disabled={isStopping || status?.stop_requested}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors"
            >
              {isStopping || status?.stop_requested
                ? <><Loader2 size={13} className="animate-spin" /> Menghentikan…</>
                : <><Square size={13} /> Hentikan Pemrosesan</>
              }
            </button>
          )}
        </div>
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,video/quicktime,video/mp4,.mov,.MOV,.mp4,.MP4,.avi,.mkv,.webm"
        className="hidden"
        onChange={handleFileChange}
      />

      {selectedFile && !isRunning && (
        <SlotCalibrationEditor
          file={selectedFile}
          areas={areas}
          slots={slots}
          onStart={async (idArea) => {
            const started = await start(selectedFile, idArea);
            if (started) setSelectedFile(null);
          }}
        />
      )}
    </div>
  );
}
