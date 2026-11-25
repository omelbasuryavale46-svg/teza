// ============================================================
// DATA MODEL — Central Types for Smart Parking System
// Status yang digunakan aplikasi dan database: kosong, terisi, belum diketahui.
// Tiga status: kosong | terisi | unknown
// ============================================================

// Status slot: sesuai dengan ENUM di MySQL
export type SlotStatus = 'kosong' | 'terisi' | 'unknown';

// Backward-compat alias (digunakan di komponen lama)
export interface ParkingSlot {
  id_slot:           number;
  id_area:           number;
  nama_area:         string;
  nomor_slot:        string;
  koordinat_poligon: number[][] | null;
  status_terkini:    SlotStatus;
  diperbarui_pada:   string | null;
}

export interface AreaParkir {
  id_area:         number;
  nama_area:       string;
  deskripsi:       string | null;
  kapasitas_total: number;
  total_slot_db:   number;
  slot_kosong:     number;
  slot_terisi:     number;
  slot_unknown:    number;
  lantai?:         string | null;
  blok?:           string | null;
  ocr_result?:     any;
  dibuat_dari_video?: string | null;
}

// ─── Tipe Baru untuk Alur Dinamis OCR & Kalibrasi Video ─────
export interface VideoUploadMeta {
  token:     string;
  filename:  string;
  size_mb:   number;
  duration?: number;
  fps?:      number;
  width?:    number;
  height?:   number;
  frames?:   number;
}

export interface OcrCandidate {
  value:        string;
  count:        number;
  confidence:   number;
  frame_idx?:   number;
  source_text?: string;
}

export type OcrStatus = 'success' | 'uncertain' | 'not_found' | 'error';

export interface OcrAnalysisResult {
  ocr_available:       boolean;
  status?:             OcrStatus;
  status_message?:     string;
  lantai_candidates:   OcrCandidate[];
  blok_candidates:     OcrCandidate[];
  best_frame_b64:      string;
  best_frame_orig_b64?: string;
  pillar_crop_b64?:    string;
  text_crop_b64?:      string;
  best_frame_idx:      number;
  best_text?:          string;
  best_confidence?:    number;
  raw_texts:           string[];
  error:               string | null;
}

export interface CreateDynamicAreaPayload {
  nama_area:   string;
  lantai:      string;
  blok:        string;
  kapasitas?:  number;
  deskripsi?:  string;
  ocr_result?: any;
  video_name?: string;
}

export interface DynamicSlotItem {
  nomor_slot:         string;
  koordinat_poligon?: number[][] | null;
  status_terkini?:    SlotStatus;
}

export interface AutoDetectSlotItem {
  nomor_slot: string;
  points: number[][];
  status: SlotStatus;
}

export interface AutoDetectSlotsResult {
  slots: AutoDetectSlotItem[];
  total: number;
  terisi: number;
  kosong: number;
}

export interface HistoryEntry {
  id_riwayat:  number;
  id_slot:     number;
  nomor_slot:  string;
  nama_area:   string;
  id_sesi:     number | null;
  status_lama: SlotStatus | null;
  status_baru: SlotStatus;
  dicatat_pada: string;
}

export interface ParkingStats {
  total_slot:     number;
  slot_kosong:    number;
  slot_terisi:    number;
  slot_unknown:   number;
  occupancy_rate: number; // dari slot yang diketahui (kosong+terisi)
}

export interface VideoSession {
  id_sesi:              number;
  nama_file_video:      string;
  nama_area:            string | null;
  waktu_mulai:          string;
  waktu_selesai:        string | null;
  total_frame_diproses: number;
  status_sesi:          'berjalan' | 'selesai' | 'berhenti' | 'error';
}

export interface ProcessingStatus {
  is_running:   boolean;
  id_sesi:      number | null;
  video_path:   string | null;   // basename saja
  frame_count:  number;
  total_frames: number;
  progress_pct: number;
  has_frame:    boolean;
  stop_requested: boolean;
  error:        string | null;
}

// ─── Pengaturan CV (disimpan di localStorage) ───────────────
export interface CVSettings {
  confThreshold:    number;   // 0.1 – 1.0
  overlapThreshold: number;   // 0.1 – 1.0
  nFrameSkip:       number;   // 1 – 30
  kConsistency:     number;   // 1 – 10
  pollingInterval:  number;   // detik, 1 – 30
}

// ─── Pengaturan Sistem ───────────────────────────────────────
export interface SystemSettings {
  systemName:          string;
  location:            string;
  version:             string;
  cvSettings:          CVSettings;
}
