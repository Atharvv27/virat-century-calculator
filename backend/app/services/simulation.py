"""Monte Carlo simulation of future ODI centuries.

For each of 10,000 simulations:
  1. Draw the baseline century rate from its Beta posterior: p0_s ~ Beta(C + 1, I - C + 1).
  2. For each future innings t, form decays toward the baseline:
         f_form(t) = 1 + (f_form_now - 1) * lambda_decay ** (t - 1)
         p_t = clip(p0_s * f_form(t), prob_min, prob_max)
  3. additional_s ~ sum_t Bernoulli(p_t)
  4. total_s = current_centuries + additional_s
"""
from __future__ import annotations

import numpy as np

from .model import ModelConfig


def _percentiles(values: np.ndarray) -> dict[str, float]:
    p10, p50, p90 = np.percentile(values, [10, 50, 90])
    return {"p10": round(float(p10), 2), "p50": round(float(p50), 2), "p90": round(float(p90), 2)}


def simulate_centuries(
    *,
    baseline_rate: float,
    centuries: int,
    innings: int,
    current_centuries: int,
    target_centuries: int,
    n_innings: int,
    form_factor_now: float,
    config: ModelConfig,
    rng: np.random.Generator,
    simulations: int | None = None,
    include_parameter_uncertainty: bool = True,
    decay_form: bool = True,
) -> dict:
    """Run the Monte Carlo simulation and return probability, expectations, ranges and histogram."""
    sims = int(simulations or config.simulations)
    n_innings = int(max(n_innings, 0))

    if include_parameter_uncertainty:
        # Jeffreys-style posterior around the observed ODI rate
        p0_s = rng.beta(centuries + 1.0, (innings - centuries) + 1.0, size=sims)
    else:
        p0_s = np.full(sims, baseline_rate, dtype=float)

    if n_innings > 0:
        t = np.arange(1, n_innings + 1, dtype=float)
        if decay_form:
            form_path = 1.0 + (float(form_factor_now) - 1.0) * (config.lambda_decay ** (t - 1.0))
        else:
            form_path = np.ones(n_innings, dtype=float)
        prob_matrix = np.clip(p0_s[:, None] * form_path[None, :], config.prob_min, config.prob_max)
        additional = (rng.random((sims, n_innings)) < prob_matrix).sum(axis=1).astype(int)
    else:
        additional = np.zeros(sims, dtype=int)

    totals = current_centuries + additional
    p_reach = float((totals >= target_centuries).mean())

    # Histogram over the full integer support [min .. max]
    min_total = int(totals.min())
    max_total = int(totals.max())
    counts = np.bincount(totals - min_total, minlength=max_total - min_total + 1)
    distribution = [
        {"total_centuries": int(min_total + offset), "probability": round(float(count) / sims, 6)}
        for offset, count in enumerate(counts)
        if count > 0
    ]

    return {
        "p_reach_target": round(p_reach, 6),
        "expected_total": round(float(totals.mean()), 3),
        "expected_additional": round(float(additional.mean()), 3),
        "total_centuries_range": _percentiles(totals),
        "additional_centuries_range": _percentiles(additional),
        "distribution": distribution,
        "simulations": sims,
        "remaining_innings": n_innings,
    }
