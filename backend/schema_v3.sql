-- ============================================================
-- schema_v3.sql — Migrasi Additive untuk Alur Dinamis
-- Smart Parking Pakuwon Mall Jogja
--
-- Jalankan pada database yang SUDAH ADA:
--   mysql -u root -p smart_parking_db < backend\schema_v3.sql
--
-- Migrasi ini bersifat additive: tidak menghapus data lama,
-- hanya menambah kolom baru yang dibutuhkan alur video dinamis.
-- ============================================================

USE smart_parking_db;

-- ── Tambahan kolom pada area_parkir ──────────────────────────
-- Mendukung identitas dinamis dari OCR (lantai, blok, ocr_result)
ALTER TABLE area_parkir
  ADD COLUMN IF NOT EXISTS lantai              VARCHAR(50)  NULL COMMENT 'Lantai parkir (GF, L1, L2, dst.)'           AFTER deskripsi,
  ADD COLUMN IF NOT EXISTS blok                VARCHAR(50)  NULL COMMENT 'Blok/zona parkir (A, B, A1, B2, dst.)'       AFTER lantai,
  ADD COLUMN IF NOT EXISTS ocr_result          JSON         NULL COMMENT 'Hasil mentah identifikasi OCR'               AFTER blok,
  ADD COLUMN IF NOT EXISTS dibuat_dari_video   VARCHAR(255) NULL COMMENT 'Nama file video sumber konfigurasi slot'     AFTER ocr_result;

-- ── Tambahan kolom pada sesi_pemrosesan ──────────────────────
-- Menyimpan path video di server agar bisa dipakai ulang tanpa re-upload
ALTER TABLE sesi_pemrosesan
  ADD COLUMN IF NOT EXISTS video_path_saved    VARCHAR(500) NULL COMMENT 'Path file video yang tersimpan di server'    AFTER nama_file_video;

-- ── Verifikasi ───────────────────────────────────────────────
SELECT
  'area_parkir' AS tabel,
  COLUMN_NAME,
  DATA_TYPE,
  IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = 'smart_parking_db'
  AND TABLE_NAME   = 'area_parkir'
  AND COLUMN_NAME IN ('lantai', 'blok', 'ocr_result', 'dibuat_dari_video')
UNION ALL
SELECT
  'sesi_pemrosesan',
  COLUMN_NAME,
  DATA_TYPE,
  IS_NULLABLE
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = 'smart_parking_db'
  AND TABLE_NAME   = 'sesi_pemrosesan'
  AND COLUMN_NAME  = 'video_path_saved';

