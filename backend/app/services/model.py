"""Century probability model: baseline rate + shrunk adjustment factors.

Math summary
------------
baseline            p0 = ODI centuries / ODI innings
bucket rate         p_b = (C_b + kappa * p0) / (I_b + kappa)        (Beta-Binomial shrinkage)
factor              f_b = clip(p_b / p0, factor_min, factor_max) ** weight
single innings      p_ctx = clip(p0 * prod(factors), prob_min, prob_max)
recent form         f_form from exponentially weighted century rate of the last 10 innings
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from .stats import ShrinkResult, beta_shrink, weighted_form

# Dimension name -> (dataframe column, kappa, keys that mean "no adjustment")
DIMENSIONS: dict[str, tuple[str, str, set]] = {
    "venue": ("venue_id", "kappa_venue", set()),
    "opposition": ("opposition_id", "kappa_opp", set()),
    "pitch": ("pitch_type", "kappa_pitch", {"unknown", None}),
    "home_away": ("home_away", "kappa_split", {"unknown", None}),
    "innings": ("innings_state", "kappa_split", {None}),
    "day_night": ("day_night_state", "kappa_split", {"unknown", None}),
}

FORM_DIMENSION = "form"


@dataclass(frozen=True)
class ModelConfig:
    version: str = "v1.0"
    # Shrinkage strengths (prior pseudo-innings). Chosen with the walk-forward backtest:
    # strong shrinkage is needed because Kohli's per-innings century signal is noisy.
    kappa_venue: float = 20.0
    kappa_opp: float = 20.0
    kappa_pitch: float = 20.0
    kappa_split: float = 20.0
    kappa_form: float = 5.0
    # Recent form
    lambda_form: float = 0.85
    form_window: int = 10
    # Decay of current form for future generic innings: f(t) = 1 + (f_now - 1) * lambda_decay^(t-1)
    lambda_decay: float = 0.85
    # Safety clamps
    factor_min: float = 0.5
    factor_max: float = 2.0
    form_factor_min: float = 0.6
    form_factor_max: float = 1.8
    prob_min: float = 0.005
    prob_max: float = 0.95
    # Monte Carlo
    simulations: int = 10000
    posterior_draws: int = 2000
    # Damping exponent applied to each clipped factor: applied_factor = clipped_factor ** weight.
    # Tuned with the walk-forward backtest. Undamped factors (weight 1.0) overfit badly
    # (Brier Skill Score ~ -0.10); these damped weights give a small but stable improvement
    # over the constant baseline. Weight 0.0 disables a factor completely.
    feature_weights: dict[str, float] = field(
        default_factory=lambda: {
            "venue": 0.35,
            "opposition": 0.10,
            "pitch": 0.10,
            "home_away": 0.25,
            "innings": 0.10,
            "day_night": 0.10,
            "form": 0.35,
        }
    )

    def weight(self, dimension: str) -> float:
        return float(self.feature_weights.get(dimension, 1.0))

    def with_weights(self, weights: dict[str, float]) -> "ModelConfig":
        merged = dict(self.feature_weights)
        merged.update(weights)
        return ModelConfig(**{**self.__dict__, "feature_weights": merged})


@dataclass
class BucketEstimate:
    dimension: str
    key: Any
    shrink: ShrinkResult
    factor_raw: float
    factor_clipped: float
    factor_applied: float
    weight: float

    def as_dict(self) -> dict:
        return {
            "dimension": self.dimension,
            "key": self.key,
            "innings": self.shrink.innings,
            "centuries": self.shrink.centuries,
            "raw_rate": self.shrink.raw_rate,
            "century_probability": self.shrink.shrunk_rate,
            "ci80": [self.shrink.ci_low, self.shrink.ci_high],
            "alpha": self.shrink.alpha,
            "beta": self.shrink.beta,
            "factor_raw": self.factor_raw,
            "factor": self.factor_applied,
            "weight": self.weight,
        }


@dataclass
class FactorEstimates:
    p0: float
    centuries: int
    innings: int
    alpha0: float
    beta0: float
    dimensions: dict[str, dict[Any, BucketEstimate]]
    config: ModelConfig

    def lookup(self, dimension: str, key: Any) -> BucketEstimate | None:
        return self.dimensions.get(dimension, {}).get(key)

    def factor(self, dimension: str, key: Any) -> float:
        """Applied factor for a context key; unknown/missing buckets return 1.0 (neutral)."""
        est = self.lookup(dimension, key)
        return est.factor_applied if est is not None else 1.0


def clamp(value: float, low: float, high: float) -> float:
    return float(min(max(value, low), high))


def compute_form_estimate(df: pd.DataFrame, p0: float, config: ModelConfig) -> dict:
    """Form estimate using the most recent `form_window` innings of the given dataframe."""
    if df.empty:
        recent: list[int] = []
    else:
        recent = [int(v) for v in df["is_century"].tail(config.form_window).tolist()][::-1]  # most recent first
    base = weighted_form(recent, p0, config.lambda_form, config.kappa_form)
    clipped = clamp(base["factor_raw"], config.form_factor_min, config.form_factor_max)
    applied = clipped ** config.weight(FORM_DIMENSION)
    return {
        **base,
        "factor_clipped": clipped,
        "factor_applied": applied,
        "recent_flags_most_recent_first": recent,
        "lambda": config.lambda_form,
        "kappa": config.kappa_form,
        "window": config.form_window,
    }


def estimate_factors(df: pd.DataFrame, config: ModelConfig) -> FactorEstimates:
    """Estimate baseline rate and all bucket factors from a Kohli innings dataframe."""
    innings = int(len(df))
    if innings == 0:
        raise ValueError("No batting innings available to estimate the model")
    centuries = int(df["is_century"].sum())
    p0 = centuries / innings
    if p0 <= 0:
        raise ValueError("Baseline century rate is zero; cannot estimate factors")
    alpha0 = centuries + 1.0
    beta0 = (innings - centuries) + 1.0

    dimensions: dict[str, dict[Any, BucketEstimate]] = {}
    for dimension, (column, kappa_attr, excluded) in DIMENSIONS.items():
        kappa = float(getattr(config, kappa_attr))
        weight = config.weight(dimension)
        bucket: dict[Any, BucketEstimate] = {}
        subset = df[~df[column].isin(excluded)] if excluded else df
        if len(subset) > 0:
            grouped = subset.groupby(column, dropna=True)["is_century"].agg(["size", "sum"])
            for key, row in grouped.iterrows():
                shrink = beta_shrink(float(row["sum"]), float(row["size"]), p0, kappa)
                factor_raw = shrink.shrunk_rate / p0
                low, high = (
                    (config.form_factor_min, config.form_factor_max)
                    if dimension == FORM_DIMENSION
                    else (config.factor_min, config.factor_max)
                )
                clipped = clamp(factor_raw, low, high)
                applied = clipped ** weight
                # numpy ints are not JSON friendly; normalise keys
                if isinstance(key, (np.integer,)):
                    key = int(key)
                bucket[key] = BucketEstimate(
                    dimension=dimension,
                    key=key,
                    shrink=shrink,
                    factor_raw=float(factor_raw),
                    factor_clipped=float(clipped),
                    factor_applied=float(applied),
                    weight=weight,
                )
        dimensions[dimension] = bucket

    return FactorEstimates(
        p0=float(p0),
        centuries=centuries,
        innings=innings,
        alpha0=float(alpha0),
        beta0=float(beta0),
        dimensions=dimensions,
        config=config,
    )


def combine_factors(baseline: float, factors: dict[str, float], config: ModelConfig) -> float:
    """Multiply the baseline by every factor and clamp into the allowed probability range."""
    probability = baseline
    for value in factors.values():
        probability *= value
    return clamp(probability, config.prob_min, config.prob_max)


def context_probability(
    estimates: FactorEstimates,
    config: ModelConfig,
    *,
    venue_key: Any = None,
    opposition_key: Any = None,
    pitch_key: Any = None,
    home_away_key: Any = None,
    innings_key: Any = None,
    day_night_key: Any = None,
    form_factor: float = 1.0,
) -> dict[str, float]:
    """Point-estimate century probability for one innings with a given context."""
    factors = {
        "venue": estimates.factor("venue", venue_key) if venue_key is not None else 1.0,
        "opposition": estimates.factor("opposition", opposition_key) if opposition_key is not None else 1.0,
        "pitch": estimates.factor("pitch", pitch_key) if pitch_key is not None else 1.0,
        "home_away": estimates.factor("home_away", home_away_key) if home_away_key is not None else 1.0,
        "innings": estimates.factor("innings", innings_key) if innings_key is not None else 1.0,
        "day_night": estimates.factor("day_night", day_night_key) if day_night_key is not None else 1.0,
        "form": float(form_factor),
    }
    combined = combine_factors(estimates.p0, factors, config)
    return {**factors, "baseline": estimates.p0, "combined": combined}


def context_probability_interval(
    estimates: FactorEstimates,
    config: ModelConfig,
    rng: np.random.Generator,
    *,
    context_keys: dict[str, Any],
    form_estimate: dict | None = None,
    form_weight: float = 0.0,
    draws: int | None = None,
) -> tuple[float, float]:
    """80% credible interval (10th-90th percentile) for a single-innings probability.

    Each factor rate is drawn from its Beta posterior and the baseline is drawn from
    Beta(C + 1, I - C + 1); the interval reflects how uncertain the estimates themselves are.
    """
    n_draws = draws or config.posterior_draws
    p0_s = rng.beta(estimates.alpha0, estimates.beta0, size=n_draws)
    multiplier = np.ones(n_draws)

    for dimension, key in context_keys.items():
        if key is None:
            continue
        est = estimates.lookup(dimension, key)
        if est is None:
            continue
        low, high = (config.form_factor_min, config.form_factor_max) if dimension == FORM_DIMENSION else (config.factor_min, config.factor_max)
        rate_s = rng.beta(est.shrink.alpha, est.shrink.beta, size=n_draws)
        factor_s = np.clip(rate_s / estimates.p0, low, high) ** est.weight
        multiplier *= factor_s

    if form_estimate is not None and form_weight > 0:
        rate_s = rng.beta(form_estimate["alpha"], form_estimate["beta"], size=n_draws)
        factor_s = np.clip(rate_s / estimates.p0, config.form_factor_min, config.form_factor_max) ** form_weight
        multiplier *= factor_s

    p_s = np.clip(p0_s * multiplier, config.prob_min, config.prob_max)
    return float(np.percentile(p_s, 10)), float(np.percentile(p_s, 90))


def assumptions(config: ModelConfig) -> list[str]:
    """Human-readable modelling assumptions shown on the site and in /model/info."""
    return [
        "Sirf ODI innings simulate hoti hain, kyunki Kohli Tests aur T20Is se retire ho chuke hain.",
        "Baseline = Cricsheet data se derive kiya gaya ODI centuries / ODI innings rate.",
        "Har factor Beta-Binomial shrinkage se baseline ki taraf khincha jata hai (chhota sample = zyada shrinkage).",
        "Future generic matches ke liye venue/opposition/pitch factors neutral (1.0) maane jate hain; sirf current form adjust hoti hai aur wo har innings ke saath baseline ki taraf decay karti hai.",
        "1 match = 1 innings assumption (participation aur abandonment ka chhota effect ignore kiya gaya hai).",
        "Pitch type ek manually curated seed metadata hai (Cricsheet mein nahi hota); unknown pitch par koi adjustment nahi.",
        "Day/night split sirf tab use hota hai jab curated seed mein match ka day/night status available ho; warna factor 1.0.",
        "Har simulation mein baseline rate khud Beta posterior se draw hota hai, isliye output hamesha ek range (P10-P90) dikhata hai.",
        "Factors ko damp kiya jata hai (applied factor = factor ** weight). Walk-forward backtest mein undamped factors out-of-sample overfit hue, isliye weights backtest se tune kiye gaye hain aur factors ka asar modest rakha gaya hai.",
    ]
