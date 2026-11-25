import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Loader2,
  Pause,
  Play,
  Save,
  Plus,
  Trash2,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { autoDetectSlots, createSlotsBatch, saveSlotPolygon } from '../../services/parkingService';
import type { AreaParkir, ParkingSlot, DynamicSlotItem, SlotStatus } from '../../types/parking';

interface SlotCalibrationEditorProps {
  file: File;
  frameImage?: string;
  videoToken?: string;
  activeArea?: AreaParkir | null;
  areas?: AreaParkir[];
  slots?: ParkingSlot[];
  existingSlots?: ParkingSlot[];
  onStart: (idArea?: number) => Promise<void>;
  onSlotsSaved?: () => void;
}

interface LocalSlot {
  id?: number;
  nomor_slot: string;
  points: number[][];
  saved: boolean;
  status?: SlotStatus;
}

export default function SlotCalibrationEditor({
  file,
  frameImage,
  videoToken,
  activeArea,
  areas = [],
  slots = [],
  existingSlots,
  onStart,
  onSlotsSaved,
}: SlotCalibrationEditorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const isMov = file.name.toLowerCase().endsWith('.mov');
  const [useImageFallback, setUseImageFallback] = useState<boolean>(() => isMov && Boolean(frameImage));

  // Jika activeArea tidak dioper secara langsung, gunakan areas[0] atau null
  const [selectedAreaId, setSelectedAreaId] = useState<number | undefined>(
    activeArea?.id_area ?? areas[0]?.id_area
  );

  const effectiveArea = useMemo(() => {
    if (activeArea) return activeArea;
    if (selectedAreaId) {
      return areas.find((a) => a.id_area === selectedAreaId) ?? null;
    }
    return areas[0] ?? null;
  }, [activeArea, selectedAreaId, areas]);

  const effectiveExistingSlots = existingSlots ?? slots.filter((s) => !effectiveArea || s.id_area === effectiveArea.id_area);

  // Derive block prefix, e.g. "A1" -> "A1-"
  const blockPrefix = useMemo(() => {
    if (effectiveArea?.blok) {
      return `${effectiveArea.blok.toUpperCase().trim()}-`;
    }
    return 'P-';
  }, [effectiveArea?.blok]);

  // Inisialisasi daftar slot lokal dari slot yang sudah ada, atau buat template default A1-01 s/d A1-04
  const [slotList, setSlotList] = useState<LocalSlot[]>(() => {
    if (effectiveExistingSlots.length > 0) {
      return effectiveExistingSlots.map((s) => ({
        id: s.id_slot,
        nomor_slot: s.nomor_slot,
        points: s.koordinat_poligon ?? [],
        saved: Boolean(s.koordinat_poligon && s.koordinat_poligon.length >= 3),
      }));
    }
    // Template awal 4 slot default
    return [1, 2, 3, 4].map((num) => ({
      nomor_slot: `${blockPrefix}${String(num).padStart(2, '0')}`,
      points: [],
      saved: false,
    }));
  });

  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number>(0);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isAutoDetecting, setIsAutoDetecting] = useState<boolean>(false);
  const autoDetectRanRef = useRef(false);

  const handleAutoDetect = async () => {
    if (!videoToken) {
      setError('Token video tidak ditemukan untuk menjalankan deteksi otomatis.');
      return;
    }
    setIsAutoDetecting(true);
    setError(null);
    setSuccessMsg(null);
    const targetTime = videoRef.current ? videoRef.current.currentTime : (currentTime || 0);
    try {
      const res = await autoDetectSlots(videoToken, blockPrefix, effectiveArea?.id_area, targetTime);
      if (res.slots && res.slots.length > 0) {
        const detectedLocalSlots: LocalSlot[] = res.slots.map((s) => ({
          nomor_slot: s.nomor_slot,
          points: s.points,
          saved: true,
          status: s.status,
        }));
        setSlotList(detectedLocalSlots);
        setSelectedSlotIndex(0);
        const timeInfo = ` pada posisi ${Math.floor(targetTime / 60).toString().padStart(2, '0')}:${Math.floor(targetTime % 60).toString().padStart(2, '0')}`;
        setSuccessMsg(`✨ YOLO11 Berhasil Memetakan: ${res.total} Slot (${res.kosong} Kosong 🟩, ${res.terisi} Terisi 🟥)${timeInfo}`);
        if (onSlotsSaved) onSlotsSaved();
      } else {
        setError('AI belum mendeteksi kendaraan atau slot yang jelas pada video.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendeteksi slot otomatis.');
    } finally {
      setIsAutoDetecting(false);
    }
  };

  useEffect(() => {
    if (!autoDetectRanRef.current && videoToken) {
      const hasDrawnSlots = slotList.some((s) => s.points.length >= 3);
      if (!hasDrawnSlots) {
        autoDetectRanRef.current = true;
        void handleAutoDetect();
      }
    }
  }, [videoToken]);

  const toggleSlotStatus = (idx: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSlotList((prev) => {
      const copy = [...prev];
      const s = copy[idx];
      if (s) {
        const nextStatus = s.status === 'terisi' ? 'kosong' : 'terisi';
        copy[idx] = { ...s, status: nextStatus, saved: false };
      }
      return copy;
    });
  };

  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (videoRef.current) videoRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const currentSlot = slotList[selectedSlotIndex] ?? slotList[0];

  // Tambah slot baru dengan nomor otomatis auto-increment
  const handleAddSlot = () => {
    const nextNum = slotList.length + 1;
    const newNomor = `${blockPrefix}${String(nextNum).padStart(2, '0')}`;
    const newSlot: LocalSlot = {
      nomor_slot: newNomor,
      points: [],
      saved: false,
    };
    setSlotList((prev) => [...prev, newSlot]);
    setSelectedSlotIndex(slotList.length);
    setSuccessMsg(null);
  };

  // Hapus slot tertentu
  const handleDeleteSlot = (index: number) => {
    if (slotList.length <= 1) {
      setError('Minimal harus ada satu slot dalam daftar.');
      return;
    }
    const filtered = slotList.filter((_, i) => i !== index);
    setSlotList(filtered);
    setSelectedSlotIndex(Math.max(0, index - 1));
  };

  // Klik pada canvas video untuk menandai titik poligon
  const addPoint = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!dimensions.width || !dimensions.height) return;
    if (!useImageFallback && videoRef.current && !videoRef.current.paused) {
      setError('Jeda video terlebih dahulu sebelum menandai titik slot.');
      return;
    }
    setError(null);
    setSuccessMsg(null);

    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - bounds.left) / bounds.width) * dimensions.width);
    const y = Math.round(((event.clientY - bounds.top) / bounds.height) * dimensions.height);

    setSlotList((prev) => {
      const copy = [...prev];
      const slot = copy[selectedSlotIndex];
      if (slot) {
        copy[selectedSlotIndex] = {
          ...slot,
          points: [...slot.points, [x, y]],
          saved: false,
        };
      }
      return copy;
    });
  };

  // Hapus titik terakhir dari slot yang sedang aktif
  const handleUndoPoint = () => {
    setSlotList((prev) => {
      const copy = [...prev];
      const slot = copy[selectedSlotIndex];
      if (slot && slot.points.length > 0) {
        copy[selectedSlotIndex] = {
          ...slot,
          points: slot.points.slice(0, -1),
          saved: false,
        };
      }
      return copy;
    });
  };

  // Reset semua titik pada slot yang sedang aktif
  const handleClearPoints = () => {
    setSlotList((prev) => {
      const copy = [...prev];
      const slot = copy[selectedSlotIndex];
      if (slot) {
        copy[selectedSlotIndex] = {
          ...slot,
          points: [],
          saved: false,
        };
      }
      return copy;
    });
  };

  // Simpan poligon ke database
  const handleSaveAllSlots = async () => {
    if (!effectiveArea?.id_area) {
      setError('ID area parkir tidak ditemukan.');
      return;
    }

    const validSlots = slotList.filter((s) => s.points.length >= 3);
    if (validSlots.length === 0) {
      setError('Minimal tandai poligon satu slot (minimal 3 titik) sebelum menyimpan.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const slotsPayload: DynamicSlotItem[] = slotList.map((s) => ({
        nomor_slot: s.nomor_slot,
        koordinat_poligon: s.points.length >= 3 ? s.points : null,
        status_terkini: s.status ?? 'unknown',
      }));

      await createSlotsBatch(effectiveArea.id_area, slotsPayload);

      // Tandai slot sebagai saved
      setSlotList((prev) =>
        prev.map((s) => ({
          ...s,
          saved: s.points.length >= 3,
        }))
      );

      setSuccessMsg(`Berhasil menyimpan ${validSlots.length} slot untuk area ${effectiveArea.nama_area}`);
      if (onSlotsSaved) onSlotsSaved();
    } catch (err) {
      // Fallback: simpan slot per slot jika ada id_slot
      try {
        let savedCount = 0;
        for (const s of slotList) {
          if (s.id && s.points.length >= 3) {
            await saveSlotPolygon(s.id, s.points);
            savedCount++;
          }
        }
        if (savedCount > 0) {
          setSuccessMsg(`Tersimpan ${savedCount} slot.`);
        } else {
          throw err;
        }
      } catch (fallbackErr) {
        setError(fallbackErr instanceof Error ? fallbackErr.message : 'Gagal menyimpan slot.');
      }
    } finally {
      setSaving(false);
    }
  };

  // Jalankan pemrosesan video YOLO11
  const handleStartProcessing = async () => {
    const calibratedSlots = slotList.filter((s) => s.points.length >= 3);
    if (calibratedSlots.length === 0) {
      setError('Tandai dan simpan minimal satu slot dengan 3 titik sebelum memproses video.');
      return;
    }

    const hasUnsaved = slotList.some((s) => s.points.length >= 3 && !s.saved);
    if (hasUnsaved) {
      await handleSaveAllSlots();
    }

    await onStart(effectiveArea?.id_area);
  };

  return (
    <section className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm space-y-4 p-5">
      {/* Header Info Area */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-zinc-900 text-white flex items-center justify-center">
            <MapPin size={15} />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-zinc-900">
              {effectiveArea?.nama_area ?? 'Konfigurasi Batas Slot Parkir'}
            </h4>
            <p className="text-xs text-zinc-500">
              Tandai batas polygon setiap slot sesuai frame video {effectiveArea?.blok ? `(Blok ${effectiveArea.blok})` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {videoToken && (
            <button
              type="button"
              onClick={handleAutoDetect}
              disabled={isAutoDetecting}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-all disabled:opacity-60"
            >
              {isAutoDetecting ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>AI Sedang Memetakan...</span>
                </>
              ) : (
                <>
                  <Sparkles size={13} className="text-amber-300" />
                  <span>✨ Deteksi Otomatis oleh AI</span>
                </>
              )}
            </button>
          )}

          {!activeArea && areas.length > 1 && (
            <select
              value={selectedAreaId ?? ''}
              onChange={(e) => setSelectedAreaId(e.target.value ? Number(e.target.value) : undefined)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs text-zinc-700"
            >
              {areas.map((a) => (
                <option key={a.id_area} value={a.id_area}>
                  {a.nama_area}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleAddSlot}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-lg text-xs font-medium transition-colors"
          >
            <Plus size={13} />
            <span>Tambah Manual</span>
          </button>
        </div>
      </div>

      {/* Tabs / Daftar Pilihan Slot */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {slotList.map((slot, idx) => {
          const isSelected = idx === selectedSlotIndex;
          const hasPolygon = slot.points.length >= 3;
          const isTerisi = slot.status === 'terisi';
          const isKosong = slot.status === 'kosong';

          return (
            <button
              key={`${slot.nomor_slot}-${idx}`}
              type="button"
              onClick={() => setSelectedSlotIndex(idx)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium border whitespace-nowrap transition-all ${isSelected
                  ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                  : isTerisi
                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    : isKosong
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : hasPolygon
                        ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                        : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                }`}
            >
              <span>{slot.nomor_slot}</span>
              {hasPolygon && (
                <span
                  onClick={(e) => toggleSlotStatus(idx, e)}
                  title="Klik untuk ubah Kosong / Terisi"
                  className={`text-[10px] px-1 py-0.5 rounded cursor-pointer font-sans font-semibold ${isTerisi ? 'bg-red-200 text-red-900' : isKosong ? 'bg-emerald-200 text-emerald-900' : 'bg-zinc-200 text-zinc-700'
                    }`}
                >
                  {isTerisi ? 'Terisi 🟥' : isKosong ? 'Kosong 🟩' : '●'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Video Canvas for Polygons */}
      <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-zinc-950 border border-zinc-800" style={{ maxWidth: 840 }}>
        {useImageFallback ? (
          <img
            src={
              frameImage
                ? (frameImage.startsWith('data:') ? frameImage : `data:image/jpeg;base64,${frameImage}`)
                : videoToken
                  ? `http://192.168.1.11:5000/api/videos/${videoToken}/frame`
                  : ''
            }
            alt="Frame Acuan Kalibrasi Slot"
            onLoad={(event) => {
              setDimensions({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              });
            }}
            className="block h-auto w-full select-none"
          />
        ) : (
          <video
            ref={videoRef}
            onLoadedMetadata={(event) => {
              setDimensions({
                width: event.currentTarget.videoWidth,
                height: event.currentTarget.videoHeight,
              });
              setDuration(event.currentTarget.duration);
            }}
            onError={() => {
              if (frameImage || videoToken) {
                setUseImageFallback(true);
              } else {
                setError('Browser tidak dapat memutar format video ini (.MOV/HEVC). Frame acuan dari OpenCV akan digunakan.');
              }
            }}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            controls={false}
            className="block h-auto w-full select-none"
          />
        )}

        {dimensions.width > 0 && (
          <svg
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
            preserveAspectRatio="none"
            onClick={addPoint}
            className="absolute inset-0 h-full w-full cursor-crosshair select-none"
          >
            {/* 1. Gambar semua slot lain yang sudah memiliki polygon (Hijau = Kosong, Merah = Terisi) */}
            {slotList.map((slot, idx) => {
              if (idx === selectedSlotIndex || slot.points.length < 3) return null;
              const ptsString = slot.points.map(([x, y]) => `${x},${y}`).join(' ');
              const avgX = Math.round(slot.points.reduce((acc, p) => acc + p[0], 0) / slot.points.length);
              const avgY = Math.round(slot.points.reduce((acc, p) => acc + p[1], 0) / slot.points.length);

              const isTerisi = slot.status === 'terisi';
              const fillColor = isTerisi ? 'rgba(239, 68, 68, 0.32)' : 'rgba(34, 197, 94, 0.30)';
              const strokeColor = isTerisi ? '#ef4444' : '#22c55e';
              const badgeText = isTerisi ? `${slot.nomor_slot} ● Terisi` : `${slot.nomor_slot} ● Kosong`;

              return (
                <g
                  key={`other-${slot.nomor_slot}-${idx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedSlotIndex(idx);
                  }}
                  className="cursor-pointer"
                >
                  <polygon
                    points={ptsString}
                    fill={fillColor}
                    stroke={strokeColor}
                    strokeWidth={Math.max(2, dimensions.width / 500)}
                  />
                  {/* Badge Text */}
                  <text
                    x={avgX}
                    y={avgY}
                    fill="#ffffff"
                    fontSize={Math.max(11, dimensions.width / 60)}
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="select-none pointer-events-none drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.9)]"
                  >
                    {badgeText}
                  </text>
                </g>
              );
            })}

            {/* 2. Gambar slot yang sedang aktif diedit */}
            {currentSlot && currentSlot.points.length > 0 && (
              <g>
                {currentSlot.points.length >= 3 && (
                  <polygon
                    points={currentSlot.points.map(([x, y]) => `${x},${y}`).join(' ')}
                    fill={currentSlot.status === 'terisi' ? 'rgba(239, 68, 68, 0.45)' : 'rgba(34, 197, 94, 0.40)'}
                    stroke={currentSlot.status === 'terisi' ? '#dc2626' : '#16a34a'}
                    strokeWidth={Math.max(2.5, dimensions.width / 400)}
                  />
                )}
                {/* Garis penghubung titik jika masih < 3 */}
                {currentSlot.points.length >= 2 && currentSlot.points.length < 3 && (
                  <polyline
                    points={currentSlot.points.map(([x, y]) => `${x},${y}`).join(' ')}
                    fill="none"
                    stroke="#3b82f6"
                    strokeWidth={Math.max(2, dimensions.width / 450)}
                    strokeDasharray="4"
                  />
                )}
                {/* Titik sudut */}
                {currentSlot.points.map(([x, y], ptIdx) => (
                  <circle
                    key={`curr-pt-${ptIdx}`}
                    cx={x}
                    cy={y}
                    r={Math.max(4.5, dimensions.width / 200)}
                    fill="#ffffff"
                    stroke={currentSlot.status === 'terisi' ? '#dc2626' : '#2563eb'}
                    strokeWidth={2.5}
                  />
                ))}
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Video Playback Controls or Frame Mode Banner */}
      {!useImageFallback ? (
        <div className="flex items-center gap-3 bg-zinc-50 p-2.5 rounded-lg border border-zinc-200">
          <button
            type="button"
            onClick={() => {
              const video = videoRef.current;
              if (!video) return;
              if (video.paused) void video.play();
              else video.pause();
            }}
            className="rounded-md p-1.5 bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 transition-colors shadow-sm"
            aria-label={isPlaying ? 'Jeda video' : 'Putar video'}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </button>

          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration)}
            onChange={(event) => {
              const nextTime = Number(event.target.value);
              if (videoRef.current) videoRef.current.currentTime = nextTime;
              setCurrentTime(nextTime);
            }}
            className="min-w-0 flex-1 accent-zinc-800"
            aria-label="Posisi video"
          />

          <span className="text-xs font-mono text-zinc-600">
            {Math.floor(currentTime / 60).toString().padStart(2, '0')}:
            {Math.floor(currentTime % 60).toString().padStart(2, '0')} /
            {Math.floor(duration / 60).toString().padStart(2, '0')}:
            {Math.floor(duration % 60).toString().padStart(2, '0')}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between bg-blue-50/80 border border-blue-200/80 p-2.5 rounded-lg text-xs text-blue-800">
          <div className="flex items-center gap-2">
            <span className="font-semibold">Mode Kalibrasi Frame Acuan:</span>
            <span>Video <strong>{file.name}</strong> (.MOV) diproses via frame resolusi penuh OpenCV ({dimensions.width}×{dimensions.height}px). Klik langsung pada frame untuk menandai titik slot parkir.</span>
          </div>
        </div>
      )}

      {/* Messages */}
      {error && (
        <p role="alert" className="text-xs text-red-600 bg-red-50 p-2.5 rounded-lg border border-red-200">
          {error}
        </p>
      )}
      {successMsg && (
        <p className="text-xs text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200 flex items-center gap-1.5">
          <Check size={14} />
          {successMsg}
        </p>
      )}

      {/* Bottom Toolbars */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-[11px] text-zinc-500">
          Slot aktif: <strong className="text-zinc-800 font-mono">{currentSlot?.nomor_slot}</strong> ({currentSlot?.points.length ?? 0} titik).
          Klik sudut-sudut slot pada video yang sedang dijeda.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentSlot && currentSlot.points.length >= 3 && (
            <button
              type="button"
              onClick={() => toggleSlotStatus(selectedSlotIndex)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${currentSlot.status === 'terisi'
                  ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                }`}
            >
              <span>Ubah Status: {currentSlot.status === 'terisi' ? 'Terisi 🟥' : 'Kosong 🟩'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleUndoPoint}
            disabled={!currentSlot || currentSlot.points.length === 0}
            className="px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-40 transition-colors"
          >
            Undo Titik
          </button>

          <button
            type="button"
            onClick={handleClearPoints}
            disabled={!currentSlot || currentSlot.points.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-40 transition-colors"
          >
            <Eraser size={13} />
            <span>Reset Titik</span>
          </button>

          {slotList.length > 1 && (
            <button
              type="button"
              onClick={() => handleDeleteSlot(selectedSlotIndex)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs text-red-600 hover:bg-red-50 transition-colors"
              title="Hapus slot ini dari daftar"
            >
              <Trash2 size={13} />
              <span>Hapus Slot</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveAllSlots}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 transition-colors shadow-sm"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            <span>Simpan Semua Slot</span>
          </button>

          <button
            type="button"
            onClick={handleStartProcessing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <Play size={13} />
            <span>Mulai Pemrosesan Video</span>
          </button>
        </div>
      </div>
    </section>
  );
}
