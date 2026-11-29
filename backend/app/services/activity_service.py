from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Dict, Any
from urllib.parse import urlparse

import asyncio
import logging
from app.core.config import settings
from app.models.entities import Activity, Notification, User
from app.database import SessionLocal
from sqlalchemy import insert
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# Buffer Antrean Memori untuk async batch processing
activity_queue: List[Dict[str, Any]] = []
queue_lock = asyncio.Lock()
MAX_QUEUE_SIZE = 50
FLUSH_INTERVAL = 5.0

FIELD_LABELS: Dict[str, str] = {
    "nik": "NIK",
    "full_name": "Nama Lengkap",
    "birth_date": "Tanggal Lahir",
    "birth_place": "Tempat Lahir",
    "gender": "Jenis Kelamin",
    "address": "Alamat",
    "province": "Provinsi",
    "city": "Kota/Kabupaten",
    "phone": "Telepon",
    "email": "Email",
    "nisn": "NISN",
    "institution": "Institusi",
    "student_id": "NIM/NIP",
    "occupation": "Pekerjaan",
    "npwp": "NPWP",
    "bpjs_number": "Nomor BPJS",
    "mother_name": "Nama Ibu",
    "father_name": "Nama Ayah",
}


def extract_domain(target_url: str, provided_domain: Optional[str] = None) -> str:
    """Ekstraksi nama domain bersih dari URL target."""
    if provided_domain and provided_domain.strip():
        return provided_domain.strip()

    if not target_url:
        return "Layanan Publik"

    try:
        parsed = urlparse(target_url)
        if parsed.scheme == "file":
            return "Local File (HTML)"
        return parsed.netloc or "Layanan Publik"
    except Exception:
        return "Layanan Publik"


def sanitize_target_url(target_url: Optional[str]) -> Optional[str]:
    """Buang query string & fragment dari URL (T7).

    Query/fragment dapat memuat data sensitif (token, PII di parameter pencarian).
    Yang disimpan cukup origin + path.
    """
    if not target_url:
        return target_url
    try:
        parsed = urlparse(target_url)
        if parsed.scheme in ("http", "https"):
            return f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
        if parsed.scheme == "file":
            return f"file://{parsed.path}"
        # Skema tak dikenal: jaga hanya sampai sebelum '?'/'#'.
        return target_url.split("?", 1)[0].split("#", 1)[0]
    except Exception:
        return target_url.split("?", 1)[0].split("#", 1)[0]


def compute_activity_stats(
    activities: List[Activity],
    profile_completion: float,
    user: Optional[User] = None
) -> Dict[str, Any]:
    """Menghitung ringkasan KPI aktivitas autofill dengan dukungan lifetime cumulative counter."""
    current_logs_count = len(activities)
    success_count = sum(1 for a in activities if a.status == "success")
    partial_count = sum(1 for a in activities if a.status == "partial")
    failed_count = sum(1 for a in activities if a.status == "failed")
    current_fields_filled = sum(a.fields_filled or 0 for a in activities)

    # Lifetime counter dari akun pengguna (tidak berkurang saat riwayat audit dihapus - Opsi 1)
    lifetime_autofill = getattr(user, "total_autofill_lifetime", 0) or 0
    lifetime_fields = getattr(user, "total_fields_lifetime", 0) or 0

    # Sertakan antrean in-memory jika ada yang belum di-flush untuk user ini
    user_id = getattr(user, "id", None)
    queued_count = sum(1 for a in activity_queue if a.get("user_id") == user_id)
    queued_fields = sum(a.get("fields_filled", 0) for a in activity_queue if a.get("user_id") == user_id)

    total_autofill = max(lifetime_autofill + queued_count, current_logs_count + queued_count)
    total_fields = max(lifetime_fields + queued_fields, current_fields_filled + queued_fields)

    success_rate = round((success_count / current_logs_count * 100), 1) if current_logs_count > 0 else 0.0
    estimated_time_saved_seconds = total_fields * 30

    return {
        "total_autofill": total_autofill,
        "success_count": success_count,
        "partial_count": partial_count,
        "failed_count": failed_count,
        "success_rate": success_rate,
        "estimated_time_saved_seconds": estimated_time_saved_seconds,
        "profile_completion": profile_completion,
    }


def compute_activity_analytics(
    activities: List[Activity],
    days: int,
    profile_completion: float,
    user: Optional[User] = None
) -> Dict[str, Any]:
    """Menghitung analitik tren harian, distribusi domain, dan field terpopuler."""
    stats = compute_activity_stats(activities, profile_completion, user=user)

    # 1. Tren Harian (Daily Trend)
    today = datetime.now(timezone.utc).date()
    day_range = [today - timedelta(days=i) for i in range(days - 1, -1, -1)]
    date_counts = {d: 0 for d in day_range}

    for a in activities:
        if a.created_at:
            a_date = a.created_at.date()
            if a_date in date_counts:
                date_counts[a_date] += 1

    daily_trend = [
        {"date": d.strftime("%d %b"), "autofill": date_counts[d]}
        for d in day_range
    ]

    # 2. Distribusi per Website
    website_counter = Counter()
    for a in activities:
        site = extract_domain(a.target_url, a.website_domain)
        website_counter[site] += 1

    by_website = [
        {"name": domain, "count": count}
        for domain, count in website_counter.most_common(5)
    ]

    # 3. Field Paling Sering Diisi
    field_counter = Counter()
    for a in activities:
        if a.filled_fields_summary:
            keys = [k.strip() for k in a.filled_fields_summary.split(",") if k.strip()]
            for k in keys:
                label = FIELD_LABELS.get(k, k.replace("_", " ").title())
                field_counter[label] += 1

    most_used_fields = [
        {"name": label, "count": count}
        for label, count in field_counter.most_common(5)
    ]

    # 4. Aktivitas Terbaru (Maksimal 5)
    recent_activities = activities[:5]

    return {
        **stats,
        "daily_trend": daily_trend,
        "by_website": by_website,
        "most_used_fields": most_used_fields,
        "recent_activities": recent_activities,
    }


async def push_activity_to_queue(activity_data: Dict[str, Any], db: Optional[Session] = None):
    """Menambahkan log aktivitas ke antrean (lokal/Docker) atau menulis langsung ke DB (serverless)."""
    if settings.IS_SERVERLESS:
        # Mode serverless: simpan Activity + lifetime counters secara sinkron agar
        # tidak hilang ketika fungsi dibekukan setelah response dikembalikan.
        _bulk_insert_activities([activity_data], db=db)

        try:
            if db is not None:
                _generate_activity_notification(
                    user_id=activity_data["user_id"],
                    status=activity_data.get("status", "success"),
                    domain=activity_data.get("website_domain", ""),
                    fields_filled=activity_data.get("fields_filled", 0),
                    db=db,
                )
                db.commit()
            else:
                with SessionLocal() as session:
                    _generate_activity_notification(
                        user_id=activity_data["user_id"],
                        status=activity_data.get("status", "success"),
                        domain=activity_data.get("website_domain", ""),
                        fields_filled=activity_data.get("fields_filled", 0),
                        db=session,
                    )
                    session.commit()
        except Exception as e:
            logger.error(f"Gagal membuat notifikasi otomatis: {e}")
        return

    async with queue_lock:
        activity_queue.append(activity_data)

    # Buat notifikasi otomatis dari event aktivitas autofill
    try:
        if db is not None:
            _generate_activity_notification(
                user_id=activity_data["user_id"],
                status=activity_data.get("status", "success"),
                domain=activity_data.get("website_domain", ""),
                fields_filled=activity_data.get("fields_filled", 0),
                db=db,
            )
            db.commit()
        else:
            with SessionLocal() as session:
                _generate_activity_notification(
                    user_id=activity_data["user_id"],
                    status=activity_data.get("status", "success"),
                    domain=activity_data.get("website_domain", ""),
                    fields_filled=activity_data.get("fields_filled", 0),
                    db=session,
                )
                session.commit()
    except Exception as e:
        logger.error(f"Gagal membuat notifikasi otomatis: {e}")


def _generate_activity_notification(user_id: int, status: str, domain: str, fields_filled: int, db: Session):
    """Membuat notifikasi otomatis berdasarkan hasil log aktivitas autofill."""
    if status == "success":
        title = "Autofill Berhasil"
        desc = f"Formulir di {domain or 'layan publik'} berhasil terisi ({fields_filled} field)."
        notif_type = "success"
    elif status == "partial":
        title = "Autofill Sebagian"
        desc = f"Formulir di {domain or 'layan publik'} terisi sebagian ({fields_filled} field)."
        notif_type = "warning"
    else:
        title = "Autofill Gagal"
        desc = f"Pengisian formulir di {domain or 'layan publik'} gagal. Silakan periksa kembali."
        notif_type = "warning"

    notif = Notification(
        user_id=user_id,
        title=title,
        description=desc,
        type=notif_type,
        source="autofill",
    )
    db.add(notif)


def _bulk_insert_activities(records: List[Dict[str, Any]], db: Optional[Session] = None):
    """Fungsi synchronous untuk menjalankan bulk insert di basis data dan memperbarui lifetime stats pengguna."""
    if not records:
        return
    session = db or SessionLocal()
    try:
        session.execute(insert(Activity).values(records))

        # Akumulasikan ke lifetime counter milik setiap pengguna (Opsi 1)
        from collections import defaultdict
        user_counts = defaultdict(lambda: {"count": 0, "fields": 0})
        for r in records:
            u_id = r.get("user_id")
            if u_id:
                user_counts[u_id]["count"] += 1
                user_counts[u_id]["fields"] += max(0, r.get("fields_filled") or 0)

        for u_id, u_stats in user_counts.items():
            user = session.query(User).filter(User.id == u_id).first()
            if user:
                user.total_autofill_lifetime = (user.total_autofill_lifetime or 0) + u_stats["count"]
                user.total_fields_lifetime = (user.total_fields_lifetime or 0) + u_stats["fields"]

        session.commit()
    except Exception as e:
        logger.error(f"Gagal melakukan bulk insert activity log: {e}")
        session.rollback()
    finally:
        if db is None:
            session.close()


async def flush_activity_logs():
    """
    Periodic flush worker:
    Melakukan bulk insert bila antrean >= 50 atau waktu berlalu 5 detik.
    """
    while True:
        # Tunggu maksimal 5 detik, namun periksa secara periodik apakah ukuran queue mencapai max
        for _ in range(10):
            await asyncio.sleep(FLUSH_INTERVAL / 10.0)
            async with queue_lock:
                if len(activity_queue) >= MAX_QUEUE_SIZE:
                    break
                    
        async with queue_lock:
            if not activity_queue:
                continue
            records_to_insert = activity_queue[:]
            activity_queue.clear()
            
        # Panggil secara asinkron tanpa memblokir event loop utama
        await asyncio.to_thread(_bulk_insert_activities, records_to_insert)
