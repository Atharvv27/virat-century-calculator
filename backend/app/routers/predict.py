"""Upcoming fixtures, weather and next-match predictor endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..database import get_db
from ..models import Fixture
from ..schemas.api import NextMatchRequest
from ..services.analytics import CenturyService
from ..services.fixtures.factory import sync_fixtures
from ..services.weather import ensure_utc, get_fixture_weather
from .dependencies import get_service

router = APIRouter(tags=["predict"])


def _fixture_payload(fixture: Fixture, weather: dict | None) -> dict:
    venue = fixture.venue
    return {
        "fixture_id": fixture.id,
        "provider": fixture.provider,
        "external_id": fixture.external_id,
        "date": ensure_utc(fixture.match_date).isoformat(),
        "opponent": fixture.opponent_name,
        "opponent_team_id": fixture.opponent_team_id,
        "series": fixture.series_name,
        "venue_id": fixture.venue_id,
        "venue_name": venue.name if venue else fixture.venue_name_raw,
        "venue_city": venue.city if venue else None,
        "is_mock": fixture.is_mock,
        "weather": weather,
    }


@router.get("/fixtures")
def fixtures(
    upcoming: bool = Query(default=True),
    limit: int = Query(default=10, ge=1, le=25),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Upcoming India ODI fixtures from the configured provider (mock fallback if no key/API error)."""
    source, rows = sync_fixtures(db, settings, limit=limit)
    payload = []
    for fixture in rows:
        weather = None
        if upcoming:
            # Only attempt a live weather call for fixtures inside the forecast window.
            weather, _ = get_fixture_weather(db, settings, fixture, allow_fetch=True)
        payload.append(_fixture_payload(fixture, weather))
    return {"source": source, "is_mock": source == "mock", "count": len(payload), "fixtures": payload}


@router.get("/fixtures/{fixture_id}/weather")
def fixture_weather(
    fixture_id: int,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    fixture = db.scalar(select(Fixture).where(Fixture.id == fixture_id))
    if fixture is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Fixture {fixture_id} not found")
    weather, reason = get_fixture_weather(db, settings, fixture, allow_fetch=True)
    if weather is None:
        return {"available": False, "fixture_id": fixture_id, "reason": reason}
    return {"available": True, "fixture_id": fixture_id, **weather}


@router.post("/predict/next-match")
def predict_next_match(payload: NextMatchRequest, service: CenturyService = Depends(get_service)) -> dict:
    return service.predict_next(
        venue_id=payload.venue_id,
        venue_name=payload.venue_name,
        opponent_id=payload.opponent_id,
        opponent_name=payload.opponent_name,
        form=payload.form,
        innings=payload.innings,
        day_night=payload.day_night,
        match_date=payload.match_date,
    )
