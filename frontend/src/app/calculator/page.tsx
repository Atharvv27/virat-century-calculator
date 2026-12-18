"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { fixed, pct, verdict } from "@/lib/format";
import type { ConfigPayload, SimulatePayload } from "@/lib/types";
import { DistributionChart } from "@/components/charts";
import { Card, ErrorBox, Explainer, Loading, ProbBar, StatCard } from "@/components/ui";
import { DisclaimerBanner } from "@/components/Disclaimer";

function RangeScale({ low, mid, high, expected, color = "#1e4f8f" }: { low: number; mid: number; high: number; expected?: number; color?: string }) {
  const span = Math.max(high - low, 1);
  const min = low - span * 0.15;
  const max = high + span * 0.15;
  const toPct = (value: number) => ((value - min) / (max - min)) * 100;
  const expPos = expected !== undefined ? Math.max(0, Math.min(100, toPct(expected))) : null;
  return (
    <div className="relative mt-3 h-7 w-full">
      <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--paper-3)]" />
      <div
        className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full opacity-80"
        style={{ left: `${toPct(low)}%`, width: `${Math.max(toPct(high) - toPct(low), 1.5)}%`, background: `linear-gradient(90deg, ${color}55, ${color})` }}
        title={`80% interval: ${low} – ${high}`}
      />
      <div
        className="absolute top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded bg-[var(--ink)]"
        style={{ left: `${toPct(mid)}%` }}
        title={`Median: ${mid}`}
      />
      {expPos !== null && (
        <div
          className="absolute top-0 h-full w-0.5 -translate-x-1/2 bg-[var(--saffron)]"
          style={{ left: `${expPos}%` }}
          title={`Expected value: ${expected?.toFixed(1)}`}
        />
      )}
      <span className="absolute left-0 top-0 text-[10px] tabular-nums text-[var(--muted)]">{Math.round(min)}</span>
      <span className="absolute right-0 top-0 text-[10px] tabular-nums text-[var(--muted)]">{Math.round(max)}</span>
    </div>
  );
}

export default function CalculatorPage() {
  const [config, setConfig] = useState<ConfigPayload | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [years, setYears] = useState(5);
  const [perYear, setPerYear] = useState(20);
  const [currentOverride, setCurrentOverride] = useState<string>("");
  const [result, setResult] = useState<SimulatePayload | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const requestId = useRef(0);
  const initialized = useRef(false);

  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        setConfig(cfg);
        setCurrentOverride(String(cfg.current_centuries));
      })
      .catch((err: Error) => setConfigError(err.message));
  }, []);

  const currentCenturies = useMemo(() => {
    const parsed = Number.parseInt(currentOverride, 10);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 200) return parsed;
    return config?.current_centuries ?? 87;
  }, [currentOverride, config]);

  useEffect(() => {
    if (!config) return;
    const firstRun = !initialized.current;
    initialized.current = true;
    const delay = firstRun ? 0 : 350;
    const timer = setTimeout(() => {
      const id = ++requestId.current;
      setSimLoading(true);
      setSimError(null);
      api
        .simulate({ remaining_years: years, matches_per_year: perYear, current_centuries: currentCenturies, seed: 12345 })
        .then((payload) => {
          if (id === requestId.current) setResult(payload);
        })
        .catch((err: Error) => {
          if (id === requestId.current) setSimError(err.message);
        })
        .finally(() => {
          if (id === requestId.current) setSimLoading(false);
        });
    }, delay);
    return () => clearTimeout(timer);
  }, [config, years, perYear, currentCenturies, retryTick]);

  if (configError) return <ErrorBox message={configError} onRetry={() => window.location.reload()} />;
  if (!config) return <Loading label="Config load ho raha hai…" />;

  const target = result?.inputs.target_centuries ?? config.target_centuries;
  const current = result?.inputs.current_centuries ?? currentCenturies;
  const remainingInnings = Math.round(years * perYear);
  const v = result ? verdict(result.p_reach_target) : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">Century Calculator</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Kitne saal aur kitne ODI — phir P(100 centuries)?</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Sliders se remaining years aur average ODIs per year choose karo. Model 10,000 Monte Carlo
          simulations chalata hai: har simulation mein baseline century rate posterior se draw hota hai, current form dheere-dheere baseline ki taraf
          decay karti hai, aur har future innings ek Bernoulli trial hai.
        </p>
      </div>

      <DisclaimerBanner />

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        {/* Inputs */}
        <Card className="space-y-5 self-start">
          <div>
            <div className="flex items-end justify-between">
              <label htmlFor="years" className="label">
                Remaining years
              </label>
              <span className="text-lg font-extrabold tabular-nums text-[var(--ink)]">{years.toFixed(1)}</span>
            </div>
            <input
              id="years"
              type="range"
              min={0}
              max={15}
              step={0.5}
              value={years}
              onChange={(event) => setYears(Number(event.target.value))}
              className="mt-2"
            />
            <div className="mt-1 flex justify-between text-[10px] text-[var(--muted)]">
              <span>0</span>
              <span>5</span>
              <span>10</span>
              <span>15 saal</span>
            </div>
          </div>

          <div>
            <div className="flex items-end justify-between">
              <label htmlFor="perYear" className="label">
                Average ODIs per year
              </label>
              <span className="text-lg font-extrabold tabular-nums text-[var(--ink)]">{perYear}</span>
            </div>
            <input
              id="perYear"
              type="range"
              min={0}
              max={40}
              step={1}
              value={perYear}
              onChange={(event) => setPerYear(Number(event.target.value))}
              className="mt-2"
            />
            <div className="mt-1 flex justify-between text-[10px] text-[var(--muted)]">
              <span>0</span>
              <span>20</span>
              <span>40</span>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3.5 py-3">
            <p className="text-xs text-[var(--muted)]">Remaining innings (approx.)</p>
            <p className="text-2xl font-extrabold tabular-nums text-[var(--blue)]">{remainingInnings}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
              {years.toFixed(1)} saal × {perYear} ODI/saal. Har match = 1 innings maana gaya hai (participation/abandonment ignore).
            </p>
          </div>

          <div>
            <label htmlFor="current" className="label">
              Current international centuries
            </label>
            <input
              id="current"
              type="number"
              min={0}
              max={200}
              value={currentOverride}
              onChange={(event) => setCurrentOverride(event.target.value)}
              className="input mt-1.5"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
              Default config se aata hai ({config.current_centuries}). Sirf yahan override karne se admin config change nahi hota.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-ghost w-full"
            onClick={() => {
              setYears(5);
              setPerYear(20);
              setCurrentOverride(String(config.current_centuries));
            }}
          >
            Reset (5 saal × 20 ODI)
          </button>
        </Card>

        {/* Results */}
        <div className="space-y-4">
          {simError && <ErrorBox message={simError} onRetry={() => setRetryTick((value) => value + 1)} />}
          {!result && simLoading && <Loading label="Pehli simulation chal rahi hai…" />}

          {result && (
            <>
              <Card className="relative overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="label">P(reach {target} international centuries)</p>
                    <div className="mt-1 flex flex-wrap items-end gap-3">
                      <span className={`text-5xl font-black tabular-nums leading-none tracking-tight sm:text-6xl ${simLoading ? "opacity-50" : ""} ${result.p_reach_target >= 0.5 ? "text-[var(--green)]" : result.p_reach_target >= 0.2 ? "text-[var(--saffron)]" : "text-[var(--red)]"}`}>
                        {pct(result.p_reach_target)}
                      </span>
                      {v && <span className={v.tone}>{v.label}</span>}
                    </div>
                    <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--ink-2)]">
                      10,000 simulated futures mein se lagbhag <strong className="text-[var(--ink)]">{Math.round(result.p_reach_target * 100)}</strong> futures mein Kohli {target} tak
                      pahunchte hain. {current} se {target} tak = <strong className="text-[var(--saffron)]">{Math.max(target - current, 0)}</strong> centuries aur chahiye.
                    </p>
                  </div>
                  <div className="min-w-[200px] flex-1 sm:max-w-[260px]">
                    <p className="label mb-2">Target progress (expected)</p>
                    <ProbBar
                      value={Math.min(result.expected_total / target, 1)}
                      low={Math.min(result.total_centuries_range.p10 / target, 1)}
                      high={Math.min(result.total_centuries_range.p90 / target, 1)}
                      color="#1c6b45"
                      height={10}
                    />
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      Expected total {fixed(result.expected_total, 1)} · 80% range {result.total_centuries_range.p10}–{result.total_centuries_range.p90}
                    </p>
                  </div>
                </div>
              </Card>

              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  label="Expected total centuries"
                  value={fixed(result.expected_total, 1)}
                  tone="blue"
                  hint={`+${fixed(result.expected_additional, 1)} additional expected`}
                />
                <StatCard
                  label="Total centuries (80% range)"
                  value={`${result.total_centuries_range.p10} – ${result.total_centuries_range.p90}`}
                  hint={`Median ${result.total_centuries_range.p50} · 10th–90th percentile`}
                />
                <StatCard
                  label="Additional centuries (80% range)"
                  value={`${result.additional_centuries_range.p10} – ${result.additional_centuries_range.p90}`}
                  hint={`Median ${result.additional_centuries_range.p50} in next ${result.inputs.remaining_innings} innings`}
                />
              </div>

              <Card>
                <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[var(--ink)]">Future centuries ka distribution</h2>
                    <p className="text-xs text-[var(--muted)]">
                      Har bar ek total centuries count hai ({result.inputs.remaining_innings} future innings ke baad).
                    </p>
                  </div>
                  <span className="chip chip-blue">
                    P10–P90: {result.total_centuries_range.p10}–{result.total_centuries_range.p90}
                  </span>
                </div>
                <DistributionChart distribution={result.distribution} target={target} height={290} />
                <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3.5 py-3">
                  <p className="label mb-1">80% uncertainty range — total centuries</p>
                  <RangeScale
                    low={result.total_centuries_range.p10}
                    mid={result.total_centuries_range.p50}
                    high={result.total_centuries_range.p90}
                    expected={result.expected_total}
                  />
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--muted)]">
                    <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[var(--blue)]" />10th–90th percentile band</span>
                    <span><span className="mr-1 inline-block h-3 w-0.5 bg-[var(--ink)] align-middle" />Median (P50)</span>
                    <span><span className="mr-1 inline-block h-3 w-0.5 bg-[var(--saffron)] align-middle" />Expected value</span>
                  </div>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h2 className="text-base font-bold text-[var(--ink)]">Is simulation mein kya use hua</h2>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                      <dt className="text-[var(--muted)]">Baseline ODI century rate</dt>
                      <dd className="font-semibold tabular-nums text-[var(--ink)]">{pct(result.assumptions_used.baseline_rate, 2)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                      <dt className="text-[var(--muted)]">Current form factor</dt>
                      <dd className="font-semibold tabular-nums text-[var(--ink)]">{fixed(result.assumptions_used.form_factor_now, 3)}×</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                      <dt className="text-[var(--muted)]">Form decay towards baseline</dt>
                      <dd className="font-semibold tabular-nums text-[var(--ink)]">{result.assumptions_used.form_decay_lambda}× per innings</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                      <dt className="text-[var(--muted)]">Venue / opposition / pitch etc.</dt>
                      <dd className="text-right text-xs font-semibold text-[var(--ink-2)]">Neutral (1.0) for future generic ODIs</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[var(--muted)]">Simulations · model</dt>
                      <dd className="font-semibold tabular-nums text-[var(--ink)]">
                        {result.simulations.toLocaleString("en-IN")} · {result.model_version}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
                    Note: future matches ke liye venue/opposition schedule fix nahi hota, isliye calculator un factors ko neutral rakhta hai. Ek
                    specific match ke liye <a href="/next-match" className="font-semibold text-[var(--blue)] hover:text-[var(--blue)]">Next Match Predictor</a> use karein.
                  </p>
                </Card>

                <Explainer title="Formula (ek nazar mein)">
                  <p>
                    Baseline: <code className="rounded bg-[var(--paper-3)] px-1">p₀ = 56 / 308 ≈ 0.182</code>. Har simulation mein{" "}
                    <code className="rounded bg-[var(--paper-3)] px-1">p₀ ~ Beta(57, 253)</code> se draw hota hai — isliye har baar thoda alag rate.
                  </p>
                  <p className="mt-2">
                    Future innings <code className="rounded bg-[var(--paper-3)] px-1">t</code> ke liye:{" "}
                    <code className="rounded bg-[var(--paper-3)] px-1">p(t) = clip(p₀ × [1 + (f_now − 1) × 0.85^(t−1)], 0.005, 0.95)</code>.
                  </p>
                  <p className="mt-2">
                    Additional centuries = in {result.inputs.remaining_innings} innings ke Bernoulli trials ka sum; total = current + additional. Har
                    simulation ka total count karke histogram aur percentiles banaye jaate hain. Ek bhi single number guarantee nahi hai — isliye
                    range hamesha dikhti hai.
                  </p>
                </Explainer>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
