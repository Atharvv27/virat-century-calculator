"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { factorText, fixed, formLabel, formatDate, pct, shortDate, verdict } from "@/lib/format";
import type {
  FixturePayload,
  FixturesPayload,
  FormMode,
  InningsState,
  NextMatchPayload,
  NextMatchRequest,
  OpponentRow,
  VenueRow,
} from "@/lib/types";
import { Card, ErrorBox, Explainer, Loading, ProbBar, StatCard } from "@/components/ui";

type DayNight = "" | "day" | "night";

const FACTOR_ROWS: Array<{ key: keyof NextMatchPayload["factors"]; label: string; help: string }> = [
  { key: "venue", label: "Venue", help: "Is ground par Kohli ka shrunk record (weight 0.35)" },
  { key: "opposition", label: "Opposition", help: "Is team ke khilaf shrunk record (weight 0.10)" },
  { key: "pitch", label: "Pitch type", help: "Curated pitch type seed se (weight 0.10)" },
  { key: "home_away", label: "Home / Away", help: "India mein home, bahar away (weight 0.25)" },
  { key: "innings", label: "Batting first / Chasing", help: "Innings state split (weight 0.10)" },
  { key: "day_night", label: "Day / Night", help: "Curated day-night data ho to hi (weight 0.10)" },
  { key: "form", label: "Recent form", help: "Last 10 innings weighted form, ya preset (weight 0.35)" },
];

function factorColor(factor: number): string {
  if (factor > 1.01) return "text-[var(--green)]";
  if (factor < 0.99) return "text-[var(--red)]";
  return "text-[var(--ink-2)]";
}

export default function NextMatchPage() {
  const [venues, setVenues] = useState<VenueRow[] | null>(null);
  const [opponents, setOpponents] = useState<OpponentRow[] | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [fixturesData, setFixturesData] = useState<FixturesPayload | null>(null);
  const [fixturesLoading, setFixturesLoading] = useState(true);
  const [fixturesError, setFixturesError] = useState<string | null>(null);

  const [venueId, setVenueId] = useState<number | "">("");
  const [opponentId, setOpponentId] = useState<number | "">("");
  const [manualVenueName, setManualVenueName] = useState<string | null>(null);
  const [manualOpponentName, setManualOpponentName] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<FormMode>("auto");
  const [innings, setInnings] = useState<InningsState>("");
  const [dayNight, setDayNight] = useState<DayNight>("");
  const [matchDate, setMatchDate] = useState<string | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState<number | null>(null);

  const [prediction, setPrediction] = useState<NextMatchPayload | null>(null);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [predictLoading, setPredictLoading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const requestId = useRef(0);

  const loadBootstrap = () => {
    setBootstrapError(null);
    Promise.all([api.getVenues(), api.getOpponents()])
      .then(([venueRows, opponentRows]) => {
        setVenues(venueRows);
        setOpponents(opponentRows);
      })
      .catch((err: Error) => setBootstrapError(err.message));
  };

  const loadFixtures = () => {
    setFixturesLoading(true);
    setFixturesError(null);
    api
      .getFixtures(8)
      .then((payload) => setFixturesData(payload))
      .catch((err: Error) => setFixturesError(err.message))
      .finally(() => setFixturesLoading(false));
  };

  useEffect(() => {
    loadBootstrap();
    loadFixtures();
  }, []);

  useEffect(() => {
    if (!venues || !opponents) return;
    const timer = setTimeout(() => {
      const id = ++requestId.current;
      setPredictLoading(true);
      setPredictError(null);
      const body: NextMatchRequest = {
        venue_id: venueId === "" ? null : venueId,
        venue_name: venueId === "" ? manualVenueName : null,
        opponent_id: opponentId === "" ? null : opponentId,
        opponent_name: opponentId === "" ? manualOpponentName : null,
        form: formMode,
        innings: innings === "" ? null : innings,
        day_night: dayNight === "" ? null : dayNight === "night",
        // The API expects a plain date (YYYY-MM-DD); fixture timestamps are full ISO datetimes.
        match_date: matchDate ? matchDate.slice(0, 10) : null,
      };
      api
        .predictNextMatch(body)
        .then((payload) => {
          if (id === requestId.current) setPrediction(payload);
        })
        .catch((err: Error) => {
          if (id === requestId.current) setPredictError(err.message);
        })
        .finally(() => {
          if (id === requestId.current) setPredictLoading(false);
        });
    }, 280);
    return () => clearTimeout(timer);
  }, [venues, opponents, venueId, opponentId, manualVenueName, manualOpponentName, formMode, innings, dayNight, matchDate, retryTick]);

  const selectFixture = (fixture: FixturePayload) => {
    setSelectedFixtureId(fixture.fixture_id);
    setMatchDate(fixture.date);
    if (fixture.venue_id) {
      setVenueId(fixture.venue_id);
      setManualVenueName(null);
    } else {
      setVenueId("");
      setManualVenueName(fixture.venue_name);
    }
    if (fixture.opponent_team_id) {
      setOpponentId(fixture.opponent_team_id);
      setManualOpponentName(null);
    } else {
      setOpponentId("");
      setManualOpponentName(fixture.opponent);
    }
  };

  const sortedVenues = useMemo(() => (venues ? [...venues].sort((a, b) => a.name.localeCompare(b.name)) : []), [venues]);
  const sortedOpponents = useMemo(() => (opponents ? [...opponents].sort((a, b) => a.name.localeCompare(b.name)) : []), [opponents]);

  if (bootstrapError) return <ErrorBox message={bootstrapError} onRetry={loadBootstrap} />;
  if (!venues || !opponents) return <Loading label="Venue aur opposition lists load ho rahi hain…" />;

  const v = prediction ? verdict(prediction.century_probability) : null;
  const baseline = prediction?.factors.baseline ?? 0.18182;

  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">Next Match Predictor</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Agle match mein century ka kitna chance?</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Upcoming fixture choose karo ya manually venue, opposition, form aur match conditions select karo. Har factor shrunk hai aur damped weight ke
          saath multiply hota hai; 80% credible interval posterior uncertainty se aata hai.
        </p>
      </div>

      {/* Upcoming fixtures */}
      <Card>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Upcoming India ODI fixtures</h2>
            <p className="text-xs text-[var(--muted)]">
              Fixture par click karte hi niche prediction update ho jayegi.
              {fixturesData && (
                <>
                  {" "}Source: <span className="font-semibold text-[var(--ink-2)]">{fixturesData.source}</span>
                  {fixturesData.is_mock && (
                    <span className="chip chip-amber ml-1.5">Mock sample — live API key set nahi hai</span>
                  )}
                </>
              )}
            </p>
          </div>
          <button type="button" className="btn btn-ghost px-3 py-1.5 text-xs" onClick={loadFixtures} disabled={fixturesLoading}>
            {fixturesLoading ? "Refresh ho raha hai…" : "↻ Refresh fixtures"}
          </button>
        </div>

        {fixturesError && (
          <p className="rounded-lg border border-[var(--saffron-line)] bg-[var(--saffron-soft)] px-3 py-2 text-xs text-[#5b3a12]">
            Fixtures load nahi hue: {fixturesError}. Niche manually venue/opposition select kar sakte hain.
          </p>
        )}
        {fixturesLoading && !fixturesData && <Loading label="Fixtures aur weather fetch ho rahe hain…" />}
        {fixturesData && fixturesData.fixtures.length === 0 && (
          <p className="text-sm text-[var(--muted)]">Abhi koi upcoming fixture nahi mila — manually select karein.</p>
        )}
        {fixturesData && fixturesData.fixtures.length > 0 && (
          <div className="scroll-thin -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-2">
            {fixturesData.fixtures.map((fixture) => {
              const active = fixture.fixture_id === selectedFixtureId;
              const weather = fixture.weather;
              return (
                <button
                  key={fixture.fixture_id}
                  type="button"
                  onClick={() => selectFixture(fixture)}
                  className={`min-w-[210px] max-w-[240px] flex-1 shrink-0 rounded-xl border px-3.5 py-3 text-left transition ${
                    active
                      ? "border-[var(--blue)] bg-[var(--blue-soft)]"
                      : "border-[var(--line)] bg-[var(--paper-2)] hover:border-[var(--blue-line)] hover:bg-[var(--paper-3)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="chip chip-blue">{shortDate(fixture.date)}</span>
                    {fixture.is_mock && <span className="chip chip-amber">mock</span>}
                  </div>
                  <p className="mt-2 text-sm font-bold text-[var(--ink)]">India vs {fixture.opponent}</p>
                  <p className="mt-0.5 truncate text-xs text-[var(--ink-2)]">{fixture.venue_name || "Venue TBD"}</p>
                  <p className="truncate text-[11px] text-[var(--muted)]">{fixture.series || "ODI"}</p>
                  <div className="mt-2 border-t border-[var(--line)] pt-1.5 text-[11px] text-[var(--ink-2)]">
                    {weather ? (
                      <span>
                        🌤 {weather.temperature_c ?? "—"}°C · {weather.condition_text || "—"}
                        {weather.precipitation_prob_pct !== null ? ` · rain ${weather.precipitation_prob_pct}%` : ""}
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">Weather forecast abhi available nahi</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        {/* Selectors */}
        <Card className="space-y-4 self-start">
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Match settings</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">Kuch bhi khaali chhodne par wo factor neutral (1.0) rehta hai.</p>
          </div>

          <div>
            <label htmlFor="venue" className="label">Venue</label>
            <select
              id="venue"
              className="input mt-1.5"
              value={venueId === "" ? "" : String(venueId)}
              onChange={(event) => {
                setVenueId(event.target.value === "" ? "" : Number(event.target.value));
                setManualVenueName(null);
                setSelectedFixtureId(null);
              }}
            >
              <option value="">— Venue select karo (neutral) —</option>
              {sortedVenues.map((venue) => (
                <option key={venue.venue_id} value={venue.venue_id}>
                  {venue.name}
                  {venue.city ? `, ${venue.city}` : ""} ({venue.kohli.innings} inn)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="opponent" className="label">Opposition</label>
            <select
              id="opponent"
              className="input mt-1.5"
              value={opponentId === "" ? "" : String(opponentId)}
              onChange={(event) => {
                setOpponentId(event.target.value === "" ? "" : Number(event.target.value));
                setManualOpponentName(null);
                setSelectedFixtureId(null);
              }}
            >
              <option value="">— Opposition select karo (neutral) —</option>
              {sortedOpponents.map((team) => (
                <option key={team.team_id} value={team.team_id}>
                  {team.name} ({team.kohli.innings} inn, {team.kohli.centuries} 💯)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="form" className="label">Recent form</label>
              <select id="form" className="input mt-1.5" value={formMode} onChange={(event) => setFormMode(event.target.value as FormMode)}>
                <option value="auto">Auto (actual)</option>
                <option value="hot">Hot (1.30×)</option>
                <option value="average">Average (1.00×)</option>
                <option value="cold">Cold (0.75×)</option>
              </select>
            </div>
            <div>
              <label htmlFor="innings" className="label">Innings</label>
              <select id="innings" className="input mt-1.5" value={innings} onChange={(event) => setInnings(event.target.value as InningsState)}>
                <option value="">Neutral</option>
                <option value="batting_first">Batting first</option>
                <option value="chasing">Chasing</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="dayNight" className="label">Day / Night</label>
            <select id="dayNight" className="input mt-1.5" value={dayNight} onChange={(event) => setDayNight(event.target.value as DayNight)}>
              <option value="">Neutral / pata nahi</option>
              <option value="day">Day match</option>
              <option value="night">Day-night match</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={() => setRetryTick((value) => value + 1)}
              disabled={predictLoading}
            >
              {predictLoading ? "Calculate ho raha hai…" : "🎯 Probability calculate karo"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setVenueId("");
                setOpponentId("");
                setManualVenueName(null);
                setManualOpponentName(null);
                setFormMode("auto");
                setInnings("");
                setDayNight("");
                setMatchDate(null);
                setSelectedFixtureId(null);
              }}
            >
              Reset
            </button>
          </div>
        </Card>

        {/* Result */}
        <div className="space-y-4">
          {predictError && <ErrorBox message={predictError} onRetry={() => setRetryTick((value) => value + 1)} />}
          {!prediction && predictLoading && <Loading label="Prediction calculate ho rahi hai…" />}
          {prediction && (
            <div className={`space-y-4 transition-opacity ${predictLoading ? "opacity-60" : "opacity-100"}`}>
              <Card className="relative overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="label">Century probability — next match</p>
                    <div className="mt-1 flex flex-wrap items-end gap-3">
                      <span className="text-5xl font-black leading-none tabular-nums tracking-tight text-[var(--ink)] sm:text-6xl">
                        {pct(prediction.century_probability)}
                      </span>
                      {v && <span className={v.tone}>{v.label}</span>}
                    </div>
                    <p className="mt-2 text-sm text-[var(--ink-2)]">
                      {prediction.resolved.venue ? (
                        <>
                          <span className="font-semibold text-[var(--ink)]">{prediction.resolved.venue.name}</span>
                          {prediction.resolved.venue.city ? `, ${prediction.resolved.venue.city}` : ""}
                        </>
                      ) : (
                        "Venue neutral"
                      )}{" "}
                      · vs <span className="font-semibold text-[var(--ink)]">{prediction.resolved.opposition?.name ?? "Opposition neutral"}</span> ·{" "}
                      {formLabel(prediction.resolved.form_mode)}
                    </p>
                    {matchDate && <p className="mt-1 text-xs text-[var(--muted)]">Match date: {formatDate(matchDate)}</p>}
                  </div>
                  <div className="min-w-[210px] flex-1 sm:max-w-[250px]">
                    <div className="mb-1.5 flex items-end justify-between text-xs text-[var(--muted)]">
                      <span>80% credible interval</span>
                      <span className="font-semibold tabular-nums text-[var(--ink-2)]">
                        {pct(prediction.ci80[0])} – {pct(prediction.ci80[1])}
                      </span>
                    </div>
                    <ProbBar value={prediction.century_probability} low={prediction.ci80[0]} high={prediction.ci80[1]} color="#1e4f8f" height={10} />
                    <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
                      Outline whisker = 10th–90th percentile (posterior draws se). Point estimate {pct(prediction.century_probability)}, baseline {pct(baseline)}.
                    </p>
                  </div>
                </div>
              </Card>

              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label="Baseline (ODI centuries / innings)" value={pct(baseline)} hint="Kohli ka overall shrunk-free baseline rate" />
                <StatCard
                  label="Combined adjustment"
                  value={`${fixed(prediction.factors.combined / baseline, 2)}×`}
                  tone={prediction.factors.combined >= baseline ? "green" : "orange"}
                  hint="Baseline × saare damped factors"
                />
                <StatCard
                  label="Interval width (80% CI)"
                  value={`± ${fixed(((prediction.ci80[1] - prediction.ci80[0]) / 2) * 100, 1)} pp`}
                  hint="Ek innings ki probability mein uncertainty"
                />
              </div>

              <Card>
                <h3 className="text-base font-bold text-[var(--ink)]">Factor breakdown</h3>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  1.00× = neutral (koi asar nahi). Applied factor = clipped shrunk ratio ** weight — isliye sab factors 1.0 ke aas-paas hain.
                </p>
                <div className="mt-3 space-y-2.5">
                  {FACTOR_ROWS.map((row) => {
                    const factor = prediction.factors[row.key];
                    const pctChange = (factor - 1) * 100;
                    const barWidth = Math.min(100, Math.abs(pctChange) * 18);
                    return (
                      <div key={row.key} className="grid grid-cols-[110px_1fr_88px] items-center gap-3 sm:grid-cols-[130px_1fr_110px]">
                        <span className="text-sm font-medium text-[var(--ink-2)]">{row.label}</span>
                        <div className="relative h-2.5 rounded-full bg-[var(--paper-3)]" title={row.help}>
                          <div className="absolute left-1/2 top-0 h-full w-px bg-[var(--line-strong)]" />
                          <div
                            className={`absolute top-0 h-full rounded-full ${pctChange > 0 ? "bg-[var(--green)]" : "bg-[var(--red)]"}`}
                            style={
                              pctChange >= 0
                                ? { left: "50%", width: `${barWidth / 2}%` }
                                : { right: "50%", width: `${barWidth / 2}%` }
                            }
                          />
                        </div>
                        <span className={`text-right text-sm font-bold tabular-nums ${factorColor(factor)}`}>{factorText(factor)}</span>
                      </div>
                    );
                  })}
                  <div className="mt-1 flex items-center justify-between border-t border-[var(--line)] pt-3 text-sm">
                    <span className="font-semibold text-[var(--ink)]">Combined = baseline × factors</span>
                    <span className="font-extrabold tabular-nums text-[var(--blue)]">
                      {pct(baseline)} → {pct(prediction.factors.combined)}
                    </span>
                  </div>
                </div>
              </Card>

              {prediction.notes.length > 0 && (
                <Card>
                  <h3 className="text-base font-bold text-[var(--ink)]">Notes &amp; assumptions</h3>
                  <ul className="mt-2 space-y-1.5">
                    {prediction.notes.map((note, index) => (
                      <li key={index} className="flex gap-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
                        <span className="mt-0.5 text-[var(--blue)]">•</span>
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          )}

          <Explainer title="Prediction kaise nikli?">
            <p>
              <code className="rounded bg-[var(--paper-3)] px-1">p_ctx = clip(p₀ × f_venue^0.35 × f_opposition^0.10 × f_pitch^0.10 × f_home_away^0.25 × f_innings^0.10 × f_day_night^0.10 × f_form^0.35, 0.005, 0.95)</code>
            </p>
            <p className="mt-2">
              Har factor pehle Beta-Binomial shrinkage se baseline ki taraf khincha jata hai, phir weight ki power se damp hota hai. 80% interval ke liye
              har factor ke bucket ka rate uske Beta posterior se 2,000 baar draw hota hai. Jo factor neutral (1.0) hai uska matlab ya to data available
              nahi ya aapne select nahi kiya.
            </p>
          </Explainer>
        </div>
      </div>
    </div>
  );
}
