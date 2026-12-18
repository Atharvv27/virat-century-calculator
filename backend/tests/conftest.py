"""Make the backend package importable in tests and provide shared fixtures."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """FastAPI TestClient backed by a temporary SQLite database with synthetic Kohli data."""
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.config import get_settings
    from app.database import Base, get_db
    from app.main import app
    from app.models import BattingInnings, Innings, Match, PlayerSetting, ScenarioDefinition, Team, Venue
    from datetime import date, datetime, timedelta, timezone

    # Keep tests hermetic: never pick up the real admin key or cron secret from the repo `.env`.
    monkeypatch.setenv("ADMIN_API_KEY", "change-me-admin-key")
    monkeypatch.setenv("CRON_SECRET", "")
    get_settings.cache_clear()

    engine = create_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    with TestSession() as session:
        india = Team(name="India", display_name="India", short_name="IND")
        australia = Team(name="Australia", display_name="Australia", short_name="AUS")
        england = Team(name="England", display_name="England", short_name="ENG")
        wankhede = Venue(
            name="Wankhede Stadium", city="Mumbai", country="India", pitch_type="batting", pitch_note="Flat deck", latitude=18.9389, longitude=72.8258
        )
        lords = Venue(name="Lord's", city="London", country="England", pitch_type="balanced", pitch_note="Seam and swing", latitude=51.5294, longitude=-0.1727)
        session.add_all([india, australia, england, wankhede, lords])
        session.flush()

        start = date(2010, 1, 1)
        for i in range(60):
            match_date = start + timedelta(days=30 * i)
            venue = wankhede if i % 2 == 0 else lords
            opponent = australia if i % 3 == 0 else (england if i % 3 == 1 else australia)
            chasing = i % 2 == 1
            match = Match(
                id=f"m{i:03d}",
                match_type="ODI",
                match_date=match_date,
                venue=venue,
                team1=india if not chasing else opponent,
                team2=opponent if not chasing else india,
                toss_decision="field" if chasing else "bat",
                outcome_result="win",
                is_day_night=None,
                overs=50,
            )
            session.add(match)
            session.flush()
            innings_number = 2 if chasing else 1
            innings = Innings(
                match=match,
                innings_number=innings_number,
                batting_team=india,
                bowling_team=opponent,
                total_runs=280,
                total_wickets=6,
                balls_faced=300,
            )
            session.add(innings)
            session.flush()
            runs = 120 if i % 5 == 0 else 45
            session.add(
                BattingInnings(
                    innings=innings,
                    match=match,
                    player_name="V Kohli",
                    team_id=india.id,
                    opposition_id=opponent.id,
                    venue_id=venue.id,
                    match_date=match_date,
                    batting_position=3,
                    runs=runs,
                    balls_faced=110,
                    fours=10,
                    sixes=1,
                    is_out=(i % 5 != 0),
                    dismissal_type="not out" if i % 5 == 0 else "caught",
                    is_century=runs >= 100,
                    is_fifty=runs >= 50,
                )
            )
        session.add(
            PlayerSetting(
                player_key="virat_kohli",
                display_name="Virat Kohli",
                cricsheet_name="V Kohli",
                current_centuries=87,
                target_centuries=100,
                note="test seed",
                updated_at=datetime.now(timezone.utc),
            )
        )
        session.add(ScenarioDefinition(name="Test scenario", end_date=date(2030, 12, 31), matches_per_year=20, is_preset=True, sort_order=1))
        session.commit()

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    # Avoid real network calls to Open-Meteo during tests
    monkeypatch.setattr("app.routers.predict.get_fixture_weather", lambda *args, **kwargs: (None, "test"))
    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
