// Shared TypeScript types mirroring the FastAPI response shapes.

export type Range = { p10: number; p50: number; p90: number };

export interface ConfigPayload {
  player: string;
  player_key: string;
  current_centuries: number;
  target_centuries: number;
  needed: number;
  current_centuries_source: string;
  note: string | null;
  updated_at: string | null;
  model_version: string;
  disclaimer: string;
  data_last_updated: string | null;
  data_first_match: string | null;
  odi_innings_in_data: number;
  odi_centuries_in_data: number;
  last_backtest_at: string | null;
  auto_sync: {
    last_checked_at: string | null;
    last_success_at: string | null;
    last_change_at: string | null;
    last_new_matches: number;
    last_error: string | null;
  };
}

export interface HomePayload {
  config: ConfigPayload;
  summary: SummaryPayload;
  sim: SimulatePayload;
  backtest: BacktestPayload;
}

export interface FormPublic {
  window: number;
  window_used: number;
  lambda: number;
  kappa: number;
  effective_innings: number;
  weighted_rate_raw: number;
  weighted_rate_shrunk: number;
  factor_raw: number;
  form_factor: number;
  recent_centuries: number;
  recent_innings: number;
}

export interface SummaryPayload {
  player: string;
  innings: number;
  not_outs: number;
  runs: number;
  highest_score: number;
  average: number | null;
  strike_rate: number | null;
  centuries: number;
  fifties: number;
  century_rate: number;
  venues: number;
  opponents: number;
  data_from: string | null;
  data_to: string | null;
  form: FormPublic;
}

export interface DistributionPoint {
  total_centuries: number;
  probability: number;
}

export interface SimulateRequest {
  remaining_years: number;
  matches_per_year: number;
  current_centuries?: number | null;
  seed?: number | null;
}

export interface SimulatePayload {
  inputs: {
    current_centuries: number;
    target_centuries: number;
    remaining_years: number;
    matches_per_year: number;
    remaining_innings: number;
  };
  p_reach_100: number;
  p_reach_target: number;
  expected_total: number;
  expected_additional: number;
  total_centuries_range: Range;
  additional_centuries_range: Range;
  distribution: DistributionPoint[];
  simulations: number;
  assumptions_used: {
    baseline_rate: number;
    form_factor_now: number;
    form_decay_lambda: number;
    other_factors: string;
  };
  model_version: string;
  disclaimer: string;
}

export interface ScenarioPreset {
  id: number;
  name: string;
  description: string | null;
  end_date: string | null;
  remaining_years: number | null;
  matches_per_year: number | null;
  is_preset: boolean;
}

export interface ScenarioInput {
  name: string;
  description?: string | null;
  remaining_years?: number | null;
  end_date?: string | null;
  matches_per_year?: number | null;
}

export interface ScenarioResult {
  name: string;
  end_date: string | null;
  description: string | null;
  inputs: SimulatePayload["inputs"];
  p_reach_100: number;
  expected_total: number;
  expected_additional: number;
  total_centuries_range: Range;
  additional_centuries_range: Range;
  distribution: DistributionPoint[];
}

export interface ComparePayload {
  results: ScenarioResult[];
  model_version: string;
  disclaimer: string;
}

export interface KohliBucketStats {
  innings: number;
  runs: number | null;
  outs: number | null;
  highest_score: number | null;
  average: number | null;
  strike_rate: number | null;
  last_played: string | null;
  centuries: number;
  century_rate_raw: number;
  century_probability: number;
  ci80: [number, number];
  model_probability: number;
  factor: number;
  factor_raw: number;
  weight: number;
}

export interface VenueRow {
  venue_id: number;
  name: string;
  city: string | null;
  country: string | null;
  pitch_type: string;
  pitch_note: string | null;
  kohli: KohliBucketStats;
}

export interface VenueInnings {
  date: string;
  opponent: string;
  runs: number;
  balls: number | null;
  is_out: boolean;
  dismissal_type: string | null;
  is_century: boolean;
}

export interface VenueDetail extends VenueRow {
  posterior: { alpha: number; beta: number; kappa: number; prior_strength: number };
  innings_list: VenueInnings[];
}

export interface OpponentRow {
  team_id: number;
  name: string;
  short_name: string | null;
  kohli: KohliBucketStats;
}

export interface OpponentInnings {
  date: string;
  venue: string;
  runs: number;
  balls: number | null;
  is_out: boolean;
  dismissal_type: string | null;
  is_century: boolean;
}

export interface OpponentDetail extends OpponentRow {
  posterior: { alpha: number; beta: number; kappa: number };
  innings_list: OpponentInnings[];
}

export interface FormInnings {
  date: string;
  opponent: string;
  opponent_short: string | null;
  venue: string;
  runs: number;
  balls: number | null;
  strike_rate: number | null;
  is_out: boolean;
  dismissal_type: string | null;
  is_century: boolean;
  is_fifty: boolean;
}

export interface FormRollingPoint {
  date: string;
  runs: number;
  avg_runs: number;
  century_rate: number;
  ewma_runs: number;
}

export interface FormPayload {
  innings: FormInnings[];
  rolling: { window: number; points: FormRollingPoint[] };
  form: FormPublic;
}

export type FormMode = "auto" | "hot" | "average" | "cold";
export type InningsState = "batting_first" | "chasing" | "";

export interface NextMatchRequest {
  venue_id?: number | null;
  venue_name?: string | null;
  opponent_id?: number | null;
  opponent_name?: string | null;
  form: FormMode;
  innings?: InningsState | null;
  day_night?: boolean | null;
  match_date?: string | null;
}

export interface NextMatchPayload {
  century_probability: number;
  ci80: [number, number];
  factors: {
    venue: number;
    opposition: number;
    pitch: number;
    home_away: number;
    innings: number;
    day_night: number;
    form: number;
    baseline: number;
    combined: number;
  };
  notes: string[];
  resolved: {
    venue: { venue_id: number; name: string; city: string | null; country: string | null; pitch_type: string } | null;
    opposition: { team_id: number; name: string; short_name: string | null } | null;
    form_mode: string;
    form_factor: number;
    innings: string | null;
    day_night: boolean | null;
    match_date: string | null;
  };
  model_version: string;
  disclaimer: string;
}

export interface WeatherPayload {
  forecast_date: string;
  temperature_c: number | null;
  humidity_pct: number | null;
  precipitation_prob_pct: number | null;
  wind_kph: number | null;
  condition_text: string | null;
  source: string;
  fetched_at: string | null;
}

export interface FixturePayload {
  fixture_id: number;
  provider: string;
  external_id: string;
  date: string;
  opponent: string;
  opponent_team_id: number | null;
  series: string | null;
  venue_id: number | null;
  venue_name: string | null;
  venue_city: string | null;
  is_mock: boolean;
  weather: WeatherPayload | null;
}

export interface FixturesPayload {
  source: string;
  is_mock: boolean;
  count: number;
  fixtures: FixturePayload[];
}

export interface ModelInfoPayload {
  version: string;
  baseline: { centuries: number; innings: number; rate: number; alpha0: number; beta0: number };
  shrinkage: Record<string, number>;
  form: {
    window: number;
    lambda: number;
    lambda_decay: number;
    current: FormPublic;
  };
  clamps: Record<string, number>;
  feature_weights: Record<string, number>;
  dimensions: Record<string, { buckets: number; total_innings: number }>;
  simulation: { simulations: number; posterior_draws: number; parameter_uncertainty: boolean };
  assumptions: string[];
  disclaimer: string;
}

export interface BacktestMetrics {
  n_predictions: number;
  observed_rate: number;
  mean_predicted: number;
  brier: number;
  brier_baseline: number;
  brier_skill_score: number;
  log_loss: number;
  log_loss_baseline: number;
  auc: number;
  ece: number;
  coverage_rate: number;
  mean_actual_per_window: number;
  mean_predicted_per_window: number;
}

export interface CalibrationBin {
  bin_low: number;
  bin_high: number;
  count: number;
  mean_pred: number;
  observed_rate: number;
}

export interface CoverageRow {
  cutoff: number;
  train_through: string;
  test_from: string;
  test_to: string;
  actual_centuries: number;
  predicted_mean: number;
  p10: number;
  p50: number;
  p90: number;
  covered: boolean;
}

export interface AblationRow {
  factor: string;
  brier_without: number;
  brier_full: number;
  delta_brier: number;
  brier_skill_score_without: number;
  helps: boolean;
}

export interface BacktestPayload {
  available: boolean;
  message?: string;
  created_at?: string;
  model_version?: string;
  train_window?: { from: string | null; to: string | null };
  test_window?: { from: string | null; to: string | null };
  metrics?: BacktestMetrics;
  calibration?: CalibrationBin[];
  coverage?: {
    cutoffs?: number;
    covered?: number;
    coverage_rate?: number;
    nominal?: number;
    mean_actual?: number;
    mean_predicted?: number;
    rows?: CoverageRow[];
  };
  ablations?: AblationRow[];
  cutoffs_count?: number;
  methodology?: {
    type: string;
    min_train_innings: number;
    step_innings: number;
    horizon_innings: number;
    simulations_per_cutoff: number;
    seed: number;
    calibration_bins: string;
    cutoffs: number[];
  } | null;
}
