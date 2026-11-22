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
} from 'lucide-react';
import { createSlotsBatch, saveSlotPolygon } from '../../services/parkingService';
import type { AreaParkir, ParkingSlot, DynamicSlotItem } from '../../types/parking';

interface SlotCalibrationEditorProps {
  file: File;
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
}

export default function SlotCalibrationEditor({
  file,
  activeArea,
  areas = [],
  slots = [],
  existingSlots,
  onStart,
  onSlotsSaved,
}: SlotCalibrationEditorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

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
    if (videoRef.current && !videoRef.current.paused) {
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

  // Jalankan pemrosesan video YOLOv8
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
            <span>Tambah Slot</span>
          </button>
        </div>
      </div>

      {/* Tabs / Daftar Pilihan Slot */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {slotList.map((slot, idx) => {
          const isSelected = idx === selectedSlotIndex;
          const hasPolygon = slot.points.length >= 3;
          return (
            <button
              key={`${slot.nomor_slot}-${idx}`}
              type="button"
              onClick={() => setSelectedSlotIndex(idx)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-medium border whitespace-nowrap transition-all ${isSelected
                  ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                  : hasPolygon
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                }`}
            >
              <span>{slot.nomor_slot}</span>
              {hasPolygon && (
                <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-emerald-400' : 'bg-emerald-600'}`} />
              )}
            </button>
          );
        })}
      </div>

      {/* Interactive Video Canvas for Polygons */}
      <div className="relative mx-auto w-full overflow-hidden rounded-lg bg-zinc-950 border border-zinc-800" style={{ maxWidth: 840 }}>
        <video
          ref={videoRef}
          onLoadedMetadata={(event) => {
            setDimensions({
              width: event.currentTarget.videoWidth,
              height: event.currentTarget.videoHeight,
            });
            setDuration(event.currentTarget.duration);
          }}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          controls={false}
          className="block h-auto w-full select-none"
        />

        {dimensions.width > 0 && (
          <svg
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
            preserveAspectRatio="none"
            onClick={addPoint}
            className="absolute inset-0 h-full w-full cursor-crosshair select-none"
          >
            {/* 1. Gambar semua slot lain yang sudah memiliki polygon (latar semi-transparan hijau) */}
            {slotList.map((slot, idx) => {
              if (idx === selectedSlotIndex || slot.points.length < 3) return null;
              const ptsString = slot.points.map(([x, y]) => `${x},${y}`).join(' ');
              const avgX = Math.round(slot.points.reduce((acc, p) => acc + p[0], 0) / slot.points.length);
              const avgY = Math.round(slot.points.reduce((acc, p) => acc + p[1], 0) / slot.points.length);

              return (
                <g key={`other-${slot.nomor_slot}-${idx}`}>
                  <polygon
                    points={ptsString}
                    fill="rgba(34, 197, 94, 0.2)"
                    stroke="#16a34a"
                    strokeWidth={Math.max(1.5, dimensions.width / 600)}
                  />
                  <text
                    x={avgX}
                    y={avgY}
                    fill="#ffffff"
                    fontSize={Math.max(12, dimensions.width / 55)}
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="select-none pointer-events-none drop-shadow"
                  >
                    {slot.nomor_slot}
                  </text>
                </g>
              );
            })}

            {/* 2. Gambar slot yang sedang aktif diedit (warna biru/emerald terang dengan titik interaktif) */}
            {currentSlot && currentSlot.points.length > 0 && (
              <g>
                {currentSlot.points.length >= 3 && (
                  <polygon
                    points={currentSlot.points.map(([x, y]) => `${x},${y}`).join(' ')}
                    fill="rgba(59, 130, 246, 0.3)"
                    stroke="#3b82f6"
                    strokeWidth={Math.max(2, dimensions.width / 450)}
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
                    r={Math.max(4, dimensions.width / 220)}
                    fill="#ffffff"
                    stroke="#2563eb"
                    strokeWidth={2}
                  />
                ))}
              </g>
            )}
          </svg>
        )}
      </div>

      {/* Video Playback Controls */}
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
