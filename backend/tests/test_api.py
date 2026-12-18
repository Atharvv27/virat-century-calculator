"""API tests against a temporary SQLite database with synthetic data."""
from __future__ import annotations

FACTOR_KEYS = {"baseline", "venue", "opposition", "pitch", "home_away", "innings", "day_night", "form", "combined"}


def test_health_and_config(client):
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    config = client.get("/api/v1/config").json()
    assert config["current_centuries"] == 87
    assert config["target_centuries"] == 100
    assert config["needed"] == 13
    assert "guarantee nahi" in config["disclaimer"]


def test_summary_venues_opponents_and_form(client):
    summary = client.get("/api/v1/players/kohli/summary").json()
    assert summary["innings"] == 60
    assert summary["centuries"] == 12
    assert summary["century_rate"] == 0.2

    venues = client.get("/api/v1/venues").json()
    assert len(venues) == 2
    for row in venues:
        assert row["kohli"]["innings"] == 30
        assert 0 < row["kohli"]["century_probability"] < 1
        assert row["kohli"]["ci80"][0] < row["kohli"]["century_probability"] < row["kohli"]["ci80"][1]
        assert row["pitch_type"] in {"batting", "balanced"}

    venue_id = venues[0]["venue_id"]
    detail = client.get(f"/api/v1/venues/{venue_id}").json()
    assert detail["venue_id"] == venue_id
    assert len(detail["innings_list"]) > 0
    assert "posterior" in detail
    assert client.get("/api/v1/venues/999999").status_code == 404

    opponents = client.get("/api/v1/opponents").json()
    assert len(opponents) == 2
    assert all(0 < row["kohli"]["century_probability"] < 1 for row in opponents)
    team_id = opponents[0]["team_id"]
    assert client.get(f"/api/v1/opponents/{team_id}").status_code == 200
    assert client.get("/api/v1/opponents/999999").status_code == 404

    form_10 = client.get("/api/v1/form?last_n=10").json()
    assert len(form_10["innings"]) == 10
    assert len(form_10["rolling"]["points"]) == 10
    assert form_10["rolling"]["window"] == 5
    assert form_10["form"]["window"] == 10
    assert form_10["form"]["window_used"] == 10
    assert form_10["form"]["recent_innings"] == 10
    assert "form_factor" in form_10["form"]
    # most recent innings first
    assert form_10["innings"][0]["date"] > form_10["innings"][-1]["date"]

    form_15 = client.get("/api/v1/form?last_n=15").json()
    assert len(form_15["innings"]) == 15
    assert len(form_15["rolling"]["points"]) == 15
    assert form_15["form"]["window"] == 15
    assert form_15["form"]["window_used"] == 15
    assert form_15["form"]["recent_innings"] == 15
    assert form_15["form"]["recent_centuries"] > form_10["form"]["recent_centuries"]
    assert form_15["form"]["weighted_rate_shrunk"] != form_10["form"]["weighted_rate_shrunk"]
    assert form_15["form"]["effective_innings"] > form_10["form"]["effective_innings"]
    assert form_15["form"]["form_factor"] != form_10["form"]["form_factor"]


def test_calculator_simulate(client):
    response = client.post("/api/v1/calculator/simulate", json={"remaining_years": 5, "matches_per_year": 20, "seed": 1})
    assert response.status_code == 200
    body = response.json()
    assert body["inputs"]["remaining_innings"] == 100
    assert body["inputs"]["current_centuries"] == 87
    assert 0 <= body["p_reach_100"] <= 1
    rng = body["total_centuries_range"]
    assert rng["p10"] <= rng["p50"] <= rng["p90"]
    assert body["expected_total"] > 87
    assert abs(sum(d["probability"] for d in body["distribution"]) - 1.0) < 1e-3
    assert "guarantee nahi" in body["disclaimer"]

    # deterministic with the same seed
    again = client.post("/api/v1/calculator/simulate", json={"remaining_years": 5, "matches_per_year": 20, "seed": 1}).json()
    assert again["p_reach_100"] == body["p_reach_100"]

    # override current centuries and zero years
    zero = client.post("/api/v1/calculator/simulate", json={"remaining_years": 0, "matches_per_year": 20}).json()
    assert zero["p_reach_100"] == 0.0
    assert zero["inputs"]["remaining_innings"] == 0

    # validation errors
    assert client.post("/api/v1/calculator/simulate", json={"remaining_years": -1, "matches_per_year": 20}).status_code == 422
    assert client.post("/api/v1/calculator/simulate", json={"remaining_years": 5}).status_code == 422


def test_scenarios(client):
    scenarios = client.get("/api/v1/scenarios").json()
    assert len(scenarios) == 1 and scenarios[0]["name"] == "Test scenario"

    response = client.post(
        "/api/v1/scenarios/compare",
        json={
            "scenarios": [
                {"name": "Short", "remaining_years": 1, "matches_per_year": 10},
                {"name": "Long", "remaining_years": 5, "matches_per_year": 25},
            ]
        },
    )
    assert response.status_code == 200
    results = response.json()["results"]
    assert [r["name"] for r in results] == ["Short", "Long"]
    assert results[1]["p_reach_100"] > results[0]["p_reach_100"]
    assert results[0]["inputs"]["remaining_innings"] == 10

    bad = client.post("/api/v1/scenarios/compare", json={"scenarios": [{"name": "Broken"}]})
    assert bad.status_code == 422


def test_predict_next_match(client):
    venues = client.get("/api/v1/venues").json()
    wankhede = next(v for v in venues if v["name"] == "Wankhede Stadium")
    body = client.post(
        "/api/v1/predict/next-match",
        json={
            "venue_id": wankhede["venue_id"],
            "opponent_name": "Australia",
            "form": "auto",
            "innings": "chasing",
            "day_night": True,
        },
    ).json()
    assert set(body["factors"].keys()) == FACTOR_KEYS
    assert 0 < body["century_probability"] < 1
    assert body["ci80"][0] < body["ci80"][1]
    assert 0 <= body["ci80"][0] <= body["century_probability"] <= body["ci80"][1] <= 1
    assert body["resolved"]["venue"]["name"] == "Wankhede Stadium"
    assert body["resolved"]["opposition"]["short_name"] == "AUS"
    assert any("Day/night" in note for note in body["notes"])

    neutral = client.post("/api/v1/predict/next-match", json={"form": "average"}).json()
    assert neutral["factors"]["venue"] == 1.0 and neutral["factors"]["form"] == 1.0
    assert neutral["century_probability"] == neutral["factors"]["baseline"]

    hot = client.post("/api/v1/predict/next-match", json={"form": "hot"}).json()
    cold = client.post("/api/v1/predict/next-match", json={"form": "cold"}).json()
    assert hot["century_probability"] > cold["century_probability"]


def test_fixtures_use_mock_fallback(client):
    response = client.get("/api/v1/fixtures")
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "mock" and body["is_mock"] is True
    assert body["count"] >= 1
    assert all(f["weather"] is None for f in body["fixtures"])  # weather mocked out in tests
    fixture_id = body["fixtures"][0]["fixture_id"]
    weather = client.get(f"/api/v1/fixtures/{fixture_id}/weather").json()
    assert weather["available"] is False
    assert client.get("/api/v1/fixtures/999999/weather").status_code == 404


def test_admin_config_requires_key_and_updates(client):
    assert client.patch("/api/v1/admin/config", json={"current_centuries": 88}).status_code == 401
    assert client.patch("/api/v1/admin/config", headers={"X-Admin-Key": "wrong-key"}, json={"current_centuries": 88}).status_code == 401
    assert client.patch("/api/v1/admin/config", headers={"X-Admin-Key": "change-me-admin-key"}, json={}).status_code == 422

    updated = client.patch(
        "/api/v1/admin/config",
        headers={"X-Admin-Key": "change-me-admin-key"},
        json={"current_centuries": 88, "note": "Updated after a new century"},
    )
    assert updated.status_code == 200
    assert updated.json()["current_centuries"] == 88
    assert updated.json()["needed"] == 12

    # Simulation now starts from 88
    sim = client.post("/api/v1/calculator/simulate", json={"remaining_years": 2, "matches_per_year": 20, "seed": 3}).json()
    assert sim["inputs"]["current_centuries"] == 88


def test_model_info_and_backtest(client):
    info = client.get("/api/v1/model/info").json()
    assert info["baseline"]["innings"] == 60
    assert info["baseline"]["rate"] == 0.2
    assert info["version"] == "v1.0"
    assert len(info["assumptions"]) >= 5
    assert info["feature_weights"]["venue"] > 0

    backtest = client.get("/api/v1/model/backtest").json()
    assert backtest["available"] is False  # no backtest stored in the temporary DB
