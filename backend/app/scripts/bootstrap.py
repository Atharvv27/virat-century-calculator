"""One-shot bootstrap: download Cricsheet data (if needed), ingest, seed and run the backtest.

Usage (from the backend directory):
    python -m app.scripts.bootstrap
    python -m app.scripts.bootstrap --skip-backtest
    python -m app.scripts.bootstrap --force-download

This is the command to run once after deploying the backend to a fresh database
(e.g. Render + PostgreSQL), or on a new local machine.
"""
from __future__ import annotations

import argparse
import json
import urllib.request
import zipfile
from pathlib import Path

from ..config import DATA_DIR, RAW_CRICSHEET_DIR, SEEDS_DIR
from ..database import SessionLocal, init_db
from ..ingestion.cricsheet import TRACKED_PLAYER, ingest_cricsheet
from ..services.backtest import run_and_store_backtest
from ..services.model import ModelConfig
from .seed import seed_player_settings, seed_scenarios

CRICSHEET_URL = "https://cricsheet.org/downloads/odis_male_json.zip"


def ensure_raw_data(force: bool = False) -> Path:
    """Make sure the extracted Cricsheet ODI JSON files exist; download them if missing."""
    raw_dir = Path(RAW_CRICSHEET_DIR)
    has_files = raw_dir.exists() and any(raw_dir.glob("*.json"))
    if has_files and not force:
        return raw_dir

    raw_zip = DATA_DIR / "raw" / "odis_male_json.zip"
    raw_zip.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading Cricsheet ODI JSON archive from {CRICSHEET_URL} ...")
    urllib.request.urlretrieve(CRICSHEET_URL, raw_zip)
    raw_dir.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(raw_zip) as zf:
        zf.extractall(raw_dir)
    print(f"Extracted {len(list(raw_dir.glob('*.json')))} match files to {raw_dir}")
    return raw_dir


def main() -> None:
    parser = argparse.ArgumentParser(description="Bootstrap database: download + ingest + seed (+ backtest)")
    parser.add_argument("--skip-backtest", action="store_true", help="Do not run the walk-forward backtest")
    parser.add_argument("--force-download", action="store_true", help="Re-download the Cricsheet archive even if present")
    parser.add_argument("--limit", type=int, default=None, help="Only ingest first N JSON files (quick smoke test)")
    args = parser.parse_args()

    raw_dir = ensure_raw_data(force=args.force_download)
    init_db()

    with SessionLocal() as session:
        stats = ingest_cricsheet(
            session,
            raw_dir=raw_dir,
            seeds_dir=SEEDS_DIR,
            player_name=TRACKED_PLAYER,
            limit=args.limit,
        )
        print(
            json.dumps(
                {
                    "matches_inserted": stats["matches_inserted"],
                    "matches_skipped": stats["matches_skipped"],
                    "innings_inserted": stats["innings_inserted"],
                    "batting_innings_inserted": stats["batting_innings_inserted"],
                    "parse_error_count": len(stats["errors"]),
                },
                indent=2,
            )
        )
        print("player_settings:", seed_player_settings(session))
        print("scenarios:", seed_scenarios(session))
        session.commit()

    if not args.skip_backtest:
        print("Running walk-forward backtest ...")
        with SessionLocal() as session:
            report = run_and_store_backtest(session, config=ModelConfig(), simulations=ModelConfig().simulations)
        metrics = report["metrics"]
        print(
            json.dumps(
                {
                    "run_id": report["run_id"],
                    "brier": metrics["brier"],
                    "brier_skill_score": metrics["brier_skill_score"],
                    "coverage_rate": metrics["coverage_rate"],
                },
                indent=2,
            )
        )
    print("Bootstrap complete.")


if __name__ == "__main__":
    main()
