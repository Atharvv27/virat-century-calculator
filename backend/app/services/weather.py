"""Open-Meteo weather client (free, no API key) with DB caching and graceful failure."""
from __future__ import annotations

import time
from collections import Counter
from datetime import date, datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings
from ..models import Fixture, Venue, WeatherSnapshot

# WMO weather interpretation codes -> short text
WMO_CODES = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    56: "Light freezing drizzle",
    57: "Dense freezing drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    66: "Light freezing rain",
    67: "Heavy freezing rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Slight rain showers",
    81: "Moderate rain showers",
    82: "Violent rain showers",
    85: "Slight snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with slight hail",
    99: "Thunderstorm with heavy hail",
}

FORECAST_HORIZON_DAYS = 15

# Simple circuit breaker: after a network failure, skip live weather calls for a while
_circuit_open_until: float = 0.0
_CIRCUIT_COOLDOWN_SECONDS = 60.0


def ensure_utc(value: datetime) -> datetime:
    """SQLite drops tzinfo; normalise every datetime to timezone-aware UTC."""
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _snapshot_payload(snapshot: WeatherSnapshot) -> dict:
    return {
        "forecast_date": snapshot.forecast_date.isoformat(),
        "temperature_c": snapshot.temperature_c,
        "humidity_pct": snapshot.humidity_pct,
        "precipitation_prob_pct": snapshot.precipitation_prob_pct,
        "wind_kph": snapshot.wind_kph,
        "condition_text": snapshot.condition_text,
        "source": snapshot.source,
        "fetched_at": ensure_utc(snapshot.fetched_at).isoformat() if snapshot.fetched_at else None,
    }


def _fetch_open_meteo(venue: Venue, target_date: date, settings: Settings) -> dict | None:
    """Fetch hourly forecast for the venue's coordinates and aggregate it for the match day."""
    params = {
        "latitude": venue.latitude,
        "longitude": venue.longitude,
        "hourly": "temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,weather_code",
        "timezone": "auto",
        "start_date": target_date.isoformat(),
        "end_date": target_date.isoformat(),
    }
    response = httpx.get(
        settings.open_meteo_base_url,
        params=params,
        timeout=min(float(settings.http_timeout_seconds), 6.0),
    )
    response.raise_for_status()
    payload = response.json()
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    indices = [i for i, stamp in enumerate(times) if str(stamp).startswith(target_date.isoformat())]
    if not indices:
        return None

    def _values(key: str) -> list[float]:
        series = hourly.get(key) or []
        return [float(series[i]) for i in indices if i < len(series) and series[i] is not None]

    temps = _values("temperature_2m")
    humidity = _values("relative_humidity_2m")
    rain = _values("precipitation_probability")
    wind = _values("wind_speed_10m")
    codes = [int(round(v)) for v in _values("weather_code")]
    if not temps:
        return None
    most_common_code = Counter(codes).most_common(1)[0][0] if codes else None
    return {
        "temperature_c": round(sum(temps) / len(temps), 1),
        "humidity_pct": round(sum(humidity) / len(humidity), 1) if humidity else None,
        "precipitation_prob_pct": round(max(rain), 1) if rain else None,
        "wind_kph": round(max(wind), 1) if wind else None,
        "condition_text": WMO_CODES.get(most_common_code, "Unknown") if most_common_code is not None else None,
    }


def get_fixture_weather(
    session: Session,
    settings: Settings,
    fixture: Fixture,
    allow_fetch: bool = True,
) -> tuple[dict | None, str | None]:
    """Return (weather payload or None, reason when unavailable). Caches results in weather_snapshots."""
    global _circuit_open_until

    match_dt = ensure_utc(fixture.match_date)
    forecast_date = match_dt.date()

    cached = session.scalar(
        select(WeatherSnapshot).where(
            WeatherSnapshot.fixture_id == fixture.id,
            WeatherSnapshot.forecast_date == forecast_date,
        )
    )
    if cached is not None:
        return _snapshot_payload(cached), None

    if not allow_fetch:
        return None, "not_cached"

    venue = fixture.venue or (session.get(Venue, fixture.venue_id) if fixture.venue_id else None)
    if venue is None:
        return None, "venue_not_mapped"
    if venue.latitude is None or venue.longitude is None:
        return None, "venue_coordinates_missing"

    today = datetime.now(timezone.utc).date()
    days_ahead = (forecast_date - today).days
    if days_ahead < 0 or days_ahead > FORECAST_HORIZON_DAYS:
        return None, "outside_forecast_range"

    if time.time() < _circuit_open_until:
        return None, "weather_service_temporarily_unavailable"

    try:
        values = _fetch_open_meteo(venue, forecast_date, settings)
    except Exception:
        _circuit_open_until = time.time() + _CIRCUIT_COOLDOWN_SECONDS
        return None, "weather_service_unavailable"
    if values is None:
        return None, "no_forecast_data"

    snapshot = WeatherSnapshot(
        fixture_id=fixture.id,
        venue_id=venue.id,
        forecast_date=forecast_date,
        source="open-meteo",
        fetched_at=datetime.now(timezone.utc),
        **values,
    )
    session.add(snapshot)
    try:
        session.commit()
    except Exception:
        session.rollback()
        return values, None
    session.refresh(snapshot)
    return _snapshot_payload(snapshot), None
