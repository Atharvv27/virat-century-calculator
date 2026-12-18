"""Load Kohli's ODI innings from the database into a pandas DataFrame."""
from __future__ import annotations

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from ..models import BattingInnings, Match, Team, Venue


def load_innings_df(session: Session, player_name: str = "V Kohli") -> pd.DataFrame:
    """Return one row per ODI innings batted by the player, sorted chronologically."""
    stmt = (
        select(BattingInnings, Match, Venue, Team)
        .join(Match, BattingInnings.match_id == Match.id)
        .join(Venue, BattingInnings.venue_id == Venue.id)
        .join(Team, BattingInnings.opposition_id == Team.id)
        .options(joinedload(BattingInnings.innings))
        .where(BattingInnings.player_name == player_name)
        .order_by(BattingInnings.match_date.asc(), BattingInnings.id.asc())
    )
    rows = session.execute(stmt).all()

    records: list[dict] = []
    for batting, match, venue, opposition in rows:
        country = venue.country or "Unknown"
        if country == "India":
            home_away = "home"
        elif country == "Unknown":
            home_away = "unknown"
        else:
            home_away = "away"

        if match.is_day_night is True:
            day_night_state = "night"
        elif match.is_day_night is False:
            day_night_state = "day"
        else:
            day_night_state = "unknown"

        records.append(
            {
                "id": batting.id,
                "match_id": batting.match_id,
                "match_date": batting.match_date,
                "innings_number": batting.innings.innings_number if batting.innings else None,
                "innings_state": "chasing" if _is_chasing(batting) else "batting_first",
                "venue_id": venue.id,
                "venue_name": venue.name,
                "venue_city": venue.city,
                "venue_country": country,
                "pitch_type": venue.pitch_type or "unknown",
                "home_away": home_away,
                "opposition_id": opposition.id,
                "opposition_name": opposition.display_name or opposition.name,
                "opposition_short": opposition.short_name,
                "runs": batting.runs,
                "balls_faced": batting.balls_faced,
                "fours": batting.fours,
                "sixes": batting.sixes,
                "is_out": bool(batting.is_out),
                "dismissal_type": batting.dismissal_type,
                "is_century": int(bool(batting.is_century)),
                "is_fifty": int(bool(batting.is_fifty)),
                "is_day_night": match.is_day_night,
                "day_night_state": day_night_state,
            }
        )

    df = pd.DataFrame(records)
    if df.empty:
        return df
    return df.sort_values(["match_date", "id"]).reset_index(drop=True)


def _is_chasing(batting: BattingInnings) -> bool:
    """True if the player's team batted second (chasing)."""
    innings = batting.innings
    if innings is not None:
        return innings.innings_number == 2
    return False
