"""Copy the local SQLite database into a PostgreSQL database (one-off migration helper).

Usage (from the backend directory):
    python -m app.scripts.push_sqlite_to_postgres --source data/virat.db --target "$TARGET_URL"

The target URL is usually the Neon/Vercel Postgres `DATABASE_URL`. Existing rows in the
target tables are replaced. Rows are inserted in foreign-key order in multi-row batches
(fast even over a long-distance connection) and serial sequences are reset afterwards so
new rows from admin edits or the auto-refresh job get fresh ids.

If psycopg's binary wheel is blocked on the local machine (Windows Application Control),
install `pg8000` (pure Python) and pass a `postgresql+pg8000://...` target URL instead.
"""
from __future__ import annotations

import argparse
import json
import os
import ssl
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import JSON, Integer, MetaData, create_engine, select

from ..database import Base, init_db

# Parents before children (foreign keys).
TABLE_ORDER = [
    "venues",
    "teams",
    "matches",
    "innings",
    "batting_innings",
    "player_settings",
    "scenario_definitions",
    "backtest_runs",
    "simulation_runs",
    "fixtures",
    "weather_snapshots",
    "sync_state",
]
BATCH_SIZE = 250


def _normalize_target_url(url: str) -> tuple[str, dict]:
    connect_args: dict = {}
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    if url.startswith("postgresql+pg8000://"):
        parts = urlsplit(url)
        # pg8000 does not understand libpq query params (sslmode, channel_binding, ...).
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))
        connect_args["ssl_context"] = ssl.create_default_context()
    return url, connect_args


def _adapt(value):
    if isinstance(value, (dict, list)):
        return json.dumps(value)
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description="Copy local SQLite data into PostgreSQL")
    parser.add_argument("--source", default="data/virat.db", help="Path to the SQLite database file")
    parser.add_argument("--target", default=os.getenv("TARGET_DATABASE_URL", ""), help="Target PostgreSQL URL")
    args = parser.parse_args()

    if not args.target:
        raise SystemExit("Provide --target or set TARGET_DATABASE_URL")
    source_path = Path(args.source).resolve()
    if not source_path.is_file():
        raise SystemExit(f"Source SQLite file not found: {source_path}")

    target_url, connect_args = _normalize_target_url(args.target)
    source_engine = create_engine("sqlite:///" + source_path.as_posix())
    target_engine = create_engine(target_url, connect_args=connect_args, pool_pre_ping=True)

    # Make sure every table exists on the target (safe on an empty Neon database).
    init_db(bind_engine=target_engine)

    source_meta = MetaData()
    source_meta.reflect(bind=source_engine)
    target_names = set(Base.metadata.tables)
    copy_tables = [name for name in TABLE_ORDER if name in source_meta.tables and name in target_names]

    pooled = target_engine.raw_connection()
    try:
        dbapi_conn = pooled.driver_connection
        cursor = dbapi_conn.cursor()
        cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        existing = {row[0] for row in cursor.fetchall()}
        truncate_list = ", ".join(f'"{name}"' for name in reversed(copy_tables) if name in existing)
        if truncate_list:
            cursor.execute(f"TRUNCATE TABLE {truncate_list} RESTART IDENTITY CASCADE")

        with source_engine.connect() as src_conn:
            for name in copy_tables:
                src_table = source_meta.tables[name]
                rows = [dict(row._mapping) for row in src_conn.execute(select(src_table))]
                pg_table = Base.metadata.tables[name]
                columns = [c for c in pg_table.columns if c.name in src_table.columns]
                if rows:
                    col_sql = ", ".join(f'"{c.name}"' for c in columns)
                    for start in range(0, len(rows), BATCH_SIZE):
                        chunk = rows[start:start + BATCH_SIZE]
                        # JSON columns are cast explicitly so text params work with JSONB.
                        row_template = "(" + ", ".join(
                            "%s::jsonb" if isinstance(c.type, JSON) else "%s" for c in columns
                        ) + ")"
                        placeholders = ", ".join([row_template] * len(chunk))
                        params = [_adapt(row.get(c.name)) for row in chunk for c in columns]
                        cursor.execute(f'INSERT INTO "{name}" ({col_sql}) VALUES {placeholders}', params)
                id_column = pg_table.columns.get("id")
                if id_column is not None and isinstance(id_column.type, Integer):
                    cursor.execute(
                        f'SELECT setval(pg_get_serial_sequence(\'{name}\', \'id\'), '
                        f'COALESCE((SELECT MAX(id) FROM "{name}"), 0) + 1, false)'
                    )
                print(f"{name:<22} {len(rows):>6} rows")
        dbapi_conn.commit()
    except Exception:
        try:
            pooled.driver_connection.rollback()
        except Exception:
            pass
        raise
    finally:
        pooled.close()
        target_engine.dispose()
        source_engine.dispose()

    print("Done.")


if __name__ == "__main__":
    main()
