// ============================================================
// API SERVICE — Koneksi ke Flask Backend (192.168.1.25:5069)
// Jika backend offline, beberapa fungsi mengembalikan data
// fallback kosong agar dashboard tidak menampilkan hasil deteksi buatan.
// ============================================================

import type {
  ParkingSlot,
  AreaParkir,
  HistoryEntry,
  ParkingStats,
  VideoSession,
  ProcessingStatus,
  SystemSettings,
  VideoUploadMeta,
  OcrAnalysisResult,
  CreateDynamicAreaPayload,
  DynamicSlotItem,
  AutoDetectSlotsResult,
} from '../types/parking';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://192.168.1.25:5069';

// ─── Helper fetch ────────────────────────────────────────────
async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      signal: options?.signal ?? AbortSignal.timeout(5000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error('Backend tidak merespons dalam 5 detik. Periksa Flask dan koneksi jaringan.');
    }
    throw error;
  }
  const json = await res.json();
  if (!res.ok || json.status === 'error') {
    throw new Error(json.message ?? `HTTP ${res.status}`);
  }
  return json.data as T;
}

// ─── EP-01: GET /api/areas ───────────────────────────────────
export async function getAreas(): Promise<AreaParkir[]> {
  return apiFetch<AreaParkir[]>('/api/areas');
}

// ─── EP-03: GET /api/slots (semua area) ─────────────────────
export async function getAllSlots(): Promise<ParkingSlot[]> {
  return apiFetch<ParkingSlot[]>('/api/slots');
}

// ─── EP-02: GET /api/areas/:id/slots ────────────────────────
export async function getSlotsByArea(idArea: number): Promise<ParkingSlot[]> {
  return apiFetch<ParkingSlot[]>(`/api/areas/${idArea}/slots`);
}

export async function saveSlotPolygon(idSlot: number, polygon: number[][]): Promise<void> {
  await apiFetch(`/api/slots/${idSlot}/polygon`, {
    method: 'PUT',
    body: JSON.stringify({ koordinat_poligon: polygon }),
  });
}

export function getProcessingFrameUrl(frameCount: number): string {
  return `${BASE_URL}/api/sessions/frame?frame=${frameCount}`;
}

export function getProcessingStreamUrl(): string {
  return `${BASE_URL}/api/sessions/stream`;
}

// ─── EP-07: GET /api/summary ────────────────────────────────
export async function getParkingStats(): Promise<ParkingStats> {
  return apiFetch<ParkingStats>('/api/summary');
}

// ─── EP-06: GET /api/history ────────────────────────────────
export async function getHistory(limit = 50): Promise<HistoryEntry[]> {
  return apiFetch<HistoryEntry[]>(`/api/history?limit=${limit}`);
}

// ─── EP-10: GET /api/sessions/status ────────────────────────
export async function getProcessingStatus(): Promise<ProcessingStatus> {
  return apiFetch<ProcessingStatus>('/api/sessions/status');
}

// ─── EP-11: GET /api/sessions ────────────────────────────────
export async function getSessions(limit = 10): Promise<VideoSession[]> {
  return apiFetch<VideoSession[]>(`/api/sessions?limit=${limit}`);
}

// ─── EP-08: POST /api/sessions/start (upload video) ─────────
export async function startVideoSession(
  file: File,
  idArea?: number,
): Promise<{ id_sesi: number; nama_file: string }> {
  const formData = new FormData();
  formData.append('video', file);
  if (idArea !== undefined) {
    formData.append('id_area', String(idArea));
  }
  const res = await fetch(`${BASE_URL}/api/sessions/start`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(120000),
  });
  const json = await res.json();
  if (!res.ok || json.status === 'error') {
    throw new Error(json.message ?? `HTTP ${res.status}`);
  }
  return json.data;
}

// ─── EP-09: POST /api/sessions/stop ─────────────────────────
export async function stopVideoSession(): Promise<void> {
  await apiFetch('/api/sessions/stop', { method: 'POST' });
}

// ─── GET /api/health ─────────────────────────────────────────
export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

// ─── Settings (disimpan di localStorage) ────────────────────
const SETTINGS_KEY = 'sp_settings';

const DEFAULT_SETTINGS: SystemSettings = {
  systemName: 'Smart Parking – Pakuwon Mall Jogja',
  location: 'Pakuwon Mall Jogja, Jl. Ring Road Utara, Yogyakarta',
  version: '2.0.0',
  cvSettings: {
    confThreshold: 0.40,
    overlapThreshold: 0.30,
    nFrameSkip: 5,
    kConsistency: 3,
    pollingInterval: 3,
  },
};

export async function getSettings(): Promise<SystemSettings> {
  const stored = localStorage.getItem(SETTINGS_KEY);
  let settings = DEFAULT_SETTINGS;
  if (stored) {
    try {
      settings = { ...DEFAULT_SETTINGS, ...JSON.parse(stored) } as SystemSettings;
    } catch {
      settings = DEFAULT_SETTINGS;
    }
  }
  const cv = await apiFetch<{
    confidence: number;
    overlap: number;
    frame_interval: number;
    consecutive_checks: number;
  }>('/api/settings/cv');
  return {
    ...settings,
    cvSettings: {
      ...settings.cvSettings,
      confThreshold: cv.confidence,
      overlapThreshold: cv.overlap,
      nFrameSkip: cv.frame_interval,
      kConsistency: cv.consecutive_checks,
    },
  };
}

export async function saveSettings(settings: SystemSettings): Promise<void> {
  await apiFetch('/api/settings/cv', {
    method: 'PUT',
    body: JSON.stringify({
      confidence: settings.cvSettings.confThreshold,
      overlap: settings.cvSettings.overlapThreshold,
      frame_interval: settings.cvSettings.nFrameSkip,
      consecutive_checks: settings.cvSettings.kConsistency,
    }),
  });
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// ─── API Baru: Alur Dinamis Video, OCR, & Konfigurasi Slot ──

export async function uploadVideo(file: File): Promise<VideoUploadMeta> {
  const formData = new FormData();
  formData.append('video', file);
  const res = await fetch(`${BASE_URL}/api/videos/upload`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(180000), // 3 menit untuk file besar
  });
  const json = await res.json();
  if (!res.ok || json.status === 'error') {
    throw new Error(json.message ?? `HTTP ${res.status}`);
  }
  return json.data as VideoUploadMeta;
}

export async function analyzeVideoOcr(token: string, nFrames = 8): Promise<OcrAnalysisResult> {
  return apiFetch<OcrAnalysisResult>(`/api/videos/${token}/ocr`, {
    method: 'POST',
    body: JSON.stringify({ n_frames: nFrames }),
    signal: AbortSignal.timeout(120000), // OCR multi-frame butuh waktu
  });
}

export async function createDynamicArea(payload: CreateDynamicAreaPayload): Promise<AreaParkir> {
  return apiFetch<AreaParkir>('/api/areas/dynamic', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createSlotsBatch(
  idArea: number,
  slots: DynamicSlotItem[],
): Promise<{ created: Array<{ id_slot: number; nomor_slot: string }>; count: number }> {
  return apiFetch(`/api/areas/${idArea}/slots/batch`, {
    method: 'POST',
    body: JSON.stringify({ slots }),
  });
}

export async function deleteAreaSlots(idArea: number): Promise<{ deleted: number }> {
  return apiFetch(`/api/areas/${idArea}/slots`, {
    method: 'DELETE',
  });
}

export async function startVideoSessionWithToken(
  token: string,
  idArea?: number,
): Promise<{ id_sesi: number; nama_file: string }> {
  const formData = new FormData();
  formData.append('video_token', token);
  if (idArea !== undefined) {
    formData.append('id_area', String(idArea));
  }
  const res = await fetch(`${BASE_URL}/api/sessions/start`, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(60000),
  });
  const json = await res.json();
  if (!res.ok || json.status === 'error') {
    throw new Error(json.message ?? `HTTP ${res.status}`);
  }
  return json.data;
}

export async function getOcrStatus(): Promise<{ available: boolean; engine: string }> {
  return apiFetch<{ available: boolean; engine: string }>('/api/ocr/status');
}

export async function autoDetectSlots(
  token: string,
  prefix?: string,
  idArea?: number,
  timestamp?: number,
): Promise<AutoDetectSlotsResult> {
  return apiFetch<AutoDetectSlotsResult>(`/api/videos/${token}/auto-detect-slots`, {
    method: 'POST',
    body: JSON.stringify({ prefix, id_area: idArea, timestamp }),
  });
}
