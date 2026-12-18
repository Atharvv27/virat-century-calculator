"""High-level analytics service used by the API routers.

CenturyService wraps the dataframe, model estimates and Monte Carlo simulation so
routers stay thin and the same logic can be reused by notebooks and scripts.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import BacktestRun, PlayerSetting, ScenarioDefinition, SimulationRun, SyncState, Team, Venue
from .data import load_innings_df
from .model import (
    BucketEstimate,
    FactorEstimates,
    ModelConfig,
    assumptions,
    clamp,
    compute_form_estimate,
    context_probability,
    context_probability_interval,
    estimate_factors,
)
from .simulation import simulate_centuries

DISCLAIMER = "Ye statistical estimate hai, guarantee nahi."
FORM_WINDOW_ROLLING = 5

# Fixed form presets for the next-match predictor
FORM_PRESETS = {"hot": 1.3, "average": 1.0, "cold": 0.75}


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CenturyService:
    def __init__(self, session: Session, config: ModelConfig | None = None):
        self.session = session
        self.settings = get_settings()
        self.config = config or ModelConfig(version=self.settings.model_version, simulations=self.settings.simulations)
        self._df: pd.DataFrame | None = None
        self._estimates: FactorEstimates | None = None
        self._setting: PlayerSetting | None = None

    # ------------------------------------------------------------------
    # Lazy data / model access
    # ------------------------------------------------------------------
    @property
    def setting(self) -> PlayerSetting:
        if self._setting is None:
            setting = self.session.scalar(select(PlayerSetting).order_by(PlayerSetting.id.asc()))
            if setting is None:
                raise RuntimeError("Player settings not seeded. Run: python -m app.scripts.seed")
            self._setting = setting
        return self._setting

    @property
    def df(self) -> pd.DataFrame:
        if self._df is None:
            df = load_innings_df(self.session, self.setting.cricsheet_name)
            if df.empty:
                raise RuntimeError("No ODI batting data found. Run the Cricsheet ingestion script first.")
            self._df = df
        return self._df

    @property
    def estimates(self) -> FactorEstimates:
        if self._estimates is None:
            self._estimates = estimate_factors(self.df, self.config)
        return self._estimates

    def refresh(self) -> None:
        self._df = None
        self._estimates = None
        self._setting = None

    @property
    def form_estimate(self) -> dict:
        return compute_form_estimate(self.df, self.estimates.p0, self.config)

    # ------------------------------------------------------------------
    # Config / meta
    # ------------------------------------------------------------------
    def config_payload(self) -> dict:
        setting = self.setting
        df = self.df
        latest_backtest = self.session.scalar(select(BacktestRun).order_by(BacktestRun.created_at.desc(), BacktestRun.id.desc()))
        sync_state = self.session.scalar(select(SyncState).order_by(SyncState.id.asc()))
        return {
            "player": setting.display_name,
            "player_key": setting.player_key,
            "current_centuries": setting.current_centuries,
            "target_centuries": setting.target_centuries,
            "needed": max(setting.target_centuries - setting.current_centuries, 0),
            "current_centuries_source": "player_settings",
            "note": setting.note,
            "updated_at": _iso(setting.updated_at),
            "model_version": self.config.version,
            "disclaimer": DISCLAIMER,
            "data_last_updated": _iso(df["match_date"].max()),
            "data_first_match": _iso(df["match_date"].min()),
            "odi_innings_in_data": int(len(df)),
            "odi_centuries_in_data": int(df["is_century"].sum()),
            "last_backtest_at": _iso(latest_backtest.created_at) if latest_backtest else None,
            "auto_sync": {
                "last_checked_at": _iso(sync_state.last_checked_at) if sync_state else None,
                "last_success_at": _iso(sync_state.last_success_at) if sync_state else None,
                "last_change_at": _iso(sync_state.last_change_at) if sync_state else None,
                "last_new_matches": int(sync_state.last_new_matches or 0) if sync_state else 0,
                "last_error": sync_state.last_error if sync_state else None,
            },
        }

    def model_info(self) -> dict:
        est = self.estimates
        cfg = self.config
        return {
            "version": cfg.version,
            "baseline": {
                "centuries": est.centuries,
                "innings": est.innings,
                "rate": round(est.p0, 5),
                "alpha0": est.alpha0,
                "beta0": est.beta0,
            },
            "shrinkage": {
                "kappa_venue": cfg.kappa_venue,
                "kappa_opposition": cfg.kappa_opp,
                "kappa_pitch": cfg.kappa_pitch,
                "kappa_split": cfg.kappa_split,
                "kappa_form": cfg.kappa_form,
            },
            "form": {
                "window": cfg.form_window,
                "lambda": cfg.lambda_form,
                "lambda_decay": cfg.lambda_decay,
                "current": self._form_public(self.form_estimate),
            },
            "clamps": {
                "factor_min": cfg.factor_min,
                "factor_max": cfg.factor_max,
                "form_factor_min": cfg.form_factor_min,
                "form_factor_max": cfg.form_factor_max,
                "prob_min": cfg.prob_min,
                "prob_max": cfg.prob_max,
            },
            "feature_weights": dict(cfg.feature_weights),
            "dimensions": {
                dimension: {
                    "buckets": len(buckets),
                    "total_innings": int(sum(b.shrink.innings for b in buckets.values())),
                }
                for dimension, buckets in est.dimensions.items()
            },
            "simulation": {
                "simulations": cfg.simulations,
                "posterior_draws": cfg.posterior_draws,
                "parameter_uncertainty": True,
            },
            "assumptions": assumptions(cfg),
            "disclaimer": DISCLAIMER,
        }

    def _form_public(self, form: dict) -> dict:
        return {
            "window": form["window"],
            "window_used": form["window_used"],
            "lambda": form["lambda"],
            "kappa": form["kappa"],
            "effective_innings": form["effective_innings"],
            "weighted_rate_raw": round(form["weighted_rate_raw"], 5),
            "weighted_rate_shrunk": round(form["weighted_rate_shrunk"], 5),
            "factor_raw": round(form["factor_raw"], 4),
            "form_factor": round(form["factor_applied"], 4),
            "recent_centuries": int(sum(form["recent_flags_most_recent_first"])),
            "recent_innings": len(form["recent_flags_most_recent_first"]),
        }

    def update_setting(self, current_centuries: int | None, target_centuries: int | None, note: str | None) -> dict:
        setting = self.setting
        if current_centuries is not None:
            setting.current_centuries = int(current_centuries)
        if target_centuries is not None:
            setting.target_centuries = int(target_centuries)
        if note is not None:
            setting.note = note
        setting.updated_at = _utcnow()
        self.session.commit()
        return self.config_payload()

    # ------------------------------------------------------------------
    # Player summary
    # ------------------------------------------------------------------
    def summary(self) -> dict:
        df = self.df
        est = self.estimates
        runs = int(df["runs"].sum())
        balls = int(df["balls_faced"].fillna(0).sum())
        dismissals = int(df["is_out"].sum())
        centuries = int(df["is_century"].sum())
        form = self.form_estimate
        return {
            "player": self.setting.display_name,
            "innings": int(len(df)),
            "not_outs": int(len(df) - dismissals),
            "runs": runs,
            "highest_score": int(df["runs"].max()),
            "average": round(runs / dismissals, 2) if dismissals else None,
            "strike_rate": round(100.0 * runs / balls, 2) if balls else None,
            "centuries": centuries,
            "fifties": int(df["is_fifty"].sum()),
            "century_rate": round(est.p0, 5),
            "venues": int(df["venue_id"].nunique()),
            "opponents": int(df["opposition_id"].nunique()),
            "data_from": _iso(df["match_date"].min()),
            "data_to": _iso(df["match_date"].max()),
            "form": self._form_public(form),
        }

    # ------------------------------------------------------------------
    # Venues
    # ------------------------------------------------------------------
    def _venue_aggregates(self) -> dict[int, dict]:
        grouped = self.df.groupby("venue_id")
        aggregates: dict[int, dict] = {}
        for venue_id, group in grouped:
            outs = int(group["is_out"].sum())
            balls = int(group["balls_faced"].fillna(0).sum())
            runs = int(group["runs"].sum())
            aggregates[int(venue_id)] = {
                "innings": int(len(group)),
                "runs": runs,
                "outs": outs,
                "balls": balls,
                "highest_score": int(group["runs"].max()),
                "average": round(runs / outs, 2) if outs else None,
                "strike_rate": round(100.0 * runs / balls, 2) if balls else None,
                "last_played": _iso(group["match_date"].max()),
            }
        return aggregates

    def _venue_row(self, est: BucketEstimate, venue: Venue | None, aggregates: dict[int, dict]) -> dict:
        stats = aggregates.get(int(est.key), {})
        meta = self._venue_meta(int(est.key), venue)
        return {
            "venue_id": int(est.key),
            "name": meta["name"],
            "city": meta["city"],
            "country": meta["country"],
            "pitch_type": meta["pitch_type"],
            "pitch_note": meta["pitch_note"],
            "kohli": {
                "innings": stats.get("innings", est.shrink.innings),
                "runs": stats.get("runs"),
                "outs": stats.get("outs"),
                "highest_score": stats.get("highest_score"),
                "average": stats.get("average"),
                "strike_rate": stats.get("strike_rate"),
                "last_played": stats.get("last_played"),
                "centuries": est.shrink.centuries,
                "century_rate_raw": round(est.shrink.raw_rate, 5),
                "century_probability": round(est.shrink.shrunk_rate, 5),
                "ci80": [round(est.shrink.ci_low, 5), round(est.shrink.ci_high, 5)],
                "model_probability": round(self.estimates.p0 * est.factor_applied, 5),
                "factor": round(est.factor_applied, 4),
                "factor_raw": round(est.factor_raw, 4),
                "weight": est.weight,
            },
        }

    def _venue_meta(self, venue_id: int, venue: Venue | None = None) -> dict:
        if venue is None:
            venue = self.session.get(Venue, venue_id)
        return {
            "name": venue.name if venue else f"Venue #{venue_id}",
            "city": venue.city if venue else None,
            "country": venue.country if venue else "Unknown",
            "pitch_type": (venue.pitch_type if venue else None) or "unknown",
            "pitch_note": venue.pitch_note if venue else None,
        }

    def venues_payload(self) -> list[dict]:
        aggregates = self._venue_aggregates()
        venues = {v.id: v for v in self.session.scalars(select(Venue))}
        rows = [
            self._venue_row(est, venues.get(int(est.key)), aggregates)
            for est in self.estimates.dimensions.get("venue", {}).values()
        ]
        rows.sort(key=lambda r: (-r["kohli"]["innings"], -r["kohli"]["centuries"], r["name"]))
        return rows

    def venue_detail(self, venue_id: int) -> dict:
        est = self.estimates.lookup("venue", venue_id)
        if est is None:
            raise LookupError(f"Venue {venue_id} not found in Kohli's ODI record")
        aggregates = self._venue_aggregates()
        venue = self.session.get(Venue, venue_id)
        row = self._venue_row(est, venue, aggregates)
        row["posterior"] = {
            "alpha": round(est.shrink.alpha, 4),
            "beta": round(est.shrink.beta, 4),
            "kappa": self.config.kappa_venue,
            "prior_strength": round(self.config.kappa_venue * self.estimates.p0, 4),
        }
        games = self.df[self.df["venue_id"] == venue_id].sort_values(["match_date", "id"], ascending=False).head(15)
        row["innings_list"] = [
            {
                "date": _iso(g.match_date),
                "opponent": g.opposition_name,
                "runs": int(g.runs),
                "balls": int(g.balls_faced) if pd.notna(g.balls_faced) else None,
                "is_out": bool(g.is_out),
                "dismissal_type": g.dismissal_type,
                "is_century": bool(g.is_century),
            }
            for g in games.itertuples()
        ]
        return row

    # ------------------------------------------------------------------
    # Opposition
    # ------------------------------------------------------------------
    def _opposition_row(self, est: BucketEstimate, aggregates: dict[int, dict], teams: dict[int, Team]) -> dict:
        team_id = int(est.key)
        team = teams.get(team_id)
        stats = aggregates.get(team_id, {})
        return {
            "team_id": team_id,
            "name": team.display_name if team else str(est.key),
            "short_name": team.short_name if team else None,
            "kohli": {
                "innings": stats.get("innings", est.shrink.innings),
                "runs": stats.get("runs"),
                "outs": stats.get("outs"),
                "highest_score": stats.get("highest_score"),
                "average": stats.get("average"),
                "strike_rate": stats.get("strike_rate"),
                "last_played": stats.get("last_played"),
                "centuries": est.shrink.centuries,
                "century_rate_raw": round(est.shrink.raw_rate, 5),
                "century_probability": round(est.shrink.shrunk_rate, 5),
                "ci80": [round(est.shrink.ci_low, 5), round(est.shrink.ci_high, 5)],
                "model_probability": round(self.estimates.p0 * est.factor_applied, 5),
                "factor": round(est.factor_applied, 4),
                "factor_raw": round(est.factor_raw, 4),
                "weight": est.weight,
            },
        }

    def _opposition_aggregates(self) -> dict[int, dict]:
        grouped = self.df.groupby("opposition_id")
        aggregates: dict[int, dict] = {}
        for team_id, group in grouped:
            outs = int(group["is_out"].sum())
            balls = int(group["balls_faced"].fillna(0).sum())
            runs = int(group["runs"].sum())
            aggregates[int(team_id)] = {
                "innings": int(len(group)),
                "runs": runs,
                "outs": outs,
                "balls": balls,
                "highest_score": int(group["runs"].max()),
                "average": round(runs / outs, 2) if outs else None,
                "strike_rate": round(100.0 * runs / balls, 2) if balls else None,
                "last_played": _iso(group["match_date"].max()),
            }
        return aggregates

    def opponents_payload(self) -> list[dict]:
        aggregates = self._opposition_aggregates()
        teams = {t.id: t for t in self.session.scalars(select(Team))}
        rows = [
            self._opposition_row(est, aggregates, teams)
            for est in self.estimates.dimensions.get("opposition", {}).values()
        ]
        rows.sort(key=lambda r: (-r["kohli"]["innings"], -r["kohli"]["centuries"], r["name"]))
        return rows

    def opponent_detail(self, team_id: int) -> dict:
        est = self.estimates.lookup("opposition", team_id)
        if est is None:
            raise LookupError(f"Opposition {team_id} not found in Kohli's ODI record")
        aggregates = self._opposition_aggregates()
        teams = {t.id: t for t in self.session.scalars(select(Team))}
        row = self._opposition_row(est, aggregates, teams)
        row["posterior"] = {
            "alpha": round(est.shrink.alpha, 4),
            "beta": round(est.shrink.beta, 4),
            "kappa": self.config.kappa_opp,
        }
        games = self.df[self.df["opposition_id"] == team_id].sort_values(["match_date", "id"], ascending=False).head(15)
        row["innings_list"] = [
            {
                "date": _iso(g.match_date),
                "venue": g.venue_name,
                "runs": int(g.runs),
                "balls": int(g.balls_faced) if pd.notna(g.balls_faced) else None,
                "is_out": bool(g.is_out),
                "dismissal_type": g.dismissal_type,
                "is_century": bool(g.is_century),
            }
            for g in games.itertuples()
        ]
        return row

    # ------------------------------------------------------------------
    # Form
    # ------------------------------------------------------------------
    def form_payload(self, last_n: int = 10) -> dict:
        last_n = int(min(max(last_n, 1), 30))
        df = self.df
        recent = df.tail(last_n).iloc[::-1]  # most recent first
        innings = [
            {
                "date": _iso(g.match_date),
                "opponent": g.opposition_name,
                "opponent_short": g.opposition_short,
                "venue": g.venue_name,
                "runs": int(g.runs),
                "balls": int(g.balls_faced) if pd.notna(g.balls_faced) else None,
                "strike_rate": round(100.0 * g.runs / g.balls_faced, 1) if pd.notna(g.balls_faced) and g.balls_faced else None,
                "is_out": bool(g.is_out),
                "dismissal_type": g.dismissal_type,
                "is_century": bool(g.is_century),
                "is_fifty": bool(g.is_fifty),
            }
            for g in recent.itertuples()
        ]

        chronological = df.tail(last_n)
        window = FORM_WINDOW_ROLLING
        rolling_avg = chronological["runs"].rolling(window, min_periods=1).mean()
        rolling_rate = chronological["is_century"].rolling(window, min_periods=1).mean()
        ewma = chronological["runs"].ewm(span=window, adjust=False).mean()
        points = [
            {
                "date": _iso(row.match_date),
                "runs": int(row.runs),
                "avg_runs": round(float(rolling_avg.loc[idx]), 2),
                "century_rate": round(float(rolling_rate.loc[idx]), 4),
                "ewma_runs": round(float(ewma.loc[idx]), 2),
            }
            for idx, row in chronological.iterrows()
        ]

        # Form stats for the selected window (10 / 15 / 20 / 30 innings). The future
        # simulation itself always uses the model's configured 10-innings window.
        window_config = replace(self.config, form_window=last_n)
        form = self._form_public(compute_form_estimate(chronological, self.estimates.p0, window_config))
        return {
            "innings": innings,
            "rolling": {"window": window, "points": points},
            "form": form,
        }

    # ------------------------------------------------------------------
    # Calculator
    # ------------------------------------------------------------------
    def _simulate(self, remaining_years: float, matches_per_year: float, current_centuries: int | None, seed: int | None) -> dict:
        setting = self.setting
        est = self.estimates
        current = int(current_centuries) if current_centuries is not None else int(setting.current_centuries)
        target = int(setting.target_centuries)
        remaining_years = float(remaining_years)
        matches_per_year = float(matches_per_year)
        remaining_innings = int(round(remaining_years * matches_per_year))
        form = self.form_estimate
        rng = np.random.default_rng(int(seed) if seed is not None else 12345)
        sim = simulate_centuries(
            baseline_rate=est.p0,
            centuries=est.centuries,
            innings=est.innings,
            current_centuries=current,
            target_centuries=target,
            n_innings=remaining_innings,
            form_factor_now=form["factor_applied"],
            config=self.config,
            rng=rng,
        )
        return {
            "inputs": {
                "current_centuries": current,
                "target_centuries": target,
                "remaining_years": round(remaining_years, 3),
                "matches_per_year": matches_per_year,
                "remaining_innings": remaining_innings,
            },
            "p_reach_100": sim["p_reach_target"],
            "p_reach_target": sim["p_reach_target"],
            "expected_total": sim["expected_total"],
            "expected_additional": sim["expected_additional"],
            "total_centuries_range": sim["total_centuries_range"],
            "additional_centuries_range": sim["additional_centuries_range"],
            "distribution": sim["distribution"],
            "simulations": sim["simulations"],
            "assumptions_used": {
                "baseline_rate": round(est.p0, 5),
                "form_factor_now": round(form["factor_applied"], 4),
                "form_decay_lambda": self.config.lambda_decay,
                "other_factors": "neutral (1.0) for future generic ODIs",
            },
            "model_version": self.config.version,
            "disclaimer": DISCLAIMER,
        }

    def simulate(self, remaining_years: float, matches_per_year: float, current_centuries: int | None = None, seed: int | None = None, log: bool = True) -> dict:
        result = self._simulate(remaining_years, matches_per_year, current_centuries, seed)
        if log:
            try:
                self.session.add(
                    SimulationRun(
                        kind="calculator",
                        params=result["inputs"],
                        result={k: v for k, v in result.items() if k != "distribution"},
                        model_version=self.config.version,
                    )
                )
                self.session.commit()
            except Exception:
                self.session.rollback()
        return result

    # ------------------------------------------------------------------
    # What-if scenarios
    # ------------------------------------------------------------------
    def scenarios_payload(self) -> list[dict]:
        rows = self.session.scalars(
            select(ScenarioDefinition).where(ScenarioDefinition.is_preset.is_(True)).order_by(ScenarioDefinition.sort_order.asc(), ScenarioDefinition.id.asc())
        ).all()
        today = date.today()
        payload = []
        for row in rows:
            remaining_years = row.remaining_years
            if remaining_years is None and row.end_date is not None:
                remaining_years = max((row.end_date - today).days / 365.25, 0.0)
            payload.append(
                {
                    "id": row.id,
                    "name": row.name,
                    "description": row.description,
                    "end_date": _iso(row.end_date),
                    "remaining_years": round(float(remaining_years), 3) if remaining_years is not None else None,
                    "matches_per_year": row.matches_per_year,
                    "is_preset": row.is_preset,
                }
            )
        return payload

    def compare_scenarios(self, scenarios: list[dict], current_centuries: int | None = None) -> dict:
        today = date.today()
        results: list[dict] = []
        for index, item in enumerate(scenarios):
            name = item.get("name") or f"Scenario {index + 1}"
            remaining_years = item.get("remaining_years")
            end_date = item.get("end_date")
            if remaining_years is None and end_date is not None:
                if isinstance(end_date, str):
                    end_date = date.fromisoformat(end_date)
                remaining_years = max((end_date - today).days / 365.25, 0.0)
            if remaining_years is None:
                raise ValueError(f"Scenario '{name}' needs either remaining_years or end_date")
            matches_per_year = item.get("matches_per_year")
            if matches_per_year is None:
                matches_per_year = 20
            # Same seed for every scenario => common random numbers, fair comparison
            result = self._simulate(float(remaining_years), float(matches_per_year), current_centuries, seed=12345)
            results.append(
                {
                    "name": name,
                    "end_date": _iso(end_date) if end_date else None,
                    "description": item.get("description"),
                    "inputs": result["inputs"],
                    "p_reach_100": result["p_reach_100"],
                    "expected_total": result["expected_total"],
                    "expected_additional": result["expected_additional"],
                    "total_centuries_range": result["total_centuries_range"],
                    "additional_centuries_range": result["additional_centuries_range"],
                    "distribution": result["distribution"],
                }
            )
        payload = {"results": results, "model_version": self.config.version, "disclaimer": DISCLAIMER}
        try:
            self.session.add(
                SimulationRun(
                    kind="scenario",
                    params={"names": [r["name"] for r in results], "current_centuries": current_centuries},
                    result={"summary": [{k: r[k] for k in ("name", "p_reach_100", "expected_total")} for r in results]},
                    model_version=self.config.version,
                )
            )
            self.session.commit()
        except Exception:
            self.session.rollback()
        return payload

    # ------------------------------------------------------------------
    # Next match predictor
    # ------------------------------------------------------------------
    def _resolve_venue(self, venue_id: int | None, venue_name: str | None) -> Venue | None:
        if venue_id is not None:
            return self.session.get(Venue, venue_id)
        if venue_name:
            needle = venue_name.strip().lower()
            venues = list(self.session.scalars(select(Venue)))
            for venue in venues:
                if venue.name.lower() == needle:
                    return venue
            for venue in venues:
                if needle in venue.name.lower():
                    return venue
            # Ignore the city suffix, e.g. "Wankhede Stadium, Mumbai" -> "Wankhede Stadium"
            short = needle.split(",")[0].strip()
            for venue in venues:
                if short and short in venue.name.lower():
                    return venue
        return None

    def _resolve_team(self, team_id: int | None, team_name: str | None) -> Team | None:
        if team_id is not None:
            return self.session.get(Team, team_id)
        if team_name:
            needle = team_name.strip().lower()
            teams = list(self.session.scalars(select(Team)))
            for team in teams:
                names = {(team.name or "").lower(), (team.display_name or "").lower(), (team.short_name or "").lower()}
                if needle in names:
                    return team
            for team in teams:
                if needle and needle in (team.name or "").lower():
                    return team
        return None

    def predict_next(
        self,
        *,
        venue_id: int | None = None,
        venue_name: str | None = None,
        opponent_id: int | None = None,
        opponent_name: str | None = None,
        form: str = "auto",
        innings: str | None = None,
        day_night: bool | None = None,
        match_date: date | None = None,
    ) -> dict:
        est = self.estimates
        cfg = self.config
        venue = self._resolve_venue(venue_id, venue_name)
        opponent = self._resolve_team(opponent_id, opponent_name)
        notes: list[str] = []

        if venue_id is not None and venue is None:
            notes.append(f"Venue id {venue_id} database mein nahi mila — venue factors neutral rakhe gaye.")
        if opponent_id is not None and opponent is None:
            notes.append(f"Opposition id {opponent_id} database mein nahi mila — opposition factor neutral rakha gaya.")

        pitch_key = None
        home_away_key = None
        venue_key = None
        if venue is not None:
            venue_key = venue.id
            if venue.pitch_type and venue.pitch_type != "unknown":
                pitch_key = venue.pitch_type
            else:
                notes.append("Is venue ka pitch type unknown hai — pitch factor neutral (1.0).")
            if venue.country == "India":
                home_away_key = "home"
            elif venue.country and venue.country != "Unknown":
                home_away_key = "away"
            else:
                notes.append("Venue ka country unknown hai — home/away factor neutral (1.0).")
        elif venue_id is None and not venue_name:
            notes.append("Venue select nahi kiya gaya — venue, pitch aur home/away factors neutral (1.0).")

        opposition_key = opponent.id if opponent is not None else None
        if opponent is None and opponent_id is None and not opponent_name:
            notes.append("Opposition select nahi ki gayi — opposition factor neutral (1.0).")

        innings_key = {"chasing": "chasing", "batting_first": "batting_first"}.get(innings or "")
        if innings is None:
            notes.append("Batting first / chasing select nahi kiya — innings factor neutral (1.0).")

        day_night_key = None
        if day_night is True:
            day_night_key = "night"
        elif day_night is False:
            day_night_key = "day"
        if day_night_key is not None and est.lookup("day_night", day_night_key) is None:
            notes.append("Day/night split ke liye curated data available nahi — day/night factor neutral (1.0).")

        # Form
        form_mode = (form or "auto").lower()
        form_est = self.form_estimate
        if form_mode == "auto":
            form_factor = float(form_est["factor_applied"])
        elif form_mode in FORM_PRESETS:
            form_factor = float(clamp(FORM_PRESETS[form_mode], cfg.form_factor_min, cfg.form_factor_max))
            notes.append(f"Form preset '{form_mode}' use hua (factor {form_factor:.2f}); actual recent form factor {form_est['factor_applied']:.2f} hai.")
        else:
            form_mode = "auto"
            form_factor = float(form_est["factor_applied"])

        factors = context_probability(
            est,
            cfg,
            venue_key=venue_key,
            opposition_key=opposition_key,
            pitch_key=pitch_key,
            home_away_key=home_away_key,
            innings_key=innings_key,
            day_night_key=day_night_key,
            form_factor=form_factor,
        )

        # Extra transparency notes when a requested bucket has no data
        if venue_key is not None and est.lookup("venue", venue_key) is None:
            notes.append("Is venue par Kohli ki koi ODI innings nahi hai — venue factor neutral (1.0).")
        if pitch_key is not None and est.lookup("pitch", pitch_key) is None:
            notes.append(f"Pitch type '{pitch_key}' ke liye Kohli ka data nahi hai — pitch factor neutral (1.0).")
        if opposition_key is not None and est.lookup("opposition", opposition_key) is None:
            notes.append("Is opposition ke khilaf Kohli ka data nahi hai — opposition factor neutral (1.0).")

        context_keys = {
            "venue": venue_key,
            "opposition": opposition_key,
            "pitch": pitch_key,
            "home_away": home_away_key,
            "innings": innings_key,
            "day_night": day_night_key,
        }
        rng = np.random.default_rng(7)
        ci_low, ci_high = context_probability_interval(
            est,
            cfg,
            rng,
            context_keys=context_keys,
            form_estimate=form_est if form_mode == "auto" else None,
            form_weight=cfg.weight("form") if form_mode == "auto" else 0.0,
        )

        return {
            "century_probability": round(factors["combined"], 5),
            "ci80": [round(ci_low, 5), round(ci_high, 5)],
            "factors": {k: round(v, 5) for k, v in factors.items()},
            "notes": notes,
            "resolved": {
                "venue": (
                    {"venue_id": venue.id, "name": venue.name, "city": venue.city, "country": venue.country, "pitch_type": venue.pitch_type}
                    if venue
                    else None
                ),
                "opposition": (
                    {"team_id": opponent.id, "name": opponent.display_name, "short_name": opponent.short_name}
                    if opponent
                    else None
                ),
                "form_mode": form_mode,
                "form_factor": round(form_factor, 4),
                "innings": innings,
                "day_night": day_night,
                "match_date": _iso(match_date),
            },
            "model_version": cfg.version,
            "disclaimer": DISCLAIMER,
        }

    # ------------------------------------------------------------------
    # Backtest report
    # ------------------------------------------------------------------
    def latest_backtest(self) -> dict:
        run = self.session.scalar(select(BacktestRun).order_by(BacktestRun.created_at.desc(), BacktestRun.id.desc()))
        if run is None:
            return {"available": False, "message": "Backtest abhi tak run nahi hua. Run: python -m app.scripts.run_backtest"}
        details = run.details or {}
        return {
            "available": True,
            "created_at": _iso(run.created_at),
            "model_version": run.model_version,
            "train_window": {"from": _iso(run.train_from), "to": _iso(run.train_to)},
            "test_window": {"from": _iso(run.test_from), "to": _iso(run.test_to)},
            "metrics": run.metrics or {},
            "calibration": run.calibration or [],
            "coverage": details.get("coverage", {}),
            "ablations": details.get("ablations", []),
            "cutoffs_count": len(details.get("cutoffs", [])),
            "methodology": details.get("methodology"),
        }
