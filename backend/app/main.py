import time
import logging
import asyncio
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings
from app.database import init_db
import app.models.entities # Memastikan seluruh model teregistrasi
from app.api.v1.api import api_router
from app.core.security import limiter
from slowapi.errors import RateLimitExceeded
from app.services.activity_service import flush_activity_logs

# ============================================================
# Konfigurasi Logging Terstruktur
# ============================================================
logging.basicConfig(
    level=logging.INFO if not settings.SQL_ECHO else logging.DEBUG,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("govconnect.main")


# ============================================================
# Application Lifespan Handler
# ============================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle handler untuk startup dan shutdown aplikasi."""
    logger.info(f"Memulai {settings.APP_NAME} v{settings.APP_VERSION} (Env: {settings.ENVIRONMENT})")
    init_db()
    
    if settings.ENVIRONMENT.lower() == "production" and not settings.is_sqlite:
        logger.warning(
            "SlowAPI in-memory limiter aktif pada production! "
            "Untuk multi-worker cluster, pertimbangkan Redis sebagai storage rate limiting."
        )
        
    # Memulai background worker untuk periodic flush log aktivitas (non-serverless saja)
    flush_task = None
    if not settings.IS_SERVERLESS:
        flush_task = asyncio.create_task(flush_activity_logs())

    yield

    # Clean up saat shutdown
    if flush_task is not None:
        flush_task.cancel()
    logger.info(f"Menghentikan {settings.APP_NAME}")


app = FastAPI(
    title=settings.APP_NAME,
    description="Layanan Backend RESTful API GovConnect untuk manajemen profil, mapping, dan aktivitas autofill",
    version=settings.APP_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

app.state.limiter = limiter


# ============================================================
# Request Timing & Logging Middleware
# ============================================================
@app.middleware("http")
async def request_logger_middleware(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    duration_ms = round((time.time() - start_time) * 1000, 2)

    logger.info(
        f"{request.method} {request.url.path} -> {response.status_code} ({duration_ms}ms) "
        f"[Client: {request.client.host if request.client else 'unknown'}]"
    )
    response.headers["X-Response-Time-Ms"] = str(duration_ms)
    return response


# ============================================================
# CORS Security Hardening (Perbaikan BUG-007, T4)
# ============================================================
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=getattr(settings, "CORS_ORIGIN_REGEX", None),
    allow_credentials=True,
    # Metode dibatasi (bukan "*") â€” hanya yang benar-benar dipakai aplikasi.
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    # Header dibatasi ke yang dipakai (Authorization, Content-Type, dsb).
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "Accept-Language",
        "Origin",
        "X-Requested-With",
    ],
    expose_headers=["X-Response-Time-Ms"]
)


# ============================================================
# CSRF Protection Middleware (Cookie-based State Mutating Requests)
# ============================================================
@app.middleware("http")
async def csrf_protection_middleware(request: Request, call_next):
    # Endpoint autentikasi publik (login & register) tidak memodifikasi data sesi yang ada
    if request.url.path.endswith("/auth/login") or request.url.path.endswith("/auth/register"):
        return await call_next(request)

    # Hanya periksa metode mutasi yang mengandalkan Cookie (tanpa Authorization Bearer)
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        auth_header = request.headers.get("Authorization")
        has_cookie = settings.COOKIE_NAME in request.cookies
        if has_cookie and not (auth_header and auth_header.startswith("Bearer ")):
            x_requested_with = request.headers.get("X-Requested-With")
            if not x_requested_with or x_requested_with.lower() != "xmlhttprequest":
                return JSONResponse(
                    status_code=status.HTTP_403_FORBIDDEN,
                    content={"detail": "CSRF protection: Header X-Requested-With diperlukan untuk permintaan berbasis cookie."}
                )
    return await call_next(request)


# ============================================================
# Security Headers (T5) â€” defense-in-depth untuk seluruh respons
# ============================================================
@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
    response.headers.setdefault(
        "Permissions-Policy", "geolocation=(), microphone=(), camera=()"
    )
    return response


# ============================================================
# Global Exception Handlers
# ============================================================
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Format error validasi pydantic menjadi respons yang ramah pengguna."""
    errors = []
    for err in exc.errors():
        loc = " -> ".join(str(l) for l in err.get("loc", []))
        msg = err.get("msg", "Input tidak valid")
        errors.append({"field": loc, "message": msg})

    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "Validasi masukan data gagal",
            "errors": errors
        }
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    """Menangani seluruh HTTPException standar dengan format konsisten."""
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=getattr(exc, "headers", None)
    )


@app.exception_handler(RateLimitExceeded)
async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
    """Kembalikan respons HTTP status 429 jika rate limit terlampaui."""
    return JSONResponse(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        content={"detail": "Batas permintaan terlampaui. Silakan coba beberapa saat lagi."}
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Menangani unhandled exception tanpa membocorkan internal database / trace."""
    logger.exception(f"Unhandled error pada {request.method} {request.url.path}: {exc}")
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": "Terjadi kesalahan internal pada server. Silakan hubungi administrator."
        }
    )


# ============================================================
# Registrasi Router
# ============================================================
app.include_router(api_router)


# ============================================================
# Health & Status Endpoints
# ============================================================
@app.get("/", tags=["Health"])
def read_root():
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "status": "online",
        "environment": settings.ENVIRONMENT,
        "docs_url": "/docs"
    }


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }


@app.get("/v1/models", tags=["Health"])
def v1_models_fallback():
    """Endpoint kompatibilitas untuk probe AI client/extension lokal (OpenAI API standard) agar tidak menghasilkan 404 Not Found."""
    return {
        "object": "list",
        "data": []
    }


@app.api_route("/mcp", methods=["GET", "POST", "OPTIONS"], tags=["Health"])
def mcp_probe_fallback():
    """Endpoint kompatibilitas MCP (Model Context Protocol) probe agar tidak membanjiri log dengan 404."""
    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={"status": "ok", "service": "mcp-probe", "supported": False}
    )


@app.api_route("/.well-known/oauth-protected-resource", methods=["GET", "OPTIONS"], tags=["Health"])
def oauth_protected_resource_probe():
    """Endpoint kompatibilitas OAuth discovery probe agar tidak membanjiri log dengan 404."""
    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={"resource": settings.APP_NAME, "status": "active"}
    )
