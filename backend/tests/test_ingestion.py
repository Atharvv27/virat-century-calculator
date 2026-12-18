"""Tests for the Cricsheet parser and idempotent ingestion using a synthetic match file."""
from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app.config import SEEDS_DIR
from app.database import Base
from app.ingestion.cricsheet import (
    ingest_cricsheet,
    load_day_night_meta,
    load_venue_meta,
    parse_match_file,
)
from app.models import BattingInnings, Innings, Match, Venue


def _delivery(batter, bowler, non_striker, batter_runs=0, extras=None, wicket=None):
    delivery = {
        "batter": batter,
        "bowler": bowler,
        "non_striker": non_striker,
        "runs": {"batter": batter_runs, "extras": sum((extras or {}).values()), "total": batter_runs + sum((extras or {}).values())},
    }
    if extras:
        delivery["extras"] = extras
    if wicket:
        delivery["wickets"] = [wicket]
    return delivery


def _sample_match(match_id: str = "9990001") -> dict:
    """India bat first; Kohli scores 157* (11 fours, 3 sixes) and Australia chase a target of 200."""
    first_innings_deliveries = [
        _delivery("RG Sharma", "P Kumar", "V Kohli", 1),
        # 10 legal balls by Kohli: 11 fours, 3 sixes, rest dots/singles
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 4) for _ in range(11)],
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 6) for _ in range(3)],
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 2) for _ in range(2)],
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 1) for _ in range(64)],
        # 31 more runs with wides/noballs mixed in
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 2, extras={"wides": 1}) for _ in range(5)],
        _delivery("V Kohli", "P Kumar", "RG Sharma", 3, extras={"noballs": 1}),
        *[_delivery("V Kohli", "P Kumar", "RG Sharma", 1) for _ in range(14)],
    ]
    # Kohli total: 44 + 18 + 4 + 64 + 3 + 14 = 147? keep exact: compute below
    second_innings_deliveries = [
        _delivery("AJ Finch", "JJ Bumrah", "DA Warner", 4),
        _delivery("DA Warner", "JJ Bumrah", "AJ Finch", 1),
    ]
    return {
        "meta": {"data_version": "1.1.0"},
        "info": {
            "balls_per_over": 6,
            "city": "Mumbai",
            "dates": ["2024-11-01"],
            "event": {"name": "Test ODI Series", "match_number": 2},
            "gender": "male",
            "match_type": "ODI",
            "outcome": {"winner": "India", "by": {"runs": 50}},
            "overs": 50,
            "players": {
                "India": ["RG Sharma", "V Kohli", "SS Iyer"],
                "Australia": ["AJ Finch", "DA Warner", "P Cummins"],
            },
            "season": "2024/25",
            "teams": ["India", "Australia"],
            "toss": {"winner": "India", "decision": "bat"},
            "venue": "Wankhede Stadium, Mumbai",
        },
        "innings": [
            {"team": "India", "overs": [{"over": 0, "deliveries": first_innings_deliveries}]},
            {"team": "Australia", "target": {"runs": 200, "overs": 50}, "overs": [{"over": 0, "deliveries": second_innings_deliveries}]},
        ],
    }


def test_parse_match_file_extracts_kohli_innings(tmp_path: Path):
    path = tmp_path / "9990001.json"
    path.write_text(json.dumps(_sample_match()), encoding="utf-8")
    venue_meta = load_venue_meta(SEEDS_DIR)
    day_night_meta = load_day_night_meta(SEEDS_DIR)

    parsed = parse_match_file(path, venue_meta, day_night_meta)
    match = parsed["match"]
    assert match["id"] == "9990001"
    assert match["team1"] == "India" and match["team2"] == "Australia"
    assert match["outcome_winner"] == "India" and match["outcome_result"] == "win"
    assert match["event_name"] == "Test ODI Series" and match["match_number"] == "2"
    assert match["is_day_night"] is None

    # Venue canonicalised through data/seeds/venue_aliases.csv
    assert parsed["venue"]["name"] == "Wankhede Stadium"
    assert parsed["venue"]["country"] == "India"
    assert parsed["venue"]["pitch_type"] == "batting"

    assert len(parsed["innings"]) == 2
    second = parsed["innings"][1]
    assert second["innings_number"] == 2
    assert second["batting_team"] == "Australia" and second["bowling_team"] == "India"
    assert second["target_runs"] == 200

    assert len(parsed["batting_innings"]) == 1
    kohli = parsed["batting_innings"][0]
    # expected runs: 11*4 + 3*6 + 2*2 + 64*1 + 5*2 + 3 + 14*1 = 44+18+4+64+10+3+14 = 157
    assert kohli["runs"] == 157
    assert kohli["fours"] == 11 and kohli["sixes"] == 3
    assert kohli["is_out"] is False and kohli["dismissal_type"] == "not out"
    assert kohli["is_century"] is True
    assert kohli["batting_position"] == 2
    # balls faced: all Kohli deliveries except the 5 wides; the no-ball still counts as a ball faced
    assert kohli["balls_faced"] == 11 + 3 + 2 + 64 + 1 + 14
    # first innings total = 1 (Rohit) + 157 (Kohli) + extras 5 wides + 1 no ball = 164
    assert parsed["innings"][0]["total_runs"] == 164


def test_parse_match_without_kohli_has_no_batting_rows(tmp_path: Path):
    data = _sample_match()
    data["info"]["players"]["India"] = ["RG Sharma", "SS Iyer", "KL Rahul"]
    for innings in data["innings"]:
        for over in innings["overs"]:
            for delivery in over["deliveries"]:
                if delivery["batter"] == "V Kohli":
                    delivery["batter"] = "KL Rahul"
                if delivery["non_striker"] == "V Kohli":
                    delivery["non_striker"] = "SS Iyer"
    path = tmp_path / "9990002.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    parsed = parse_match_file(path, load_venue_meta(SEEDS_DIR), {})
    assert parsed["batting_innings"] == []
    assert len(parsed["innings"]) == 2


def test_ingest_is_idempotent_and_links_relations(tmp_path: Path):
    raw_dir = tmp_path / "raw"
    raw_dir.mkdir()
    (raw_dir / "9990001.json").write_text(json.dumps(_sample_match("9990001")), encoding="utf-8")
    (raw_dir / "9990002.json").write_text(json.dumps(_sample_match("9990002")), encoding="utf-8")

    engine = create_engine(f"sqlite:///{(tmp_path / 'ingest.db').as_posix()}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    with Session() as session:
        first = ingest_cricsheet(session, raw_dir, SEEDS_DIR, limit=1)
        assert first["matches_inserted"] == 1
        assert first["batting_innings_inserted"] == 1
        assert first["errors"] == []

        second = ingest_cricsheet(session, raw_dir, SEEDS_DIR)
        assert second["matches_skipped"] == 1
        assert second["matches_inserted"] == 1
        assert second["batting_innings_inserted"] == 1

        third = ingest_cricsheet(session, raw_dir, SEEDS_DIR)
        assert third["matches_inserted"] == 0 and third["matches_skipped"] == 2

        assert session.scalar(select(func.count()).select_from(Match)) == 2
        assert session.scalar(select(func.count()).select_from(Innings)) == 4
        assert session.scalar(select(func.count()).select_from(BattingInnings)) == 2
        venue = session.scalar(select(Venue).where(Venue.name == "Wankhede Stadium"))
        assert venue is not None and venue.pitch_type == "batting"
        batting = session.scalars(select(BattingInnings)).first()
        assert batting.is_century is True and batting.runs == 157
        assert batting.innings.innings_number == 1
        # no duplicate canonical venue created for the alias name
        assert session.scalar(select(func.count()).select_from(Venue)) == 1
    engine.dispose()
