"""
ocr_processor.py — Modul OCR Cerdas untuk Smart Parking Pakuwon Mall Jogja
Membaca kode tiang/pilar parkir (blok & lantai) dari video rekaman menggunakan EasyOCR + OpenCV.

Fitur Utama:
  1. Ekstrak multi-frame cerdas dari berbagai durasi video (prioritas frame tidak buram).
  2. Preprocessing OpenCV (CLAHE, Bilateral Denoising, Unsharp Sharpening, Binarization).
  3. Deteksi tiang/pilar dan crop khusus pada area tulisan/pelat penanda.
  4. Disambiguasi karakter (misal: 'Bl'/'BI' -> 'B1', 'D2O' -> 'D20', 'B2i' -> 'B2').
  5. Pengelompokan & voting konsistensi multi-frame dengan skor keyakinan (confidence).
  6. Bukti visual lengkap: Frame beranotasi tiang, crop tiang, dan crop tulisan resolusi tinggi.
"""
import cv2
import re
import logging
import base64
import threading
import numpy as np
from typing import Optional

logger = logging.getLogger(__name__)

# ─── EasyOCR Loader ──────────────────────────────────────────
try:
    import easyocr as _easyocr
    _EASYOCR_AVAILABLE = True
except ImportError:
    _easyocr = None
    _EASYOCR_AVAILABLE = False
    logger.warning(
        "[OCR] EasyOCR belum terinstal di environment. "
        "Jalankan: pip install easyocr"
    )

import torch
_ocr_lock   = threading.Lock()
_ocr_reader = None   # dimuat sekali, dipakai ulang


def _get_reader(languages: list[str] | None = None, gpu: bool | None = None):
    global _ocr_reader
    if not _EASYOCR_AVAILABLE:
        return None
    use_gpu = torch.cuda.is_available() if gpu is None else gpu
    with _ocr_lock:
        if _ocr_reader is None:
            # Gunakan bahasa Inggris ('en') untuk kombinasi huruf-angka kode tiang
            langs = ['en'] if not languages else languages
            dev_str = f"GPU ({torch.cuda.get_device_name(0)})" if use_gpu else "CPU"
            logger.info(f"[OCR] Menginisialisasi EasyOCR reader pada {dev_str} (bahasa: {langs})...")
            _ocr_reader = _easyocr.Reader(langs, gpu=use_gpu, verbose=False)
            logger.info("[OCR] EasyOCR reader berhasil dimuat dan siap digunakan.")
    return _ocr_reader


# ─── Disambiguasi & Heuristik Kode Tiang Parkir ───────────────
# Pola lantai parkir mall (Pakuwon Mall Jogja)
_LANTAI_PATTERNS: list[tuple[re.Pattern, Optional[str]]] = [
    (re.compile(r'\b(GF|GROUND[\s\-]?FLOOR?)\b',             re.I), 'Ground Floor'),
    (re.compile(r'\b(LG|LOWER[\s\-]?GROUND)\b',              re.I), 'Lower Ground'),
    (re.compile(r'\b(UG|UPPER[\s\-]?GROUND)\b',              re.I), 'Upper Ground'),
    (re.compile(r'\b(RF|ROOF[\s\-]?TOP?|ROOFTOP)\b',         re.I), 'Rooftop'),
    (re.compile(r'\b(?:LEVEL|LT|LANTAI)[\s\-]?([0-9]+)\b',   re.I), None),
    (re.compile(r'\bL([0-9]+)\b',                            re.I), None),
    (re.compile(r'\b(?:BASEMENT)[\s\-]?([0-9]+)\b',          re.I), None),
]

_COMMON_EXCLUDE = {
    'NO', 'ID', 'OK', 'HP', 'CC', 'PC', 'THE', 'AND', 'FOR', 'ARE',
    'NOT', 'TO', 'IN', 'OF', 'DAN', 'DI', 'KE', 'YA', 'INI', 'ITU',
    'EXIT', 'IN', 'OUT', 'MASUK', 'KELUAR', 'MAX', 'MIN', 'KM',
}


def clean_and_disambiguate_text(raw_text: str) -> str:
    """
    Perbaiki salah baca OCR karakter serupa pada kode tiang parkir.
    Contoh:
      - 'Bl' / 'BI' / 'B!' -> 'B1'
      - 'Al' / 'AI' -> 'A1'
      - 'D2O' -> 'D20'
      - 'B2i' / 'B2(-' -> 'B2'
      - 'E1q' / 'E1?' -> 'E19'
    """
    t = raw_text.strip()
    # Bersihkan simbol/tanda baca asing di tepi
    t = re.sub(r'^[^\w]+|[^\w]+$', '', t)

    # 1. Huruf + 'l' / 'I' / '|' / '!' -> Digit '1' (misal: Bl -> B1, AI -> A1)
    m1 = re.match(r'^([A-Z])([lI|!1])$', t)
    if m1:
        return f"{m1.group(1)}1"

    # 2. Huruf + digit tunggal + noise huruf kecil (misal: B2i -> B2, A3a -> A3)
    m2 = re.match(r'^([A-Z]\d)[a-z\(\)\-\;\?\:]+$', t)
    if m2:
        return m2.group(1)

    # 3. Huruf + digit berakhiran 'O' -> '0' (misal: D2O -> D20, E2O -> E20)
    m3 = re.match(r'^([A-Z]\d*)O$', t)
    if m3:
        return f"{m3.group(1)}0"

    # 4. Huruf + '1' + 'q' -> '19' (misal: E1q -> E19)
    m4 = re.match(r'^([A-Z])1q$', t)
    if m4:
        return f"{m4.group(1)}19"

    return t


def parse_parking_identifiers(text: str) -> tuple[Optional[str], Optional[str]]:
    """
    Ekstrak kandidat (Lantai, Blok) dari teks yang telah dibersihkan.
    """
    cleaned = clean_and_disambiguate_text(text).upper()
    if not cleaned or cleaned in _COMMON_EXCLUDE:
        return None, None

    lantai_found: Optional[str] = None
    blok_found:   Optional[str] = None

    # Periksa kecocokan Lantai
    for pattern, fixed_label in _LANTAI_PATTERNS:
        m = pattern.search(cleaned)
        if m:
            if fixed_label:
                lantai_found = fixed_label
            else:
                num = m.group(1)
                full = m.group(0).upper()
                if 'BASEMENT' in full:
                    lantai_found = f"Basement {num}"
                else:
                    lantai_found = f"Level {num}"
            break

    # Periksa kecocokan Blok (Pola standar: 1-2 huruf kapital + 1-2 digit)
    # Contoh: A1, B1, B2, C1, D20, E19, GF-A
    blok_match = re.search(r'\b([A-Z]{1,2}\d{1,2})\b', cleaned)
    if blok_match:
        candidate = blok_match.group(1)
        if candidate not in _COMMON_EXCLUDE:
            blok_found = candidate
    elif not lantai_found and re.match(r'^[A-Z]\d?$', cleaned):
        if cleaned not in _COMMON_EXCLUDE:
            blok_found = cleaned

    return lantai_found, blok_found


# ─── Ekstraksi & Pra-Pemrosesan Citra ─────────────────────────
def _get_blur_score(image: np.ndarray) -> float:
    """Hitung tingkat ketajaman frame dengan varians Laplacian."""
    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _extract_smart_frames(video_path: str, n_frames: int = 10) -> list[tuple[int, np.ndarray, float]]:
    """
    Ambil frame dari rentang video secara merata, kemudian urutkan
    berdasarkan ketajaman frame (hindari frame buram).
    """
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return []
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total <= 0:
        cap.release()
        return []

    # Ambil sampel dari 8% s/d 92% durasi video
    start = max(0, int(total * 0.08))
    end   = min(total - 1, int(total * 0.92))
    n     = max(3, n_frames)

    indices = [int(start + (end - start) * i / (n - 1)) for i in range(n)]
    extracted: list[tuple[int, np.ndarray, float]] = []

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ret, frame = cap.read()
        if ret and frame is not None and frame.size > 0:
            score = _get_blur_score(frame)
            extracted.append((idx, frame, score))

    cap.release()
    # Urutkan dari frame yang paling tajam
    extracted.sort(key=lambda x: x[2], reverse=True)
    return extracted


def preprocess_image_variants(image: np.ndarray) -> list[tuple[str, np.ndarray]]:
    """
    Hasilkan beberapa varian gambar untuk meningkatkan akurasi OCR:
      1. Original (standar)
      2. CLAHE (Contrast Limited Adaptive Histogram Equalization)
      3. Denoised + Unsharp Masking
      4. Otsu Adaptive Binarization
    """
    variants: list[tuple[str, np.ndarray]] = [("original", image)]

    if len(image.shape) == 3:
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        gray = image.copy()

    # Varian 2: CLAHE untuk meningkatkan kontras lokal di area tiang
    try:
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        clahe_img = clahe.apply(gray)
        variants.append(("clahe", clahe_img))
    except Exception:
        pass

    # Varian 3: Denoise + Unsharp Masking untuk mempertegas tulisan
    try:
        denoised = cv2.bilateralFilter(gray, 7, 50, 50)
        gaussian = cv2.GaussianBlur(denoised, (0, 0), 2.0)
        sharpened = cv2.addWeighted(denoised, 1.5, gaussian, -0.5, 0)
        variants.append(("sharpened", sharpened))
    except Exception:
        pass

    # Varian 4: Otsu Binarization (teks cat / pelat berlatar kontras)
    try:
        _, binarized = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        variants.append(("otsu", binarized))
    except Exception:
        pass

    return variants


def _encode_jpeg_b64(image: np.ndarray, quality: int = 80) -> str:
    """Encode citra OpenCV ke string base64 JPEG."""
    if image is None or image.size == 0:
        return ""
    ok, buf = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if ok:
        return base64.b64encode(buf.tobytes()).decode('utf-8')
    return ""


# ─── Deteksi Geometris Tiang & Visual Annotations ─────────────
def detect_and_crop_pillar(
    frame: np.ndarray,
    text_bbox: list,
    label: str,
    confidence: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Menganalisis posisi teks penanda tiang, mengestimasi area tiang struktural,
    serta menghasilkan:
      1. annotated_frame : Frame utuh dengan kotak hijau penanda tiang & cyan penanda kode.
      2. pillar_crop     : Crop visual bagian tiang vertikal.
      3. text_crop       : Zoom-in crop khusus pada tulisan kode tiang.
    """
    h, w = frame.shape[:2]

    # Koordinat bounding box teks
    pts = np.array(text_bbox, dtype=np.int32)
    tx1 = max(0, int(np.min(pts[:, 0])))
    ty1 = max(0, int(np.min(pts[:, 1])))
    tx2 = min(w, int(np.max(pts[:, 0])))
    ty2 = min(h, int(np.max(pts[:, 1])))

    tw = tx2 - tx1
    th = ty2 - ty1

    # 1. Text Crop (zoom-in pelat/tulisan dengan sedikit padding)
    pad_x = max(10, int(tw * 0.2))
    pad_y = max(8, int(th * 0.25))
    t_crop_x1 = max(0, tx1 - pad_x)
    t_crop_y1 = max(0, ty1 - pad_y)
    t_crop_x2 = min(w, tx2 + pad_x)
    t_crop_y2 = min(h, ty2 + pad_y)
    text_crop = frame[t_crop_y1:t_crop_y2, t_crop_x1:t_crop_x2].copy()

    # 2. Pillar Structural Estimate: Tiang berbentuk vertikal memanjang ke atas dan bawah
    pill_pad_x = max(25, int(tw * 1.2))
    pill_x1 = max(0, tx1 - pill_pad_x)
    pill_x2 = min(w, tx2 + pill_pad_x)
    pill_y1 = max(0, ty1 - int(th * 2.8))
    pill_y2 = min(h, ty2 + int(th * 4.5))

    pillar_crop = frame[pill_y1:pill_y2, pill_x1:pill_x2].copy()

    # 3. Anotasi pada frame utuh
    annotated = frame.copy()

    # Kotak Tiang (Hijau Emerald #10B981)
    cv2.rectangle(annotated, (pill_x1, pill_y1), (pill_x2, pill_y2), (129, 185, 16), 3)

    # Banner Tiang di atas kotak tiang
    banner_y = max(25, pill_y1 - 6)
    cv2.rectangle(
        annotated,
        (pill_x1, max(0, pill_y1 - 28)),
        (min(w, pill_x1 + 160), pill_y1),
        (129, 185, 16),
        -1
    )
    cv2.putText(
        annotated,
        "TIANG PARKIR",
        (pill_x1 + 6, max(18, pill_y1 - 8)),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (255, 255, 255),
        2,
        cv2.LINE_AA,
    )

    # Kotak Teks Penanda (Cyan Terang #06B6D4)
    cv2.rectangle(annotated, (tx1 - 4, ty1 - 4), (tx2 + 4, ty2 + 4), (212, 182, 6), 2)

    # Label Teks Kode & Keyakinan
    badge_text = f"{label} ({int(confidence * 100)}%)"
    (badge_w, badge_h), _ = cv2.getTextSize(badge_text, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 2)
    badge_y1 = min(h - 10, ty2 + 24)
    cv2.rectangle(
        annotated,
        (tx1 - 4, ty2 + 4),
        (tx1 + badge_w + 12, badge_y1),
        (0, 0, 0),
        -1
    )
    cv2.putText(
        annotated,
        badge_text,
        (tx1 + 2, badge_y1 - 6),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (0, 255, 255),
        2,
        cv2.LINE_AA,
    )

    return annotated, pillar_crop, text_crop


# ─── Fungsi Utama Analisis Video OCR ─────────────────────────
def analyze_video(
    video_path: str,
    languages: list[str] | None = None,
    gpu: bool | None = None,
    n_frames: int = 10,
) -> dict:
    """
    Ekstrak frame video, lakukan pencarian tiang parkir dan teks kode
    menggunakan EasyOCR dengan pra-pemrosesan OpenCV.
    """
    result: dict = {
        "ocr_available":         _EASYOCR_AVAILABLE,
        "status":                "not_found",  # 'success' | 'uncertain' | 'not_found' | 'error'
        "status_message":        "",
        "lantai_candidates":     [],
        "blok_candidates":       [],
        "best_frame_b64":        "",   # Annotated frame
        "best_frame_orig_b64":   "",   # Clean original frame
        "pillar_crop_b64":       "",   # Crop bagian tiang
        "text_crop_b64":         "",   # Crop bagian tulisan tiang
        "best_frame_idx":        0,
        "best_text":             "",
        "best_confidence":       0.0,
        "raw_texts":             [],
        "error":                 None,
    }

    if not _EASYOCR_AVAILABLE:
        result["status"] = "error"
        result["status_message"] = "Modul EasyOCR belum terinstal di server Python."
        result["error"] = "EasyOCR tidak tersedia. Instalasi diperlukan."
        return result

    try:
        reader = _get_reader(languages, gpu)
        if reader is None:
            result["status"] = "error"
            result["status_message"] = "Gagal memuat EasyOCR reader model."
            result["error"] = "Reader model tidak dapat diinisialisasi."
            return result

        frames_data = _extract_smart_frames(video_path, n_frames=n_frames)
        if not frames_data:
            result["status"] = "error"
            result["status_message"] = "File video tidak dapat dibuka atau tidak memiliki frame."
            result["error"] = "Tidak ada frame yang dapat diekstrak dari video."
            return result

        # Inisialisasi fallback frame visual (gunakan frame paling tajam)
        best_sharp_idx, fallback_frame, _ = frames_data[0]
        result["best_frame_orig_b64"] = _encode_jpeg_b64(fallback_frame, quality=75)
        result["best_frame_b64"]      = result["best_frame_orig_b64"]
        result["best_frame_idx"]      = best_sharp_idx

        lantai_hits: dict[str, list[dict]] = {}
        blok_hits:   dict[str, list[dict]] = {}
        all_raw_texts: list[str]           = []

        best_detection_info: dict | None = None
        highest_conf = 0.0

        for frame_idx, frame, _blur in frames_data:
            h, w = frame.shape[:2]
            # Skala frame jika terlalu besar agar OCR efisien
            scale = min(1.0, 960 / max(w, h, 1))
            work_frame = cv2.resize(frame, (int(w * scale), int(h * scale))) if scale < 1.0 else frame

            # Coba membaca frame utama
            try:
                detections = reader.readtext(work_frame, detail=1, paragraph=False)
            except Exception as e:
                logger.warning(f"[OCR] Error EasyOCR frame {frame_idx}: {e}")
                continue

            # Jika tidak ada deteksi sama sekali, coba varian CLAHE
            if not detections:
                variants = preprocess_image_variants(work_frame)
                for _vname, vimg in variants[1:]:
                    try:
                        v_dets = reader.readtext(vimg, detail=1, paragraph=False)
                        if v_dets:
                            detections = v_dets
                            break
                    except Exception:
                        pass

            for bbox, text, conf in detections:
                raw_text = text.strip()
                if not raw_text or len(raw_text) < 2:
                    continue

                all_raw_texts.append(raw_text)
                conf_val = float(conf)

                # Sesuaikan koordinat bbox jika sebelumnya di-resize
                orig_bbox = []
                for pt in bbox:
                    ox = int(pt[0] / scale)
                    oy = int(pt[1] / scale)
                    orig_bbox.append([ox, oy])

                # Parse kemungkinan kode tiang (Lantai & Blok)
                lantai_cand, blok_cand = parse_parking_identifiers(raw_text)

                det_entry = {
                    "raw": raw_text,
                    "confidence": conf_val,
                    "frame_idx": frame_idx,
                }

                if lantai_cand:
                    lantai_hits.setdefault(lantai_cand, []).append(det_entry)
                if blok_cand:
                    blok_hits.setdefault(blok_cand, []).append(det_entry)

                # Lacak deteksi kode tiang terbaik untuk bukti visual
                if (blok_cand or lantai_cand) and conf_val > highest_conf:
                    highest_conf = conf_val
                    best_label = blok_cand if blok_cand else (lantai_cand or raw_text)
                    best_detection_info = {
                        "frame": frame,
                        "frame_idx": frame_idx,
                        "bbox": orig_bbox,
                        "label": best_label,
                        "confidence": conf_val,
                        "text": raw_text,
                    }

        result["raw_texts"] = sorted(set(all_raw_texts))

        # ─── Bentuk Bukti Visual Beranotasi & Crop ────────────────
        if best_detection_info:
            b_frame = best_detection_info["frame"]
            b_idx   = best_detection_info["frame_idx"]
            b_bbox  = best_detection_info["bbox"]
            b_label = best_detection_info["label"]
            b_conf  = best_detection_info["confidence"]

            annotated_frame, pillar_crop, text_crop = detect_and_crop_pillar(
                b_frame, b_bbox, b_label, b_conf
            )

            result["best_frame_b64"]      = _encode_jpeg_b64(annotated_frame, quality=80)
            result["best_frame_orig_b64"] = _encode_jpeg_b64(b_frame, quality=80)
            result["pillar_crop_b64"]     = _encode_jpeg_b64(pillar_crop, quality=85)
            result["text_crop_b64"]       = _encode_jpeg_b64(text_crop, quality=90)
            result["best_frame_idx"]      = b_idx
            result["best_text"]           = best_label
            result["best_confidence"]     = round(b_conf, 3)

        # ─── Agregasi Kandidat Lantai & Blok ───────────────────────
        lantai_results = []
        for lantai, entries in lantai_hits.items():
            confs = [e["confidence"] for e in entries]
            best_e = max(entries, key=lambda x: x["confidence"])
            lantai_results.append({
                "value": lantai,
                "count": len(entries),
                "confidence": round(sum(confs) / len(confs), 3),
                "frame_idx": best_e["frame_idx"],
                "source_text": best_e["raw"],
            })
        result["lantai_candidates"] = sorted(lantai_results, key=lambda x: (-x["count"], -x["confidence"]))

        blok_results = []
        for blok, entries in blok_hits.items():
            confs = [e["confidence"] for e in entries]
            best_e = max(entries, key=lambda x: x["confidence"])
            blok_results.append({
                "value": blok,
                "count": len(entries),
                "confidence": round(sum(confs) / len(confs), 3),
                "frame_idx": best_e["frame_idx"],
                "source_text": best_e["raw"],
            })
        result["blok_candidates"] = sorted(blok_results, key=lambda x: (-x["count"], -x["confidence"]))

        # ─── Klasifikasi Status Akhir ──────────────────────────────
        has_blok = len(result["blok_candidates"]) > 0
        has_lantai = len(result["lantai_candidates"]) > 0

        if (has_blok or has_lantai) and highest_conf >= 0.50:
            result["status"] = "success"
            found_summary = []
            if has_lantai:
                found_summary.append(f"Lantai '{result['lantai_candidates'][0]['value']}'")
            if has_blok:
                found_summary.append(f"Blok '{result['blok_candidates'][0]['value']}'")
            result["status_message"] = (
                f"Berhasil mengenali penanda tiang parkir: {' dan '.join(found_summary)} "
                f"dengan tingkat keyakinan {int(highest_conf * 100)}%."
            )
        elif (has_blok or has_lantai) and highest_conf < 0.50:
            result["status"] = "uncertain"
            result["status_message"] = (
                f"Hasil identifikasi belum meyakinkan (keyakinan {int(highest_conf * 100)}%). "
                "Silakan periksa atau koreksi secara manual sebelum melanjutkan."
            )
        else:
            result["status"] = "not_found"
            result["status_message"] = (
                "Tidak ditemukan penanda kode tiang yang jelas pada frame acuan video ini. "
                "Pengelola dapat mengisi Lantai dan Blok secara manual."
            )

    except Exception as exc:
        logger.exception(f"[OCR] Terjadi kesalahan saat menganalisis video: {exc}")
        result["status"] = "error"
        result["status_message"] = f"Kesalahan internal saat analisis OCR: {str(exc)}"
        result["error"] = str(exc)

    return result


def is_available() -> bool:
    """Periksa ketersediaan EasyOCR."""
    return _EASYOCR_AVAILABLE


def get_video_frame_b64(
    video_path: str,
    frame_idx: int = 0,
    time_sec: float | None = None,
    quality: int = 80,
) -> str:
    """Ambil satu frame dari video berdasarkan indeks frame atau timestamp detik dan encode ke base64 JPEG."""
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return ""
    try:
        if time_sec is not None and time_sec > 0:
            cap.set(cv2.CAP_PROP_POS_MSEC, time_sec * 1000.0)
        elif frame_idx > 0:
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
        ret, frame = cap.read()
        if not ret or frame is None or frame.size == 0:
            return ""
        return _encode_jpeg_b64(frame, quality=quality)
    finally:
        cap.release()

