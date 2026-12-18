"""Calculator and what-if scenario endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status

from ..schemas.api import ScenarioCompareRequest, SimulateRequest
from ..services.analytics import CenturyService
from .dependencies import get_service

router = APIRouter(tags=["calculator"])


@router.post("/calculator/simulate")
def simulate(payload: SimulateRequest, service: CenturyService = Depends(get_service)) -> dict:
    """Run the 10,000-path Monte Carlo simulation for the remaining ODI innings."""
    return service.simulate(
        remaining_years=payload.remaining_years,
        matches_per_year=payload.matches_per_year,
        current_centuries=payload.current_centuries,
        seed=payload.seed,
    )


@router.get("/scenarios")
def list_scenarios(service: CenturyService = Depends(get_service)) -> list[dict]:
    return service.scenarios_payload()


@router.post("/scenarios/compare")
def compare_scenarios(payload: ScenarioCompareRequest, service: CenturyService = Depends(get_service)) -> dict:
    scenarios = [item.model_dump() for item in payload.scenarios]
    try:
        return service.compare_scenarios(scenarios, current_centuries=payload.current_centuries)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
