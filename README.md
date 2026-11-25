# Smart Parking Pakuwon Mall Jogja

Prototipe **Pengembangan Sistem Smart Parking Berbasis Web dengan Integrasi Computer Vision untuk Pemantauan Slot Parkir di Pusat Perbelanjaan secara Real-Time (Studi Kasus: Pakuwon Mall Jogja)**. Sistem memproses video rekaman, bukan kamera langsung, sensor fisik, atau perangkat IoT. Dashboard React/Vite yang sudah ada dipertahankan.

## Teknologi

- Frontend: React, TypeScript, Vite, Tailwind CSS, Recharts.
- Backend: Flask, OpenCV, Ultralytics YOLOv8.
- Database: MySQL.
- Status slot: `kosong`, `terisi`, `unknown` (ditampilkan sebagai “Belum diketahui”).

## Database

Untuk database baru, jalankan schema dari PowerShell:

```powershell
cmd /c "mysql -u root -p < backend\schema.sql"
```

Untuk database yang sudah ada, jalankan migrasi additive v3 untuk mendukung identitas lantai, blok, dan OCR dinamis:

```powershell
cmd /c "mysql -u root -p smart_parking_db < backend\schema_v3.sql"
```

Migrasi bersifat additive (tidak menghapus data lama, hanya menambah kolom pendukung alur dinamis).

## Alur Kerja Dinamis 6-Tahap

Sistem tidak lagi mengasumsikan susunan slot statis yang sama untuk setiap video. Alur baru berjalan dalam 6 tahap:

1. **Upload Video**: Pengelola mengunggah file video rekaman area parkir (MP4, AVI, MOV, MKV, WebM).
2. **Identifikasi Tiang (OCR)**: Sistem mengekstrak frame dan membaca kode penanda pada tiang/pilar parkir (misal: A1, B2, GF, L1) menggunakan EasyOCR.
3. **Konfirmasi Area**: Menampilkan hasil deteksi, tingkat keyakinan, dan cuplikan frame tiang acuan. Pengelola dapat mengoreksi identitas lantai dan blok secara manual jika diperlukan.
4. **Atur Slot Parkir**: Pengelola menandai poligon batas setiap slot parkir langsung pada frame video acuan. Nomor slot otomatis mengikuti blok (misal: A1-01, A1-02, A1-03, dst.).
5. **Pemrosesan Video**: YOLOv8 dan OpenCV memproses video, mendeteksi kendaraan mobil, dan mencocokkan rasio irisan dengan poligon slot.
6. **Monitoring Okupansi**: Dashboard menampilkan visualisasi frame real-time, status slot (Hijau = Kosong, Merah = Terisi, Abu-abu = Belum Diketahui), serta statistik okupansi.

## Backend

Di terminal PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` untuk kredensial MySQL lokal. Kata sandi tidak disimpan di source code. Jalankan:

```powershell
python app.py
```

Flask berjalan pada `http://192.168.1.11:5000`. Model default `yolov8n.pt` akan diambil oleh Ultralytics saat pemakaian pertama; sediakan koneksi internet untuk unduhan awal, atau atur `YOLO_MODEL` ke file bobot lokal.

## Frontend

Di terminal lain, dari direktori proyek:

```powershell
npm install
npm run dev
```

Buka URL Vite yang dicetak terminal, biasanya `http://localhost:5173`. URL API default adalah `http://192.168.1.11:5000`; dapat diganti dengan `VITE_API_URL`.

## Demo Video

1. Buka Dashboard, pilih video rekaman parkir (MP4, AVI, MOV, MKV, atau WebM; maksimum 500 MB).
2. Pilih area dan slot, jeda video pada frame acuan, lalu klik minimal tiga titik di batas slot. Simpan poligon dan ulangi untuk slot lain yang ingin dipantau. Gunakan video dengan sudut kamera, resolusi, dan posisi tetap yang sama saat diproses.
3. Pilih **Proses video**. Detector membaca video dengan OpenCV, menjalankan YOLOv8 pada interval frame, lalu menghitung irisan bounding box kendaraan dengan poligon slot. Slot tanpa poligon tetap belum diketahui.
4. Dashboard memuat frame anotasi, progres sesi, jumlah status, okupansi slot yang diketahui, timestamp terakhir, dan riwayat perubahan dari API/database. Hentikan sesi dengan tombol berhenti; status diperbarui berkala selama pemrosesan.

Confidence, ambang rasio irisan, interval frame, dan jumlah pemeriksaan berturut-turut dapat diatur pada Pengaturan. Parameter disimpan pada proses backend dan berlaku sampai backend dimulai ulang; interval pembaruan dashboard disimpan pada browser.

## API Utama

- `GET /api/areas`, `GET /api/slots`, `GET /api/summary`
- `GET /api/history`, `GET /api/sessions`, `GET /api/sessions/status`
- `POST /api/sessions/start` (multipart field `video`), `POST /api/sessions/stop`
- `GET /api/sessions/frame` (frame JPEG hasil anotasi)
- `PUT /api/slots/<id>/polygon` (koordinat poligon dalam piksel video)
- `GET/PUT /api/settings/cv`, `GET /api/health`

## Pemeriksaan

Build frontend: `npm run build`. Pemeriksaan sintaks backend: `python -m compileall -q backend`. Tes deteksi end-to-end memerlukan dependensi Python, layanan MySQL aktif dengan schema terpasang, bobot YOLOv8, dan file video uji.
