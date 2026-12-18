"""Provider factory + fixture synchronisation with graceful fallback to mock data."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ...config import Settings
from ...models import Fixture, Team, Venue
from .base import FixtureProvider, UpcomingFixture
from .cricapi import CricApiProvider
from .mock import MockFixtureProvider
from .sportmonks import SportMonksProvider


def build_provider(settings: Settings) -> FixtureProvider:
    """Pick the configured provider; falls back to mock if provider/key is missing."""
    choice = (settings.fixtures_provider or "mock").strip().lower()
    if choice == "cricapi" and settings.cricapi_key:
        return CricApiProvider(settings.cricapi_key, timeout=settings.http_timeout_seconds)
    if choice == "sportmonks" and settings.sportmonks_key:
        return SportMonksProvider(settings.sportmonks_key, timeout=settings.http_timeout_seconds)
    return MockFixtureProvider()


def resolve_venue_by_name(session: Session, raw_name: str | None) -> Venue | None:
    """Best-effort mapping from a provider's venue string to a stored Venue row."""
    if not raw_name:
        return None
    needle = raw_name.strip().lower()
    short = needle.split(",")[0].strip()
    venues = list(session.scalars(select(Venue)))
    for venue in venues:
        if venue.name.lower() == needle or venue.name.lower() == short:
            return venue
    for venue in venues:
        name = venue.name.lower()
        if short and (short in name or name in short):
            return venue
    return None


def resolve_team_by_name(session: Session, name: str | None) -> Team | None:
    if not name:
        return None
    needle = name.strip().lower()
    teams = list(session.scalars(select(Team)))
    for team in teams:
        names = {(team.name or "").lower(), (team.display_name or "").lower(), (team.short_name or "").lower()}
        if needle in names:
            return team
    for team in teams:
        if needle and (needle in (team.name or "").lower() or (team.name or "").lower() in needle):
            return team
    return None


def _upsert_fixture(session: Session, item: UpcomingFixture, now: datetime) -> Fixture:
    venue = resolve_venue_by_name(session, item.venue_name_raw)
    opponent_team = resolve_team_by_name(session, item.opponent_name)
    existing = session.scalar(
        select(Fixture).where(Fixture.provider == item.provider, Fixture.external_id == item.external_id)
    )
    if existing is None:
        existing = Fixture(provider=item.provider, external_id=item.external_id, match_date=item.match_date)
        session.add(existing)
    existing.match_date = item.match_date
    existing.series_name = item.series_name
    existing.opponent_name = opponent_team.display_name if opponent_team else item.opponent_name
    existing.opponent_team_id = opponent_team.id if opponent_team else None
    existing.venue_id = venue.id if venue else None
    existing.venue_name_raw = item.venue_name_raw or (venue.name if venue else None)
    existing.is_mock = item.is_mock
    existing.raw_payload = item.raw_payload
    existing.fetched_at = now
    existing.status = "upcoming" if item.match_date >= now else "completed"
    return existing


def sync_fixtures(session: Session, settings: Settings, limit: int = 10) -> tuple[str, list[Fixture]]:
    """Fetch upcoming fixtures (live provider or mock fallback), upsert them and return (source, rows)."""
    provider = build_provider(settings)
    now = datetime.now(timezone.utc)
    try:
        items = provider.get_upcoming(limit=limit)
        if not items and provider.name != "mock":
            raise RuntimeError("Provider returned no upcoming fixtures")
    except Exception:
        provider = MockFixtureProvider()
        items = provider.get_upcoming(limit=limit)

    for item in items:
        _upsert_fixture(session, item, now)
    session.commit()

    rows = session.scalars(
        select(Fixture)
        .where(Fixture.provider == provider.name, Fixture.match_date >= now)
        .order_by(Fixture.match_date.asc())
        .limit(limit)
    ).all()
    return provider.name, list(rows)
