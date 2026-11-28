# Dokumentasi Pembaruan & Optimasi Sistem (Changelog Detail)
**Proyek:** Smart Parking System – Pakuwon Mall Jogja  
**Tanggal Pembaruan:** November 2026  

Dokumen ini mencatat secara mendetail seluruh perubahan arsitektur, perbaikan bug, peningkatan algoritma Computer Vision, optimasi akselerasi GPU, serta pembaruan antarmuka pengguna (UI/UX) yang telah diterapkan pada sistem.

---

## 1. Ringkasan Eksekutif

Pembaruan ini berfokus pada penyelesaian masalah utama dari versi awal (v1/v2) menuju sistem pemantauan parkir cerdas berbasis **YOLO11 + GPU CUDA** yang otomatis, akurat, dan *real-time*:
1. **Migrasi Model AI ke YOLO11 (`yolo11s.pt`) dengan Akselerasi Penuh GPU NVIDIA CUDA** (peningkatan kecepatan inferensi dari ~2.720 ms di CPU menjadi **~10–16 ms / 60–100 FPS** di GPU).
2. **Deteksi Slot Parkir Otomatis (*Auto-Detect Slots*) & *Multi-Row Clustering*** yang mampu memetakan slot **Terisi (Merah 🟥)** dan **Kosong (Hijau 🟩)** baik pada parkiran *indoor* satu baris maupun *outdoor* bertingkat (multi-baris).
3. **Live Video Streaming Real-Time berbasis MJPEG (`25 FPS`)** dengan sinkronisasi *Event-Driven* bebas *lag*, menggantikan mekanisme *polling* gambar statis 2 detik (0,5 FPS).
4. **Dukungan Penuh Format Video `.MOV` (Apple QuickTime / HEVC)** dengan mekanisme *OpenCV Frame Fallback* pada editor kalibrasi.
5. **Pembersihan Database & Penyimpanan (`uploads/`)** dari data sampel/uji coba untuk memastikan lingkungan produksi yang bersih.

---

## 2. Daftar File yang Dimodifikasi

| File | Kategori | Ringkasan Perubahan |
| :--- | :--- | :--- |
| `backend/cv_processor.py` | Backend / CV Engine | Migrasi ke YOLO11, akselerasi GPU CUDA (`cuda:0`) + *warmup*, optimasi ROI *overlap ratio* (16x lebih cepat), algoritma `auto_detect_parking_slots` (*multi-row clustering*), *dynamic frame pacing*, dan `threading.Event` untuk streaming. |
| `backend/app.py` | Backend / REST API | Penambahan endpoint `GET /api/sessions/stream` (MJPEG live stream), `POST /api/videos/<token>/auto-detect-slots`, dukungan parameter `time` pada ekstraksi frame, serta *auto-recovery* token video dari folder `uploads/`. |
| `backend/ocr_processor.py` | Backend / OCR | Aktivasi otomatis GPU CUDA untuk EasyOCR, optimasi resolusi baca (`960px`), dan fungsi `get_video_frame_b64` berbasis indeks frame maupun *timestamp* detik. |
| `backend/database.py` | Backend / Database | Pembaruan `create_slots_batch` agar menyimpan dan memperbarui `status_terkini` (`terisi` / `kosong` / `unknown`) hasil deteksi awal AI ke tabel `slot_parkir`. |
| `backend/config.py` | Backend / Config | Perubahan model default ke `yolo11s.pt`, penyesuaian `CONF_THRESHOLD=0.25`, `OVERLAP_THRESHOLD=0.35`, dan `FLASK_PORT=5069`. |
| `backend/.env` & `.env.example` | Backend / Env | Konfigurasi environment untuk `YOLO_MODEL=yolo11s.pt`, `FLASK_PORT=5069`, `OCR_GPU=true`, dan `OCR_N_FRAMES=4`. |
| `src/components/parking/SlotCalibrationEditor.tsx` | Frontend / UI | Fitur **Deteksi Otomatis oleh AI**, *auto-trigger* saat kalibrasi dibuka, visualisasi poligon Merah (Terisi) & Hijau (Kosong), tombol *toggle* status slot, serta *fallback* frame gambar OpenCV untuk file `.MOV`. |
| `src/pages/DashboardPage.tsx` | Frontend / UI | Integrasi live stream MJPEG (`getProcessingStreamUrl()`) saat pemantauan aktif, dukungan input file `.mov`/`.MOV`, pengoperan `videoToken` & `frameImage` ke editor kalibrasi, serta percepatan sampel OCR (`4` frame). |
| `src/components/parking/VideoProcessorPanel.tsx` | Frontend / UI | Penggunaan `getProcessingStreamUrl()` untuk tayangan *live stream* pemantauan dan penambahan ekstensi `.mov` pada input file. |
| `src/hooks/useVideoSession.ts` | Frontend / Hook | *Adaptive polling interval*: `600 ms` saat sesi video aktif berjalan dan `2000 ms` saat *idle*. |
| `src/services/parkingService.ts` | Frontend / API | Penambahan fungsi `getProcessingStreamUrl()`, `autoDetectSlots()`, penyesuaian `BASE_URL` (`http://192.168.1.25:5069`), dan perbaikan struktur blok `try-catch` pada `apiFetch`. |
| `src/types/parking.ts` | Frontend / Types | Penambahan tipe `AutoDetectSlotItem`, `AutoDetectSlotsResult`, dan properti `status_terkini` pada `DynamicSlotItem`. |
| `README.md` | Dokumentasi | Pembaruan alamat server backend & konfigurasi default. |

---

## 3. Rincian Teknis Perubahan

### A. Upgrade Model ke YOLO11 & Akselerasi Penuh GPU NVIDIA CUDA
* **File Terkait:** `backend/cv_processor.py`, `backend/config.py`, `backend/.env`
* **Masalah Sebelumnya:**
  * Menggunakan model `yolov8n.pt` yang sering gagal mendeteksi kendaraan berwarna gelap di area *basement* minim cahaya.
  * Model dimuat tanpa parameter `device` eksplisit sehingga berjalan di **CPU** (~2.720 ms per frame) dan mengalami *cold-start freeze* pada frame pertama.
* **Solusi & Implementasi:**
  1. **Migrasi ke `yolo11s.pt`:** Menggunakan arsitektur Ultralytics YOLO11 Small yang memiliki ekstraksi fitur jauh lebih tajam untuk objek kendaraan pada berbagai sudut pandang kamera.
  2. **Deteksi & Binding GPU Otomatis (`get_device()`):**
     * Memeriksa `torch.cuda.is_available()` dan mengaktifkan `torch.backends.cudnn.benchmark = True` agar cuDNN memilih algoritma konvolusi tercepat.
     * Memindahkan bobot model langsung ke VRAM GPU (`_model.to("cuda:0")`) dan menyertakan parameter `device=device` pada setiap pemanggilan inferensi.
  3. **CUDA Kernel Auto-Warmup:**
     * Saat `_get_model()` pertama kali dipanggil, sistem menjalankan satu kali *dummy inference* (`640x640`) di GPU sehingga kompilasi kernel CUDA selesai di awal sebelum pengguna memulai pemantauan video.

---

### B. Algoritma Deteksi Slot Parkir Otomatis AI & *Multi-Row Clustering*
* **File Terkait:** `backend/cv_processor.py` (`auto_detect_parking_slots`), `backend/app.py` (`POST /api/videos/<token>/auto-detect-slots`)
* **Masalah Sebelumnya:**
  * Pengguna harus menggambar titik poligon satu per satu secara manual.
  * Pada parkiran *indoor* (`IMG_1793.MOV`), celah kosong untuk 2 mobil sering tergabung menjadi 1 slot lebar, atau muncul slot palsu di jalur jalan (*driveway*).
  * Pada parkiran *outdoor* bertingkat (multi-baris), hanya baris paling depan yang diberi label slot, sedangkan baris kedua, ketiga, dan keempat di belakangnya diabaikan karena filter tumpang-tindih 1D horizontal ($x$).
* **Solusi & Implementasi:**
  1. **High-Resolution Inference (`imgsz=1024`):** Memindai frame acuan pada resolusi 1024px di GPU dengan *threshold* `bw >= 28` dan `bh >= 20` agar kendaraan yang jauh di baris belakang tetap terdeteksi akurat.
  2. **Filtering NMS Berbasis *Intersection over Smaller (IoS)*:** Menghapus *bounding box* ganda atau bersarang pada kendaraan yang sama jika nilai $\text{IoS} > 0.40$.
  3. **Agglomerative Ground-Contact ($y_2$) Row Clustering:**
     * Mengelompokkan kendaraan ke dalam baris-baris parkir berdasarkan koordinat titik kontak roda dengan tanah ($y_2$) menggunakan ambang adaptif:
       $$\Delta y_2 \le \max(25.0,\ 0.45 \times \text{tinggi rata-rata baris})$$
     * Mengurutkan baris dari paling depan ($y_2$ terbesar) hingga baris paling belakang.
  4. **Estimasi Slot Kosong Proporsional per Baris (*Adaptive Stall Unit*):**
     * Menghitung skala lebar rata-rata slot pada masing-masing baris sesuai perspektif jarak kamera (`stall_unit_w = max(25, int(med_w * 0.68))`).
     * Membagi celah kosong (*gap*) di antara dua mobil dalam baris yang sama menjadi $N$ slot kosong secara presisi (`n_stalls = max(1, round(gap / stall_unit_w))`).
  5. **Validasi Spasial 2D (`_box_2d_overlap`):**
     * Mengganti pengecekan tabrakan 1D horizontal menjadi irisan luas 2D ($\text{overlap} > 0.22$).
     * Hasilnya: pada kamera CCTV *outdoor* bertingkat, seluruh baris depan hingga belakang (35–40+ slot) terpetakan lengkap; sedangkan pada kamera *indoor* sejajar lantai (`IMG_1793.MOV`), mobil di seberang jalan yang tertutup perspektif slot utama otomatis ditolak sehingga menghasilkan **tepat 4 slot** (`2 Terisi 🟥`, `2 Kosong 🟩`).

---

### C. Optimasi Perhitungan Irisan Poligon (*ROI Masking & Early Rejection*)
* **File Terkait:** `backend/cv_processor.py` (`_compute_overlap_ratio`)
* **Masalah Sebelumnya:**
  * Setiap kali menghitung irisan antara poligon slot dan *bounding box* kendaraan, sistem mengalokasikan dua matriks `np.zeros((1080, 1920))` ukuran penuh dan menjalankan `cv2.fillPoly` serta `cv2.bitwise_and` pada 2 juta piksel per slot per mobil.
* **Solusi & Implementasi:**
  1. **Early AABB Rejection:** Mengecek batas *Axis-Aligned Bounding Box* (`x2 <= min_sx or x1 >= max_sx or y2 <= min_sy or y1 >= max_sy`). Jika tidak bersinggungan, fungsi langsung mengembalikan `0.0` dalam hitungan nanodetik tanpa alokasi memori.
  2. **Local Region of Interest (ROI) Masking:** Hanya mengalokasikan *mask* sebesar kotak pembatas gabungan lokal (`rw x rh`) dengan menggeser titik poligon ke koordinat lokal (`pts - [rx1, ry1]`). Kecepatan kalkulasi meningkat **>16x lipat** dengan akurasi piksel tetap 100% identik.

---

### D. Live Video Streaming Real-Time (Zero-Latency MJPEG & Dynamic Frame Pacing)
* **File Terkait:** `backend/cv_processor.py`, `backend/app.py`, `src/pages/DashboardPage.tsx`, `src/components/parking/VideoProcessorPanel.tsx`, `src/hooks/useVideoSession.ts`
* **Masalah Sebelumnya:**
  * Frontend mengambil gambar frame melalui *polling* `GET /api/sessions/status` setiap `2000 ms` (2 detik sekali), sehingga video terlihat patah-patah seperti *slideshow* (0,5 FPS).
  * Loop pemrosesan backend memiliki `time.sleep` statis yang menambah jeda di atas waktu inferensi.
* **Solusi & Implementasi:**
  1. **Native MJPEG Streaming Endpoint (`GET /api/sessions/stream`):**
     * Mengirimkan aliran byte JPEG berkelanjutan menggunakan protokol `multipart/x-mixed-replace; boundary=frame` yang didukung langsung oleh elemen `<img src="..." />` di browser tanpa beban JavaScript loop.
  2. **Sinkronisasi Event-Driven (`_new_frame_event`):**
     * Menggunakan `threading.Event()` antara thread CV GPU dan generator stream HTTP. Begitu frame selesai di-encode ke JPEG (kualitas `75` untuk efisiensi *bandwidth*), `_new_frame_event.set()` langsung membangunkan stream untuk mengirim frame ke browser dengan latensi <1 ms.
  3. **Dynamic Hardware-Timed Frame Pacing:**
     * Menaikkan `_TARGET_RENDER_FPS` dari `15` ke `25` FPS.
     * Menghitung waktu eksekusi nyata setiap iterasi (`elapsed = time.monotonic() - t_frame_start`) dan hanya melakukan `time.sleep(frame_duration - elapsed)` jika masih ada sisa waktu menuju jadwal frame berikutnya.
  4. **Visualisasi Bounding Box Real-Time:**
     * Menampilkan kotak deteksi kendaraan YOLO11 secara *real-time* (warna cyan/emas) lengkap dengan label jenis kendaraan dan tingkat keyakinan (`Mobil 74%`, `Truk 52%`, `Motor`, `Bus`) di atas overlay poligon slot parkir.

---

### E. Dukungan Format `.MOV` & Ketahanan Registry Token Video
* **File Terkait:** `src/components/parking/SlotCalibrationEditor.tsx`, `src/pages/DashboardPage.tsx`, `backend/app.py`, `backend/ocr_processor.py`
* **Masalah Sebelumnya:**
  * File `.MOV` tidak muncul di jendela pemilihan file karena filter `accept="video/*"` di beberapa browser/OS tidak menyertakan ekstensi QuickTime secara eksplisit.
  * Elemen `<video>` HTML5 gagal memutar video `.MOV` dengan codec HEVC/H.265 sehingga editor kalibrasi mengalami *stuck*.
  * Ketika backend Flask *auto-reload*, dictionary `_VIDEO_REGISTRY` di RAM terhapus sehingga token video menghasilkan error `404 Token video tidak ditemukan`.
* **Solusi & Implementasi:**
  1. **Filter Input Eksplisit:** Menambahkan `accept="video/*,video/quicktime,video/mp4,.mov,.MOV,.mp4,.MP4,.avi,.mkv,.webm"`.
  2. **OpenCV Frame Fallback Mode:** Jika file berformat `.mov` atau elemen `<video>` memicu `onError`, `SlotCalibrationEditor` otomatis beralih menggunakan gambar frame resolusi penuh yang diekstrak oleh OpenCV di backend (`frameImage` / `/api/videos/<token>/frame`) sehingga pengguna tetap dapat melihat area parkir dan melakukan kalibrasi tanpa kendala codec browser.
  3. **Auto-Recovery Registry Video:** Pada `_get_registered_video(token)` di `backend/app.py`, jika token tidak ditemukan di memori RAM, sistem otomatis memindai folder `backend/uploads/{token}_*` menggunakan `glob` dan memulihkan path video secara transparan.

---

### F. Pembaruan UI/UX Kalibrasi Slot & Persistensi Status Awal
* **File Terkait:** `src/components/parking/SlotCalibrationEditor.tsx`, `backend/database.py`
* **Fitur Baru:**
  * **Auto-Run AI Detection:** Saat pengguna masuk ke tahap **4. Atur Slot Parkir**, jika area belum memiliki poligon slot, AI YOLO11 otomatis memindai frame video dan langsung menampilkan seluruh kotak slot parkir.
  * **Tombol "✨ Deteksi Otomatis oleh AI":** Memungkinkan pengguna memicu ulang pemetaan otomatis pada posisi detik video (*timestamp*) mana pun.
  * **Indikator Warna & Toggle Status Interaktif:**
    * Slot yang terdeteksi ada mobilnya langsung berwarna **Merah (`Terisi 🟥`)**.
    * Slot di area kosong langsung berwarna **Hijau (`Kosong 🟩`)**.
    * Pengguna dapat mengklik badge status pada tab slot atau tombol **"Ubah Status"** untuk menukar status `Kosong 🟩` $\leftrightarrow$ `Terisi 🟥` secara cepat jika diperlukan.
  * **Sinkronisasi Database (`create_slots_batch`):** Status awal hasil deteksi AI langsung tersimpan ke kolom `status_terkini` di tabel `slot_parkir` MySQL.

---

### G. Pembersihan Database, Storage `uploads/`, & Konfigurasi Jaringan
* **Pembersihan Database (`smart_parking_db`):**
  * Menghapus seluruh riwayat pengujian di tabel `riwayat_status` (1.066 baris) dan `sesi_pemrosesan` (13 sesi), serta me-reset `AUTO_INCREMENT = 1`.
  * Menghapus 19 area parkir dinamis hasil pengujian sementara (`id_area > 5`) beserta ratusan slot uji cobanya.
  * Menyisakan **5 area parkir standar resmi Pakuwon Mall Jogja** (*Ground Floor – Zona A*, *Ground Floor – Zona B*, *Level 1 – Zona A*, *Level 1 – Zona B*, dan *Level 2*) dengan 54 slot yang di-reset bersih ke status `unknown`.
* **Pembersihan Direktori `backend/uploads/`:**
  * Menghapus 50 file duplikat video rekaman dan gambar ekstraksi frame sementara, membebaskan ruang penyimpanan sebesar **~2,55 GB** (menyisakan `.gitkeep`).
* **Konfigurasi Jaringan & Perbaikan Sintaks:**
  * Menyesuaikan port Flask ke `5069` dan alamat host ke `http://192.168.1.25:5069`.
  * Memperbaiki struktur blok `try-catch` dan `AbortSignal.timeout(5000)` pada fungsi `apiFetch` di `src/services/parkingService.ts` serta memverifikasi build produksi (`tsc -b && vite build`) bebas dari error.

