-- ============================================================
-- schema.sql — DDL untuk Smart Parking Database
-- Jalankan sekali: mysql -u root -p < schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS smart_parking_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_parking_db;

-- ── Tabel area_parkir ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS area_parkir (
    id_area         INT AUTO_INCREMENT PRIMARY KEY,
    nama_area       VARCHAR(100)  NOT NULL,
    deskripsi       TEXT,
    kapasitas_total INT           NOT NULL DEFAULT 0,
    dibuat_pada     DATETIME      DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_area_nama UNIQUE (nama_area)
) ENGINE=InnoDB;

-- ── Tabel slot_parkir ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS slot_parkir (
    id_slot             INT AUTO_INCREMENT PRIMARY KEY,
    id_area             INT          NOT NULL,
    nomor_slot          VARCHAR(20)  NOT NULL,
    koordinat_poligon   JSON,
    status_terkini      ENUM('kosong','terisi','unknown') NOT NULL DEFAULT 'unknown',
    diperbarui_pada     DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_slot_area_nomor UNIQUE (id_area, nomor_slot),
    CONSTRAINT fk_slot_area FOREIGN KEY (id_area)
        REFERENCES area_parkir(id_area) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── Tabel sesi_pemrosesan ────────────────────────────────────
CREATE TABLE IF NOT EXISTS sesi_pemrosesan (
    id_sesi              INT AUTO_INCREMENT PRIMARY KEY,
    nama_file_video      VARCHAR(255) NOT NULL,
    id_area              INT,
    waktu_mulai          DATETIME     DEFAULT CURRENT_TIMESTAMP,
    waktu_selesai        DATETIME,
    total_frame_diproses INT          DEFAULT 0,
    status_sesi          ENUM('berjalan','selesai','berhenti','error') DEFAULT 'berjalan',
    CONSTRAINT fk_sesi_area FOREIGN KEY (id_area)
        REFERENCES area_parkir(id_area) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ── Tabel riwayat_status ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS riwayat_status (
    id_riwayat   INT AUTO_INCREMENT PRIMARY KEY,
    id_slot      INT          NOT NULL,
    id_sesi      INT,
    status_lama  ENUM('kosong','terisi','unknown'),
    status_baru  ENUM('kosong','terisi','unknown') NOT NULL,
    dicatat_pada DATETIME     DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_riwayat_slot FOREIGN KEY (id_slot)
        REFERENCES slot_parkir(id_slot) ON DELETE CASCADE,
    CONSTRAINT fk_riwayat_sesi FOREIGN KEY (id_sesi)
        REFERENCES sesi_pemrosesan(id_sesi) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ── Data Awal: Area & Slot Parkir Pakuwon Mall Jogja ─────────
INSERT INTO area_parkir (nama_area, deskripsi, kapasitas_total) VALUES
  ('Ground Floor – Zona A', 'Parkir lantai dasar zona A (Pakuwon Mall Jogja)', 12),
  ('Ground Floor – Zona B', 'Parkir lantai dasar zona B (Pakuwon Mall Jogja)', 12),
  ('Level 1 – Zona A',      'Parkir lantai 1 zona A (Pakuwon Mall Jogja)',     10),
  ('Level 1 – Zona B',      'Parkir lantai 1 zona B (Pakuwon Mall Jogja)',     10),
  ('Level 2',               'Parkir lantai 2 (Pakuwon Mall Jogja)',             10)
ON DUPLICATE KEY UPDATE nama_area = nama_area;

-- Slot untuk Ground Floor – Zona A (id_area=1, prefix A)
INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
SELECT a.id_area, CONCAT('A', LPAD(n, 2, '0')), NULL, 'unknown'
FROM (
  SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION
  SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10 UNION
  SELECT 11 UNION SELECT 12
) nums
CROSS JOIN area_parkir a
WHERE a.nama_area = 'Ground Floor – Zona A'
  AND NOT EXISTS (
  SELECT 1 FROM slot_parkir WHERE id_area=a.id_area AND nomor_slot=CONCAT('A', LPAD(n,2,'0'))
);

-- Slot untuk Ground Floor – Zona B (id_area=2, prefix B)
INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
SELECT a.id_area, CONCAT('B', LPAD(n, 2, '0')), NULL, 'unknown'
FROM (
  SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION
  SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10 UNION
  SELECT 11 UNION SELECT 12
) nums
CROSS JOIN area_parkir a
WHERE a.nama_area = 'Ground Floor – Zona B'
AND NOT EXISTS (
  SELECT 1 FROM slot_parkir WHERE id_area=a.id_area AND nomor_slot=CONCAT('B', LPAD(n,2,'0'))
);

-- Slot untuk Level 1 – Zona A (id_area=3, prefix C)
INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
SELECT a.id_area, CONCAT('C', LPAD(n, 2, '0')), NULL, 'unknown'
FROM (
  SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION
  SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10
) nums
CROSS JOIN area_parkir a
WHERE a.nama_area = 'Level 1 – Zona A'
AND NOT EXISTS (
  SELECT 1 FROM slot_parkir WHERE id_area=a.id_area AND nomor_slot=CONCAT('C', LPAD(n,2,'0'))
);

-- Slot untuk Level 1 – Zona B (id_area=4, prefix D)
INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
SELECT a.id_area, CONCAT('D', LPAD(n, 2, '0')), NULL, 'unknown'
FROM (
  SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION
  SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10
) nums
CROSS JOIN area_parkir a
WHERE a.nama_area = 'Level 1 – Zona B'
AND NOT EXISTS (
  SELECT 1 FROM slot_parkir WHERE id_area=a.id_area AND nomor_slot=CONCAT('D', LPAD(n,2,'0'))
);

-- Slot untuk Level 2 (id_area=5, prefix E)
INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
SELECT a.id_area, CONCAT('E', LPAD(n, 2, '0')), NULL, 'unknown'
FROM (
  SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION
  SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10
) nums
CROSS JOIN area_parkir a
WHERE a.nama_area = 'Level 2'
AND NOT EXISTS (
  SELECT 1 FROM slot_parkir WHERE id_area=a.id_area AND nomor_slot=CONCAT('E', LPAD(n,2,'0'))
);
