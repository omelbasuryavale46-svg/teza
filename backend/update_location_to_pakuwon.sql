-- ============================================================
-- update_location_to_pakuwon.sql
-- Memperbarui deskripsi area_parkir dari Jogja City Mall
-- menjadi Pakuwon Mall Jogja pada database yang sudah ada.
--
-- Jalankan: mysql -u root -p smart_parking_db < backend\update_location_to_pakuwon.sql
-- ============================================================

USE smart_parking_db;

-- Perbarui deskripsi pada setiap area yang masih menyebut Jogja City Mall
UPDATE area_parkir
SET deskripsi = REPLACE(deskripsi, 'Jogja City Mall', 'Pakuwon Mall Jogja')
WHERE deskripsi LIKE '%Jogja City Mall%';

-- Verifikasi hasil perubahan
SELECT id_area, nama_area, deskripsi FROM area_parkir;

