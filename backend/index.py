"""Vercel Python entrypoint.

Vercel looks for a top-level `app` object in `index.py`; the real FastAPI
application lives in `app/main.py` and is re-exported here.
"""
from app.main import app  # noqa: F401
