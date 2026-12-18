"""SportMonks cricket fixtures provider (https://www.sportmonks.com). Key from SPORTMONKS_KEY env var.

The provider is best-effort: field names follow the SportMonks v3 cricket API and any
failure raises ProviderError, which makes the factory fall back to the mock provider.
"""
from __future__ import annotations

from datetime import datetime, timezone

import httpx

from .base import FixtureProvider, ProviderError, UpcomingFixture
from .cricapi import parse_provider_datetime


class SportMonksProvider(FixtureProvider):
    name = "sportmonks"
    base_url = "https://api.sportmonks.com/v3/cricket/fixtures"

    def __init__(self, api_key: str, timeout: float = 10.0):
        self.api_key = api_key
        self.timeout = timeout

    def get_upcoming(self, limit: int = 10) -> list[UpcomingFixture]:
        if not self.api_key:
            raise ProviderError("SPORTMONKS_KEY is not configured")
        try:
            response = httpx.get(
                self.base_url,
                params={"api_token": self.api_key, "include": "participants;venue", "sort": "starting_at"},
                timeout=self.timeout,
            )
            response.raise_for_status()
            payload = response.json()
        except Exception as exc:
            raise ProviderError(f"SportMonks request failed: {exc}") from exc

        if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
            raise ProviderError("SportMonks returned an unexpected payload")

        now = datetime.now(timezone.utc)
        fixtures: list[UpcomingFixture] = []
        for item in payload.get("data") or []:
            participants = item.get("participants") or []
            names = [str(p.get("name")) for p in participants if isinstance(p, dict) and p.get("name")]
            if not any("india" in name.lower() for name in names):
                continue
            match_date = parse_provider_datetime(item.get("starting_at"))
            if match_date is None or match_date < now:
                continue
            opponent = next((name for name in names if "india" not in name.lower()), "Unknown")
            venue = item.get("venue") if isinstance(item.get("venue"), dict) else {}
            league = item.get("league") if isinstance(item.get("league"), dict) else {}
            fixtures.append(
                UpcomingFixture(
                    provider=self.name,
                    external_id=str(item.get("id")),
                    match_date=match_date,
                    opponent_name=opponent,
                    series_name=item.get("name") or league.get("name"),
                    venue_name_raw=venue.get("name"),
                    is_mock=False,
                    raw_payload=item,
                )
            )
        fixtures.sort(key=lambda f: f.match_date)
        return fixtures[:limit]
