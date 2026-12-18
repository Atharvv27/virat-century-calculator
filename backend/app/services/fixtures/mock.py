"""Sample / mock fixtures provider.

Used when no live API key is configured or the live provider fails. Dates are generated
relative to "now" from data/seeds/mock_fixtures.json so the fixtures always look upcoming.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from ...config import SEEDS_DIR
from ...ingestion.cricsheet import load_mock_fixture_seed
from .base import FixtureProvider, UpcomingFixture


class MockFixtureProvider(FixtureProvider):
    name = "mock"

    def __init__(self, seeds_dir=SEEDS_DIR):
        self.seeds_dir = seeds_dir

    def get_upcoming(self, limit: int = 10) -> list[UpcomingFixture]:
        seed = load_mock_fixture_seed(self.seeds_dir)
        now = datetime.now(timezone.utc)
        fixtures: list[UpcomingFixture] = []
        for item in seed:
            match_date = (now + timedelta(days=int(item.get("days_from_now", 7)))).replace(
                hour=int(item.get("hour_utc", 8)), minute=0, second=0, microsecond=0
            )
            fixtures.append(
                UpcomingFixture(
                    provider=self.name,
                    external_id=str(item["external_id"]),
                    match_date=match_date,
                    opponent_name=item.get("opponent_name", "Unknown"),
                    series_name=item.get("series_name"),
                    venue_name_raw=item.get("venue_name"),
                    is_mock=True,
                    raw_payload=item,
                )
            )
        fixtures.sort(key=lambda f: f.match_date)
        return fixtures[:limit]
