"""Cricsheet ODI ball-by-ball JSON ingestion pipeline.

The pipeline parses every ODI match file, derives match / innings summaries and
extracts the tracked batter's (Virat Kohli) innings, then loads everything into
PostgreSQL (or SQLite for local development) with SQLAlchemy.
"""
from __future__ import annotations

import csv
import json
from datetime import date
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import BattingInnings, Innings, Match, Team, Venue

TRACKED_PLAYER = "V Kohli"


# ---------------------------------------------------------------------------
# Seed loaders
# ---------------------------------------------------------------------------
def load_venue_meta(seeds_dir: Path) -> dict[str, dict[str, Any]]:
    """Map raw Cricsheet venue name -> canonical venue metadata (country, pitch type, coords)."""
    meta: dict[str, dict[str, Any]] = {}
    path = Path(seeds_dir) / "venue_aliases.csv"
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            raw = (row.get("cricsheet_venue") or "").strip()
            if not raw:
                continue

            def _coord(value: str | None) -> float | None:
                try:
                    return float(value) if value not in (None, "") else None
                except ValueError:
                    return None

            meta[raw] = {
                "name": (row.get("canonical_name") or raw).strip(),
                "city": (row.get("city") or "").strip() or None,
                "country": (row.get("country") or "Unknown").strip() or "Unknown",
                "pitch_type": (row.get("pitch_type") or "unknown").strip() or "unknown",
                "pitch_note": (row.get("pitch_note") or "").strip() or None,
                "latitude": _coord(row.get("latitude")),
                "longitude": _coord(row.get("longitude")),
            }
    return meta


def load_team_meta(seeds_dir: Path) -> dict[str, dict[str, str]]:
    path = Path(seeds_dir) / "team_short_names.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def load_day_night_meta(seeds_dir: Path) -> dict[str, bool]:
    """Optional curated mapping: match_id -> is_day_night (Cricsheet has no day/night field)."""
    path = Path(seeds_dir) / "match_day_night.csv"
    result: dict[str, bool] = {}
    if not path.exists():
        return result
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            match_id = (row.get("match_id") or "").strip()
            value = (row.get("is_day_night") or "").strip().lower()
            if match_id and value in {"true", "false", "1", "0", "yes", "no"}:
                result[match_id] = value in {"true", "1", "yes"}
    return result


def load_mock_fixture_seed(seeds_dir: Path) -> list[dict[str, Any]]:
    path = Path(seeds_dir) / "mock_fixtures.json"
    if not path.exists():
        return []
    return json.loads(path.read_text(encoding="utf-8"))


def _fallback_short_name(team_name: str) -> str:
    words = [w for w in team_name.replace("-", " ").split() if w]
    if not words:
        return "???"
    if len(words) == 1:
        return words[0][:3].upper()
    return "".join(w[0] for w in words)[:3].upper()


# ---------------------------------------------------------------------------
# Pure parser (easy to unit test without a database)
# ---------------------------------------------------------------------------
def parse_match_file(
    path: Path,
    venue_meta: dict[str, dict[str, Any]],
    day_night_meta: dict[str, bool],
    player_name: str = TRACKED_PLAYER,
) -> dict[str, Any]:
    """Parse one Cricsheet JSON file into match, innings and player-innings rows."""
    path = Path(path)
    data = json.loads(path.read_text(encoding="utf-8"))
    info = data["info"]
    match_id = path.stem

    teams: list[str] = list(info.get("teams", []))
    if len(teams) < 2:
        raise ValueError(f"Match {match_id} does not have two teams")

    raw_venue = (info.get("venue") or "Unknown Venue").strip()
    meta = venue_meta.get(raw_venue)
    if meta:
        venue = dict(meta)
    else:
        venue = {
            "name": raw_venue,
            "city": info.get("city"),
            "country": "Unknown",
            "pitch_type": "unknown",
            "pitch_note": None,
            "latitude": None,
            "longitude": None,
        }

    event = info.get("event") or {}
    outcome = info.get("outcome") or {}
    winner = outcome.get("winner")
    if winner:
        outcome_result = "win"
    else:
        outcome_result = outcome.get("result") or "unknown"

    toss = info.get("toss") or {}
    dates = info.get("dates") or []
    if not dates:
        raise ValueError(f"Match {match_id} has no date")
    match_date = date.fromisoformat(dates[0])

    match_row: dict[str, Any] = {
        "id": match_id,
        "match_type": info.get("match_type", "ODI"),
        "season": info.get("season"),
        "match_date": match_date,
        "event_name": event.get("name"),
        "match_number": str(event["match_number"]) if event.get("match_number") is not None else None,
        "venue_name": venue["name"],
        "team1": teams[0],
        "team2": teams[1],
        "toss_winner": toss.get("winner"),
        "toss_decision": toss.get("decision"),
        "outcome_winner": winner,
        "outcome_result": outcome_result,
        "is_day_night": day_night_meta.get(match_id),
        "overs": info.get("overs"),
    }

    players_by_team: dict[str, list[str]] = info.get("players") or {}
    innings_rows: list[dict[str, Any]] = []
    batting_rows: list[dict[str, Any]] = []

    for raw_inn in data.get("innings", []):
        # Skip super overs: only regulation ODI innings count
        if raw_inn.get("super_over"):
            continue
        if len(innings_rows) >= 2:
            break

        batting_team = raw_inn.get("team")
        bowling_team = next((t for t in teams if t != batting_team), None)
        if batting_team is None or bowling_team is None:
            continue

        total_runs = 0
        total_wickets = 0
        legal_balls = 0
        batted = False
        p_runs = 0
        p_balls = 0
        p_fours = 0
        p_sixes = 0
        p_out = False
        p_dismissal: str | None = None

        for over in raw_inn.get("overs", []):
            for delivery in over.get("deliveries", []):
                runs = delivery.get("runs", {})
                extras = delivery.get("extras", {}) or {}
                total_runs += int(runs.get("total", 0))
                total_wickets += len(delivery.get("wickets", []) or [])
                if "wides" not in extras and "noballs" not in extras:
                    legal_balls += 1

                if delivery.get("batter") == player_name:
                    batted = True
                    batter_runs = int(runs.get("batter", 0))
                    p_runs += batter_runs
                    if "wides" not in extras:
                        p_balls += 1
                    if batter_runs == 4:
                        p_fours += 1
                    elif batter_runs == 6:
                        p_sixes += 1
                for wicket in delivery.get("wickets", []) or []:
                    if wicket.get("player_out") == player_name and not p_out:
                        p_out = True
                        p_dismissal = wicket.get("kind")

        innings_number = len(innings_rows) + 1
        target = raw_inn.get("target") or {}
        innings_rows.append(
            {
                "innings_number": innings_number,
                "batting_team": batting_team,
                "bowling_team": bowling_team,
                "total_runs": total_runs,
                "total_wickets": total_wickets,
                "balls_faced": legal_balls,
                "target_runs": target.get("runs"),
            }
        )

        if batted:
            lineup = players_by_team.get(batting_team, [])
            batting_position = lineup.index(player_name) + 1 if player_name in lineup else None
            batting_rows.append(
                {
                    "innings_number": innings_number,
                    "player_name": player_name,
                    "batting_team": batting_team,
                    "bowling_team": bowling_team,
                    "batting_position": batting_position,
                    "runs": p_runs,
                    "balls_faced": p_balls,
                    "fours": p_fours,
                    "sixes": p_sixes,
                    "is_out": p_out,
                    "dismissal_type": p_dismissal or "not out",
                    "is_century": p_runs >= 100,
                    "is_fifty": p_runs >= 50,
                }
            )

    return {
        "match": match_row,
        "venue": venue,
        "innings": innings_rows,
        "batting_innings": batting_rows,
    }


# ---------------------------------------------------------------------------
# Database ingestion
# ---------------------------------------------------------------------------
def _get_or_create_team(session: Session, cache: dict[str, Team], name: str, team_meta: dict[str, dict[str, str]]) -> Team:
    if name in cache:
        return cache[name]
    meta = team_meta.get(name, {})
    team = Team(
        name=name,
        display_name=meta.get("display_name", name),
        short_name=meta.get("short_name", _fallback_short_name(name)),
    )
    session.add(team)
    session.flush()
    cache[name] = team
    return team


def _get_or_create_venue(session: Session, cache: dict[str, Venue], venue: dict[str, Any]) -> Venue:
    if venue["name"] in cache:
        return cache[venue["name"]]
    row = Venue(
        name=venue["name"],
        city=venue.get("city"),
        country=venue.get("country") or "Unknown",
        pitch_type=venue.get("pitch_type") or "unknown",
        pitch_note=venue.get("pitch_note"),
        latitude=venue.get("latitude"),
        longitude=venue.get("longitude"),
    )
    session.add(row)
    session.flush()
    cache[venue["name"]] = row
    return row


def ingest_cricsheet(
    session: Session,
    raw_dir: Path,
    seeds_dir: Path,
    player_name: str = TRACKED_PLAYER,
    limit: int | None = None,
    progress_every: int = 500,
    verbose: bool = False,
) -> dict[str, Any]:
    """Ingest Cricsheet ODI JSON files into the database. Idempotent: existing matches are skipped."""
    files = sorted(Path(raw_dir).glob("*.json"))
    if limit is not None:
        files = files[:limit]

    venue_meta = load_venue_meta(seeds_dir)
    team_meta = load_team_meta(seeds_dir)
    day_night_meta = load_day_night_meta(seeds_dir)

    existing_matches = set(session.scalars(select(Match.id)))
    teams: dict[str, Team] = {team.name: team for team in session.scalars(select(Team))}
    venues: dict[str, Venue] = {venue.name: venue for venue in session.scalars(select(Venue))}

    stats: dict[str, Any] = {
        "files_found": len(files),
        "matches_inserted": 0,
        "matches_skipped": 0,
        "innings_inserted": 0,
        "batting_innings_inserted": 0,
        "errors": [],
        "tracked_player": player_name,
    }

    for index, path in enumerate(files):
        try:
            parsed = parse_match_file(path, venue_meta, day_night_meta, player_name=player_name)
        except Exception as exc:  # keep going: one bad file must not break the pipeline
            stats["errors"].append({"file": path.name, "error": str(exc)})
            continue

        match_row = parsed["match"]
        match_id = match_row["id"]
        if match_id in existing_matches:
            stats["matches_skipped"] += 1
            continue

        venue = _get_or_create_venue(session, venues, parsed["venue"])
        team1 = _get_or_create_team(session, teams, match_row["team1"], team_meta)
        team2 = _get_or_create_team(session, teams, match_row["team2"], team_meta)
        toss_winner = teams.get(match_row["toss_winner"]) if match_row["toss_winner"] else None
        outcome_winner = teams.get(match_row["outcome_winner"]) if match_row["outcome_winner"] else None

        match = Match(
            id=match_id,
            match_type=match_row["match_type"],
            season=match_row["season"],
            match_date=match_row["match_date"],
            event_name=match_row["event_name"],
            match_number=match_row["match_number"],
            venue=venue,
            team1=team1,
            team2=team2,
            toss_winner=toss_winner,
            toss_decision=match_row["toss_decision"],
            outcome_winner=outcome_winner,
            outcome_result=match_row["outcome_result"],
            is_day_night=match_row["is_day_night"],
            overs=match_row["overs"],
        )
        session.add(match)

        innings_objects: dict[int, Innings] = {}
        for inn in parsed["innings"]:
            obj = Innings(
                match=match,
                innings_number=inn["innings_number"],
                batting_team=teams[inn["batting_team"]],
                bowling_team=teams[inn["bowling_team"]],
                total_runs=inn["total_runs"],
                total_wickets=inn["total_wickets"],
                balls_faced=inn["balls_faced"],
                target_runs=inn["target_runs"],
            )
            session.add(obj)
            innings_objects[inn["innings_number"]] = obj

        session.flush()

        for bat in parsed["batting_innings"]:
            session.add(
                BattingInnings(
                    innings=innings_objects[bat["innings_number"]],
                    match=match,
                    player_name=bat["player_name"],
                    team_id=teams[bat["batting_team"]].id,
                    opposition_id=teams[bat["bowling_team"]].id,
                    venue_id=venue.id,
                    match_date=match_row["match_date"],
                    batting_position=bat["batting_position"],
                    runs=bat["runs"],
                    balls_faced=bat["balls_faced"],
                    fours=bat["fours"],
                    sixes=bat["sixes"],
                    is_out=bat["is_out"],
                    dismissal_type=bat["dismissal_type"],
                    is_century=bat["is_century"],
                    is_fifty=bat["is_fifty"],
                )
            )
            stats["batting_innings_inserted"] += 1

        stats["matches_inserted"] += 1
        stats["innings_inserted"] += len(parsed["innings"])
        existing_matches.add(match_id)

        if (index + 1) % progress_every == 0:
            session.commit()
            if verbose:
                print(f"Processed {index + 1}/{len(files)} files...")

    session.commit()
    return stats
