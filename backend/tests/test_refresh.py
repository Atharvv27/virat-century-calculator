"""Tests for the automatic Cricsheet refresh job and Postgres URL handling."""
from __future__ import annotations

import json
import zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

import app.services.refresh as refresh_module
from app.database import Base, resolve_database_url
from app.models import BattingInnings, Innings, Match, PlayerSetting, SyncState, Team, Venue
from app.services.refresh import refresh_cricsheet


def _match_json(match_id: str, match_date: str, kohli_runs: int) -> dict:
    """Minimal Cricsheet-shaped ODI file: India bat first, Kohli scores kohli_runs."""
    deliveries = []
    remaining = kohli_runs
    ball = 0
    while remaining > 0:
        runs = min(4, remaining)
        deliveries.append(
            {
                "batter": "V Kohli",
                "bowler": "P Cummins",
                "non_striker": "RG Sharma",
                "runs": {"batter": runs, "extras": 0, "total": runs},
            }
        )
        remaining -= runs
        ball += 1
    while len(deliveries) < 30:
        deliveries.append(
            {
                "batter": "RG Sharma",
                "bowler": "P Cummins",
                "non_striker": "V Kohli",
                "runs": {"batter": 1, "extras": 0, "total": 1},
            }
        )
    return {
        "meta": {"data_version": "1.0", "created": "2027-01-10", "revision": 1},
        "info": {
            "dates": [match_date],
            "match_type": "ODI",
            "overs": 50,
            "teams": ["India", "Australia"],
            "venue": "Wankhede Stadium, Mumbai",
            "city": "Mumbai",
            "toss": {"winner": "India", "decision": "bat"},
            "outcome": {"winner": "India", "by": {"runs": 10}},
            "event": {"name": f"Auto refresh test {match_id}", "match_number": 1},
            "players": {"India": ["RG Sharma", "V Kohli"], "Australia": ["P Cummins"]},
        },
        "innings": [
            {
                "team": "India",
                "overs": [{"over": i, "deliveries": [d]} for i, d in enumerate(deliveries)],
            }
        ],
    }


def _write_zip(path: Path, files: dict[str, dict]) -> Path:
    with zipfile.ZipFile(path, "w") as archive:
        for name, payload in files.items():
            archive.writestr(f"{name}.json", json.dumps(payload))
    return path


@pytest.fixture()
def refresh_env(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{(tmp_path / 'refresh.db').as_posix()}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    monkeypatch.setattr(refresh_module, "engine", engine)
    monkeypatch.setattr(refresh_module, "SessionLocal", TestSession)

    with TestSession() as session:
        india = Team(name="India", display_name="India", short_name="IND")
        australia = Team(name="Australia", display_name="Australia", short_name="AUS")
        venue = Venue(name="Wankhede Stadium", city="Mumbai", country="India", pitch_type="batting")
        session.add_all([india, australia, venue])
        session.flush()
        for idx, (match_id, runs) in enumerate([("old1", 120), ("old2", 40)]):
            match = Match(
                id=match_id,
                match_type="ODI",
                match_date=date(2024, 1, 1) + timedelta(days=30 * idx),
                venue=venue,
                team1=india,
                team2=australia,
                toss_decision="bat",
                outcome_result="win",
                overs=50,
            )
            session.add(match)
            session.flush()
            innings = Innings(
                match=match,
                innings_number=1,
                batting_team=india,
                bowling_team=australia,
                total_runs=280,
                total_wickets=6,
                balls_faced=300,
            )
            session.add(innings)
            session.flush()
            session.add(
                BattingInnings(
                    innings=innings,
                    match=match,
                    player_name="V Kohli",
                    team_id=india.id,
                    opposition_id=australia.id,
                    venue_id=venue.id,
                    match_date=match.match_date,
                    batting_position=3,
                    runs=runs,
                    balls_faced=90,
                    fours=8,
                    sixes=1,
                    is_out=True,
                    dismissal_type="caught",
                    is_century=runs >= 100,
                    is_fifty=runs >= 50,
                )
            )
        # 1 ODI century in DB + 31 non-ODI (Test + T20I) centuries = 32 international centuries.
        session.add(
            PlayerSetting(
                player_key="virat_kohli",
                display_name="Virat Kohli",
                cricsheet_name="V Kohli",
                current_centuries=32,
                target_centuries=100,
                note="test seed",
                updated_at=datetime.now(timezone.utc),
            )
        )
        session.commit()
    try:
        yield engine, TestSession, tmp_path
    finally:
        engine.dispose()


def test_refresh_ingests_new_match_and_auto_increments_centuries(refresh_env):
    _engine, TestSession, tmp_path = refresh_env
    archive = _write_zip(
        tmp_path / "cricsheet.zip",
        {
            "old1": _match_json("old1", "2024-01-01", 120),  # already in DB -> skipped
            "new1": _match_json("new1", "2027-01-10", 100),  # new ODI century
        },
    )

    with TestSession() as session:
        result = refresh_cricsheet(session, source_url=str(archive), run_backtest=False)
        assert result["status"] == "updated"
        assert result["new_matches"] == 1
        assert result["odi_centuries"] == 2
        assert result["current_centuries"] == 33
        assert result["centuries_updated"] is True

        setting = session.scalar(select(PlayerSetting))
        assert setting.current_centuries == 33
        assert setting.note.startswith("Auto-updated from Cricsheet")

        state = session.scalar(select(SyncState))
        assert state.non_odi_centuries_offset == 31
        assert state.last_error is None
        assert state.last_new_matches == 1

        assert session.get(Match, "new1") is not None
        new_innings = session.scalars(
            select(BattingInnings).where(BattingInnings.match_id == "new1")
        ).all()
        assert len(new_innings) == 1
        assert new_innings[0].is_century is True

        # Same archive again: ETag/Last-Modified unchanged -> no download, no changes.
        again = refresh_cricsheet(session, source_url=str(archive), run_backtest=False)
        assert again["status"] == "unchanged"
        assert again["new_matches"] == 0
        assert session.scalar(select(PlayerSetting)).current_centuries == 33


def test_refresh_ingests_match_without_century_but_keeps_count(refresh_env):
    _engine, TestSession, tmp_path = refresh_env
    archive = _write_zip(
        tmp_path / "cricsheet2.zip",
        {"new2": _match_json("new2", "2027-02-01", 40)},
    )
    with TestSession() as session:
        result = refresh_cricsheet(session, source_url=str(archive), run_backtest=False)
        assert result["new_matches"] == 1
        assert result["current_centuries"] == 32
        assert result["centuries_updated"] is False
        assert session.scalar(select(PlayerSetting)).current_centuries == 32


def test_refresh_failure_keeps_existing_data_and_records_error(refresh_env):
    _engine, TestSession, tmp_path = refresh_env
    broken = tmp_path / "broken.zip"
    broken.write_bytes(b"this is not a zip archive")

    with TestSession() as session:
        with pytest.raises(Exception):
            refresh_cricsheet(session, source_url=str(broken), run_backtest=False)
        session.rollback()
        setting = session.scalar(select(PlayerSetting))
        state = session.scalar(select(SyncState))
        assert setting.current_centuries == 32  # untouched
        assert state is not None and state.last_error and "zip" in state.last_error.lower()


def test_postgres_urls_use_psycopg3_driver():
    assert resolve_database_url("postgres://u:p@host:5432/db") == "postgresql+psycopg://u:p@host:5432/db"
    assert resolve_database_url("postgresql://u:p@host/db?sslmode=require") == "postgresql+psycopg://u:p@host/db?sslmode=require"


def test_cron_endpoint_requires_credentials(client):
    assert client.get("/api/v1/cron/refresh").status_code == 401
    assert client.get("/api/v1/cron/refresh", headers={"Authorization": "Bearer wrong"}).status_code == 401
