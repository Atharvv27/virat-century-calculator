"""Meta, config, admin and model information endpoints."""
from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..database import get_db
from ..models import BattingInnings, Match, SyncState
from ..schemas.api import AdminConfigUpdate
from ..services.analytics import CenturyService
from .dependencies import get_service, require_admin

router = APIRouter(tags=["meta"])


@router.get("/health")
def health(db: Session = Depends(get_db), settings: Settings = Depends(get_settings)) -> dict:
    try:
        db.execute(text("SELECT 1"))
        db_status = "ok"
    except Exception:
        db_status = "error"
    matches = db.scalar(select(func.count()).select_from(Match)) or 0
    last_date = db.scalar(select(func.max(BattingInnings.match_date)))
    sync_state = db.scalar(select(SyncState).order_by(SyncState.id.asc()))
    return {
        "status": "ok" if db_status == "ok" else "degraded",
        "db": db_status,
        "model_version": settings.model_version,
        "matches_in_db": int(matches),
        "data_last_updated": last_date.isoformat() if isinstance(last_date, date) else None,
        "fixtures_provider": settings.fixtures_provider,
        "auto_sync_last_success_at": sync_state.last_success_at.isoformat()
        if sync_state and sync_state.last_success_at
        else None,
        "auto_sync_last_error": sync_state.last_error if sync_state else None,
    }


@router.get("/config")
def get_config(service: CenturyService = Depends(get_service)) -> dict:
    return service.config_payload()


@router.get("/home")
def home_payload(service: CenturyService = Depends(get_service)) -> dict:
    """Everything the home page needs in one request (cache-friendly aggregate)."""
    return {
        "config": service.config_payload(),
        "summary": service.summary(),
        "sim": service.simulate(remaining_years=5, matches_per_year=20, seed=12345, log=False),
        "backtest": service.latest_backtest(),
    }


@router.patch("/admin/config", dependencies=[Depends(require_admin)])
def update_admin_config(payload: AdminConfigUpdate, service: CenturyService = Depends(get_service)) -> dict:
    """Update the player's current/target centuries (requires X-Admin-Key header)."""
    return service.update_setting(payload.current_centuries, payload.target_centuries, payload.note)


@router.get("/model/info")
def model_info(service: CenturyService = Depends(get_service)) -> dict:
    return service.model_info()


@router.get("/model/backtest")
def model_backtest(service: CenturyService = Depends(get_service)) -> dict:
    return service.latest_backtest()
