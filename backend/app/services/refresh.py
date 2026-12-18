"""Automatic Cricsheet refresh service.

Runs daily from the Vercel Cron endpoint to keep the site current without any
manual work:

1. Check whether Cricsheet's men's ODI archive changed (ETag / Last-Modified).
2. Download the archive into a temp folder and ingest only matches that are not
   yet in the database (existing matches are skipped by the ingester).
3. Recompute the international century count as
   ``non-ODI offset + ODI centuries in DB`` and only ever move it upward.
   The offset (Test + T20I centuries) is captured once on the first sync.
4. Re-run the walk-forward backtest when new matches were added.

Everything is failure-isolated: on any error the existing rows stay untouched
and ``sync_state.last_error`` records what happened, so the live site keeps
serving the previous good data.
"""
from __future__ import annotations

import os
import shutil
import tempfile
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..config import SEEDS_DIR, get_settings
from ..database import SessionLocal, engine
from ..ingestion.cricsheet import TRACKED_PLAYER, ingest_cricsheet
from ..models import BattingInnings, Match, PlayerSetting, SyncState
from .backtest import run_and_store_backtest
from .model import ModelConfig

# Postgres advisory lock key ("VIRA") so two refresh runs never overlap.
LOCK_KEY = 0x56495241
HTTP_HEADERS = {"User-Agent": "virat-century-calculator/1.0 (automatic Cricsheet refresh)"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _local_source(url: str) -> Path | None:
    """Return a local path for file:// URLs or plain paths (used by tests/offline runs)."""
    parsed = urlparse(url)
    if parsed.scheme == "file":
        path = parsed.path
        if os.name == "nt" and path.startswith("/") and len(path) > 2 and path[2] == ":":
            path = path[1:]  # file:///C:/... -> C:/...
        return Path(path)
    if parsed.scheme == "" or (os.name == "nt" and len(url) > 1 and url[1] == ":"):
        candidate = Path(url)
        return candidate if candidate.is_file() else None
    return None


def _source_meta(url: str) -> tuple[str | None, str | None]:
    """Return (etag, last_modified) for the archive without downloading its body."""
    local = _local_source(url)
    if local is not None:
        stat = local.stat()
        return f"local-{stat.st_size}-{stat.st_mtime_ns}", str(int(stat.st_mtime))
    with httpx.Client(follow_redirects=True, timeout=30.0, headers=HTTP_HEADERS) as client:
        response = client.head(url)
        if response.status_code >= 400:
            # Some file hosts reject HEAD; a streamed GET gives us headers and closes early.
            with client.stream("GET", url) as stream:
                stream.raise_for_status()
                return stream.headers.get("etag"), stream.headers.get("last-modified")
        response.raise_for_status()
        return response.headers.get("etag"), response.headers.get("last-modified")


def _download(url: str, target: Path) -> None:
    local = _local_source(url)
    if local is not None:
        shutil.copyfile(local, target)
        return
    with httpx.Client(follow_redirects=True, timeout=180.0, headers=HTTP_HEADERS) as client:
        with client.stream("GET", url) as response:
            response.raise_for_status()
            with open(target, "wb") as handle:
                for chunk in response.iter_bytes():
                    handle.write(chunk)
    if not zipfile.is_zipfile(target):
        raise RuntimeError("Downloaded Cricsheet archive is not a valid zip file")


def _get_state(session: Session, source_url: str) -> SyncState:
    state = session.scalar(select(SyncState).order_by(SyncState.id.asc()))
    if state is None:
        state = SyncState(source_url=source_url, last_new_matches=0)
        session.add(state)
        session.flush()
    return state


def _get_setting(session: Session) -> PlayerSetting:
    setting = session.scalar(select(PlayerSetting).order_by(PlayerSetting.id.asc()))
    if setting is None:
        raise RuntimeError("Player settings not seeded. Run: python -m app.scripts.seed")
    return setting


def _ensure_offset(session: Session, state: SyncState, setting: PlayerSetting) -> None:
    """Capture the non-ODI centuries offset (Test + T20I) once on the first sync."""
    if state.non_odi_centuries_offset is not None:
        return
    odi_centuries = _odi_centuries(session, setting.cricsheet_name)
    offset = int(setting.current_centuries) - odi_centuries
    if offset < 0:
        raise RuntimeError(
            f"Inconsistent century count: current_centuries={setting.current_centuries} "
            f"is lower than ODI centuries in DB ({odi_centuries})"
        )
    state.non_odi_centuries_offset = offset


def _odi_centuries(session: Session, player_name: str) -> int:
    count = session.scalar(
        select(func.count())
        .select_from(BattingInnings)
        .where(BattingInnings.player_name == player_name, BattingInnings.is_century.is_(True))
    )
    return int(count or 0)


def _acquire_lock(connection) -> bool:
    if connection.dialect.name != "postgresql":
        return True
    return bool(
        connection.execute(text("SELECT pg_try_advisory_lock(:key)"), {"key": LOCK_KEY}).scalar()
    )


def _release_lock(connection) -> None:
    if connection.dialect.name == "postgresql":
        try:
            connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": LOCK_KEY})
            connection.commit()
        except Exception:
            connection.rollback()


def _record_error(session: Session, source_url: str, error: str) -> None:
    """Best-effort: store the failure in sync_state without touching match data."""
    try:
        session.rollback()
        state = _get_state(session, source_url)
        state.last_checked_at = _utcnow()
        state.last_error = error[:2000]
        session.commit()
    except Exception:
        session.rollback()


def refresh_cricsheet(
    session: Session,
    *,
    source_url: str | None = None,
    force: bool = False,
    run_backtest: bool = True,
) -> dict[str, Any]:
    """Bring the database up to date with the latest Cricsheet ODI archive."""
    settings = get_settings()
    url = source_url or settings.cricsheet_odi_url
    checked_at = _utcnow()

    lock_connection = engine.connect()
    try:
        if not _acquire_lock(lock_connection):
            return {"status": "busy", "detail": "Another refresh is already running"}

        state = _get_state(session, url)
        setting = _get_setting(session)
        _ensure_offset(session, state, setting)
        state.last_checked_at = checked_at
        session.commit()

        etag, last_modified = _source_meta(url)
        source_has_meta = bool(etag or last_modified)
        unchanged_source = (
            source_has_meta
            and etag == state.source_etag
            and last_modified == state.source_last_modified
        )
        if unchanged_source and not force:
            state.last_checked_at = _utcnow()
            session.commit()
            return {
                "status": "unchanged",
                "source": url,
                "new_matches": 0,
                "odi_centuries": _odi_centuries(session, setting.cricsheet_name),
                "current_centuries": int(setting.current_centuries),
                "centuries_updated": False,
                "checked_at": state.last_checked_at.isoformat(),
            }

        with tempfile.TemporaryDirectory(prefix="cricsheet-refresh-") as tmp:
            tmp_dir = Path(tmp)
            zip_path = tmp_dir / "odis_male_json.zip"
            _download(url, zip_path)

            existing_ids = set(session.scalars(select(Match.id)))
            extract_dir = tmp_dir / "new_matches"
            extract_dir.mkdir()
            new_files = 0
            with zipfile.ZipFile(zip_path) as archive:
                for name in archive.namelist():
                    if not name.lower().endswith(".json"):
                        continue
                    match_id = Path(name).stem
                    if not match_id or match_id in existing_ids:
                        continue
                    # Write flat into extract_dir; never trust archive paths.
                    (extract_dir / f"{match_id}.json").write_bytes(archive.read(name))
                    new_files += 1

            stats: dict[str, Any] = {"matches_inserted": 0, "errors": []}
            if new_files:
                stats = ingest_cricsheet(
                    session,
                    raw_dir=extract_dir,
                    seeds_dir=SEEDS_DIR,
                    player_name=TRACKED_PLAYER,
                )
            inserted = int(stats.get("matches_inserted", 0))
            parse_errors = list(stats.get("errors", []))

        # Ingest commits internally; reload the setting to see the latest state.
        setting = _get_setting(session)
        state = _get_state(session, url)
        odi_centuries = _odi_centuries(session, setting.cricsheet_name)
        computed_total = int(state.non_odi_centuries_offset or 0) + odi_centuries
        previous_total = int(setting.current_centuries)
        centuries_updated = computed_total > previous_total
        if centuries_updated:
            delta = computed_total - previous_total
            setting.current_centuries = computed_total
            setting.note = (
                f"Auto-updated from Cricsheet: {delta} nayi ODI century(s), "
                f"total ab {computed_total}."
            )
            setting.updated_at = _utcnow()

        state.source_url = url
        state.source_etag = etag
        state.source_last_modified = last_modified
        state.last_checked_at = _utcnow()
        state.last_success_at = state.last_checked_at
        state.last_new_matches = inserted
        state.last_error = (
            f"{len(parse_errors)} file(s) skipped: {parse_errors[0]}" if parse_errors else None
        )
        if inserted or centuries_updated:
            state.last_change_at = _utcnow()
        session.commit()

        backtest_info: dict[str, Any] | None = None
        if inserted and run_backtest:
            backtest_session = SessionLocal()
            try:
                report = run_and_store_backtest(
                    backtest_session,
                    player_name=setting.cricsheet_name,
                    config=ModelConfig(version=settings.model_version, simulations=settings.simulations),
                    simulations=settings.simulations,
                    save_json=False,
                )
                backtest_info = {
                    "run_id": report["run_id"],
                    "brier": report["metrics"]["brier"],
                    "brier_skill_score": report["metrics"]["brier_skill_score"],
                }
            except Exception as exc:  # a failed backtest must never undo the data refresh
                backtest_session.rollback()
                backtest_info = {"error": f"{type(exc).__name__}: {exc}"}
                state = _get_state(session, url)
                state.last_error = f"Backtest failed: {type(exc).__name__}: {exc}"[:2000]
                session.commit()
            finally:
                backtest_session.close()

        return {
            "status": "updated" if (inserted or centuries_updated) else "no_new_matches",
            "source": url,
            "new_matches": inserted,
            "odi_centuries": odi_centuries,
            "current_centuries": int(setting.current_centuries),
            "centuries_updated": centuries_updated,
            "centuries_delta": computed_total - previous_total if centuries_updated else 0,
            "parse_errors": len(parse_errors),
            "backtest": backtest_info,
            "checked_at": state.last_checked_at.isoformat(),
        }
    except Exception as exc:
        _record_error(session, url, f"{type(exc).__name__}: {exc}")
        raise
    finally:
        try:
            _release_lock(lock_connection)
        finally:
            lock_connection.close()
