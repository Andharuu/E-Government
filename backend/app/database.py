import logging
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings

logger = logging.getLogger("govconnect.database")

# Normalisasi prefix postgres:// -> postgresql:// untuk kompatibilitas PaaS (Neon/Render/Heroku)
database_url = settings.DATABASE_URL
if database_url.startswith("postgres://"):
    database_url = "postgresql://" + database_url[len("postgres://"):]

# Konfigurasi engine sesuai driver basis data
connect_args = {}
engine_kwargs = {
    "echo": settings.SQL_ECHO,
    "pool_pre_ping": True,
}

if database_url.startswith("sqlite"):
    connect_args["check_same_thread"] = False
    engine_kwargs.pop("pool_pre_ping", None)
elif settings.IS_SERVERLESS:
    # Mode serverless (Vercel): lepas koneksi langsung tiap eksekusi agar tidak
    # menghabiskan slot koneksi di Neon PostgreSQL.
    engine_kwargs["poolclass"] = NullPool
    engine_kwargs["pool_pre_ping"] = True
else:
    # Optimasi pool koneksi PostgreSQL / MySQL (termasuk serverless DB seperti Neon)
    engine_kwargs["pool_recycle"] = 300
    engine_kwargs["pool_size"] = 10
    engine_kwargs["max_overflow"] = 20

engine = create_engine(
    database_url,
    connect_args=connect_args,
    **engine_kwargs
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """Dependency injection session SQLAlchemy untuk FastAPI router."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def _ensure_complaint_report_columns():
    """Lightweight auto-migration: add security/bug report columns to `complaints`
    if they don't exist yet (works for both SQLite and MySQL without Alembic)."""
    from sqlalchemy import text, inspect

    inspector = inspect(engine)
    if "complaints" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("complaints")}
    # Explicit, hard-coded DDL per column (no string interpolation of identifiers
    # beyond a fixed allow-list) → no SQL-injection surface.
    DDL = {
        "report_type": "ALTER TABLE complaints ADD COLUMN report_type VARCHAR(20) DEFAULT 'layanan' NOT NULL",
        "security_kind": "ALTER TABLE complaints ADD COLUMN security_kind VARCHAR(40)",
        "security_source": "ALTER TABLE complaints ADD COLUMN security_source VARCHAR(20)",
        "affected_url": "ALTER TABLE complaints ADD COLUMN affected_url VARCHAR(500)",
        "severity": "ALTER TABLE complaints ADD COLUMN severity VARCHAR(20)",
    }
    with engine.begin() as conn:
        for name, statement in DDL.items():
            if name in existing:
                continue
            try:
                conn.execute(text(statement))
                logger.info(f"Migrasi: kolom complaints.{name} ditambahkan.")
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning(f"Gagal menambah kolom complaints.{name}: {exc}")


def _ensure_activity_columns():
    """Auto-migration: add autofill-detail columns to `activities` bila belum ada."""
    from sqlalchemy import text, inspect

    inspector = inspect(engine)
    if "activities" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("activities")}
    DDL = {
        "target_url": "ALTER TABLE activities ADD COLUMN target_url VARCHAR(500)",
        "website_domain": "ALTER TABLE activities ADD COLUMN website_domain VARCHAR(255)",
        "action": "ALTER TABLE activities ADD COLUMN action VARCHAR(50)",
        "status": "ALTER TABLE activities ADD COLUMN status VARCHAR(20)",
        "fields_detected": "ALTER TABLE activities ADD COLUMN fields_detected INTEGER",
        "fields_filled": "ALTER TABLE activities ADD COLUMN fields_filled INTEGER",
        "filled_fields_summary": "ALTER TABLE activities ADD COLUMN filled_fields_summary TEXT",
    }
    with engine.begin() as conn:
        for name, statement in DDL.items():
            if name in existing:
                continue
            try:
                conn.execute(text(statement))
                logger.info(f"Migrasi: kolom activities.{name} ditambahkan.")
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning(f"Gagal menambah kolom activities.{name}: {exc}")


def _ensure_profile_columns():
    """Auto-migration: add missing columns to `profiles` if they don't exist yet
    (works for both SQLite and MySQL without Alembic)."""
    from sqlalchemy import text, inspect

    inspector = inspect(engine)
    if "profiles" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("profiles")}
    longtext_sql = "LONGTEXT" if engine.dialect.name == "mysql" else "TEXT"
    DDL = {
        "age": "ALTER TABLE profiles ADD COLUMN age TEXT",
        "home_phone": "ALTER TABLE profiles ADD COLUMN home_phone TEXT",
        "work_telephone": "ALTER TABLE profiles ADD COLUMN work_telephone TEXT",
        "fax": "ALTER TABLE profiles ADD COLUMN fax TEXT",
        "custom_fields": f"ALTER TABLE profiles ADD COLUMN custom_fields {longtext_sql}",
        "document_photos": f"ALTER TABLE profiles ADD COLUMN document_photos {longtext_sql}",
    }
    with engine.begin() as conn:
        for name, statement in DDL.items():
            if name in existing:
                continue
            try:
                conn.execute(text(statement))
                logger.info(f"Migrasi: kolom profiles.{name} ditambahkan.")
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning(f"Gagal menambah kolom profiles.{name}: {exc}")


def _ensure_profile_encryption_columns():
    """Auto-migration khusus MySQL: memastikan kolom profil yang dienkripsi PII bertipe TEXT."""
    if engine.dialect.name != "mysql":
        return
    from sqlalchemy import text, inspect

    inspector = inspect(engine)
    if "profiles" not in inspector.get_table_names():
        return
    cols = {col["name"]: str(col["type"]).upper() for col in inspector.get_columns("profiles")}
    pii_columns = [
        'nik', 'full_name', 'first_name', 'last_name', 'birth_place', 'birth_date', 'age',
        'gender', 'religion', 'marital_status', 'blood_type', 'mother_name', 'father_name',
        'emergency_contact_name', 'emergency_contact_phone', 'province', 'city', 'district',
        'village', 'postal_code', 'country', 'phone', 'home_phone', 'work_telephone', 'fax',
        'email', 'website', 'nisn', 'institution', 'education_level', 'student_id', 'occupation',
        'organization', 'income', 'npwp', 'bpjs_number', 'driver_license'
    ]
    with engine.begin() as conn:
        for col in pii_columns:
            curr_type = cols.get(col, "")
            if curr_type and "VARCHAR" in curr_type:
                try:
                    conn.execute(text(f"ALTER TABLE profiles MODIFY COLUMN {col} TEXT NULL;"))
                    logger.info(f"Migrasi: kolom profiles.{col} diubah menjadi TEXT untuk enkripsi PII.")
                except Exception as exc:  # pragma: no cover - defensive
                    logger.warning(f"Gagal memodifikasi kolom profiles.{col}: {exc}")

        for col in ("custom_fields", "document_photos"):
            curr_type = cols.get(col, "")
            if curr_type and "LONGTEXT" not in curr_type:
                try:
                    conn.execute(text(f"ALTER TABLE profiles MODIFY COLUMN {col} LONGTEXT NULL;"))
                    logger.info(f"Migrasi: kolom profiles.{col} diubah menjadi LONGTEXT untuk berkas base64.")
                except Exception as exc:  # pragma: no cover - defensive
                    logger.warning(f"Gagal memodifikasi kolom profiles.{col} ke LONGTEXT: {exc}")


def _bootstrap_admins():
    """Promote users listed in ADMIN_EMAILS to admin (auditable provisioning).

    Tidak ada kredensial hardcoded: admin dibuat/di-promote hanya jika emailnya
    tercantum di environment ADMIN_EMAILS. Setiap promosi dicatat ke log & audit.
    """
    from app.models.entities import User

    raw = settings.ADMIN_EMAILS or ""
    emails = [e.strip().lower() for e in raw.split(",") if e.strip()]
    if not emails:
        return
    db = SessionLocal()
    try:
        for email in emails:
            user = db.query(User).filter(User.email == email).first()
            if user is None:
                logger.warning(
                    f"ADMIN_EMAILS: email '{email}' belum terdaftar. "
                    "Daftarkan dulu lalu restart, atau promosikan via CLI."
                )
                continue
            if not user.is_admin:
                user.is_admin = True
                db.commit()
                logger.warning(f"Bootstrap admin: '{email}' dipromosikan menjadi admin.")
    finally:
        db.close()


def _ensure_user_lifetime_columns():
    """Auto-migration: add lifetime counter columns to `users` if they don't exist yet."""
    from sqlalchemy import text, inspect

    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    existing = {col["name"] for col in inspector.get_columns("users")}
    DDL = {
        "total_autofill_lifetime": "ALTER TABLE users ADD COLUMN total_autofill_lifetime INTEGER DEFAULT 0 NOT NULL",
        "total_fields_lifetime": "ALTER TABLE users ADD COLUMN total_fields_lifetime INTEGER DEFAULT 0 NOT NULL",
    }
    with engine.begin() as conn:
        for name, statement in DDL.items():
            if name in existing:
                continue
            try:
                conn.execute(text(statement))
                logger.info(f"Migrasi: kolom users.{name} ditambahkan.")
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning(f"Gagal menambah kolom users.{name}: {exc}")

    # Backfill awal: Jika ada selisih, sinkronkan dengan data aktivitas & notifikasi yang sudah tercatat
    try:
        dialect = engine.dialect.name
        with engine.begin() as conn:
            if dialect == "sqlite":
                conn.execute(text("""
                    UPDATE users
                    SET total_autofill_lifetime = MAX(
                        COALESCE(total_autofill_lifetime, 0),
                        COALESCE((SELECT COUNT(*) FROM activities WHERE activities.user_id = users.id), 0),
                        COALESCE((SELECT COUNT(*) FROM notifications WHERE notifications.user_id = users.id AND notifications.source = 'autofill'), 0)
                    ),
                    total_fields_lifetime = MAX(
                        COALESCE(total_fields_lifetime, 0),
                        COALESCE((SELECT SUM(fields_filled) FROM activities WHERE activities.user_id = users.id), 0)
                    );
                """))
            elif dialect == "postgresql":
                conn.execute(text("""
                    UPDATE users
                    SET total_autofill_lifetime = GREATEST(
                        COALESCE(total_autofill_lifetime, 0),
                        COALESCE((SELECT COUNT(*) FROM activities WHERE activities.user_id = users.id), 0),
                        COALESCE((SELECT COUNT(*) FROM notifications WHERE notifications.user_id = users.id AND notifications.source = 'autofill'), 0)
                    ),
                    total_fields_lifetime = GREATEST(
                        COALESCE(total_fields_lifetime, 0),
                        COALESCE((SELECT SUM(fields_filled) FROM activities WHERE activities.user_id = users.id), 0)
                    );
                """))
            else:
                conn.execute(text("""
                    UPDATE users u
                    LEFT JOIN (
                        SELECT user_id, COUNT(*) as act_count, COALESCE(SUM(fields_filled), 0) as field_sum
                        FROM activities
                        GROUP BY user_id
                    ) a ON u.id = a.user_id
                    LEFT JOIN (
                        SELECT user_id, COUNT(*) as notif_count
                        FROM notifications
                        WHERE source = 'autofill'
                        GROUP BY user_id
                    ) n ON u.id = n.user_id
                    SET u.total_autofill_lifetime = GREATEST(
                        COALESCE(u.total_autofill_lifetime, 0),
                        COALESCE(a.act_count, 0),
                        COALESCE(n.notif_count, 0)
                    ),
                    u.total_fields_lifetime = GREATEST(
                        COALESCE(u.total_fields_lifetime, 0),
                        COALESCE(a.field_sum, 0)
                    );
                """))
            logger.info("Migrasi: Backfill lifetime counters untuk pengguna selesai.")
    except Exception as exc:
        logger.warning(f"Gagal melakukan backfill kolom users lifetime: {exc}")


def run_schema_migrations():
    """Menjalankan migrasi skema ringan secara eksplisit (B-H2)."""
    _ensure_complaint_report_columns()
    _ensure_activity_columns()
    _ensure_profile_columns()
    _ensure_profile_encryption_columns()
    _ensure_user_lifetime_columns()


def init_db():
    """Inisialisasi tabel basis data jika belum tersedia."""
    try:
        import app.models.entities  # noqa: F401 - pastikan seluruh model teregistrasi
        Base.metadata.create_all(bind=engine)
        # B-H2: Cegah auto-migration runtime tanpa lock di environment production
        if settings.AUTO_MIGRATE and settings.ENVIRONMENT.lower() != "production":
            run_schema_migrations()
        else:
            logger.info("Auto-migration startup dilewati (gunakan script migrasi/Alembic terpisah untuk production).")
        _bootstrap_admins()
        logger.info("Basis data berhasil diinisialisasi.")
    except Exception as exc:
        logger.warning(
            f"Koneksi basis data ({settings.DATABASE_URL.split('@')[-1]}) gagal saat inisialisasi: {exc}. "
            "Pastikan database aktif atau gunakan DATABASE_URL sqlite untuk development offline."
        )