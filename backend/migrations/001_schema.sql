-- Virat Kohli Century Calculator - PostgreSQL schema (generated from SQLAlchemy models)
-- Usage: psql "$DATABASE_URL" -f backend/migrations/001_schema.sql
-- For local development SQLite is created automatically via Base.metadata.create_all().

CREATE TABLE backtest_runs (
	id SERIAL NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	model_version VARCHAR(20) NOT NULL, 
	train_from DATE, 
	train_to DATE, 
	test_from DATE, 
	test_to DATE, 
	metrics JSONB, 
	calibration JSONB, 
	details JSONB, 
	PRIMARY KEY (id)
);

CREATE TABLE player_settings (
	id SERIAL NOT NULL, 
	player_key VARCHAR(50) NOT NULL, 
	display_name VARCHAR(120) NOT NULL, 
	cricsheet_name VARCHAR(80) NOT NULL, 
	current_centuries INTEGER NOT NULL, 
	target_centuries INTEGER NOT NULL, 
	note TEXT, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (player_key)
);

CREATE TABLE scenario_definitions (
	id SERIAL NOT NULL, 
	name VARCHAR(160) NOT NULL, 
	description TEXT, 
	end_date DATE, 
	remaining_years FLOAT, 
	matches_per_year INTEGER, 
	is_preset BOOLEAN NOT NULL, 
	sort_order INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);

CREATE TABLE simulation_runs (
	id SERIAL NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	params JSONB, 
	result JSONB, 
	model_version VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE teams (
	id SERIAL NOT NULL, 
	name VARCHAR(100) NOT NULL, 
	display_name VARCHAR(120) NOT NULL, 
	short_name VARCHAR(10), 
	PRIMARY KEY (id), 
	UNIQUE (name)
);

CREATE TABLE venues (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	city VARCHAR(120), 
	country VARCHAR(80) NOT NULL, 
	pitch_type VARCHAR(30) NOT NULL, 
	pitch_note TEXT, 
	latitude FLOAT, 
	longitude FLOAT, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);

CREATE TABLE fixtures (
	id SERIAL NOT NULL, 
	provider VARCHAR(30) NOT NULL, 
	external_id VARCHAR(80) NOT NULL, 
	match_date TIMESTAMP WITH TIME ZONE NOT NULL, 
	series_name VARCHAR(200), 
	opponent_name VARCHAR(100) NOT NULL, 
	opponent_team_id INTEGER, 
	venue_id INTEGER, 
	venue_name_raw VARCHAR(200), 
	status VARCHAR(20) NOT NULL, 
	is_mock BOOLEAN NOT NULL, 
	raw_payload JSONB, 
	fetched_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_fixture_provider_ext UNIQUE (provider, external_id), 
	FOREIGN KEY(opponent_team_id) REFERENCES teams (id), 
	FOREIGN KEY(venue_id) REFERENCES venues (id)
);

CREATE TABLE matches (
	id VARCHAR(40) NOT NULL, 
	match_type VARCHAR(20) NOT NULL, 
	season VARCHAR(40), 
	match_date DATE NOT NULL, 
	event_name VARCHAR(200), 
	match_number VARCHAR(20), 
	venue_id INTEGER NOT NULL, 
	team1_id INTEGER NOT NULL, 
	team2_id INTEGER NOT NULL, 
	toss_winner_id INTEGER, 
	toss_decision VARCHAR(20), 
	outcome_winner_id INTEGER, 
	outcome_result VARCHAR(30), 
	is_day_night BOOLEAN, 
	overs INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(venue_id) REFERENCES venues (id), 
	FOREIGN KEY(team1_id) REFERENCES teams (id), 
	FOREIGN KEY(team2_id) REFERENCES teams (id), 
	FOREIGN KEY(toss_winner_id) REFERENCES teams (id), 
	FOREIGN KEY(outcome_winner_id) REFERENCES teams (id)
);
CREATE INDEX ix_matches_match_date ON matches (match_date);
CREATE INDEX ix_matches_venue_id ON matches (venue_id);

CREATE TABLE innings (
	id SERIAL NOT NULL, 
	match_id VARCHAR(40) NOT NULL, 
	innings_number INTEGER NOT NULL, 
	batting_team_id INTEGER NOT NULL, 
	bowling_team_id INTEGER NOT NULL, 
	total_runs INTEGER NOT NULL, 
	total_wickets INTEGER NOT NULL, 
	balls_faced INTEGER, 
	target_runs INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_innings_match_number UNIQUE (match_id, innings_number), 
	FOREIGN KEY(match_id) REFERENCES matches (id) ON DELETE CASCADE, 
	FOREIGN KEY(batting_team_id) REFERENCES teams (id), 
	FOREIGN KEY(bowling_team_id) REFERENCES teams (id)
);

CREATE TABLE weather_snapshots (
	id SERIAL NOT NULL, 
	fixture_id INTEGER, 
	venue_id INTEGER, 
	forecast_date DATE NOT NULL, 
	temperature_c FLOAT, 
	humidity_pct FLOAT, 
	precipitation_prob_pct FLOAT, 
	wind_kph FLOAT, 
	condition_text VARCHAR(120), 
	source VARCHAR(40) NOT NULL, 
	fetched_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_weather_fixture_date UNIQUE (fixture_id, forecast_date), 
	FOREIGN KEY(fixture_id) REFERENCES fixtures (id) ON DELETE CASCADE, 
	FOREIGN KEY(venue_id) REFERENCES venues (id)
);

CREATE TABLE batting_innings (
	id SERIAL NOT NULL, 
	innings_id INTEGER NOT NULL, 
	match_id VARCHAR(40) NOT NULL, 
	player_name VARCHAR(80) NOT NULL, 
	team_id INTEGER NOT NULL, 
	opposition_id INTEGER NOT NULL, 
	venue_id INTEGER NOT NULL, 
	match_date DATE NOT NULL, 
	batting_position INTEGER, 
	runs INTEGER NOT NULL, 
	balls_faced INTEGER, 
	fours INTEGER NOT NULL, 
	sixes INTEGER NOT NULL, 
	is_out BOOLEAN NOT NULL, 
	dismissal_type VARCHAR(40), 
	is_century BOOLEAN NOT NULL, 
	is_fifty BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_batting_innings_player UNIQUE (innings_id, player_name), 
	FOREIGN KEY(innings_id) REFERENCES innings (id) ON DELETE CASCADE, 
	FOREIGN KEY(match_id) REFERENCES matches (id) ON DELETE CASCADE, 
	FOREIGN KEY(team_id) REFERENCES teams (id), 
	FOREIGN KEY(opposition_id) REFERENCES teams (id), 
	FOREIGN KEY(venue_id) REFERENCES venues (id)
);
CREATE INDEX ix_batting_innings_match_date ON batting_innings (match_date);
CREATE INDEX ix_batting_innings_opposition_id ON batting_innings (opposition_id);
CREATE INDEX ix_batting_innings_venue_id ON batting_innings (venue_id);

