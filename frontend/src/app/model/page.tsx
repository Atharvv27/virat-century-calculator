"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { fixed, formatDate, pct, shortDate } from "@/lib/format";
import type { BacktestPayload, ModelInfoPayload } from "@/lib/types";
import { CalibrationChart } from "@/components/charts";
import { Card, ErrorBox, Explainer, Loading, StatCard } from "@/components/ui";

const FACTOR_LABELS: Record<string, string> = {
  venue: "Venue",
  opposition: "Opposition",
  pitch: "Pitch type",
  home_away: "Home / Away",
  innings: "Batting first vs chasing",
  day_night: "Day / Night",
  form: "Recent form (last 10, weighted)",
};

const ABLATION_HINGLISH: Record<string, string> = {
  venue: "Venue factor band karke",
  opposition: "Opposition factor band karke",
  pitch: "Pitch factor band karke",
  home_away: "Home/away factor band karke",
  innings: "Innings state factor band karke",
  day_night: "Day/night factor band karke",
  form: "Form factor band karke",
};

export default function ModelPage() {
  const [info, setInfo] = useState<ModelInfoPayload | null>(null);
  const [backtest, setBacktest] = useState<BacktestPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([api.getModelInfo(), api.getBacktest()])
      .then(([modelInfo, backtestPayload]) => {
        setInfo(modelInfo);
        setBacktest(backtestPayload);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <Loading label="Model info aur backtest report load ho rahe hain…" />;
  if (error || !info || !backtest) return <ErrorBox message={error || "Data load nahi hua"} onRetry={load} />;

  const m = backtest.available ? backtest.metrics : undefined;
  const cov = backtest.coverage;
  const methodology = backtest.methodology;

  return (
    <div className="space-y-6">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">Model &amp; Backtest</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Model math, calibration aur honest backtest</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Yahan model ke saare parameters aur walk-forward backtest ke results publish hain — bina kisi sugar-coating ke. Backtest sirf past data par
          chalta hai: har cutoff par model sirf usse pehle ki innings se fit hota hai aur aage ki 20 innings predict karta hai.
        </p>
      </div>

      {/* Backtest metrics */}
      <section>
        <h2 className="mb-3 text-lg font-bold tracking-tight text-[var(--ink)]">Walk-forward backtest ke numbers</h2>
        {!backtest.available || !m ? (
          <Card>
            <p className="text-sm text-[var(--ink-2)]">
              {backtest.message || "Backtest abhi run nahi hua."} Backend folder mein chalayein:{" "}
              <code className="rounded bg-[var(--paper-3)] px-1.5 py-0.5">python -m app.scripts.run_backtest</code>
            </p>
          </Card>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Brier Skill Score (vs baseline)"
                value={`${m.brier_skill_score >= 0 ? "+" : ""}${fixed(m.brier_skill_score, 4)}`}
                tone={m.brier_skill_score > 0 ? "green" : "red"}
                hint={`Brier ${fixed(m.brier, 4)} vs baseline ${fixed(m.brier_baseline, 4)} (kam = better)`}
              />
              <StatCard label="Log loss" value={fixed(m.log_loss, 4)} hint={`Baseline ${fixed(m.log_loss_baseline, 4)} · kam = better`} />
              <StatCard
                label="ROC-AUC"
                value={fixed(m.auc, 3)}
                tone={m.auc > 0.55 ? "green" : "orange"}
                hint="0.5 = random ordering. Yahan factors se discrimination weak hai."
              />
              <StatCard
                label="Calibration error (ECE)"
                value={fixed(m.ece, 4)}
                tone="orange"
                hint={`Mean predicted ${pct(m.mean_predicted)} vs observed ${pct(m.observed_rate)}`}
              />
              <StatCard
                label="80% interval coverage"
                value={pct(m.coverage_rate)}
                tone={Math.abs(m.coverage_rate - 0.8) <= 0.1 ? "green" : "orange"}
                hint={`${cov?.covered ?? "—"} / ${cov?.cutoffs ?? "—"} windows covered · nominal 80%`}
              />
              <StatCard
                label="Centuries per 20-innings window"
                value={`${fixed(m.mean_actual_per_window, 2)} vs ${fixed(m.mean_predicted_per_window, 2)}`}
                hint="Actual vs predicted mean — model thoda conservative (under-predict) hai."
              />
              <StatCard label="Out-of-sample predictions" value={m.n_predictions} hint={`${backtest.cutoffs_count ?? "—"} cutoffs, horizon ${methodology?.horizon_innings ?? 20} innings`} />
              <StatCard
                label="Data window"
                value={`${shortDate(backtest.train_window?.from)} → ${shortDate(backtest.test_window?.to)}`}
                hint={`Test: ${shortDate(backtest.test_window?.from)} – ${shortDate(backtest.test_window?.to)} · run ${formatDate(backtest.created_at)}`}
              />
            </div>
          </>
        )}
      </section>

      {backtest.available && m && (
        <>
          <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <Card>
              <h2 className="text-base font-bold text-[var(--ink)]">Calibration — predicted vs observed</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                {m.n_predictions} out-of-sample per-innings predictions ko 8 equal-count (quantile) bins mein baanta gaya. Dashed diagonal ke paas hone ka
                matlab hai predicted probability aur actual century rate match karte hain.
              </p>
              <div className="mt-3">
                <CalibrationChart bins={backtest.calibration ?? []} height={320} />
              </div>
              <div className="scroll-thin mt-3 overflow-x-auto">
                <table className="data min-w-[420px]">
                  <thead>
                    <tr>
                      <th>Predicted bin</th>
                      <th className="num">Innings</th>
                      <th className="num">Mean predicted</th>
                      <th className="num">Observed rate</th>
                      <th className="num">Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(backtest.calibration ?? []).map((bin, index) => (
                      <tr key={index}>
                        <td>
                          {pct(bin.bin_low)} – {pct(bin.bin_high)}
                        </td>
                        <td className="num">{bin.count}</td>
                        <td className="num">{pct(bin.mean_pred)}</td>
                        <td className="num font-semibold text-[var(--ink)]">{pct(bin.observed_rate)}</td>
                        <td className={`num ${bin.observed_rate >= bin.mean_pred ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
                          {bin.observed_rate >= bin.mean_pred ? "+" : ""}
                          {fixed((bin.observed_rate - bin.mean_pred) * 100, 1)} pp
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <div className="space-y-4">
              <Card>
                <h2 className="text-base font-bold text-[var(--ink)]">Count-level coverage (80% interval)</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                  Har cutoff se agle {methodology?.horizon_innings ?? 20} innings ke liye 10,000 simulations: actual centuries predicted P10–P90 range mein
                  gira ya nahi?
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2.5">
                    <p className="text-xs text-[var(--muted)]">Covered</p>
                    <p className="text-2xl font-extrabold tabular-nums text-[var(--green)]">
                      {cov?.covered}/{cov?.cutoffs}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2.5">
                    <p className="text-xs text-[var(--muted)]">Coverage</p>
                    <p className="text-2xl font-extrabold tabular-nums text-[var(--blue)]">{pct(cov?.coverage_rate)}</p>
                  </div>
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2.5">
                    <p className="text-xs text-[var(--muted)]">Nominal</p>
                    <p className="text-2xl font-extrabold tabular-nums text-[var(--ink)]">80%</p>
                  </div>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">
                  Average actual {fixed(cov?.mean_actual, 2)} centuries vs predicted {fixed(cov?.mean_predicted, 2)} per window. Intervals thode wide aur
                  thode upar ki taraf hain, isliye 78.6% coverage nominal 80% ke kareeb hai.
                </p>
              </Card>

              <Card>
                <h2 className="text-base font-bold text-[var(--ink)]">Ablations — kaunsa factor asar dikhata hai?</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">
                  Ek-ek factor band karke Brier score dekha gaya. <code className="rounded bg-[var(--paper-3)] px-1">delta = Brier(without) − Brier(full)</code>:
                  positive matlab factor hatane se model kharab hota hai (yani factor thoda help karta hai).
                </p>
                <div className="scroll-thin mt-2 overflow-x-auto">
                  <table className="data min-w-[420px]">
                    <thead>
                      <tr>
                        <th>Factor</th>
                        <th className="num">Brier without</th>
                        <th className="num">Delta Brier</th>
                        <th>Verdict</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(backtest.ablations ?? []).map((row) => (
                        <tr key={row.factor}>
                          <td className="text-[var(--ink)]">{FACTOR_LABELS[row.factor] ?? row.factor}</td>
                          <td className="num">{fixed(row.brier_without, 5)}</td>
                          <td className={`num font-semibold ${row.delta_brier > 0 ? "text-[var(--green)]" : row.delta_brier < 0 ? "text-[var(--red)]" : "text-[var(--ink-2)]"}`}>
                            {row.delta_brier > 0 ? "+" : ""}
                            {fixed(row.delta_brier, 5)}
                          </td>
                          <td>
                            <span className={`chip ${row.delta_brier > 0.0001 ? "chip-green" : row.delta_brier < -0.0001 ? "chip-red" : ""}`}>
                              {row.delta_brier > 0.0001 ? "Thoda help karta hai" : row.delta_brier < -0.0001 ? "Is data mein noise" : "Neutral / no data"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </section>

          <section>
            <Card>
              <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
                <h2 className="text-base font-bold text-[var(--ink)]">Cutoff-wise coverage details</h2>
                <span className="text-xs text-[var(--muted)]">
                  Method: {methodology?.type} · min train {methodology?.min_train_innings} innings · step {methodology?.step_innings} · horizon{" "}
                  {methodology?.horizon_innings} · seed {methodology?.seed}
                </span>
              </div>
              <div className="scroll-thin overflow-x-auto">
                <table className="data min-w-[820px]">
                  <thead>
                    <tr>
                      <th className="num">Cutoff</th>
                      <th>Train through</th>
                      <th>Test window</th>
                      <th className="num">Actual centuries</th>
                      <th className="num">Predicted mean</th>
                      <th className="num">P10</th>
                      <th className="num">P50</th>
                      <th className="num">P90</th>
                      <th>Covered?</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(cov?.rows ?? []).map((row) => (
                      <tr key={row.cutoff}>
                        <td className="num font-semibold text-[var(--ink)]">{row.cutoff}</td>
                        <td>{formatDate(row.train_through)}</td>
                        <td>
                          {formatDate(row.test_from)} → {formatDate(row.test_to)}
                        </td>
                        <td className="num font-bold text-[var(--saffron)]">{row.actual_centuries}</td>
                        <td className="num">{fixed(row.predicted_mean, 2)}</td>
                        <td className="num">{Math.round(row.p10)}</td>
                        <td className="num">{Math.round(row.p50)}</td>
                        <td className="num">{Math.round(row.p90)}</td>
                        <td>
                          <span className={`chip ${row.covered ? "chip-green" : "chip-red"}`}>{row.covered ? "✓ haan" : "✕ nahi"}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>
        </>
      )}

      {/* Honest reading */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="border-[var(--saffron-line)]">
          <h2 className="text-base font-bold text-[var(--ink)]">Backtest ki honest reading</h2>
          <ul className="mt-2.5 space-y-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
            <li>
              <strong className="text-[var(--ink)]">Baseline hi asli hero hai.</strong> Per-innings century predict karna inherently noisy hai (rate ~18%). Damped
              factors sirf halka sa gain dete hain: BSS ≈ +0.005. Yeh statistically bahut bada improvement nahi hai.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Undamped factors overfit hue.</strong> Jab pehle saare factors ko weight 1.0 (full effect) diya gaya tha,
              backtest BSS ≈ −0.10 nikla aur predictions overconfident thi (0.60 tak). Isliye factors ko damp kiya gaya (factor ** weight) aur badi
              shrinkage κ = 20 use ki gayi.
            </li>
            <li>
              <strong className="text-[var(--ink)]">Tuning caveat:</strong> feature weights walk-forward backtest dekhkar tune kiye gaye hain, isliye +0.005 BSS
              mein thodi mild optimism ho sakti hai. Isliye site par factors ka asar modest rakha gaya hai — venue/opposition pages par range wide hai.
            </li>
            <li>
              <strong className="text-[var(--saffron)]">Discrimination weak hai</strong> (AUC ≈ 0.49): factors innings-level ordering barely improve karte hain.
              Venue, opposition ya form dekh kar ye daava mat karo ki "is match mein century pakki hai".
            </li>
            <li>
              <strong className="text-[var(--ink)]">Ranges meaningful hain:</strong> 80% count-level intervals ne 11/14 windows cover kiye (78.6% vs nominal 80%)
              — matlab calculator ke P10–P90 ranges ko bharosa ke saath use kiya ja sakta hai.
            </li>
          </ul>
        </Card>

        <Card>
          <h2 className="text-base font-bold text-[var(--ink)]">Model configuration ({info.version})</h2>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-sm">
            <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
              <p className="text-xs text-[var(--muted)]">Baseline p₀</p>
              <p className="font-bold text-[var(--ink)]">
                {info.baseline.centuries} / {info.baseline.innings} = {pct(info.baseline.rate, 2)}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
              <p className="text-xs text-[var(--muted)]">Beta posterior</p>
              <p className="font-bold text-[var(--ink)]">
                Beta({info.baseline.alpha0}, {info.baseline.beta0})
              </p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
              <p className="text-xs text-[var(--muted)]">Simulations</p>
              <p className="font-bold text-[var(--ink)]">{info.simulation.simulations.toLocaleString("en-IN")} paths · {info.simulation.posterior_draws} posterior draws</p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
              <p className="text-xs text-[var(--muted)]">Form window</p>
              <p className="font-bold text-[var(--ink)]">
                Last {info.form.window} · λ = {info.form.lambda} · decay {info.form.lambda_decay}
              </p>
            </div>
          </div>

          <h3 className="mt-4 text-sm font-bold text-[var(--ink)]">Feature weights (damping)</h3>
          <div className="mt-2 space-y-1.5">
            {Object.entries(info.feature_weights).map(([key, weight]) => (
              <div key={key} className="grid grid-cols-[1fr_120px_44px] items-center gap-2 text-xs">
                <span className="text-[var(--ink-2)]">{FACTOR_LABELS[key] ?? key}</span>
                <div className="h-2 rounded-full bg-[var(--paper-3)]">
                  <div className="h-full rounded-full bg-[var(--blue)]" style={{ width: `${Math.min(100, weight * 220)}%` }} />
                </div>
                <span className="text-right font-semibold tabular-nums text-[var(--ink)]">{weight.toFixed(2)}</span>
              </div>
            ))}
          </div>

          <h3 className="mt-4 text-sm font-bold text-[var(--ink)]">Shrinkage (κ) — kitna baseline ki taraf khinchta hai</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Object.entries(info.shrinkage).map(([key, kappa]) => (
              <span key={key} className="chip">
                {key.replace("kappa_", "")}: {kappa}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            Bada κ = zyada shrinkage towards baseline. Form ke liye chhota κ (5) kyunki form ko recent innings par thoda zyada react karna chahiye.
          </p>

          <h3 className="mt-4 text-sm font-bold text-[var(--ink)]">Dimensions (buckets)</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {Object.entries(info.dimensions).map(([dim, value]) => (
              <span key={dim} className={`chip ${value.buckets === 0 ? "chip-amber" : ""}`}>
                {dim}: {value.buckets} buckets, {value.total_innings} inn
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            Day/night buckets 0 hain kyunki Cricsheet mein day/night status nahi hota aur curated seed abhi khaali hai — is factor ka asar transparently
            neutral (1.0) hai.
          </p>
        </Card>
      </section>

      <Explainer title="Model math (ek nazar mein)">
        <div className="space-y-2">
          <p>
            <strong>1. Baseline:</strong> <code className="rounded bg-[var(--paper-3)] px-1">p₀ = C / I</code> (ODI centuries / ODI innings).<br />
            <strong>2. Shrunk bucket rate:</strong> <code className="rounded bg-[var(--paper-3)] px-1">p_b = (C_b + κ·p₀) / (I_b + κ)</code>, credible interval
            Beta(C_b + κ·p₀, I_b − C_b + κ(1 − p₀)) se.<br />
            <strong>3. Damped factor:</strong> <code className="rounded bg-[var(--paper-3)] px-1">f_b = clip(p_b / p₀, 0.5, 2.0) ** weight_b</code>.<br />
            <strong>4. Single match:</strong> <code className="rounded bg-[var(--paper-3)] px-1">p_ctx = clip(p₀ · Π f_b, 0.005, 0.95)</code>.<br />
            <strong>5. Form:</strong> last 10 innings, weights <code className="rounded bg-[var(--paper-3)] px-1">λ^j (λ = {info.form.lambda})</code>, shrunk with κ =
            {info.shrinkage.kappa_form}, clipped to [0.60, 1.45], then damped by weight {info.feature_weights.form}.<br />
            <strong>6. Monte Carlo:</strong> har path mein <code className="rounded bg-[var(--paper-3)] px-1">p₀ ~ Beta(C+1, I−C+1)</code>; future innings t ke liye{" "}
            <code className="rounded bg-[var(--paper-3)] px-1">p_t = clip(p₀ · [1 + (f_now − 1)·{info.form.lambda_decay}^(t−1)], 0.005, 0.95)</code>; additional centuries = Σ
            Bernoulli(p_t). Percentiles P10/P50/P90 seedhe simulated totals se.
          </p>
          <p>
            <strong>Backtest:</strong> expanding-window walk-forward — 150 innings se shuru, har 10 innings par cutoff, agle 20 innings predict. Metrics:
            Brier score (baseline se compare), log loss, ROC-AUC, ECE (8 quantile bins), count-level 80% interval coverage, aur factor ablations.
          </p>
        </div>
      </Explainer>

      <Card>
        <h2 className="text-base font-bold text-[var(--ink)]">Assumptions &amp; limitations</h2>
        <ul className="mt-2.5 grid gap-2 text-[13px] leading-relaxed text-[var(--ink-2)] sm:grid-cols-2">
          {info.assumptions.map((assumption, index) => (
            <li key={index} className="flex gap-2">
              <span className="mt-0.5 text-[var(--blue)]">•</span>
              <span>{assumption}</span>
            </li>
          ))}
          <li className="flex gap-2">
            <span className="mt-0.5 text-[var(--saffron)]">•</span>
            <span>
              Pitch type ek manually curated seed metadata hai (Cricsheet mein nahi hota); isliye pitch factor sirf indicative hai. Day/night data abhi
              available nahi.
            </span>
          </li>
          <li className="flex gap-2">
            <span className="mt-0.5 text-[var(--saffron)]">•</span>
            <span>
              Backtest ke baad bhi model ek statistical estimate hi hai — {" "}
              <strong className="text-[var(--saffron)]">ye guarantee nahi hai</strong>. Ye site kisi prediction, betting ya financial advice ke liye nahi hai.
            </span>
          </li>
        </ul>
      </Card>
    </div>
  );
}
