"""Statistical helpers: Beta-Binomial shrinkage, credible intervals and weighted form."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import stats as scipy_stats


@dataclass(frozen=True)
class ShrinkResult:
    """Posterior summary for one bucket (venue, opposition, pitch type, split...)."""

    innings: int
    centuries: int
    raw_rate: float
    shrunk_rate: float
    alpha: float
    beta: float
    ci_low: float
    ci_high: float

    def as_dict(self) -> dict:
        return {
            "innings": self.innings,
            "centuries": self.centuries,
            "raw_rate": self.raw_rate,
            "shrunk_rate": self.shrunk_rate,
            "alpha": self.alpha,
            "beta": self.beta,
            "ci80": [self.ci_low, self.ci_high],
        }


def beta_shrink(centuries: float, innings: float, p0: float, kappa: float) -> ShrinkResult:
    """Beta-Binomial shrinkage of a bucket rate toward the baseline rate p0.

    Posterior mean: (centuries + kappa * p0) / (innings + kappa).
    The prior is Beta(kappa * p0, kappa * (1 - p0)); kappa acts like prior pseudo-innings,
    so the smaller the sample, the stronger the pull toward the baseline.
    """
    p0_safe = float(np.clip(p0, 1e-6, 1 - 1e-6))
    centuries = float(centuries)
    innings = float(innings)
    alpha = centuries + kappa * p0_safe
    beta = (innings - centuries) + kappa * (1.0 - p0_safe)
    if innings > 0:
        raw = centuries / innings
    else:
        raw = p0_safe
        alpha = kappa * p0_safe
        beta = kappa * (1.0 - p0_safe)
    shrunk = alpha / (alpha + beta)
    ci_low = float(scipy_stats.beta.ppf(0.10, alpha, beta))
    ci_high = float(scipy_stats.beta.ppf(0.90, alpha, beta))
    return ShrinkResult(
        innings=int(innings),
        centuries=int(centuries),
        raw_rate=float(raw),
        shrunk_rate=float(shrunk),
        alpha=float(alpha),
        beta=float(beta),
        ci_low=ci_low,
        ci_high=ci_high,
    )


def weighted_form(recent_flags: list[int] | np.ndarray, p0: float, lam: float, kappa_form: float) -> dict:
    """Exponentially weighted century rate over recent innings (index 0 = most recent).

    Raw weighted rate:   sum(w_j * y_j) / sum(w_j),        w_j = lam ** j
    Shrunk toward base:  (sum(w_j * y_j) + kappa_f * p0) / (sum(w_j) + kappa_f)
    """
    flags = np.asarray(list(recent_flags), dtype=float)
    flags = flags[~np.isnan(flags)]
    if flags.size == 0:
        return {
            "window_used": 0,
            "effective_innings": 0.0,
            "weighted_rate_raw": float(p0),
            "weighted_rate_shrunk": float(p0),
            "alpha": float(kappa_form * p0),
            "beta": float(kappa_form * (1 - p0)),
            "factor_raw": 1.0,
        }
    weights = lam ** np.arange(flags.size, dtype=float)
    sum_w = float(weights.sum())
    sum_wy = float((weights * flags).sum())
    raw = sum_wy / sum_w if sum_w > 0 else float(p0)
    alpha = sum_wy + kappa_form * p0
    beta = (sum_w - sum_wy) + kappa_form * (1.0 - p0)
    shrunk = alpha / (alpha + beta)
    factor_raw = shrunk / p0 if p0 > 0 else 1.0
    return {
        "window_used": int(flags.size),
        "effective_innings": round(sum_w, 3),
        "weighted_rate_raw": float(raw),
        "weighted_rate_shrunk": float(shrunk),
        "alpha": float(alpha),
        "beta": float(beta),
        "factor_raw": float(factor_raw),
    }
