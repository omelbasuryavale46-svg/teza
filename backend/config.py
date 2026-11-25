"""
config.py — Konfigurasi aplikasi Smart Parking
Baca dari environment variables (.env) atau gunakan nilai default.
"""
import os
from dotenv import load_dotenv

# Muat file .env jika ada
load_dotenv()

# ─── Database MySQL ───────────────────────────────────────────
DB_HOST     = os.getenv("DB_HOST",     "localhost")
DB_PORT     = int(os.getenv("DB_PORT", "3306"))
DB_USER     = os.getenv("DB_USER",     "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_NAME     = os.getenv("DB_NAME",     "smart_parking_db")

# ─── Computer Vision ─────────────────────────────────────────
YOLO_MODEL         = os.getenv("YOLO_MODEL",         "yolo11s.pt")
CONF_THRESHOLD     = float(os.getenv("CONF_THRESHOLD",     "0.25"))
OVERLAP_THRESHOLD  = float(os.getenv("OVERLAP_THRESHOLD",  "0.35"))
N_FRAME_SKIP       = int(os.getenv("N_FRAME_SKIP",         "5"))
K_CONSISTENCY      = int(os.getenv("K_CONSISTENCY",        "3"))

if not 0.05 <= CONF_THRESHOLD <= 1:
	raise ValueError("CONF_THRESHOLD harus antara 0.05 dan 1.")
if not 0.01 <= OVERLAP_THRESHOLD <= 1:
	raise ValueError("OVERLAP_THRESHOLD harus antara 0.01 dan 1.")
if not 1 <= N_FRAME_SKIP <= 300:
	raise ValueError("N_FRAME_SKIP harus antara 1 dan 300.")
if not 1 <= K_CONSISTENCY <= 30:
	raise ValueError("K_CONSISTENCY harus antara 1 dan 30.")

# Kelas kendaraan di COCO dataset yang relevan:
# 2=car, 3=motorcycle, 5=bus, 7=truck
VEHICLE_CLASS_IDS  = [2, 3, 5, 7]

# ─── OCR Engine (EasyOCR) ────────────────────────────────────
# Atur OCR_ENGINE=none jika EasyOCR tidak tersedia / tidak ingin dipakai.
OCR_ENGINE    = os.getenv("OCR_ENGINE",    "easyocr")        # "easyocr" | "none"
OCR_GPU       = os.getenv("OCR_GPU",       "false").lower() == "true"
OCR_LANGUAGES = [l.strip() for l in os.getenv("OCR_LANGUAGES", "en").split(",") if l.strip()]
OCR_N_FRAMES  = int(os.getenv("OCR_N_FRAMES", "8"))          # frame yang dianalisis per video

# ─── Flask ──────────────────────────────────────────────────
FLASK_PORT  = int(os.getenv("FLASK_PORT", "5000"))
FLASK_DEBUG = os.getenv("FLASK_DEBUG", "true").lower() == "true"
