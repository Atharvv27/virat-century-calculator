"""Cron endpoints: automatic data refresh.

Vercel Cron calls ``/api/v1/cron/refresh`` daily with
``Authorization: Bearer <CRON_SECRET>``. The same endpoint can be triggered
manually with the admin key (``X-Admin-Key``).
"""
from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..database import get_db
from ..services.refresh import refresh_cricsheet

router = APIRouter(tags=["cron"])


def _authorize(authorization: str | None, admin_key: str | None, settings: Settings) -> None:
    cron_secret = (settings.cron_secret or "").strip()
    bearer = ""
    if authorization and authorization.lower().startswith("bearer "):
        bearer = authorization[7:].strip()
    if cron_secret and bearer and secrets.compare_digest(bearer, cron_secret):
        return
    if admin_key and secrets.compare_digest(admin_key, settings.admin_api_key):
        return
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing cron credentials",
    )


@router.api_route("/cron/refresh", methods=["GET", "POST"])
def cron_refresh(
    authorization: str | None = Header(default=None),
    x_admin_key: str | None = Header(default=None, alias="X-Admin-Key"),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Fetch the latest Cricsheet ODI archive and update the database."""
    _authorize(authorization, x_admin_key, settings)
    try:
        return refresh_cricsheet(db)
    except Exception as exc:  # noqa: BLE001 - report a clean JSON error to the cron caller
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Refresh failed: {type(exc).__name__}: {exc}",
        ) from exc
