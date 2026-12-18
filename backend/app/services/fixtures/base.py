"""Fixture provider interface. Add a new provider by subclassing FixtureProvider."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


class ProviderError(Exception):
    """Raised when a fixtures provider cannot return usable data."""


@dataclass
class UpcomingFixture:
    provider: str
    external_id: str
    match_date: datetime
    opponent_name: str
    series_name: str | None = None
    venue_name_raw: str | None = None
    is_mock: bool = False
    raw_payload: dict[str, Any] | None = field(default=None)


class FixtureProvider(ABC):
    name: str = "base"

    @abstractmethod
    def get_upcoming(self, limit: int = 10) -> list[UpcomingFixture]:
        """Return upcoming India ODI fixtures sorted by date (UTC)."""
