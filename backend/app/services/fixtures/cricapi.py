"""CricAPI fixtures provider (https://cricapi.com). API key comes from CRICAPI_KEY env var."""
from __future__ import annotations

from datetime import datetime, timezone

import httpx

from .base import FixtureProvider, ProviderError, UpcomingFixture


def parse_provider_datetime(value: str | None) -> datetime | None:
    """Parse ISO-ish provider timestamps into timezone-aware UTC datetimes."""
    if not value:
        return None
    text = str(value).strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
            try:
                parsed = datetime.strptime(text[: len(fmt) + 2], fmt)
                break
            except ValueError:
                parsed = None
    if parsed is None:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


class CricApiProvider(FixtureProvider):
    name = "cricapi"
    base_url = "https://api.cricapi.com/v1/matches"

    def __init__(self, api_key: str, timeout: float = 10.0):
        self.api_key = api_key
        self.timeout = timeout

    def get_upcoming(self, limit: int = 10) -> list[UpcomingFixture]:
        if not self.api_key:
            raise ProviderError("CRICAPI_KEY is not configured")
        try:
            response = httpx.get(self.base_url, params={"apikey": self.api_key, "offset": 0}, timeout=self.timeout)
            response.raise_for_status()
            payload = response.json()
        except Exception as exc:  # network / HTTP / JSON errors -> caller falls back to mock
            raise ProviderError(f"CricAPI request failed: {exc}") from exc

        if not isinstance(payload, dict) or payload.get("status") != "success":
            raise ProviderError(f"CricAPI returned an error: {payload.get('reason') if isinstance(payload, dict) else payload}")

        now = datetime.now(timezone.utc)
        fixtures: list[UpcomingFixture] = []
        for item in payload.get("data") or []:
            teams = [str(team) for team in (item.get("teams") or []) if team]
            if not any("india" in team.lower() for team in teams):
                continue
            match_type = str(item.get("matchType") or "").lower()
            title = str(item.get("name") or "")
            if "odi" not in match_type and "odi" not in title.lower():
                continue
            match_date = parse_provider_datetime(item.get("dateTimeGMT"))
            if match_date is None or match_date < now:
                continue
            opponent = next((team for team in teams if "india" not in team.lower()), None)
            fixtures.append(
                UpcomingFixture(
                    provider=self.name,
                    external_id=str(item.get("id")),
                    match_date=match_date,
                    opponent_name=opponent or "Unknown",
                    series_name=title or item.get("series_id"),
                    venue_name_raw=item.get("venue"),
                    is_mock=False,
                    raw_payload=item,
                )
            )
        fixtures.sort(key=lambda f: f.match_date)
        return fixtures[:limit]
