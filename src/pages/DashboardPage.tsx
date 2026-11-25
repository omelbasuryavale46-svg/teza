import { useState, useEffect, useRef } from 'react';
import {
  ParkingSquare,
  Car,
  CheckCircle2,
  Gauge,
  RefreshCw,
  AlertTriangle,
  HelpCircle,
  ServerCrash,
  Upload,
  Film,
  Layers,
  ChevronRight,
  Square,
  Loader2,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useParkingData } from '../hooks/useParkingData';
import { useVideoSession } from '../hooks/useVideoSession';
import {
  getAreas,
  uploadVideo,
  analyzeVideoOcr,
  createDynamicArea,
  getProcessingFrameUrl,
  getProcessingStreamUrl,
  startVideoSessionWithToken,
} from '../services/parkingService';
import StatCard from '../components/ui/StatCard';
import ParkingSlotGrid from '../components/parking/ParkingSlotGrid';
import OcrResultCard from '../components/parking/OcrResultCard';
import SlotCalibrationEditor from '../components/parking/SlotCalibrationEditor';
import { formatProgress } from '../utils/helpers';
import type {
  AreaParkir,
  VideoUploadMeta,
  OcrAnalysisResult,
} from '../types/parking';

type WorkflowStep = 'upload' | 'ocr' | 'confirm' | 'calibrate' | 'monitoring';

const STEPS: { key: WorkflowStep; number: number; label: string }[] = [
  { key: 'upload', number: 1, label: 'Upload Video' },
  { key: 'ocr', number: 2, label: 'Identifikasi Tiang' },
  { key: 'confirm', number: 3, label: 'Konfirmasi Area' },
  { key: 'calibrate', number: 4, label: 'Atur Slot Parkir' },
  { key: 'monitoring', number: 5, label: 'Monitoring Okupansi' },
];

export default function DashboardPage() {
  const { slots, stats, loading, error, refresh, backendOnline } = useParkingData();
  const {
    status: cvStatus,
    isStopping,
    stop,
    refreshStatus,
  } = useVideoSession();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Workflow states
  const [currentStep, setCurrentStep] = useState<WorkflowStep>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoUploadMeta | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [ocrResult, setOcrResult] = useState<OcrAnalysisResult | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);

  const [activeArea, setActiveArea] = useState<AreaParkir | null>(null);
  const [existingAreas, setExistingAreas] = useState<AreaParkir[]>([]);

  // Load existing areas from DB
  useEffect(() => {
    void getAreas().then(setExistingAreas).catch(() => { });
  }, []);

  // Sync if CV processing is already running on page load
  useEffect(() => {
    if (cvStatus?.is_running && currentStep !== 'monitoring') {
      setCurrentStep('monitoring');
    }
  }, [cvStatus?.is_running, currentStep]);

  // Filter slots for active area
  const areaSlots = activeArea
    ? slots.filter((s) => s.id_area === activeArea.id_area)
    : slots;

  // ─── Step 1: Handle File Selection & Auto-upload ───────────
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 500 * 1024 * 1024) {
      setUploadError('Ukuran file video melebihi batas 500 MB.');
      return;
    }

    setUploadError(null);
    setSelectedFile(file);
    setUploading(true);

    try {
      // 1. Upload video ke backend
      const meta = await uploadVideo(file);
      setVideoMeta(meta);

      // 2. Langsung jalankan OCR pada video yang diunggah
      setCurrentStep('ocr');
      setOcrLoading(true);

      const ocrData = await analyzeVideoOcr(meta.token, 4);
      setOcrResult(ocrData);
      setCurrentStep('confirm');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah dan menganalisis video.');
      setCurrentStep('upload');
    } finally {
      setUploading(false);
      setOcrLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ─── Retry OCR Analysis ───────────────────────────────────
  const handleRetryOcr = async () => {
    if (!videoMeta?.token) return;
    setOcrLoading(true);
    setUploadError(null);
    try {
      const ocrData = await analyzeVideoOcr(videoMeta.token, 10);
      setOcrResult(ocrData);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memindai ulang video.');
    } finally {
      setOcrLoading(false);
    }
  };

  // ─── Step 3: Handle Area Confirmation ───────────────────────
  const handleAreaConfirm = async (data: { lantai: string; blok: string; namaArea: string }) => {
    try {
      const area = await createDynamicArea({
        nama_area: data.namaArea,
        lantai: data.lantai,
        blok: data.blok,
        ocr_result: ocrResult,
        video_name: selectedFile?.name ?? videoMeta?.filename,
      });

      setActiveArea(area);
      await refresh();
      setCurrentStep('calibrate');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal membuat identitas area di database.');
    }
  };

  // ─── Step 4 -> 5: Start YOLOv8 Processing ─────────────────
  const handleStartProcessing = async (idArea?: number) => {
    if (!videoMeta?.token) {
      setUploadError('Token video tidak ditemukan. Silakan unggah kembali video.');
      return;
    }

    try {
      await startVideoSessionWithToken(videoMeta.token, idArea);
      setCurrentStep('monitoring');
      refreshStatus();
      await refresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal memulai pemrosesan video.');
    }
  };

  // Reset workflow ke awal
  const handleResetWorkflow = () => {
    setSelectedFile(null);
    setVideoMeta(null);
    setOcrResult(null);
    setActiveArea(null);
    setCurrentStep('upload');
    setUploadError(null);
  };

  // View fallback when backend is offline
  if (error && !backendOnline) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <div className="w-16 h-16 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
          <ServerCrash size={28} className="text-red-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-800">Backend Tidak Dapat Dijangkau</p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">
            Pastikan Flask backend berjalan di <code className="text-xs bg-zinc-100 px-1 rounded">192.168.1.11:5000</code>.
          </p>
        </div>
        <button
          onClick={refresh}
          className="flex items-center gap-2 px-4 py-2 bg-zinc-900 hover:bg-zinc-700 text-white text-sm rounded-lg transition-colors"
        >
          <RefreshCw size={14} />
          Coba Lagi
        </button>
      </div>
    );
  }

  // Stats calculation
  const currentSlots = areaSlots.length > 0 ? areaSlots : slots;
  const s = stats ?? { total_slot: 0, slot_kosong: 0, slot_terisi: 0, slot_unknown: 0, occupancy_rate: 0 };
  const diketahui = s.slot_kosong + s.slot_terisi;

  const isRunning = cvStatus?.is_running ?? false;
  const progress = cvStatus?.progress_pct ?? 0;
  const frameCount = cvStatus?.frame_count ?? 0;
  const totalFrames = cvStatus?.total_frames ?? 0;

  return (
    <div className="space-y-6">
      {/* ── Top Workflow Stepper ─────────────────────────────── */}
      <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <span>Alur Pemantauan Dinamis</span>
              <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                Pakuwon Mall Jogja
              </span>
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Identifikasi penanda tiang parkir via OCR, kalibrasi batas slot, dan pantau okupansi secara real-time
            </p>
          </div>

          {currentStep !== 'upload' && !isRunning && (
            <button
              onClick={handleResetWorkflow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition-colors self-start md:self-auto"
            >
              <RotateCcw size={13} />
              <span>Unggah Video Baru</span>
            </button>
          )}
        </div>

        {/* Stepper indicators */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4 pt-3 border-t border-zinc-100">
          {STEPS.map((step) => {
            const stepOrder = ['upload', 'ocr', 'confirm', 'calibrate', 'monitoring'];
            const currentIndex = stepOrder.indexOf(currentStep);
            const thisIndex = stepOrder.indexOf(step.key);

            const isDone = thisIndex < currentIndex;
            const isCurrent = thisIndex === currentIndex;

            return (
              <div
                key={step.key}
                className={`flex items-center gap-2 p-2 rounded-lg border text-xs transition-colors ${isCurrent
                    ? 'bg-zinc-900 border-zinc-900 text-white font-medium'
                    : isDone
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-zinc-50 border-zinc-200 text-zinc-400'
                  }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${isCurrent
                      ? 'bg-white text-zinc-900'
                      : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-200 text-zinc-600'
                    }`}
                >
                  {isDone ? '✓' : step.number}
                </span>
                <span className="truncate">{step.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Global Error Banner */}
      {uploadError && (
        <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          <AlertTriangle size={16} className="text-red-500 shrink-0 mt-0.5" />
          <p className="flex-1">{uploadError}</p>
        </div>
      )}

      {/* ── TAHAP 1: Upload Video Rekaman ────────────────────── */}
      {currentStep === 'upload' && (
        <div className="space-y-6">
          <div className="bg-white border border-zinc-200 rounded-2xl p-8 shadow-sm text-center max-w-2xl mx-auto space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-zinc-100 border border-zinc-200 flex items-center justify-center mx-auto text-zinc-700">
              <Film size={32} />
            </div>

            <div className="space-y-2">
              <h3 className="text-base font-bold text-zinc-900">
                Mulai Pemantauan Parkir Pakuwon Mall Jogja
              </h3>
              <p className="text-xs text-zinc-500 max-w-md mx-auto leading-relaxed">
                Setiap video memiliki tata letak dan penanda blok yang unik. Unggah video rekaman parkir Anda untuk dianalisis oleh OCR dan dipantau menggunakan Computer Vision (YOLO11).
              </p>
            </div>

            {/* Dropzone / Upload button */}
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-zinc-300 hover:border-zinc-500 rounded-xl p-8 cursor-pointer bg-zinc-50/50 hover:bg-zinc-50 transition-colors space-y-3"
            >
              <div className="w-10 h-10 rounded-full bg-white shadow-sm border border-zinc-200 flex items-center justify-center mx-auto text-zinc-600">
                <Upload size={18} />
              </div>
              <div>
                <p className="text-xs font-semibold text-zinc-800">
                  Klik untuk memilih file video rekaman parkir
                </p>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Format yang didukung: MP4, AVI, MOV, MKV, WebM (Maksimum 500 MB)
                </p>
              </div>
              <button
                type="button"
                disabled={uploading}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
              >
                {uploading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Mengunggah dan Menganalisis Video...</span>
                  </>
                ) : (
                  <>
                    <Upload size={14} />
                    <span>Pilih Video dari Komputer</span>
                  </>
                )}
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,video/quicktime,video/mp4,.mov,.MOV,.mp4,.MP4,.avi,.mkv,.webm"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Opsi Video / Area yang Sudah Pernah Disimpan */}
          {existingAreas.length > 0 && (
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm max-w-2xl mx-auto">
              <p className="text-xs font-semibold text-zinc-900 mb-3 flex items-center gap-2">
                <Layers size={14} className="text-zinc-600" />
                <span>Area yang Sudah Terdaftar Sebelumnya</span>
              </p>
              <div className="divide-y divide-zinc-100">
                {existingAreas.map((area) => (
                  <div
                    key={area.id_area}
                    className="py-2.5 flex items-center justify-between hover:bg-zinc-50 px-2 rounded-lg transition-colors"
                  >
                    <div>
                      <p className="text-xs font-semibold text-zinc-800">{area.nama_area}</p>
                      <p className="text-[11px] text-zinc-400">
                        {area.lantai ? `Lantai: ${area.lantai}` : ''} {area.blok ? `· Blok: ${area.blok}` : ''} · {area.kapasitas_total} Slot
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setActiveArea(area);
                        setCurrentStep('monitoring');
                      }}
                      className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1"
                    >
                      <span>Buka Area</span>
                      <ChevronRight size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── TAHAP 2 & 3: Hasil OCR & Konfirmasi Identitas Area ── */}
      {(currentStep === 'ocr' || currentStep === 'confirm') && (
        <div className="max-w-3xl mx-auto">
          <OcrResultCard
            ocrResult={ocrResult}
            loading={ocrLoading}
            onConfirm={handleAreaConfirm}
            onRetry={handleRetryOcr}
            onCancel={handleResetWorkflow}
          />
        </div>
      )}

      {/* ── TAHAP 4: Kalibrasi & Penentuan Slot Menggunakan Polygon ── */}
      {currentStep === 'calibrate' && selectedFile && (
        <div className="space-y-4">
          <SlotCalibrationEditor
            file={selectedFile}
            frameImage={ocrResult?.best_frame_orig_b64 || ocrResult?.best_frame_b64}
            videoToken={videoMeta?.token}
            activeArea={activeArea}
            existingSlots={areaSlots}
            onStart={handleStartProcessing}
            onSlotsSaved={refresh}
          />
        </div>
      )}

      {/* ── TAHAP 5 & 6: Pemrosesan YOLOv8 & Live Monitoring ──── */}
      {currentStep === 'monitoring' && (
        <div className="space-y-6">
          {/* Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <StatCard
              title="Total Slot"
              value={currentSlots.length}
              subtitle={activeArea?.nama_area ?? 'Semua area'}
              icon={<ParkingSquare size={18} />}
              accent="blue"
            />
            <StatCard
              title="Slot Terisi"
              value={s.slot_terisi}
              subtitle={diketahui > 0 ? `${((s.slot_terisi / diketahui) * 100).toFixed(1)}% terisi` : 'Belum diproses'}
              icon={<Car size={18} />}
              accent="red"
            />
            <StatCard
              title="Slot Kosong"
              value={s.slot_kosong}
              subtitle={diketahui > 0 ? `${((s.slot_kosong / diketahui) * 100).toFixed(1)}% tersedia` : 'Belum diproses'}
              icon={<CheckCircle2 size={18} />}
              accent="emerald"
            />
            <StatCard
              title="Belum Diketahui"
              value={s.slot_unknown}
              subtitle="Menunggu proses video"
              icon={<HelpCircle size={18} />}
              accent="amber"
            />
            <StatCard
              title="Occupancy Rate"
              value={`${s.occupancy_rate}%`}
              subtitle={
                s.slot_unknown === s.total_slot
                  ? 'Belum ada video diproses'
                  : s.occupancy_rate >= 80 ? '⚠ Mendekati penuh' : 'Normal'
              }
              icon={<Gauge size={18} />}
              accent={s.occupancy_rate >= 80 ? 'amber' : 'blue'}
            />
          </div>

          {/* Main Grid: Stream Video Deteksi & Slot Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* Live Video Frame Stream */}
            <div className="xl:col-span-2 bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm flex flex-col">
              <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200">
                <div className="flex items-center gap-2">
                  <Film size={16} className="text-zinc-600" />
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      Pemantauan Video Real-Time ({activeArea?.nama_area ?? 'Pakuwon Mall Jogja'})
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Deteksi YOLO11 & status slot (Hijau = Kosong, Merah = Terisi, Abu-abu = Belum Diketahui)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isRunning ? (
                    <button
                      onClick={stop}
                      disabled={isStopping || cvStatus?.stop_requested}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 shadow-sm"
                    >
                      {isStopping || cvStatus?.stop_requested ? (
                        <>
                          <Loader2 size={12} className="animate-spin" />
                          <span>Menghentikan...</span>
                        </>
                      ) : (
                        <>
                          <Square size={12} />
                          <span>Hentikan Video</span>
                        </>
                      )}
                    </button>
                  ) : (
                    selectedFile && (
                      <button
                        onClick={() => handleStartProcessing(activeArea?.id_area)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
                      >
                        <Play size={12} />
                        <span>Mulai Lagi</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Video Frame Display (Live MJPEG Stream saat aktif, Static Frame saat berhenti) */}
              <div className="relative aspect-video bg-zinc-950 flex items-center justify-center overflow-hidden">
                {isRunning ? (
                  <img
                    src={getProcessingStreamUrl()}
                    alt="Live stream pemantauan deteksi slot parkir"
                    className="w-full h-full object-contain"
                  />
                ) : cvStatus?.has_frame ? (
                  <img
                    src={getProcessingFrameUrl(frameCount)}
                    alt="Frame pemantauan deteksi slot parkir"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-6 text-zinc-500 space-y-1">
                    <Film size={32} className="mx-auto text-zinc-600" />
                    <p className="text-sm">Pemrosesan video belum berjalan</p>
                    <p className="text-xs text-zinc-600">Klik &ldquo;Mulai Lagi&rdquo; untuk memulai pemrosesan frame video</p>
                  </div>
                )}

                {/* Progress bar overlay during processing */}
                {isRunning && (
                  <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-zinc-800">
                    <div
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                )}

                {/* Frame Counter Badge */}
                {isRunning && (
                  <div className="absolute top-3 left-3 bg-black/70 backdrop-blur-sm border border-zinc-700 px-2.5 py-1 rounded-full text-[10px] font-mono text-zinc-200">
                    {formatProgress(frameCount, totalFrames)} · Frame {frameCount}/{totalFrames}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Slot Status Grid for this area */}
            <div className="bg-white border border-zinc-200 rounded-xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-zinc-900">
                    Status Okupansi Slot
                  </h4>
                  <p className="text-xs text-zinc-500">
                    {activeArea?.nama_area ?? 'Semua Slot'}
                  </p>
                </div>
                {loading && <RefreshCw size={14} className="text-zinc-400 animate-spin" />}
              </div>

              <ParkingSlotGrid slots={currentSlots} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
