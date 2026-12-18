"""CLI: ingest Cricsheet ODI JSON files into the database.

Usage (from the backend directory):
    python -m app.scripts.ingest_cricsheet
    python -m app.scripts.ingest_cricsheet --limit 50      # quick test with 50 files
    python -m app.scripts.ingest_cricsheet --recreate      # drop and rebuild all tables (destructive!)
"""
from __future__ import annotations

import argparse
import json

from ..config import RAW_CRICSHEET_DIR, SEEDS_DIR
from ..database import Base, SessionLocal, engine, init_db
from ..ingestion.cricsheet import TRACKED_PLAYER, ingest_cricsheet


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest Cricsheet ODI JSON data")
    parser.add_argument("--raw-dir", default=str(RAW_CRICSHEET_DIR), help="Folder with Cricsheet match JSON files")
    parser.add_argument("--limit", type=int, default=None, help="Only process first N files (for quick tests)")
    parser.add_argument("--recreate", action="store_true", help="Drop all tables before ingesting")
    parser.add_argument("--player", default=TRACKED_PLAYER, help="Cricsheet name of the tracked batter")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()

    if args.recreate:
        Base.metadata.drop_all(bind=engine)
    init_db()

    with SessionLocal() as session:
        stats = ingest_cricsheet(
            session,
            raw_dir=args.raw_dir,
            seeds_dir=SEEDS_DIR,
            player_name=args.player,
            limit=args.limit,
            verbose=args.verbose,
        )
    printable = {k: v for k, v in stats.items() if k != "errors"}
    print(json.dumps(printable, indent=2))
    if stats["errors"]:
        print("Errors (first 5):", json.dumps(stats["errors"][:5], indent=2))


if __name__ == "__main__":
    main()
