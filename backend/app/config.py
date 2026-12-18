"""Application settings. All secrets and environment-specific values come from .env files."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
# Local checkouts keep seeds/processed data in the repo-root `data/` folder.
# Serverless bundles (Vercel) only ship the backend folder, so fall back to `backend/data/`.
DATA_DIR = REPO_ROOT / "data"
if not DATA_DIR.is_dir():
    DATA_DIR = BACKEND_DIR / "data"
SEEDS_DIR = DATA_DIR / "seeds"
RAW_CRICSHEET_DIR = DATA_DIR / "raw" / "odis_male_json"
PROCESSED_DIR = DATA_DIR / "processed"


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables or backend/.env."""

    model_config = SettingsConfigDict(
        env_file=(str(BACKEND_DIR / ".env"), str(REPO_ROOT / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Virat Kohli Century Calculator API"
    database_url: str = "sqlite:///./data/virat.db"

    # CORS: comma-separated list of allowed frontend origins
    frontend_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Admin key for PATCH /admin/config (set a strong value in production)
    admin_api_key: str = "change-me-admin-key"

    # Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` to the refresh endpoint.
    # When empty, /cron/refresh is disabled (only the admin key can trigger it).
    cron_secret: str = ""

    # Automatic ODI data refresh source (Cricsheet publishes a zip of all men's ODI JSON files).
    cricsheet_odi_url: str = "https://cricsheet.org/downloads/odis_male_json.zip"

    # Fixtures provider: mock | cricapi | sportmonks
    fixtures_provider: str = "mock"
    cricapi_key: str = ""
    sportmonks_key: str = ""

    # Open-Meteo forecast endpoint (free, no API key)
    open_meteo_base_url: str = "https://api.open-meteo.com/v1/forecast"
    http_timeout_seconds: float = 10.0

    model_version: str = "v1.0"
    simulations: int = 10000

    @property
    def frontend_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.frontend_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
