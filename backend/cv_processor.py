"""
cv_processor.py — Modul Computer Vision untuk Smart Parking
Memproses video rekaman menggunakan YOLOv8 + OpenCV.

Alur:
  Video File → Frame Extraction → YOLOv8 Detection (internal, tanpa render)
  → Overlap Ratio Calculation → k-Consistency Check
  → Status Update via database.py
  → Render Overlay Slot (hijau=kosong, merah=terisi, abu-abu=unknown)

Perubahan v2:
  - Bounding box kendaraan TIDAK ditampilkan (hanya digunakan untuk kalkulasi).
  - Warna slot: hijau=kosong, merah=terisi, abu-abu=unknown.
  - Throttle kecepatan render frame ke frontend (_TARGET_RENDER_FPS).
  - Loop membaca frame dengan jeda minimal agar CPU tidak overload.
  - Inferensi YOLO dijalankan pada frame yang diperkecil (max 640px) agar lebih cepat.
  - Model YOLO dimuat sekali dan dipakai ulang (tidak di-reload per frame).
"""
import cv2
import time
import numpy as np
import threading
import logging
import os
from typing import Callable
from ultralytics import YOLO

import database as db
from config import (
    YOLO_MODEL, CONF_THRESHOLD, OVERLAP_THRESHOLD,
    N_FRAME_SKIP, K_CONSISTENCY, VEHICLE_CLASS_IDS
)

logger = logging.getLogger(__name__)

# ─── Konstanta Warna Overlay (BGR) ───────────────────────────
_COLOR_KOSONG  = (74, 222, 128)   # hijau  #4ade80
_COLOR_TERISI  = (68,  68, 239)   # merah  #ef4444
_COLOR_UNKNOWN = (107, 114, 128)  # abu-abu #6b7280
_COLOR_TEXT    = (255, 255, 255)  # putih

# Maksimum frame per detik yang dikirim ke frontend (render throttle)
_TARGET_RENDER_FPS = 15

# ─── State Global Pemrosesan (thread-safe) ───────────────────
_processing_lock = threading.Lock()
_start_lock      = threading.Lock()
_model_lock      = threading.Lock()

_cv_settings = {
    "confidence":         CONF_THRESHOLD,
    "overlap":            OVERLAP_THRESHOLD,
    "frame_interval":     N_FRAME_SKIP,
    "consecutive_checks": K_CONSISTENCY,
}

_processing_state: dict = {
    "is_running":     False,
    "id_sesi":        None,
    "video_path":     None,
    "frame_count":    0,
    "total_frames":   0,
    "progress_pct":   0,
    "error":          None,
    "stop_requested": False,
    "thread":         None,
    "latest_frame":   None,
}


def get_processing_state() -> dict:
    with _processing_lock:
        return dict(_processing_state)


def _update_state(**kwargs):
    with _processing_lock:
        _processing_state.update(kwargs)


def get_latest_frame() -> bytes | None:
    with _processing_lock:
        return _processing_state["latest_frame"]


def get_cv_settings() -> dict:
    with _processing_lock:
        return dict(_cv_settings)


def set_cv_settings(settings: dict) -> None:
    with _processing_lock:
        _cv_settings.update(settings)


def validate_video(video_path: str) -> tuple[bool, str | None]:
    cap = cv2.VideoCapture(video_path)
    try:
        if not cap.isOpened():
            return False, "File tidak dapat dibaca sebagai video."
        if int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) <= 0:
            return False, "Video tidak memiliki frame yang dapat diproses."
        ret, frame = cap.read()
        if not ret or frame is None or frame.size == 0:
            return False, "Frame pertama video tidak dapat dibaca."
        return True, None
    finally:
        cap.release()


# ─── Load Model YOLO (sekali, thread-safe) ───────────────────
_model: YOLO | None = None


def _get_model() -> YOLO:
    global _model
    with _model_lock:
        if _model is None:
            logger.info(f"Memuat model YOLOv8: {YOLO_MODEL}")
            _model = YOLO(YOLO_MODEL)
    return _model


# ─── Overlap Ratio ───────────────────────────────────────────
def _compute_overlap_ratio(
    slot_polygon: list[list[int]],
    bbox_xyxy: list[float],
    frame_h: int,
    frame_w: int,
) -> float:
    """
    Hitung rasio irisan antara poligon slot dan bounding box kendaraan.
    r = Luas(slot ∩ bbox) / Luas(slot)
    """
    if not slot_polygon or len(slot_polygon) < 3:
        return 0.0

    slot_mask = np.zeros((frame_h, frame_w), dtype=np.uint8)
    pts = np.array(slot_polygon, dtype=np.int32)
    cv2.fillPoly(slot_mask, [pts], 255)

    x1, y1, x2, y2 = [int(v) for v in bbox_xyxy]
    x1 = max(0, x1); y1 = max(0, y1)
    x2 = min(frame_w - 1, x2); y2 = min(frame_h - 1, y2)
    bbox_mask = np.zeros((frame_h, frame_w), dtype=np.uint8)
    cv2.rectangle(bbox_mask, (x1, y1), (x2, y2), 255, -1)

    intersection = cv2.bitwise_and(slot_mask, bbox_mask)
    luas_irisan  = int(cv2.countNonZero(intersection))
    luas_slot    = int(cv2.countNonZero(slot_mask))

    return luas_irisan / luas_slot if luas_slot > 0 else 0.0


# ─── Render Overlay Slot (tanpa bbox kendaraan) ──────────────
def _render_slot_overlay(
    frame: np.ndarray,
    slots: list[dict],
    slot_status_map: dict[int, str],
) -> np.ndarray:
    """
    Gambar polygon + label di atas frame sesuai status slot.
    Bounding box kendaraan TIDAK digambar di sini.
    """
    overlay = frame.copy()

    # Isi polygon semi-transparan
    for slot in slots:
        polygon = slot.get("koordinat_poligon")
        if not polygon or len(polygon) < 3:
            continue
        status = slot_status_map.get(slot["id_slot"], "unknown")
        color  = (_COLOR_KOSONG if status == "kosong"
                  else _COLOR_TERISI if status == "terisi"
                  else _COLOR_UNKNOWN)
        cv2.fillPoly(overlay, [np.array(polygon, dtype=np.int32)], color)

    cv2.addWeighted(overlay, 0.25, frame, 0.75, 0, frame)

    # Garis tepi + label nomor slot
    for slot in slots:
        polygon = slot.get("koordinat_poligon")
        if not polygon or len(polygon) < 3:
            continue
        status = slot_status_map.get(slot["id_slot"], "unknown")
        color  = (_COLOR_KOSONG if status == "kosong"
                  else _COLOR_TERISI if status == "terisi"
                  else _COLOR_UNKNOWN)
        pts    = np.array(polygon, dtype=np.int32)
        cx     = int(np.mean(pts[:, 0]))
        cy     = int(np.mean(pts[:, 1]))
        nomor  = slot.get("nomor_slot", str(slot["id_slot"]))

        cv2.polylines(frame, [pts], isClosed=True, color=color, thickness=2)

        font_scale = max(0.35, min(frame.shape[1] / 1200, 0.65))
        thickness  = 1 if font_scale < 0.5 else 2
        (tw, th), bl = cv2.getTextSize(
            nomor, cv2.FONT_HERSHEY_SIMPLEX, font_scale, thickness
        )
        cv2.rectangle(
            frame,
            (cx - tw // 2 - 2, cy - th - bl),
            (cx + tw // 2 + 2, cy + bl),
            color, -1,
        )
        cv2.putText(
            frame, nomor, (cx - tw // 2, cy),
            cv2.FONT_HERSHEY_SIMPLEX, font_scale,
            _COLOR_TEXT, thickness, cv2.LINE_AA,
        )

    return frame


# ─── Inferensi Satu Frame (internal) ─────────────────────────
def _infer_occupancy(
    frame: np.ndarray,
    slots: list[dict],
    consistency_counter: dict[int, int],
    consistency_status:  dict[int, str],
    slot_status_map:     dict[int, str],
    id_sesi: int | None,
    on_status_change: Callable[[int, str], None] | None,
) -> None:
    """
    Jalankan YOLO pada frame diperkecil, hitung overlap per slot,
    terapkan k-konsistensi, update DB jika status berubah.
    Bounding box kendaraan TIDAK digambar ke frame.
    """
    model    = _get_model()
    frame_h, frame_w = frame.shape[:2]
    settings = get_cv_settings()

    # Perkecil frame untuk inferensi lebih cepat
    infer_w = min(frame_w, 640)
    scale   = infer_w / frame_w
    if scale < 1.0:
        small = cv2.resize(frame, (infer_w, int(frame_h * scale)), interpolation=cv2.INTER_AREA)
    else:
        small = frame

    results = model(small, conf=settings["confidence"], verbose=False)

    # Kumpulkan bbox kendaraan (skala balik ke dimensi asli)
    vehicle_boxes: list[list[float]] = []
    for box in results[0].boxes:
        if int(box.cls[0].item()) in VEHICLE_CLASS_IDS:
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            if scale < 1.0:
                x1 /= scale; y1 /= scale; x2 /= scale; y2 /= scale
            vehicle_boxes.append([x1, y1, x2, y2])

    # Evaluasi setiap slot
    for slot in slots:
        id_slot = slot["id_slot"]
        polygon = slot.get("koordinat_poligon")

        if not polygon:
            slot_status_map.setdefault(id_slot, "unknown")
            continue

        max_ratio = max(
            (_compute_overlap_ratio(polygon, bbox, frame_h, frame_w) for bbox in vehicle_boxes),
            default=0.0,
        )
        status_baru = "terisi" if max_ratio >= settings["overlap"] else "kosong"

        # Update status_map lokal (digunakan render overlay)
        slot_status_map[id_slot] = status_baru

        # k-konsistensi sebelum commit ke DB
        if consistency_status.get(id_slot) == status_baru:
            consistency_counter[id_slot] = consistency_counter.get(id_slot, 0) + 1
        else:
            consistency_counter[id_slot] = 1
            consistency_status[id_slot]  = status_baru

        if consistency_counter[id_slot] >= settings["consecutive_checks"]:
            changed = db.update_slot_status(id_slot, status_baru, id_sesi)
            consistency_counter[id_slot] = 0
            if changed and on_status_change:
                on_status_change(id_slot, status_baru)


# ─── Main Processing Loop ─────────────────────────────────────
def _run_processing(
    video_path: str,
    slots: list[dict],
    id_sesi: int,
    on_status_change: Callable[[int, str], None] | None = None,
) -> None:
    """
    Baca video frame demi frame di background thread.
    - Inferensi YOLO setiap frame_interval frame.
    - Render overlay slot (tanpa bbox kendaraan) untuk preview.
    - Throttle kecepatan render agar frontend tidak dibanjiri data.
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        logger.error(f"Gagal membuka video: {video_path}")
        _update_state(is_running=False, error=f"Gagal membuka video: {video_path}")
        db.end_session(id_sesi, status="error")
        return

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    video_fps    = cap.get(cv2.CAP_PROP_FPS) or 25.0
    _update_state(total_frames=total_frames, latest_frame=None)

    # Inisialisasi status map dari nilai DB saat ini
    slot_status_map: dict[int, str] = {
        s["id_slot"]: s.get("status_terkini", "unknown") for s in slots
    }

    consistency_counter: dict[int, int] = {}
    consistency_status:  dict[int, str]  = {}
    frame_count     = 0
    processed_count = 0

    # Throttle render: kirim frame ke frontend maksimal _TARGET_RENDER_FPS kali/detik
    min_render_interval = 1.0 / _TARGET_RENDER_FPS
    last_render_time    = 0.0

    logger.info(
        f"[CV] Mulai pemrosesan: {video_path} | "
        f"Total: {total_frames} frame | FPS video: {video_fps:.1f}"
    )

    try:
        while True:
            state = get_processing_state()
            if state["stop_requested"]:
                logger.info("[CV] Pemrosesan dihentikan oleh pengguna.")
                db.end_session(id_sesi, status="berhenti", total_frame=processed_count)
                _update_state(is_running=False, stop_requested=False)
                return

            ret, frame = cap.read()
            if not ret:
                break

            frame_count += 1
            progress = int(frame_count / total_frames * 100) if total_frames > 0 else 0
            _update_state(frame_count=frame_count, progress_pct=progress)

            settings       = get_cv_settings()
            frame_interval = settings["frame_interval"]

            # Inferensi YOLO setiap N frame
            if frame_count % frame_interval == 0:
                _infer_occupancy(
                    frame, slots,
                    consistency_counter, consistency_status,
                    slot_status_map,
                    id_sesi, on_status_change,
                )
                processed_count += 1

            # Render overlay + kirim ke frontend (throttled)
            now = time.monotonic()
            if (now - last_render_time) >= min_render_interval:
                render_frame = _render_slot_overlay(frame.copy(), slots, dict(slot_status_map))
                ok, jpeg = cv2.imencode(
                    ".jpg", render_frame,
                    [cv2.IMWRITE_JPEG_QUALITY, 80],
                )
                if ok:
                    _update_state(latest_frame=jpeg.tobytes())
                last_render_time = now

            # Throttle kecepatan baca frame (50% dari FPS asli) agar CPU tidak overload
            time.sleep(max(0.0, (1.0 / video_fps) * 0.5))

    except Exception as exc:
        logger.exception(f"[CV] Error saat pemrosesan: {exc}")
        _update_state(is_running=False, error=str(exc))
        db.end_session(id_sesi, status="error", total_frame=processed_count)
        return
    finally:
        cap.release()

    logger.info(f"[CV] Selesai. Frame diproses: {processed_count}")
    db.end_session(id_sesi, status="selesai", total_frame=processed_count)
    _update_state(is_running=False, progress_pct=100)


# ─── API Publik ───────────────────────────────────────────────
def start_processing(
    video_path: str,
    id_area: int | None = None,
    on_status_change: Callable | None = None,
    nama_video: str | None = None,
) -> dict:
    if not _start_lock.acquire(blocking=False):
        return {"ok": False, "error": "Permintaan pemrosesan lain sedang dimulai."}
    try:
        return _start_processing(video_path, id_area, on_status_change, nama_video)
    finally:
        _start_lock.release()


def _start_processing(
    video_path: str,
    id_area: int | None = None,
    on_status_change: Callable | None = None,
    nama_video: str | None = None,
) -> dict:
    state  = get_processing_state()
    worker = state.get("thread")
    if state["is_running"] or (worker and worker.is_alive()):
        return {"ok": False, "error": "Pemrosesan video masih berjalan atau sedang dihentikan."}

    if id_area is not None:
        slots = db.get_slots_by_area(id_area)
    else:
        slots = db.get_all_slots()

    if not slots:
        return {"ok": False, "error": "Tidak ada slot parkir dalam database."}

    valid, validation_error = validate_video(video_path)
    if not valid:
        return {"ok": False, "error": validation_error}

    if not any(slot.get("koordinat_poligon") for slot in slots):
        return {
            "ok": False,
            "error": (
                "Belum ada koordinat slot. "
                "Gunakan editor kalibrasi untuk menandai area tiap slot "
                "(minimal 3 titik), klik 'Simpan poligon', lalu proses video."
            ),
        }

    nama_file = nama_video or os.path.basename(video_path)
    id_sesi   = db.start_session(nama_file, id_area)

    try:
        db.reset_all_slots_to_unknown(id_area, id_sesi)
    except Exception:
        db.end_session(id_sesi, status="error")
        raise

    _update_state(
        is_running=True,
        id_sesi=id_sesi,
        video_path=nama_file,
        frame_count=0,
        total_frames=0,
        progress_pct=0,
        error=None,
        stop_requested=False,
        latest_frame=None,
    )

    t = threading.Thread(
        target=_run_processing,
        args=(video_path, slots, id_sesi, on_status_change),
        daemon=True,
        name="cv-processor",
    )
    _update_state(thread=t)
    t.start()

    return {"ok": True, "id_sesi": id_sesi, "nama_file": nama_file}


def stop_processing() -> dict:
    state = get_processing_state()
    if not state["is_running"]:
        return {"ok": False, "error": "Tidak ada pemrosesan yang sedang berjalan."}
    _update_state(stop_requested=True)
    return {"ok": True, "message": "Sinyal berhenti telah dikirim."}


def shutdown_processing() -> None:
    state = get_processing_state()
    if state["is_running"]:
        _update_state(stop_requested=True)
        worker = state.get("thread")
        if worker and worker is not threading.current_thread():
            worker.join(timeout=10)
