"""Walk-forward backtest for the century probability model.

Methodology
-----------
* Innings are sorted chronologically. For every cutoff (expanding window, step 10 innings)
  all factors are estimated using only innings before the cutoff.
* The next `horizon` (20) innings are predicted one by one. Each prediction uses the
  factors from the training window plus the form from the previous 10 innings (known at
  prediction time) - no future information leaks into the model.
* Metrics: Brier score, Brier Skill Score vs constant baseline, log loss, ROC-AUC and
  calibration (equal-count bins + ECE).
* Count-level check: from each cutoff, simulate the next `horizon` innings with the same
  Monte Carlo engine used by the calculator and measure how often the actual number of
  centuries falls inside the predicted 80% interval (P10-P90).
* Ablation: every factor is disabled one at a time to see whether it helps or hurts.
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from scipy import stats as scipy_stats
from sqlalchemy.orm import Session

from ..config import PROCESSED_DIR
from ..models import BacktestRun
from .data import load_innings_df
from .model import (
    DIMENSIONS,
    FORM_DIMENSION,
    ModelConfig,
    compute_form_estimate,
    context_probability,
    estimate_factors,
)
from .simulation import simulate_centuries

FEATURE_NAMES = ["venue", "opposition", "pitch", "home_away", "innings", "day_night", "form"]


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------
def _roc_auc(y_true: np.ndarray, y_score: np.ndarray) -> float | None:
    y_true = np.asarray(y_true, dtype=int)
    y_score = np.asarray(y_score, dtype=float)
    positives = int((y_true == 1).sum())
    negatives = int((y_true == 0).sum())
    if positives == 0 or negatives == 0:
        return None
    ranks = scipy_stats.rankdata(y_score)  # average ranks handle ties correctly
    rank_sum_pos = float(ranks[y_true == 1].sum())
    return float((rank_sum_pos - positives * (positives + 1) / 2.0) / (positives * negatives))


def _log_loss(y_true: np.ndarray, y_prob: np.ndarray) -> float:
    p = np.clip(np.asarray(y_prob, dtype=float), 1e-6, 1 - 1e-6)
    y = np.asarray(y_true, dtype=float)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def calibration_table(y_true: np.ndarray, y_pred: np.ndarray, n_bins: int = 8) -> list[dict]:
    """Equal-count (quantile) calibration bins: predicted vs observed century rate."""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    if len(y_pred) == 0:
        return []
    order = np.argsort(y_pred, kind="mergesort")
    rows: list[dict] = []
    for chunk in np.array_split(order, min(n_bins, len(order))):
        if len(chunk) == 0:
            continue
        rows.append(
            {
                "bin_low": round(float(y_pred[chunk].min()), 4),
                "bin_high": round(float(y_pred[chunk].max()), 4),
                "count": int(len(chunk)),
                "mean_pred": round(float(y_pred[chunk].mean()), 4),
                "observed_rate": round(float(y_true[chunk].mean()), 4),
            }
        )
    return rows


def _ece(calibration: list[dict], total: int) -> float:
    if total == 0:
        return 0.0
    return float(sum(row["count"] / total * abs(row["mean_pred"] - row["observed_rate"]) for row in calibration))


def binary_metrics(y_true: np.ndarray, y_pred: np.ndarray, baseline_pred: np.ndarray) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    baseline_pred = np.asarray(baseline_pred, dtype=float)
    calibration = calibration_table(y_true, y_pred)
    brier = float(np.mean((y_pred - y_true) ** 2))
    brier_baseline = float(np.mean((baseline_pred - y_true) ** 2))
    return {
        "n_predictions": int(len(y_true)),
        "observed_rate": round(float(y_true.mean()), 5),
        "mean_predicted": round(float(y_pred.mean()), 5),
        "brier": round(brier, 6),
        "brier_baseline": round(brier_baseline, 6),
        "brier_skill_score": round(1.0 - brier / brier_baseline, 5) if brier_baseline > 0 else None,
        "log_loss": round(_log_loss(y_true, y_pred), 6),
        "log_loss_baseline": round(_log_loss(y_true, baseline_pred), 6),
        "auc": round(_roc_auc(y_true, y_pred), 5) if _roc_auc(y_true, y_pred) is not None else None,
        "ece": round(_ece(calibration, len(y_true)), 5),
        "calibration": calibration,
    }


# ---------------------------------------------------------------------------
# Walk-forward prediction
# ---------------------------------------------------------------------------
def _predict_innings(
    df: pd.DataFrame,
    config: ModelConfig,
    cutoffs: list[int],
    horizon: int,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return (predictions, actuals, train_baseline) for all walk-forward test innings."""
    preds: list[float] = []
    actuals: list[int] = []
    baselines: list[float] = []

    for cutoff in cutoffs:
        train = df.iloc[:cutoff]
        test = df.iloc[cutoff : cutoff + horizon]
        est = estimate_factors(train, config)
        window = config.form_window

        for position in test.index:
            row = df.loc[position]
            history = df.iloc[max(0, position - window) : position]
            form = compute_form_estimate(history, est.p0, config)
            pitch_key = row["pitch_type"] if row["pitch_type"] not in ("unknown", None) else None
            home_key = row["home_away"] if row["home_away"] not in ("unknown", None) else None
            dn_key = row["day_night_state"] if row["day_night_state"] not in ("unknown", None) else None
            factors = context_probability(
                est,
                config,
                venue_key=int(row["venue_id"]),
                opposition_key=int(row["opposition_id"]),
                pitch_key=pitch_key,
                home_away_key=home_key,
                innings_key=row["innings_state"],
                day_night_key=dn_key,
                form_factor=float(form["factor_applied"]),
            )
            preds.append(float(factors["combined"]))
            actuals.append(int(row["is_century"]))
            baselines.append(float(est.p0))

    return np.asarray(preds), np.asarray(actuals), np.asarray(baselines)


def _coverage_check(
    df: pd.DataFrame,
    config: ModelConfig,
    cutoffs: list[int],
    horizon: int,
    simulations: int,
    seed: int,
) -> list[dict]:
    """Simulate each test window with the calculator engine and check 80% interval coverage."""
    rows: list[dict] = []
    for cutoff in cutoffs:
        train = df.iloc[:cutoff]
        test = df.iloc[cutoff : cutoff + horizon]
        est = estimate_factors(train, config)
        form = compute_form_estimate(train, est.p0, config)
        sim = simulate_centuries(
            baseline_rate=est.p0,
            centuries=est.centuries,
            innings=est.innings,
            current_centuries=0,
            target_centuries=10_000,
            n_innings=len(test),
            form_factor_now=float(form["factor_applied"]),
            config=config,
            rng=np.random.default_rng(seed + cutoff),
            simulations=simulations,
        )
        actual = int(test["is_century"].sum())
        low = sim["additional_centuries_range"]["p10"]
        high = sim["additional_centuries_range"]["p90"]
        rows.append(
            {
                "cutoff": int(cutoff),
                "train_through": str(train["match_date"].iloc[-1]),
                "test_from": str(test["match_date"].iloc[0]),
                "test_to": str(test["match_date"].iloc[-1]),
                "actual_centuries": actual,
                "predicted_mean": sim["expected_additional"],
                "p10": low,
                "p50": sim["additional_centuries_range"]["p50"],
                "p90": high,
                "covered": bool(low <= actual <= high),
            }
        )
    return rows


def run_backtest(
    df: pd.DataFrame,
    config: ModelConfig,
    *,
    min_train: int = 150,
    step: int = 10,
    horizon: int = 20,
    simulations: int = 10000,
    seed: int = 12345,
) -> dict[str, Any]:
    """Run the full walk-forward backtest + ablations on a Kohli innings dataframe."""
    df = df.sort_values(["match_date", "id"]).reset_index(drop=True)
    if len(df) < min_train + horizon:
        raise ValueError(f"Need at least {min_train + horizon} innings for the backtest, got {len(df)}")

    cutoffs = list(range(min_train, len(df) - horizon + 1, step))
    preds, actuals, baselines = _predict_innings(df, config, cutoffs, horizon)
    full = binary_metrics(actuals, preds, baselines)

    # Factor ablations: disable one factor at a time (weight 0 => factor 1.0)
    ablations: list[dict] = []
    for feature in FEATURE_NAMES:
        ablated_config = config.with_weights({feature: 0.0})
        ab_preds, ab_actuals, ab_baselines = _predict_innings(df, ablated_config, cutoffs, horizon)
        ab_metrics = binary_metrics(ab_actuals, ab_preds, ab_baselines)
        ablations.append(
            {
                "factor": feature,
                "brier_without": ab_metrics["brier"],
                "brier_full": full["brier"],
                "delta_brier": round(ab_metrics["brier"] - full["brier"], 6),
                "brier_skill_score_without": ab_metrics["brier_skill_score"],
                "helps": bool(ab_metrics["brier"] > full["brier"]),
            }
        )

    coverage_rows = _coverage_check(df, config, cutoffs, horizon, simulations, seed)
    coverage_count = sum(1 for row in coverage_rows if row["covered"])
    coverage = {
        "cutoffs": len(coverage_rows),
        "covered": coverage_count,
        "coverage_rate": round(coverage_count / len(coverage_rows), 4) if coverage_rows else None,
        "nominal": 0.8,
        "mean_actual": round(float(np.mean([row["actual_centuries"] for row in coverage_rows])), 3),
        "mean_predicted": round(float(np.mean([row["predicted_mean"] for row in coverage_rows])), 3),
        "rows": coverage_rows,
    }

    metrics = {k: v for k, v in full.items() if k != "calibration"}
    metrics["coverage_rate"] = coverage["coverage_rate"]
    metrics["mean_actual_per_window"] = coverage["mean_actual"]
    metrics["mean_predicted_per_window"] = coverage["mean_predicted"]

    return {
        "metrics": metrics,
        "calibration": full["calibration"],
        "details": {
            "coverage": coverage,
            "ablations": ablations,
            "cutoffs": coverage_rows,
            "methodology": {
                "type": "walk_forward_expanding_window",
                "min_train_innings": min_train,
                "step_innings": step,
                "horizon_innings": horizon,
                "simulations_per_cutoff": simulations,
                "seed": seed,
                "calibration_bins": "equal-count (quantile), 8 bins",
                "cutoffs": cutoffs,
            },
        },
    }


def run_and_store_backtest(
    session: Session,
    *,
    player_name: str = "V Kohli",
    config: ModelConfig | None = None,
    min_train: int = 150,
    step: int = 10,
    horizon: int = 20,
    simulations: int = 10000,
    seed: int = 12345,
    save_json: bool = True,
) -> dict[str, Any]:
    """Run the backtest on database data, store a BacktestRun row and write a JSON report."""
    cfg = config or ModelConfig()
    df = load_innings_df(session, player_name)
    result = run_backtest(df, cfg, min_train=min_train, step=step, horizon=horizon, simulations=simulations, seed=seed)

    run = BacktestRun(
        created_at=datetime.now(timezone.utc),
        model_version=cfg.version,
        train_from=df["match_date"].iloc[0],
        train_to=df["match_date"].iloc[min_train - 1],
        test_from=df["match_date"].iloc[min_train],
        test_to=df["match_date"].iloc[-1],
        metrics=result["metrics"],
        calibration=result["calibration"],
        details=result["details"],
    )
    session.add(run)
    session.commit()
    session.refresh(run)

    report = {
        "run_id": run.id,
        "created_at": run.created_at.isoformat(),
        "model_version": cfg.version,
        "train_window": {"from": str(run.train_from), "to": str(run.train_to)},
        "test_window": {"from": str(run.test_from), "to": str(run.test_to)},
        **result,
    }
    if save_json:
        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
        target = Path(PROCESSED_DIR) / "backtest_report.json"
        target.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def _date_or_none(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value))
