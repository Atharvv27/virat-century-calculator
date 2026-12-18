"""SQLAlchemy ORM models (PostgreSQL in production, SQLite for local development)."""
from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base

# JSONB on PostgreSQL, plain JSON on SQLite
JSONType = JSON().with_variant(JSONB(), "postgresql")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Venue(Base):
    __tablename__ = "venues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    city: Mapped[str | None] = mapped_column(String(120))
    country: Mapped[str] = mapped_column(String(80), nullable=False, default="Unknown")
    pitch_type: Mapped[str] = mapped_column(String(30), nullable=False, default="unknown")
    pitch_note: Mapped[str | None] = mapped_column(Text)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    short_name: Mapped[str | None] = mapped_column(String(10))


class Match(Base):
    __tablename__ = "matches"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    match_type: Mapped[str] = mapped_column(String(20), nullable=False, default="ODI")
    season: Mapped[str | None] = mapped_column(String(40))
    match_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    event_name: Mapped[str | None] = mapped_column(String(200))
    match_number: Mapped[str | None] = mapped_column(String(20))
    venue_id: Mapped[int] = mapped_column(ForeignKey("venues.id"), nullable=False, index=True)
    team1_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False)
    team2_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False)
    toss_winner_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id"))
    toss_decision: Mapped[str | None] = mapped_column(String(20))
    outcome_winner_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id"))
    outcome_result: Mapped[str | None] = mapped_column(String(30))
    is_day_night: Mapped[bool | None] = mapped_column(Boolean)
    overs: Mapped[int | None] = mapped_column(Integer)

    venue: Mapped[Venue] = relationship()
    team1: Mapped[Team] = relationship(foreign_keys=[team1_id])
    team2: Mapped[Team] = relationship(foreign_keys=[team2_id])
    toss_winner: Mapped[Team | None] = relationship(foreign_keys=[toss_winner_id])
    outcome_winner: Mapped[Team | None] = relationship(foreign_keys=[outcome_winner_id])
    innings: Mapped[list["Innings"]] = relationship(
        back_populates="match", order_by="Innings.innings_number", cascade="all, delete-orphan"
    )


class Innings(Base):
    __tablename__ = "innings"
    __table_args__ = (UniqueConstraint("match_id", "innings_number", name="uq_innings_match_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    match_id: Mapped[str] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), nullable=False)
    innings_number: Mapped[int] = mapped_column(Integer, nullable=False)
    batting_team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False)
    bowling_team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False)
    total_runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_wickets: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    balls_faced: Mapped[int | None] = mapped_column(Integer)
    target_runs: Mapped[int | None] = mapped_column(Integer)

    match: Mapped[Match] = relationship(back_populates="innings")
    batting_team: Mapped[Team] = relationship(foreign_keys=[batting_team_id])
    bowling_team: Mapped[Team] = relationship(foreign_keys=[bowling_team_id])
    batting_innings: Mapped[list["BattingInnings"]] = relationship(back_populates="innings")


class BattingInnings(Base):
    """One row per batter per innings; the app stores Virat Kohli's ODI innings here."""

    __tablename__ = "batting_innings"
    __table_args__ = (UniqueConstraint("innings_id", "player_name", name="uq_batting_innings_player"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    innings_id: Mapped[int] = mapped_column(ForeignKey("innings.id", ondelete="CASCADE"), nullable=False)
    match_id: Mapped[str] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), nullable=False)
    player_name: Mapped[str] = mapped_column(String(80), nullable=False)
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False)
    opposition_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), nullable=False, index=True)
    venue_id: Mapped[int] = mapped_column(ForeignKey("venues.id"), nullable=False, index=True)
    match_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    batting_position: Mapped[int | None] = mapped_column(Integer)
    runs: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    balls_faced: Mapped[int | None] = mapped_column(Integer)
    fours: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    sixes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_out: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    dismissal_type: Mapped[str | None] = mapped_column(String(40))
    is_century: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_fifty: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    @property
    def strike_rate(self) -> float | None:
        if not self.balls_faced:
            return None
        return round(100.0 * self.runs / self.balls_faced, 2)

    match: Mapped[Match] = relationship()
    innings: Mapped[Innings] = relationship(back_populates="batting_innings")
    team: Mapped[Team] = relationship(foreign_keys=[team_id])
    opposition: Mapped[Team] = relationship(foreign_keys=[opposition_id])
    venue: Mapped[Venue] = relationship()


class PlayerSetting(Base):
    """Single-row config for the tracked player (updated from the admin page/API)."""

    __tablename__ = "player_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    player_key: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False, default="Virat Kohli")
    cricsheet_name: Mapped[str] = mapped_column(String(80), nullable=False, default="V Kohli")
    current_centuries: Mapped[int] = mapped_column(Integer, nullable=False)
    target_centuries: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    note: Mapped[str | None] = mapped_column(Text)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class Fixture(Base):
    __tablename__ = "fixtures"
    __table_args__ = (UniqueConstraint("provider", "external_id", name="uq_fixture_provider_ext"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String(30), nullable=False)
    external_id: Mapped[str] = mapped_column(String(80), nullable=False)
    match_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    series_name: Mapped[str | None] = mapped_column(String(200))
    opponent_name: Mapped[str] = mapped_column(String(100), nullable=False)
    opponent_team_id: Mapped[int | None] = mapped_column(ForeignKey("teams.id"))
    venue_id: Mapped[int | None] = mapped_column(ForeignKey("venues.id"))
    venue_name_raw: Mapped[str | None] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="upcoming")
    is_mock: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    raw_payload: Mapped[dict | None] = mapped_column(JSONType)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    opponent_team: Mapped[Team | None] = relationship()
    venue: Mapped[Venue | None] = relationship()


class WeatherSnapshot(Base):
    __tablename__ = "weather_snapshots"
    __table_args__ = (UniqueConstraint("fixture_id", "forecast_date", name="uq_weather_fixture_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    fixture_id: Mapped[int | None] = mapped_column(ForeignKey("fixtures.id", ondelete="CASCADE"))
    venue_id: Mapped[int | None] = mapped_column(ForeignKey("venues.id"))
    forecast_date: Mapped[date] = mapped_column(Date, nullable=False)
    temperature_c: Mapped[float | None] = mapped_column(Float)
    humidity_pct: Mapped[float | None] = mapped_column(Float)
    precipitation_prob_pct: Mapped[float | None] = mapped_column(Float)
    wind_kph: Mapped[float | None] = mapped_column(Float)
    condition_text: Mapped[str | None] = mapped_column(String(120))
    source: Mapped[str] = mapped_column(String(40), nullable=False, default="open-meteo")
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class ScenarioDefinition(Base):
    __tablename__ = "scenario_definitions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    end_date: Mapped[date | None] = mapped_column(Date)
    remaining_years: Mapped[float | None] = mapped_column(Float)
    matches_per_year: Mapped[int | None] = mapped_column(Integer)
    is_preset: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class BacktestRun(Base):
    __tablename__ = "backtest_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    model_version: Mapped[str] = mapped_column(String(20), nullable=False)
    train_from: Mapped[date | None] = mapped_column(Date)
    train_to: Mapped[date | None] = mapped_column(Date)
    test_from: Mapped[date | None] = mapped_column(Date)
    test_to: Mapped[date | None] = mapped_column(Date)
    metrics: Mapped[dict | None] = mapped_column(JSONType)
    calibration: Mapped[list | None] = mapped_column(JSONType)
    details: Mapped[dict | None] = mapped_column(JSONType)


class SimulationRun(Base):
    __tablename__ = "simulation_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(String(30), nullable=False)
    params: Mapped[dict | None] = mapped_column(JSONType)
    result: Mapped[dict | None] = mapped_column(JSONType)
    model_version: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)


class SyncState(Base):
    """Single-row state for the automatic Cricsheet refresh job."""

    __tablename__ = "sync_state"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    source_url: Mapped[str] = mapped_column(String(300), nullable=False)
    source_etag: Mapped[str | None] = mapped_column(String(200))
    source_last_modified: Mapped[str | None] = mapped_column(String(120))
    # International centuries that do not come from ODIs (Test + T20I), captured on first sync.
    non_odi_centuries_offset: Mapped[int | None] = mapped_column(Integer)
    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_success_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_change_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_new_matches: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
