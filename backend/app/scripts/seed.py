"""Seed config data: player settings and what-if scenario presets.

Usage (from the backend directory):
    python -m app.scripts.seed
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone

from sqlalchemy import select

from ..config import SEEDS_DIR, get_settings
from ..database import SessionLocal, init_db
from ..models import PlayerSetting, ScenarioDefinition


def seed_player_settings(session) -> str:
    """Create the player config row from data/seeds/player_settings.json if it does not exist."""
    seed_path = SEEDS_DIR / "player_settings.json"
    seed = json.loads(seed_path.read_text(encoding="utf-8"))
    existing = session.scalar(select(PlayerSetting).where(PlayerSetting.player_key == seed["player_key"]))
    if existing:
        # Never overwrite admin edits on re-seed
        return f"player_settings already present (current_centuries={existing.current_centuries})"
    session.add(
        PlayerSetting(
            player_key=seed["player_key"],
            display_name=seed.get("display_name", "Virat Kohli"),
            cricsheet_name=seed.get("cricsheet_name", "V Kohli"),
            current_centuries=seed["current_centuries"],
            target_centuries=seed.get("target_centuries", 100),
            note=seed.get("note"),
            updated_at=datetime.now(timezone.utc),
        )
    )
    return f"player_settings seeded (current_centuries={seed['current_centuries']}, target={seed.get('target_centuries', 100)})"


def seed_scenarios(session) -> str:
    """Upsert what-if preset scenarios from data/seeds/scenario_presets.json."""
    presets = json.loads((SEEDS_DIR / "scenario_presets.json").read_text(encoding="utf-8"))
    created = 0
    for item in presets:
        existing = session.scalar(select(ScenarioDefinition).where(ScenarioDefinition.name == item["name"]))
        end_date = date.fromisoformat(item["end_date"]) if item.get("end_date") else None
        values = {
            "description": item.get("description"),
            "end_date": end_date,
            "remaining_years": item.get("remaining_years"),
            "matches_per_year": item.get("matches_per_year"),
            "is_preset": item.get("is_preset", True),
            "sort_order": item.get("sort_order", 0),
        }
        if existing:
            for key, value in values.items():
                setattr(existing, key, value)
        else:
            session.add(ScenarioDefinition(name=item["name"], **values))
            created += 1
    return f"scenarios seeded ({created} new, {len(presets)} total)"


def main() -> None:
    init_db()
    with SessionLocal() as session:
        print(seed_player_settings(session))
        print(seed_scenarios(session))
        session.commit()
    print("Seed complete. DATABASE_URL =", get_settings().database_url)


if __name__ == "__main__":
    main()
