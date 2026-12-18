"""Player summary, venue analyzer, opposition analyzer and form tracker endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..services.analytics import CenturyService
from .dependencies import get_service

router = APIRouter(tags=["analysis"])


@router.get("/players/kohli/summary")
def kohli_summary(service: CenturyService = Depends(get_service)) -> dict:
    return service.summary()


@router.get("/venues")
def venues(service: CenturyService = Depends(get_service)) -> list[dict]:
    return service.venues_payload()


@router.get("/venues/{venue_id}")
def venue_detail(venue_id: int, service: CenturyService = Depends(get_service)) -> dict:
    try:
        return service.venue_detail(venue_id)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/opponents")
def opponents(service: CenturyService = Depends(get_service)) -> list[dict]:
    return service.opponents_payload()


@router.get("/opponents/{team_id}")
def opponent_detail(team_id: int, service: CenturyService = Depends(get_service)) -> dict:
    try:
        return service.opponent_detail(team_id)
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/form")
def form(last_n: int = Query(default=10, ge=1, le=30), service: CenturyService = Depends(get_service)) -> dict:
    return service.form_payload(last_n)
