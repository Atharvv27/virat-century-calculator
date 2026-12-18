"""CLI: run the walk-forward backtest and store the report.

Usage (from the backend directory):
    python -m app.scripts.run_backtest
    python -m app.scripts.run_backtest --min-train 150 --step 10 --horizon 20
"""
from __future__ import annotations

import argparse
import json

from ..database import SessionLocal, init_db
from ..services.backtest import run_and_store_backtest
from ..services.model import ModelConfig


def main() -> None:
    parser = argparse.ArgumentParser(description="Run walk-forward backtest")
    parser.add_argument("--min-train", type=int, default=150)
    parser.add_argument("--step", type=int, default=10)
    parser.add_argument("--horizon", type=int, default=20)
    parser.add_argument("--simulations", type=int, default=10000)
    args = parser.parse_args()

    init_db()
    config = ModelConfig()
    with SessionLocal() as session:
        report = run_and_store_backtest(
            session,
            config=config,
            min_train=args.min_train,
            step=args.step,
            horizon=args.horizon,
            simulations=args.simulations,
        )

    summary = {
        "run_id": report["run_id"],
        "train_window": report["train_window"],
        "test_window": report["test_window"],
        "metrics": report["metrics"],
        "calibration": report["calibration"],
        "coverage": {k: v for k, v in report["details"]["coverage"].items() if k != "rows"},
        "ablations": report["details"]["ablations"],
        "feature_weights": config.feature_weights,
    }
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
