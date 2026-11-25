"""
app.py — Flask Backend untuk Smart Parking Pakuwon Mall Jogja
REST API endpoints untuk dashboard web dan modul Computer Vision.

Jalankan: python app.py
"""
import os
import json
import logging
import uuid
import atexit
from io import BytesIO
from flask import Flask, request, jsonify, send_file, Response
from flask_cors import CORS
from werkzeug.utils import secure_filename

import database as db
import cv_processor as cv
import ocr_processor as ocr
from config import FLASK_PORT, FLASK_DEBUG, OCR_GPU, OCR_LANGUAGES, OCR_N_FRAMES

# ─── Setup ───────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 500 * 1024 * 1024
CORS(app, resources={r"/api/*": {"origins": "*"}})

# Folder upload video (relatif ke lokasi app.py)
UPLOAD_FOLDER = os.path.join(os.path.dirname(__file__), "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

ALLOWED_EXTENSIONS = {"mp4", "avi", "mov", "mkv", "webm"}

# ─── Registri video yang sudah di-upload (token → path) ──────
# Dict sementara di-memory; cukup untuk satu server process.
_VIDEO_REGISTRY: dict[str, dict] = {}
_VIDEO_REGISTRY_LOCK = __import__("threading").Lock()

def _register_video(token: str, path: str, filename: str, meta: dict) -> None:
    with _VIDEO_REGISTRY_LOCK:
        _VIDEO_REGISTRY[token] = {"path": path, "filename": filename, **meta}

def _get_registered_video(token: str) -> dict | None:
    with _VIDEO_REGISTRY_LOCK:
        if token in _VIDEO_REGISTRY:
            return _VIDEO_REGISTRY[token]
        import glob
        matches = glob.glob(os.path.join(UPLOAD_FOLDER, f"{token}_*"))
        if matches:
            v_path = matches[0]
            f_name = os.path.basename(v_path).split("_", 1)[1]
            _VIDEO_REGISTRY[token] = {"path": v_path, "filename": f_name}
            return _VIDEO_REGISTRY[token]
        return None

def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


# ─── Helper Response ─────────────────────────────────────────
def ok(data=None, **kwargs):
    return jsonify({"status": "ok", **({"data": data} if data is not None else {}), **kwargs})

def err(message: str, code: int = 400):
    return jsonify({"status": "error", "message": message}), code


# ============================================================
# EP-01  GET /api/areas — Daftar semua area parkir
# ============================================================
@app.route("/api/areas", methods=["GET"])
def api_get_areas():
    try:
        areas = db.get_all_areas()
        return ok(areas)
    except Exception as e:
        logger.exception("GET /api/areas error")
        return err(str(e), 500)


# ============================================================
# EP-02  GET /api/areas/<id>/slots — Status slot dalam area
# ============================================================
@app.route("/api/areas/<int:id_area>/slots", methods=["GET"])
def api_get_slots_by_area(id_area: int):
    try:
        slots = db.get_slots_by_area(id_area)
        return ok(slots)
    except Exception as e:
        logger.exception(f"GET /api/areas/{id_area}/slots error")
        return err(str(e), 500)


# ============================================================
# EP-03  GET /api/slots — Semua slot semua area
# ============================================================
@app.route("/api/slots", methods=["GET"])
def api_get_all_slots():
    try:
        slots = db.get_all_slots()
        return ok(slots)
    except Exception as e:
        logger.exception("GET /api/slots error")
        return err(str(e), 500)


# ─── Riwayat slot ────────────────────────────────────────────
@app.route("/api/slots/<int:id_slot>/history", methods=["GET"])
def api_get_slot_history(id_slot: int):
    try:
        limit = min(max(int(request.args.get("limit", 20)), 1), 200)
        history = db.get_history(limit=limit, id_slot=id_slot)
        return ok(history)
    except Exception as e:
        logger.exception(f"GET /api/slots/{id_slot}/history error")
        return err(str(e), 500)


@app.route("/api/slots/<int:id_slot>/polygon", methods=["PUT"])
def api_update_slot_polygon(id_slot: int):
    body = request.get_json(silent=True)
    polygon = body.get("koordinat_poligon") if body else None
    if not isinstance(polygon, list) or len(polygon) < 3:
        return err("Poligon harus berisi minimal tiga titik.")
    try:
        for point in polygon:
            if (not isinstance(point, list) or len(point) != 2
                    or any(not isinstance(value, (int, float)) for value in point)
                    or any(value < 0 for value in point)):
                return err("Setiap titik poligon harus berisi koordinat x,y non-negatif.")
        db.update_slot_polygon(id_slot, polygon)
        return ok({"id_slot": id_slot, "koordinat_poligon": polygon})
    except ValueError as e:
        return err(str(e), 404)
    except Exception as e:
        logger.exception("PUT /api/slots/%s/polygon error", id_slot)
        return err(str(e), 500)


# ============================================================
# EP-06  GET /api/history — Riwayat perubahan terbaru
# ============================================================
@app.route("/api/history", methods=["GET"])
def api_get_history():
    try:
        limit = min(max(int(request.args.get("limit", 50)), 1), 1000)
        history = db.get_history(limit)
        return ok(history)
    except Exception as e:
        logger.exception("GET /api/history error")
        return err(str(e), 500)


# ============================================================
# EP-07  GET /api/summary — Ringkasan statistik
# ============================================================
@app.route("/api/summary", methods=["GET"])
def api_get_summary():
    try:
        summary = db.get_stats_summary()
        return ok(summary)
    except Exception as e:
        logger.exception("GET /api/summary error")
        return err(str(e), 500)


# ============================================================
# EP-08  POST /api/sessions/start — Mulai sesi pemrosesan video
# Body: {"id_area": 1}  (opsional, tanpa id_area = semua area)
# File: multipart/form-data field "video"
# ============================================================
@app.route("/api/sessions/start", methods=["POST"])
def api_start_session():
    # Cek apakah sudah ada pemrosesan berjalan
    state = cv.get_processing_state()
    if state["is_running"]:
        return err("Pemrosesan video sedang berjalan. Hentikan dulu sebelum memulai yang baru.")

    # ── Mode 1: referensi video yang sudah di-upload (via token) ──
    video_token = request.form.get("video_token")
    if video_token:
        reg = _get_registered_video(video_token)
        if not reg:
            return err("Token video tidak ditemukan atau sudah kedaluwarsa.")
        video_path = reg["path"]
        filename   = reg["filename"]
        if not os.path.exists(video_path):
            return err("File video tidak ditemukan di server.")
        logger.info(f"[Session] Menggunakan video dari token: {video_token} → {video_path}")

    # ── Mode 2: upload file baru ──────────────────────────────────
    else:
        if "video" not in request.files:
            return err("Field 'video' (file) atau 'video_token' tidak ditemukan dalam request.")
        file = request.files["video"]
        if file.filename == "" or not allowed_file(file.filename):
            return err(f"File tidak valid. Format yang didukung: {', '.join(ALLOWED_EXTENSIONS)}")

        filename = secure_filename(file.filename)
        if not filename:
            return err("Nama file video tidak valid.")
        video_path = os.path.join(UPLOAD_FOLDER, f"{uuid.uuid4().hex}_{filename}")
        try:
            file.save(video_path)
        except OSError:
            logger.exception("Gagal menyimpan video yang diunggah")
            return err("Video tidak dapat disimpan di server.", 500)
        logger.info(f"Video disimpan: {video_path}")

    # Ambil id_area dari form data (opsional)
    id_area_raw = request.form.get("id_area")
    if id_area_raw and (not id_area_raw.isdigit() or int(id_area_raw) <= 0):
        return err("id_area harus berupa bilangan bulat positif.")
    id_area = int(id_area_raw) if id_area_raw else None

    try:
        valid, validation_error = cv.validate_video(video_path)
    except Exception:
        logger.exception("Gagal memvalidasi video yang diunggah")
        return err("Video gagal divalidasi oleh OpenCV.", 422)
    if not valid:
        return err(validation_error or "Video tidak valid.")

    try:
        result = cv.start_processing(video_path, id_area=id_area, nama_video=filename)
    except Exception as e:
        logger.exception("Gagal memulai pemrosesan video")
        return err(str(e), 500)
    if not result["ok"]:
        return err(result["error"])

    response = ok(result)
    response.status_code = 201
    return response


# ============================================================
# EP-09  POST /api/sessions/stop — Hentikan pemrosesan
# ============================================================
@app.route("/api/sessions/stop", methods=["POST"])
def api_stop_session():
    result = cv.stop_processing()
    if not result["ok"]:
        return err(result["error"])
    return ok(result)


# ============================================================
# EP-10  GET /api/sessions/status — Status pemrosesan saat ini
# ============================================================
@app.route("/api/sessions/status", methods=["GET"])
def api_session_status():
    state = cv.get_processing_state()
    return ok({
        "is_running":   state["is_running"],
        "id_sesi":      state["id_sesi"],
        "video_path":   os.path.basename(state["video_path"]) if state["video_path"] else None,
        "frame_count":  state["frame_count"],
        "total_frames": state["total_frames"],
        "progress_pct": state["progress_pct"],
        "has_frame":    state["latest_frame"] is not None,
        "stop_requested": state["stop_requested"],
        "error":        state["error"],
    })


@app.route("/api/sessions/frame", methods=["GET"])
def api_session_frame():
    frame = cv.get_latest_frame()
    if frame is None:
        return err("Frame pemrosesan belum tersedia.", 404)
    return send_file(BytesIO(frame), mimetype="image/jpeg", max_age=0)


def _generate_mjpeg_stream():
    event = cv.get_latest_frame_event()
    while True:
        state = cv.get_processing_state()
        if not state["is_running"]:
            frame = cv.get_latest_frame()
            if frame is not None:
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n' + frame + b'\r\n')
            break
        # Tunggu notifikasi frame baru dari GPU CV engine secara instan tanpa delay polling
        event.wait(timeout=0.06)
        event.clear()
        frame = cv.get_latest_frame()
        if frame is not None:
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame + b'\r\n')


@app.route("/api/sessions/stream", methods=["GET"])
def api_session_stream():
    """
    Live MJPEG video stream (25-30 FPS) untuk tampilan real-time tanpa delay polling.
    """
    return Response(
        _generate_mjpeg_stream(),
        mimetype="multipart/x-mixed-replace; boundary=frame"
    )


@app.route("/api/settings/cv", methods=["GET"])
def api_get_cv_settings():
    return ok(cv.get_cv_settings())


@app.route("/api/settings/cv", methods=["PUT"])
def api_update_cv_settings():
    body = request.get_json(silent=True) or {}
    try:
        settings = {
            "confidence": float(body["confidence"]),
            "overlap": float(body["overlap"]),
            "frame_interval": int(body["frame_interval"]),
            "consecutive_checks": int(body["consecutive_checks"]),
        }
    except (KeyError, TypeError, ValueError):
        return err("Semua parameter CV harus diisi dengan angka yang valid.")
    if not 0.05 <= settings["confidence"] <= 1:
        return err("Confidence harus antara 0.05 dan 1.")
    if not 0.01 <= settings["overlap"] <= 1:
        return err("Ambang irisan harus antara 0.01 dan 1.")
    if not 1 <= settings["frame_interval"] <= 300:
        return err("Interval pemrosesan frame harus antara 1 dan 300.")
    if not 1 <= settings["consecutive_checks"] <= 30:
        return err("Pemeriksaan berturut-turut harus antara 1 dan 30.")
    cv.set_cv_settings(settings)
    return ok(settings)


# ============================================================
# EP-11  GET /api/sessions — Daftar sesi terakhir
# ============================================================
@app.route("/api/sessions", methods=["GET"])
def api_get_sessions():
    try:
        limit = min(max(int(request.args.get("limit", 10)), 1), 100)
        sessions = db.get_session_list(limit)
        return ok(sessions)
    except Exception as e:
        logger.exception("GET /api/sessions error")
        return err(str(e), 500)


# ============================================================
# Health check
# ============================================================
@app.route("/api/health", methods=["GET"])
def api_health():
    try:
        summary = db.get_stats_summary()
        return ok({"db": "connected", "summary": summary})
    except Exception as e:
        return jsonify({"status": "error", "db": "disconnected", "detail": str(e)}), 503


# ============================================================
# ═══════════════════ ENDPOINT BARU v3 ════════════════════════
# Mendukung alur dinamis: Upload → OCR → Area → Slot → Proses
# ============================================================

# ── V1: POST /api/videos/upload — Upload & simpan video ──────
@app.route("/api/videos/upload", methods=["POST"])
def api_upload_video():
    """
    Upload video dan simpan di server. Kembalikan token unik
    yang digunakan oleh endpoint OCR dan sessions/start.
    """
    if "video" not in request.files:
        return err("Field 'video' (file) tidak ditemukan dalam request.")
    file = request.files["video"]
    if not file.filename or not allowed_file(file.filename):
        return err(f"Format video tidak didukung. Gunakan: {', '.join(ALLOWED_EXTENSIONS)}")

    filename = secure_filename(file.filename)
    if not filename:
        return err("Nama file video tidak valid.")

    token     = uuid.uuid4().hex
    save_name = f"{token}_{filename}"
    video_path = os.path.join(UPLOAD_FOLDER, save_name)

    try:
        file.save(video_path)
    except OSError:
        logger.exception("Gagal menyimpan video yang diunggah")
        return err("Video tidak dapat disimpan di server.", 500)

    # Ambil metadata video
    import cv2 as _cv2
    cap = _cv2.VideoCapture(video_path)
    meta: dict = {}
    if cap.isOpened():
        meta = {
            "duration": round(cap.get(_cv2.CAP_PROP_FRAME_COUNT) / max(cap.get(_cv2.CAP_PROP_FPS), 1), 2),
            "fps":      round(cap.get(_cv2.CAP_PROP_FPS), 2),
            "width":    int(cap.get(_cv2.CAP_PROP_FRAME_WIDTH)),
            "height":   int(cap.get(_cv2.CAP_PROP_FRAME_HEIGHT)),
            "frames":   int(cap.get(_cv2.CAP_PROP_FRAME_COUNT)),
        }
        cap.release()

    _register_video(token, video_path, filename, meta)
    logger.info(f"[Upload] Video disimpan: {video_path} | token={token}")

    return ok({
        "token":    token,
        "filename": filename,
        "size_mb":  round(os.path.getsize(video_path) / 1024 / 1024, 2),
        **meta,
    }), 201


# ── V2: POST /api/videos/<token>/ocr — Analisis OCR ──────────
@app.route("/api/videos/<token>/ocr", methods=["POST"])
def api_ocr_video(token: str):
    """
    Jalankan OCR pada video yang sudah di-upload (via token).
    Kembalikan kandidat lantai & blok, serta frame terbaik.
    """
    info = _get_registered_video(token)
    if not info:
        return err("Token video tidak ditemukan atau sudah kedaluwarsa.", 404)

    video_path = info["path"]
    if not os.path.exists(video_path):
        return err("File video tidak ditemukan di server.", 404)

    body      = request.get_json(silent=True) or {}
    n_frames  = int(body.get("n_frames", OCR_N_FRAMES))
    n_frames  = max(3, min(n_frames, 20))

    logger.info(f"[OCR] Mulai analisis: token={token} | {n_frames} frame")
    result = ocr.analyze_video(
        video_path,
        languages=OCR_LANGUAGES,
        gpu=OCR_GPU,
        n_frames=n_frames,
    )
    logger.info(
        f"[OCR] Selesai: lantai={[c['value'] for c in result['lantai_candidates'][:3]]} "
        f"blok={[c['value'] for c in result['blok_candidates'][:3]]}"
    )
    return ok(result)


# ── V3: GET /api/videos/<token>/frame — Ambil frame ──────────
@app.route("/api/videos/<token>/frame", methods=["GET"])
def api_video_frame(token: str):
    """Kembalikan satu frame dari video yang sudah di-upload (JPEG)."""
    info = _get_registered_video(token)
    if not info:
        return err("Token video tidak ditemukan.", 404)
    frame_idx = int(request.args.get("idx", 0))
    time_arg = request.args.get("time") or request.args.get("t")
    time_sec = None
    if time_arg is not None:
        try:
            time_sec = float(time_arg)
        except (ValueError, TypeError):
            time_sec = None

    b64 = ocr.get_video_frame_b64(info["path"], frame_idx=frame_idx, time_sec=time_sec)
    if not b64:
        return err("Frame tidak dapat diambil.", 404)
    import base64
    jpeg_bytes = base64.b64decode(b64)
    return send_file(BytesIO(jpeg_bytes), mimetype="image/jpeg", max_age=0)


# ── V4: POST /api/videos/<token>/auto-detect-slots — Deteksi Slot Otomatis AI ──
@app.route("/api/videos/<token>/auto-detect-slots", methods=["POST"])
def api_auto_detect_slots(token: str):
    """
    Deteksi cerdas otomatis menggunakan YOLO11 untuk memetakan slot parkir
    (mobil terparkir = slot terisi, celah kosong = slot kosong).
    """
    info = _get_registered_video(token)
    if not info:
        return err("Token video tidak ditemukan.", 404)

    body = request.get_json(silent=True) or {}
    prefix = body.get("prefix", "P-")
    id_area = body.get("id_area")
    timestamp_arg = body.get("timestamp")
    timestamp = None
    if timestamp_arg is not None:
        try:
            timestamp = float(timestamp_arg)
        except (ValueError, TypeError):
            timestamp = None

    try:
        slots = cv.auto_detect_parking_slots(info["path"], prefix=prefix, timestamp=timestamp)
        if id_area:
            db_slots = [
                {
                    "nomor_slot": s["nomor_slot"],
                    "koordinat_poligon": s["points"],
                    "status_terkini": s["status"],
                }
                for s in slots
            ]
            db.create_slots_batch(int(id_area), db_slots)

        terisi = sum(1 for s in slots if s["status"] == "terisi")
        kosong = sum(1 for s in slots if s["status"] == "kosong")

        return ok({
            "slots": slots,
            "total": len(slots),
            "terisi": terisi,
            "kosong": kosong,
        })
    except Exception as e:
        logger.exception("Gagal deteksi otomatis slot parkir")
        return err(f"Gagal mendeteksi slot otomatis: {str(e)}", 500)



# ── A1: POST /api/areas/dynamic — Buat area parkir baru ──────
@app.route("/api/areas/dynamic", methods=["POST"])
def api_create_dynamic_area():
    """
    Buat area parkir baru secara dinamis berdasarkan identitas
    yang telah dikonfirmasi pengelola (dari OCR atau input manual).
    """
    body = request.get_json(silent=True) or {}
    nama_area = (body.get("nama_area") or "").strip()
    lantai    = (body.get("lantai") or "").strip()
    blok      = (body.get("blok") or "").strip()

    if not nama_area or not lantai or not blok:
        return err("nama_area, lantai, dan blok harus diisi.")

    try:
        id_area = db.create_dynamic_area(
            nama_area  = nama_area,
            lantai     = lantai,
            blok       = blok,
            kapasitas  = int(body.get("kapasitas", 0)),
            deskripsi  = body.get("deskripsi"),
            ocr_result = body.get("ocr_result"),
            video_name = body.get("video_name"),
        )
        area = db.get_area_by_id(id_area)
        return ok(area), 201
    except Exception as e:
        logger.exception("POST /api/areas/dynamic error")
        return err(str(e), 500)


# ── S1: POST /api/areas/<id>/slots/batch — Buat slot batch ───
@app.route("/api/areas/<int:id_area>/slots/batch", methods=["POST"])
def api_create_slots_batch(id_area: int):
    """
    Buat banyak slot sekaligus untuk area tertentu.
    Body: { "slots": [{ "nomor_slot": "A1-01", "koordinat_poligon": [[x,y],...] }] }
    """
    body = request.get_json(silent=True) or {}
    slots = body.get("slots")
    if not isinstance(slots, list) or not slots:
        return err("'slots' harus berupa array yang tidak kosong.")

    # Validasi setiap slot
    for i, s in enumerate(slots):
        if not isinstance(s, dict) or not s.get("nomor_slot"):
            return err(f"Slot ke-{i+1} tidak valid: 'nomor_slot' harus diisi.")
        polygon = s.get("koordinat_poligon")
        if polygon is not None:
            if not isinstance(polygon, list) or len(polygon) < 3:
                return err(f"Slot ke-{i+1}: koordinat_poligon harus minimal 3 titik.")

    try:
        created = db.create_slots_batch(id_area, slots)
        return ok({"created": created, "count": len(created)}), 201
    except Exception as e:
        logger.exception("POST /api/areas/%s/slots/batch error", id_area)
        return err(str(e), 500)


# ── S2: DELETE /api/areas/<id>/slots — Reset slot area ───────
@app.route("/api/areas/<int:id_area>/slots", methods=["DELETE"])
def api_delete_area_slots(id_area: int):
    """Hapus semua slot dalam area untuk memulai konfigurasi ulang."""
    try:
        count = db.delete_area_slots(id_area)
        return ok({"deleted": count})
    except Exception as e:
        logger.exception("DELETE /api/areas/%s/slots error", id_area)
        return err(str(e), 500)


# ── OCR Status: GET /api/ocr/status ──────────────────────────
@app.route("/api/ocr/status", methods=["GET"])
def api_ocr_status():
    """Periksa apakah EasyOCR tersedia di server."""
    return ok({
        "available": ocr.is_available(),
        "engine":    "easyocr" if ocr.is_available() else "none",
    })


@app.errorhandler(413)
def api_file_too_large(_error):
    return err("Ukuran video melebihi batas 500 MB.", 413)


# ─── Entry Point ─────────────────────────────────────────────
atexit.register(cv.shutdown_processing)

if __name__ == "__main__":
    logger.info(f"Menjalankan Smart Parking Backend di port {FLASK_PORT}")
    app.run(host="0.0.0.0", port=FLASK_PORT, debug=FLASK_DEBUG, threaded=True)
