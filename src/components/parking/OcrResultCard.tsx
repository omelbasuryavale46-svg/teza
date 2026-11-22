import { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  ScanText,
  Building2,
  Layers,
  Sparkles,
  ChevronRight,
  Eye,
  Info,
  RotateCcw,
  ZoomIn,
  Columns,
  XCircle,
} from 'lucide-react';
import type { OcrAnalysisResult } from '../../types/parking';

interface OcrResultCardProps {
  ocrResult: OcrAnalysisResult | null;
  loading: boolean;
  onConfirm: (data: { lantai: string; blok: string; namaArea: string }) => void;
  onRetry?: () => void;
  onCancel?: () => void;
}

const COMMON_FLOORS = [
  'Ground Floor',
  'Lower Ground',
  'Upper Ground',
  'Level 1',
  'Level 2',
  'Level 3',
  'Basement 1',
  'Basement 2',
  'Rooftop',
];

export default function OcrResultCard({
  ocrResult,
  loading,
  onConfirm,
  onRetry,
  onCancel,
}: OcrResultCardProps) {
  const topLantai = ocrResult?.lantai_candidates?.[0]?.value ?? '';
  const topBlok   = ocrResult?.blok_candidates?.[0]?.value ?? '';

  const [lantai, setLantai] = useState<string>(topLantai || 'Ground Floor');
  const [blok, setBlok] = useState<string>(topBlok || 'A1');
  const [showRaw, setShowRaw] = useState(false);
  const [viewMode, setViewMode] = useState<'annotated' | 'original'>('annotated');

  // Update initial fields when ocrResult arrives
  useEffect(() => {
    if (topLantai) setLantai(topLantai);
    if (topBlok) setBlok(topBlok);
  }, [topLantai, topBlok]);

  const status = ocrResult?.status ?? (ocrResult?.ocr_available ? 'not_found' : 'error');
  const bestConf = ocrResult?.best_confidence ?? (ocrResult?.blok_candidates?.[0]?.confidence ?? 0);
  const derivedAreaName = `${lantai} – Blok ${blok}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lantai.trim() || !blok.trim()) return;
    onConfirm({
      lantai: lantai.trim(),
      blok: blok.trim().toUpperCase(),
      namaArea: derivedAreaName,
    });
  };

  return (
    <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-zinc-200 bg-zinc-50/70">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-zinc-900 flex items-center justify-center text-white shrink-0">
            <ScanText size={18} />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">
              Identifikasi Area Melalui Tiang/Pilar Parkir
            </h3>
            <p className="text-xs text-zinc-500">
              Pemindaian kode tiang otomatis (EasyOCR + OpenCV) dari rekaman video
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-100 text-xs text-zinc-700 transition-colors disabled:opacity-50 shadow-sm"
              title="Coba pemindaian ulang frame video"
            >
              <RotateCcw size={12} className={loading ? 'animate-spin' : ''} />
              <span>Pindai Ulang</span>
            </button>
          )}

          {status === 'success' && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <Sparkles size={13} className="text-emerald-600" />
              <span>Berhasil Dikenali ({Math.round(bestConf * 100)}%)</span>
            </div>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Banner Status Identifikasi */}
        {loading ? (
          <div className="flex items-center gap-3 p-4 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-xs animate-pulse">
            <div className="w-4 h-4 border-2 border-blue-500 border-t-blue-800 rounded-full animate-spin shrink-0" />
            <span>Sedang menganalisis frame video dan membaca tulisan pada tiang parkir menggunakan EasyOCR...</span>
          </div>
        ) : status === 'error' ? (
          <div className="flex items-start gap-3 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
            <XCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">OCR Gagal Dijalankan</p>
              <p className="text-red-700 mt-0.5">
                {ocrResult?.status_message || ocrResult?.error || 'Modul EasyOCR mengalami kendala saat memproses video. Silakan isi lantai dan blok secara manual.'}
              </p>
            </div>
          </div>
        ) : status === 'uncertain' ? (
          <div className="flex items-start gap-3 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
            <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Hasil Pembacaan Belum Meyakinkan</p>
              <p className="text-amber-700 mt-0.5">
                {ocrResult?.status_message || 'Terdeteksi tulisan pada tiang namun tingkat keyakinan rendah. Periksa preview visual dan sesuaikan kode di bawah.'}
              </p>
            </div>
          </div>
        ) : status === 'not_found' ? (
          <div className="flex items-start gap-3 p-3.5 bg-zinc-100 border border-zinc-200 rounded-lg text-xs text-zinc-700">
            <Info size={16} className="text-zinc-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Tidak Ditemukan Penanda Tiang yang Jelas</p>
              <p className="text-zinc-600 mt-0.5">
                OCR tidak menemukan kode blok/lantai yang cocok pada frame acuan. Anda dapat mengisi identitas lantai dan blok secara manual pada form di bawah.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Berhasil Mengidentifikasi Penanda Tiang Parkir</p>
              <p className="text-emerald-700 mt-0.5">
                {ocrResult?.status_message || `Terbaca Blok '${topBlok}' dengan akurasi tinggi. Silakan konfirmasi untuk melanjutkan ke penentuan slot.`}
              </p>
            </div>
          </div>
        )}

        {/* ── Visual Evidence: Frame Tiang + Crops ─────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-800 flex items-center gap-1.5">
              <Eye size={14} className="text-zinc-600" />
              <span>Frame Tiang/Pilar Acuan & Bukti Visual OCR</span>
            </p>

            {ocrResult?.best_frame_orig_b64 && (
              <div className="flex items-center gap-1 bg-zinc-100 p-0.5 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setViewMode('annotated')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    viewMode === 'annotated' ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-500'
                  }`}
                >
                  Beranotasi Tiang
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('original')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    viewMode === 'original' ? 'bg-white shadow-sm text-zinc-900' : 'text-zinc-500'
                  }`}
                >
                  Frame Asli
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* 1. Main Frame Display (2/3 width) */}
            <div className="lg:col-span-2 border border-zinc-200 rounded-xl overflow-hidden bg-zinc-950 flex flex-col shadow-sm">
              <div className="px-3 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
                <span className="font-mono text-zinc-400">
                  Frame #{ocrResult?.best_frame_idx ?? 0}
                </span>
                <span className="text-[10px] text-zinc-400">
                  {viewMode === 'annotated' ? 'Kotak hijau: Tiang | Kotak cyan: Kode' : 'Citra asli tanpa anotasi'}
                </span>
              </div>

              <div className="relative aspect-video flex items-center justify-center bg-zinc-950 overflow-hidden">
                {viewMode === 'annotated' && ocrResult?.best_frame_b64 ? (
                  <img
                    src={`data:image/jpeg;base64,${ocrResult.best_frame_b64}`}
                    alt="Frame acuan tiang parkir beranotasi"
                    className="w-full h-full object-contain"
                  />
                ) : ocrResult?.best_frame_orig_b64 ? (
                  <img
                    src={`data:image/jpeg;base64,${ocrResult.best_frame_orig_b64}`}
                    alt="Frame acuan asli"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center p-6 text-zinc-500 text-xs">
                    Tidak ada frame bukti visual
                  </div>
                )}
              </div>
            </div>

            {/* 2. Specialized Crops Panel (1/3 width) */}
            <div className="space-y-3 flex flex-col">
              {/* Crop Bagian Tulisan Pelat Tiang (Zoom In) */}
              <div className="border border-zinc-200 rounded-xl overflow-hidden bg-white p-3 shadow-sm flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-zinc-700 flex items-center gap-1">
                    <ZoomIn size={12} className="text-cyan-600" />
                    Crop Khusus Tulisan Kode
                  </span>
                  {ocrResult?.best_text && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-cyan-50 border border-cyan-200 text-cyan-800">
                      {ocrResult.best_text}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-h-[90px] bg-zinc-900 rounded-lg flex items-center justify-center overflow-hidden border border-zinc-200">
                  {ocrResult?.text_crop_b64 ? (
                    <img
                      src={`data:image/jpeg;base64,${ocrResult.text_crop_b64}`}
                      alt="Crop pelat tulisan kode tiang"
                      className="max-h-24 w-auto object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] text-zinc-500 italic">Belum ada crop tulisan</span>
                  )}
                </div>
              </div>

              {/* Crop Struktur Tiang Parkir */}
              <div className="border border-zinc-200 rounded-xl overflow-hidden bg-white p-3 shadow-sm flex-1 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold text-zinc-700 flex items-center gap-1">
                    <Columns size={12} className="text-emerald-600" />
                    Crop Struktur Tiang/Pilar
                  </span>
                  <span className="text-[10px] text-zinc-400">Vertikal</span>
                </div>

                <div className="flex-1 min-h-[90px] bg-zinc-900 rounded-lg flex items-center justify-center overflow-hidden border border-zinc-200">
                  {ocrResult?.pillar_crop_b64 ? (
                    <img
                      src={`data:image/jpeg;base64,${ocrResult.pillar_crop_b64}`}
                      alt="Crop struktur tiang parkir"
                      className="max-h-28 w-auto object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] text-zinc-500 italic">Belum ada crop tiang</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Kandidat Pembacaan OCR Breakdown ─────────────────── */}
        <div className="bg-zinc-50/70 border border-zinc-200 rounded-xl p-4 space-y-3">
          <p className="text-xs font-semibold text-zinc-800">
            Daftar Kandidat Terbaca (Konsistensi Multi-Frame)
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Kandidat Blok */}
            <div>
              <span className="text-zinc-500 block text-[11px] font-medium mb-1.5">
                Kandidat Kode Blok:
              </span>
              <div className="space-y-1.5">
                {ocrResult?.blok_candidates && ocrResult.blok_candidates.length > 0 ? (
                  ocrResult.blok_candidates.map((c) => (
                    <button
                      type="button"
                      key={c.value}
                      onClick={() => setBlok(c.value)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-all ${
                        blok === c.value
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm">Blok {c.value}</span>
                        {c.source_text && c.source_text !== c.value && (
                          <span className={`text-[10px] ${blok === c.value ? 'text-zinc-300' : 'text-zinc-400'}`}>
                            (dari &quot;{c.source_text}&quot;)
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <span className={`text-[11px] font-bold block ${blok === c.value ? 'text-emerald-300' : 'text-emerald-700'}`}>
                          {Math.round(c.confidence * 100)}%
                        </span>
                        <span className={`text-[9px] block ${blok === c.value ? 'text-zinc-400' : 'text-zinc-400'}`}>
                          {c.count} frame {c.frame_idx !== undefined ? `(#${c.frame_idx})` : ''}
                        </span>
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-zinc-400 italic text-[11px] py-1">Tidak ada kode blok yang terdeteksi</p>
                )}
              </div>
            </div>

            {/* Kandidat Lantai */}
            <div>
              <span className="text-zinc-500 block text-[11px] font-medium mb-1.5">
                Kandidat Lantai:
              </span>
              <div className="space-y-1.5">
                {ocrResult?.lantai_candidates && ocrResult.lantai_candidates.length > 0 ? (
                  ocrResult.lantai_candidates.map((c) => (
                    <button
                      type="button"
                      key={c.value}
                      onClick={() => setLantai(c.value)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-all ${
                        lantai === c.value
                          ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
                          : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      <span className="font-medium text-xs">{c.value}</span>
                      <div className="text-right">
                        <span className={`text-[11px] font-bold block ${lantai === c.value ? 'text-emerald-300' : 'text-emerald-700'}`}>
                          {Math.round(c.confidence * 100)}%
                        </span>
                        <span className={`text-[9px] block ${lantai === c.value ? 'text-zinc-400' : 'text-zinc-400'}`}>
                          {c.count} frame
                        </span>
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-zinc-400 italic text-[11px] py-1">
                    Lantai tidak tertera pada tiang (Pilih dari form di bawah)
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Teks Mentah (Expandable) */}
          {ocrResult?.raw_texts && ocrResult.raw_texts.length > 0 && (
            <div className="pt-2 border-t border-zinc-200">
              <button
                type="button"
                onClick={() => setShowRaw(!showRaw)}
                className="text-[11px] text-zinc-600 hover:text-zinc-900 underline"
              >
                {showRaw ? 'Sembunyikan' : 'Lihat'} seluruh teks mentah yang terdeteksi EasyOCR ({ocrResult.raw_texts.length})
              </button>
              {showRaw && (
                <div className="mt-2 p-2.5 bg-white border border-zinc-200 rounded-lg max-h-24 overflow-y-auto text-[11px] font-mono text-zinc-700 leading-relaxed">
                  {ocrResult.raw_texts.map((t, i) => (
                    <span key={i} className="inline-block bg-zinc-100 px-1.5 py-0.5 rounded mr-1.5 mb-1">
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Formulir Konfirmasi & Koreksi Identitas Area ─────── */}
        <form onSubmit={handleSubmit} className="border-t border-zinc-200 pt-4 space-y-4">
          <p className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
            <Building2 size={14} className="text-zinc-600" />
            <span>Konfirmasi / Koreksi Identitas Area Parkir</span>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Lokasi */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                Lokasi Pusat Perbelanjaan
              </label>
              <input
                type="text"
                readOnly
                value="Pakuwon Mall Jogja"
                className="w-full px-3 py-2 bg-zinc-100 border border-zinc-200 rounded-lg text-xs text-zinc-700 font-medium cursor-not-allowed"
              />
            </div>

            {/* Lantai */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                Lantai Parkir
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={lantai}
                  onChange={(e) => setLantai(e.target.value)}
                  placeholder="Contoh: Ground Floor, Level 1"
                  required
                  list="floors-list"
                  className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-xs text-zinc-900 focus:outline-none focus:border-zinc-500 font-medium"
                />
                <datalist id="floors-list">
                  {COMMON_FLOORS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>
            </div>

            {/* Blok */}
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                Kode Blok / Zona
              </label>
              <input
                type="text"
                value={blok}
                onChange={(e) => setBlok(e.target.value.toUpperCase())}
                placeholder="Contoh: B1, B2, A1"
                required
                className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-xs text-zinc-900 focus:outline-none focus:border-zinc-500 font-mono font-bold uppercase"
              />
            </div>
          </div>

          {/* Nama Area yang Dihasilkan */}
          <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-lg flex items-center justify-between text-xs">
            <span className="text-zinc-500 flex items-center gap-1.5">
              <Layers size={14} className="text-zinc-600" />
              Nama Area yang Didaftarkan:
            </span>
            <span className="font-semibold text-zinc-900 font-mono">
              {derivedAreaName}
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 border border-zinc-200 rounded-lg text-xs font-medium text-zinc-600 hover:bg-zinc-50 transition-colors"
              >
                Ganti Video
              </button>
            )}

            <button
              type="submit"
              disabled={!lantai.trim() || !blok.trim()}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm"
            >
              <span>Konfirmasi Area & Atur Slot Parkir</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
