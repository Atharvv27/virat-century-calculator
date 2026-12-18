"""Pydantic request schemas for the REST API."""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class SimulateRequest(BaseModel):
    remaining_years: float = Field(ge=0, le=30, description="Years of ODI cricket still to play")
    matches_per_year: float = Field(ge=0, le=60, description="Average ODI matches per year")
    current_centuries: int | None = Field(default=None, ge=0, le=200, description="Override current centuries (default: config)")
    seed: int | None = Field(default=None, description="Optional random seed for reproducible simulations")


class ScenarioItem(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=400)
    remaining_years: float | None = Field(default=None, ge=0, le=30)
    end_date: date | None = None
    matches_per_year: float | None = Field(default=None, ge=0, le=60)

    @model_validator(mode="after")
    def _check_years(self) -> "ScenarioItem":
        if self.remaining_years is None and self.end_date is None:
            raise ValueError("Each scenario needs remaining_years or end_date")
        return self


class ScenarioCompareRequest(BaseModel):
    scenarios: list[ScenarioItem] = Field(min_length=1, max_length=12)
    current_centuries: int | None = Field(default=None, ge=0, le=200)


class NextMatchRequest(BaseModel):
    venue_id: int | None = None
    venue_name: str | None = Field(default=None, max_length=200)
    opponent_id: int | None = None
    opponent_name: str | None = Field(default=None, max_length=100)
    form: Literal["auto", "hot", "average", "cold"] = "auto"
    innings: Literal["batting_first", "chasing"] | None = None
    day_night: bool | None = None
    match_date: date | None = None


class AdminConfigUpdate(BaseModel):
    current_centuries: int | None = Field(default=None, ge=0, le=200)
    target_centuries: int | None = Field(default=None, ge=1, le=200)
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _at_least_one(self) -> "AdminConfigUpdate":
        if self.current_centuries is None and self.target_centuries is None and self.note is None:
            raise ValueError("Provide at least one of current_centuries, target_centuries or note")
        return self
