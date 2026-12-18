"""Unit tests for shrinkage, form weighting, probability model and Monte Carlo simulation."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from app.services.model import (
    ModelConfig,
    compute_form_estimate,
    context_probability,
    estimate_factors,
)
from app.services.simulation import simulate_centuries
from app.services.stats import beta_shrink, weighted_form


def _toy_df(n: int = 80) -> pd.DataFrame:
    """Two venues, two oppositions, alternating home/away, ~20% centuries."""
    rows = []
    for i in range(n):
        rows.append(
            {
                "id": i,
                "match_date": pd.Timestamp("2015-01-01") + pd.Timedelta(days=20 * i),
                "venue_id": 1 if i % 2 == 0 else 2,
                "opposition_id": 10 if i % 4 == 0 else 20,
                "pitch_type": "batting" if i % 2 == 0 else "unknown",
                "home_away": "home" if i % 2 == 0 else "away",
                "innings_state": "chasing" if i % 3 == 0 else "batting_first",
                "day_night_state": "unknown",
                "is_century": 1 if i % 5 == 0 else 0,
                "runs": 120 if i % 5 == 0 else 40,
                "is_out": True,
            }
        )
    return pd.DataFrame(rows)


def test_beta_shrink_pulls_small_samples_toward_baseline():
    p0 = 0.2
    small = beta_shrink(2, 3, p0, kappa=20)  # raw 0.667
    large = beta_shrink(20, 100, p0, kappa=20)  # raw 0.2
    assert small.raw_rate == pytest.approx(0.6667, abs=1e-3)
    assert small.shrunk_rate == pytest.approx((2 + 20 * p0) / (3 + 20))
    assert small.shrunk_rate < 0.45  # strongly pulled toward 0.2
    assert large.shrunk_rate == pytest.approx(0.2)
    # More data => narrower interval
    assert (small.ci_high - small.ci_low) > (large.ci_high - large.ci_low)
    assert 0 < small.ci_low <= small.shrunk_rate <= small.ci_high < 1


def test_beta_shrink_zero_innings_returns_baseline():
    result = beta_shrink(0, 0, 0.18, kappa=10)
    assert result.shrunk_rate == pytest.approx(0.18)


def test_weighted_form_gives_more_weight_to_recent_innings():
    recent_century = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    old_century = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]
    recent = weighted_form(recent_century, p0=0.2, lam=0.85, kappa_form=5)
    old = weighted_form(old_century, p0=0.2, lam=0.85, kappa_form=5)
    assert recent["weighted_rate_raw"] > old["weighted_rate_raw"]
    assert recent["factor_raw"] > old["factor_raw"]
    # Shrinkage keeps factors modest
    sum_w = (1 - 0.85 ** 10) / 0.15
    assert old["weighted_rate_shrunk"] == pytest.approx((0.85 ** 9 + 5 * 0.2) / (sum_w + 5), rel=1e-6)


def test_estimate_factors_and_context_probability():
    df = _toy_df()
    config = ModelConfig()
    estimates = estimate_factors(df, config)
    assert estimates.innings == 80
    assert estimates.centuries == 16
    assert estimates.p0 == pytest.approx(0.2)

    # Unknown pitch / day-night keys are neutral
    assert estimates.factor("pitch", "unknown") == 1.0
    assert estimates.factor("day_night", "night") == 1.0
    assert estimates.factor("venue", 999) == 1.0

    # Missing buckets => probability equals baseline
    neutral = context_probability(estimates, config)
    assert neutral["combined"] == pytest.approx(estimates.p0)

    with_venue = context_probability(estimates, config, venue_key=1, home_away_key="home")
    assert 0 < with_venue["combined"] < 1
    # Factors are clamped and damped into a reasonable range
    for dimension in ("venue", "opposition", "pitch", "home_away", "innings"):
        for bucket in estimates.dimensions[dimension].values():
            assert 0.5 <= bucket.factor_clipped <= 2.0
            assert 0 < bucket.factor_applied < 10


def test_compute_form_estimate_uses_last_window():
    df = _toy_df()
    config = ModelConfig()
    form = compute_form_estimate(df, 0.2, config)
    assert form["window_used"] == config.form_window
    assert form["recent_flags_most_recent_first"] == [int(v) for v in df["is_century"].tail(10).tolist()][::-1]
    assert config.form_factor_min <= form["factor_applied"] <= config.form_factor_max


def test_simulation_outputs_valid_distribution_and_range():
    config = ModelConfig()
    kwargs = dict(
        baseline_rate=0.18,
        centuries=56,
        innings=308,
        current_centuries=87,
        target_centuries=100,
        n_innings=100,
        form_factor_now=1.0,
        config=config,
    )
    first = simulate_centuries(rng=np.random.default_rng(42), **kwargs)
    second = simulate_centuries(rng=np.random.default_rng(42), **kwargs)
    assert first == second  # deterministic with the same seed

    assert 0.0 <= first["p_reach_target"] <= 1.0
    assert first["total_centuries_range"]["p10"] <= first["total_centuries_range"]["p50"] <= first["total_centuries_range"]["p90"]
    assert first["expected_total"] == pytest.approx(87 + first["expected_additional"], abs=0.01)
    assert sum(item["probability"] for item in first["distribution"]) == pytest.approx(1.0, abs=1e-4)
    assert all(item["total_centuries"] >= 87 and item["probability"] > 0 for item in first["distribution"])
    # With ~18% rate over 100 innings, reaching 100 (13 more) should be very likely
    assert first["p_reach_target"] > 0.7


def test_simulation_edge_cases():
    config = ModelConfig()
    zero = simulate_centuries(
        baseline_rate=0.18, centuries=56, innings=308, current_centuries=87, target_centuries=100,
        n_innings=0, form_factor_now=1.0, config=config, rng=np.random.default_rng(1),
    )
    assert zero["p_reach_target"] == 0.0
    assert zero["expected_total"] == 87.0
    assert zero["distribution"] == [{"total_centuries": 87, "probability": 1.0}]

    already = simulate_centuries(
        baseline_rate=0.18, centuries=56, innings=308, current_centuries=100, target_centuries=100,
        n_innings=10, form_factor_now=1.0, config=config, rng=np.random.default_rng(1),
    )
    assert already["p_reach_target"] == 1.0
