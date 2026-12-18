"""FastAPI application entry point.

Run locally (from the backend directory):
    uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .database import init_db
from .routers import analysis, calculator, cron, meta, predict

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Create tables if they do not exist yet (safe on an existing database).
    try:
        init_db()
    except Exception as exc:  # do not crash the whole app if the DB is momentarily unavailable
        print(f"[startup] init_db skipped: {exc}")
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Statistical estimate of Virat Kohli's probability of reaching 100 international centuries. "
        "Ye statistical estimate hai, guarantee nahi."
    ),
    lifespan=lifespan,
)

# CORS: explicit allowlist from FRONTEND_ORIGINS env var (comma-separated)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

API_PREFIX = "/api/v1"
app.include_router(meta.router, prefix=API_PREFIX)
app.include_router(calculator.router, prefix=API_PREFIX)
app.include_router(analysis.router, prefix=API_PREFIX)
app.include_router(predict.router, prefix=API_PREFIX)
app.include_router(cron.router, prefix=API_PREFIX)


# Cacheable GET endpoints (CDN + browser). Mutations, admin, cron and
# prediction endpoints are intentionally excluded.
CACHEABLE_GET_PATHS = (
    "/api/v1/home",
    "/api/v1/config",
    "/api/v1/players/",
    "/api/v1/venues",
    "/api/v1/opponents",
    "/api/v1/form",
    "/api/v1/fixtures",
    "/api/v1/scenarios",
    "/api/v1/model/",
    "/api/v1/health",
)


@app.middleware("http")
async def add_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if request.method in ("GET", "HEAD") and any(
        path == prefix or path.startswith(prefix + "/") or (prefix.endswith("/") and path.startswith(prefix))
        for prefix in CACHEABLE_GET_PATHS
    ):
        if path == "/api/v1/health":
            response.headers["Cache-Control"] = "public, max-age=5, s-maxage=15"
        else:
            # Short browser cache; a minute at the Vercel edge keeps repeat loads instant
            # while the daily data refresh is still reflected almost immediately.
            response.headers["Cache-Control"] = "public, max-age=10, s-maxage=60, stale-while-revalidate=300"
    return response


@app.exception_handler(RuntimeError)
async def runtime_error_handler(_: Request, exc: RuntimeError) -> JSONResponse:
    """Missing data / unseeded config is a service availability problem, not a crash."""
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.get("/")
def root() -> dict:
    return {
        "name": settings.app_name,
        "api_base": API_PREFIX,
        "docs": "/docs",
        "health": f"{API_PREFIX}/health",
        "disclaimer": "Ye statistical estimate hai, guarantee nahi.",
    }
