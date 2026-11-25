"""
database.py — Lapisan akses data MySQL untuk Smart Parking
Semua query SQL terpusat di sini agar mudah dikelola.
"""
import json
import mysql.connector
from mysql.connector import pooling
from config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME

# ─── Connection Pool ──────────────────────────────────────────
_pool: pooling.MySQLConnectionPool | None = None

def get_pool() -> pooling.MySQLConnectionPool:
    global _pool
    if _pool is None:
        _pool = pooling.MySQLConnectionPool(
            pool_name="parking_pool",
            pool_size=5,
            host=DB_HOST,
            port=DB_PORT,
            user=DB_USER,
            password=DB_PASSWORD,
            database=DB_NAME,
            charset="utf8mb4",
            autocommit=True,
        )
    return _pool

def get_conn():
    return get_pool().get_connection()

# ─── Area Parkir ──────────────────────────────────────────────
def get_all_areas() -> list[dict]:
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT a.id_area, a.nama_area, a.deskripsi, a.kapasitas_total,
                   COUNT(s.id_slot) AS total_slot_db,
                   COALESCE(SUM(s.status_terkini = 'kosong'), 0)  AS slot_kosong,
                   COALESCE(SUM(s.status_terkini = 'terisi'), 0)  AS slot_terisi,
                   COALESCE(SUM(s.status_terkini = 'unknown'), 0) AS slot_unknown
            FROM area_parkir a
            LEFT JOIN slot_parkir s ON s.id_area = a.id_area
            GROUP BY a.id_area
            ORDER BY a.id_area
        """)
        return cur.fetchall()
    finally:
        conn.close()

# ─── Slot Parkir ──────────────────────────────────────────────
def get_slots_by_area(id_area: int) -> list[dict]:
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
                 SELECT s.id_slot, s.id_area, a.nama_area, s.nomor_slot,
                     s.koordinat_poligon, s.status_terkini, s.diperbarui_pada
                 FROM slot_parkir s
                 JOIN area_parkir a ON a.id_area = s.id_area
                 WHERE s.id_area = %s
                 ORDER BY s.nomor_slot
        """, (id_area,))
        rows = cur.fetchall()
        for r in rows:
            if r["koordinat_poligon"] and isinstance(r["koordinat_poligon"], str):
                r["koordinat_poligon"] = json.loads(r["koordinat_poligon"])
            if r["diperbarui_pada"]:
                r["diperbarui_pada"] = r["diperbarui_pada"].isoformat()
        return rows
    finally:
        conn.close()

def get_all_slots() -> list[dict]:
    """Ambil semua slot dari semua area, include nama_area."""
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT s.id_slot, s.id_area, a.nama_area, s.nomor_slot,
                   s.koordinat_poligon, s.status_terkini, s.diperbarui_pada
            FROM slot_parkir s
            JOIN area_parkir a ON a.id_area = s.id_area
            ORDER BY s.id_area, s.nomor_slot
        """)
        rows = cur.fetchall()
        for r in rows:
            if r["koordinat_poligon"] and isinstance(r["koordinat_poligon"], str):
                r["koordinat_poligon"] = json.loads(r["koordinat_poligon"])
            if r["diperbarui_pada"]:
                r["diperbarui_pada"] = r["diperbarui_pada"].isoformat()
        return rows
    finally:
        conn.close()

def update_slot_status(id_slot: int, status_baru: str, id_sesi: int | None = None) -> bool:
    """
    Perbarui status slot. Catat ke riwayat_status hanya jika status berubah.
    Kembalikan True jika ada perubahan, False jika tidak ada.
    """
    conn = get_conn()
    try:
        conn.start_transaction()
        cur = conn.cursor(dictionary=True)
        cur.execute(
            "SELECT status_terkini FROM slot_parkir WHERE id_slot = %s",
            (id_slot,)
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return False

        status_lama = row["status_terkini"]
        if status_lama == status_baru:
            conn.rollback()
            return False   # tidak ada perubahan, tidak perlu update

        cur.execute(
            "UPDATE slot_parkir SET status_terkini = %s WHERE id_slot = %s",
            (status_baru, id_slot)
        )
        cur.execute(
            """
            INSERT INTO riwayat_status (id_slot, id_sesi, status_lama, status_baru)
            VALUES (%s, %s, %s, %s)
            """,
            (id_slot, id_sesi, status_lama, status_baru)
        )
        conn.commit()
        return True
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def update_slot_polygon(id_slot: int, koordinat: list) -> None:
    """Simpan koordinat poligon slot (dari proses penandaan manual)."""
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute("SELECT id_slot FROM slot_parkir WHERE id_slot = %s", (id_slot,))
        if cur.fetchone() is None:
            raise ValueError(f"Slot dengan id {id_slot} tidak ditemukan.")
        cur.execute(
            "UPDATE slot_parkir SET koordinat_poligon = %s WHERE id_slot = %s",
            (json.dumps(koordinat), id_slot)
        )
    finally:
        conn.close()

def get_stats_summary() -> dict:
    """Ringkasan statistik seluruh sistem."""
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT
                COUNT(*) AS total_slot,
                SUM(status_terkini = 'kosong')  AS slot_kosong,
                SUM(status_terkini = 'terisi')  AS slot_terisi,
                SUM(status_terkini = 'unknown') AS slot_unknown
            FROM slot_parkir
        """)
        row = cur.fetchone()
        total   = int(row["total_slot"]  or 0)
        kosong  = int(row["slot_kosong"] or 0)
        terisi  = int(row["slot_terisi"] or 0)
        unknown = int(row["slot_unknown"]or 0)
        diketahui = kosong + terisi
        occupancy_rate = round((terisi / diketahui * 100), 1) if diketahui > 0 else 0.0
        return {
            "total_slot": total,
            "slot_kosong": kosong,
            "slot_terisi": terisi,
            "slot_unknown": unknown,
            "occupancy_rate": occupancy_rate,
        }
    finally:
        conn.close()

# ─── Riwayat Status ──────────────────────────────────────────
def get_history(limit: int = 50, id_slot: int | None = None) -> list[dict]:
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        query = """
            SELECT r.id_riwayat, r.id_slot, s.nomor_slot, a.nama_area,
                   r.id_sesi, r.status_lama, r.status_baru,
                   r.dicatat_pada
            FROM riwayat_status r
            JOIN slot_parkir s ON s.id_slot = r.id_slot
            JOIN area_parkir a ON a.id_area = s.id_area
        """
        params: tuple = ()
        if id_slot is not None:
            query += " WHERE r.id_slot = %s"
            params = (id_slot,)
        query += " ORDER BY r.dicatat_pada DESC LIMIT %s"
        cur.execute(query, (*params, limit))
        rows = cur.fetchall()
        for r in rows:
            if r["dicatat_pada"]:
                r["dicatat_pada"] = r["dicatat_pada"].isoformat()
        return rows
    finally:
        conn.close()

# ─── Sesi Pemrosesan ─────────────────────────────────────────
def start_session(nama_file: str, id_area: int | None = None) -> int:
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO sesi_pemrosesan (nama_file_video, id_area, status_sesi) VALUES (%s, %s, 'berjalan')",
            (nama_file, id_area)
        )
        return cur.lastrowid
    finally:
        conn.close()

def end_session(id_sesi: int, status: str = "selesai", total_frame: int = 0) -> None:
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            UPDATE sesi_pemrosesan
            SET waktu_selesai = NOW(), status_sesi = %s, total_frame_diproses = %s
            WHERE id_sesi = %s
            """,
            (status, total_frame, id_sesi)
        )
    finally:
        conn.close()

def get_active_session() -> dict | None:
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT sp.id_sesi, sp.nama_file_video, sp.id_area,
                   a.nama_area, sp.waktu_mulai, sp.total_frame_diproses,
                   sp.status_sesi
            FROM sesi_pemrosesan sp
            LEFT JOIN area_parkir a ON a.id_area = sp.id_area
            WHERE sp.status_sesi = 'berjalan'
            ORDER BY sp.waktu_mulai DESC
            LIMIT 1
        """)
        row = cur.fetchone()
        if row and row["waktu_mulai"]:
            row["waktu_mulai"] = row["waktu_mulai"].isoformat()
        return row
    finally:
        conn.close()

def get_session_list(limit: int = 10) -> list[dict]:
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute("""
            SELECT sp.id_sesi, sp.nama_file_video, a.nama_area,
                   sp.waktu_mulai, sp.waktu_selesai,
                   sp.total_frame_diproses, sp.status_sesi
            FROM sesi_pemrosesan sp
            LEFT JOIN area_parkir a ON a.id_area = sp.id_area
            ORDER BY sp.waktu_mulai DESC
            LIMIT %s
        """, (limit,))
        rows = cur.fetchall()
        for r in rows:
            if r["waktu_mulai"]:
                r["waktu_mulai"] = r["waktu_mulai"].isoformat()
            if r["waktu_selesai"]:
                r["waktu_selesai"] = r["waktu_selesai"].isoformat()
        return rows
    finally:
        conn.close()

def reset_all_slots_to_unknown(id_area: int | None = None, id_sesi: int | None = None) -> None:
    """Reset status slot untuk sesi baru dan catat perubahan yang terjadi."""
    conn = get_conn()
    try:
        cur = conn.cursor()
        if id_area is not None:
            cur.execute("SELECT id_slot FROM slot_parkir WHERE id_area = %s", (id_area,))
        else:
            cur.execute("SELECT id_slot FROM slot_parkir")
        slot_ids = [row[0] for row in cur.fetchall()]
    finally:
        conn.close()
    for id_slot in slot_ids:
        update_slot_status(id_slot, "unknown", id_sesi)


# ─── Fungsi Area & Slot Dinamis ───────────────────────────────

def create_dynamic_area(
    nama_area: str,
    lantai: str,
    blok: str,
    kapasitas: int = 0,
    deskripsi: str | None = None,
    ocr_result: dict | None = None,
    video_name: str | None = None,
) -> int:
    """
    Buat area parkir baru dengan identitas dinamis (lantai + blok).
    Kembalikan id_area yang baru dibuat.
    """
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO area_parkir
              (nama_area, deskripsi, kapasitas_total, lantai, blok, ocr_result, dibuat_dari_video)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (
                nama_area,
                deskripsi or f"Area parkir {nama_area} — Pakuwon Mall Jogja",
                kapasitas,
                lantai,
                blok,
                json.dumps(ocr_result) if ocr_result else None,
                video_name,
            ),
        )
        return cur.lastrowid
    finally:
        conn.close()


def create_slots_batch(id_area: int, slots: list[dict]) -> list[dict]:
    """
    Buat banyak slot sekaligus untuk satu area.

    Setiap elemen `slots` berisi:
        nomor_slot         : str          — identitas slot (mis. A1-01)
        koordinat_poligon  : list | None  — koordinat poligon (opsional)

    Kembalikan list slot yang baru dibuat (id_slot + nomor_slot).
    """
    if not slots:
        return []

    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        created: list[dict] = []
        for slot in slots:
            nomor   = slot.get("nomor_slot", "").strip()
            polygon = slot.get("koordinat_poligon")
            status  = slot.get("status_terkini") or slot.get("status") or "unknown"
            if not nomor:
                continue
            cur.execute(
                """
                INSERT INTO slot_parkir (id_area, nomor_slot, koordinat_poligon, status_terkini)
                VALUES (%s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                  koordinat_poligon = VALUES(koordinat_poligon),
                  status_terkini = VALUES(status_terkini)
                """,
                (
                    id_area,
                    nomor,
                    json.dumps(polygon) if polygon else None,
                    status,
                ),
            )
            id_slot = cur.lastrowid
            created.append({"id_slot": id_slot, "nomor_slot": nomor, "status_terkini": status})

        # Update kapasitas area
        cur.execute(
            "UPDATE area_parkir SET kapasitas_total = %s WHERE id_area = %s",
            (len(created), id_area),
        )
        return created
    finally:
        conn.close()


def get_area_by_id(id_area: int) -> dict | None:
    """Ambil satu area berdasarkan ID, termasuk kolom dinamis."""
    conn = get_conn()
    try:
        cur = conn.cursor(dictionary=True)
        cur.execute(
            """
            SELECT a.id_area, a.nama_area, a.deskripsi, a.kapasitas_total,
                   a.lantai, a.blok, a.ocr_result, a.dibuat_dari_video,
                   COUNT(s.id_slot)                               AS total_slot_db,
                   COALESCE(SUM(s.status_terkini = 'kosong'), 0) AS slot_kosong,
                   COALESCE(SUM(s.status_terkini = 'terisi'), 0) AS slot_terisi,
                   COALESCE(SUM(s.status_terkini = 'unknown'),0) AS slot_unknown
            FROM area_parkir a
            LEFT JOIN slot_parkir s ON s.id_area = a.id_area
            WHERE a.id_area = %s
            GROUP BY a.id_area
            """,
            (id_area,),
        )
        row = cur.fetchone()
        if row and isinstance(row.get("ocr_result"), str):
            try:
                row["ocr_result"] = json.loads(row["ocr_result"])
            except Exception:
                pass
        return row
    finally:
        conn.close()


def delete_area_slots(id_area: int) -> int:
    """
    Hapus semua slot dalam area (untuk reset konfigurasi sebelum re-kalibrasi).
    Kembalikan jumlah slot yang dihapus.
    """
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "DELETE FROM slot_parkir WHERE id_area = %s",
            (id_area,),
        )
        return cur.rowcount
    finally:
        conn.close()


def update_session_video_path(id_sesi: int, video_path: str) -> None:
    """Simpan path video di kolom video_path_saved."""
    conn = get_conn()
    try:
        cur = conn.cursor()
        cur.execute(
            "UPDATE sesi_pemrosesan SET video_path_saved = %s WHERE id_sesi = %s",
            (video_path, id_sesi),
        )
    finally:
        conn.close()
