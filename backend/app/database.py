"""Database engine, session factory and declarative base."""
from __future__ import annotations

import os
import shutil
import tempfile
from collections.abc import Generator
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import BACKEND_DIR, get_settings


class Base(DeclarativeBase):
    """Base class for all ORM models."""


def configured_database_url() -> str:
    """Return the database URL, allowing an explicit override.

    Marketplace integrations manage `DATABASE_URL` directly, so a separate
    `DATABASE_URL_OVERRIDE` lets us switch to another database without
    disconnecting the integration first.
    """
    return os.getenv("DATABASE_URL_OVERRIDE", "").strip() or get_settings().database_url


def resolve_database_url(url: str) -> str:
    """Normalise Postgres URLs (psycopg 3 driver) and make relative SQLite paths absolute."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        # SQLAlchemy defaults `postgresql://` to psycopg2, but the project ships psycopg 3.
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    prefix = "sqlite:///./"
    if url.startswith(prefix):
        relative = url[len(prefix):]
        absolute = (BACKEND_DIR / relative).resolve()
        absolute.parent.mkdir(parents=True, exist_ok=True)
        return "sqlite:///" + absolute.as_posix()
    return url


def _serverless_sqlite_url(url: str) -> str:
    """Copy the bundled SQLite file to a writable temp folder on Vercel.

    Vercel Functions can only write inside `/tmp`, so the read-only deployment
    bundle is used as a template and each instance works on its own copy.
    """
    if not os.getenv("VERCEL") or not url.startswith("sqlite"):
        return url
    bundled = Path(resolve_database_url(url).replace("sqlite:///", "", 1))
    if not bundled.is_file():
        # Deployment copies live in `data/deploy/` so they survive `.gitignore` rules.
        bundled = BACKEND_DIR / "data" / "deploy" / bundled.name
    if not bundled.is_file():
        return url
    target = Path(tempfile.gettempdir()) / bundled.name
    if not target.is_file() or target.stat().st_size != bundled.stat().st_size:
        shutil.copy2(bundled, target)
    return "sqlite:///" + target.as_posix()


def _build_engine(url: str):
    resolved = _serverless_sqlite_url(url)
    resolved = resolve_database_url(resolved)
    connect_args = {}
    if resolved.startswith("sqlite"):
        # SQLite is used for local development and tests; FastAPI may touch sessions from worker threads.
        connect_args = {"check_same_thread": False}
    return create_engine(resolved, connect_args=connect_args, pool_pre_ping=True, future=True)


engine = _build_engine(configured_database_url())
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db(bind_engine=None) -> None:
    """Create all tables if they do not exist."""
    from . import models  # noqa: F401  (ensures models are registered on Base.metadata)

    Base.metadata.create_all(bind=bind_engine or engine)
