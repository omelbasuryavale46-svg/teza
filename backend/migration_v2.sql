-- Jalankan pada smart_parking_db yang sudah ada sebelum memakai seed schema v2.
-- Tidak menghapus atau mengubah baris; berhenti jika data duplikat perlu ditinjau.
USE smart_parking_db;

DROP PROCEDURE IF EXISTS migrate_smart_parking_v2;
DELIMITER $$
CREATE PROCEDURE migrate_smart_parking_v2()
BEGIN
    IF EXISTS (
        SELECT nama_area
        FROM area_parkir
        GROUP BY nama_area
        HAVING COUNT(*) > 1
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Duplikat nama area ditemukan; tinjau data sebelum migrasi.';
    END IF;

    IF EXISTS (
        SELECT id_area, nomor_slot
        FROM slot_parkir
        GROUP BY id_area, nomor_slot
        HAVING COUNT(*) > 1
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Duplikat kode slot dalam area ditemukan; tinjau data sebelum migrasi.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name = 'area_parkir'
          AND index_name = 'uq_area_nama'
    ) THEN
        ALTER TABLE area_parkir
            ADD CONSTRAINT uq_area_nama UNIQUE (nama_area);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name = 'slot_parkir'
          AND index_name = 'uq_slot_area_nomor'
    ) THEN
        ALTER TABLE slot_parkir
            ADD CONSTRAINT uq_slot_area_nomor UNIQUE (id_area, nomor_slot);
    END IF;
END$$
DELIMITER ;

CALL migrate_smart_parking_v2();
DROP PROCEDURE migrate_smart_parking_v2;