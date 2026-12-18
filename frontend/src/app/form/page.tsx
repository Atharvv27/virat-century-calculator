"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { fixed, formatDate, pct } from "@/lib/format";
import type { FormPayload } from "@/lib/types";
import { InningsRunsChart } from "@/components/charts";
import { Card, ErrorBox, Explainer, Loading, StatCard } from "@/components/ui";

const WINDOW_OPTIONS = [10, 15, 20, 30];

export default function FormPage() {
  const [lastN, setLastN] = useState(10);
  const [form, setForm] = useState<FormPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getForm(lastN)
      .then((payload) => {
        if (!cancelled) setForm(payload);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lastN, retryTick]);

  const f = form?.form;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">Form Tracker</p>
          <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Kohli abhi form mein hai ya nahi?</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
            Last innings ka runs graph, rolling {form?.rolling.window ?? 5}-innings average, aur chune hue window (Last 10/15/20/30) ke hisaab se
            form stats. Dhyan rahe: calculator future simulations mein model ka fixed 10-innings form factor hi use karta hai — yahan buttons se aap
            alag windows explore kar sakte ho.
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--paper-2)] p-1">
          {WINDOW_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setLastN(option)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                lastN === option ? "bg-[var(--blue-soft)] text-[var(--blue)]" : "text-[var(--ink-2)] hover:bg-[var(--paper-2)]"
              }`}
            >
              Last {option}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBox message={error} onRetry={() => setRetryTick((value) => value + 1)} />}
      {!form && loading && <Loading label="Form data load ho raha hai…" />}

      {form && f && (
        <div className={`space-y-4 transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={`Form factor (last ${f.window_used}, damped)`}
              value={`${fixed(f.form_factor, 3)}×`}
              tone={f.form_factor >= 1.05 ? "green" : f.form_factor < 0.95 ? "red" : "default"}
              hint={`Raw shrunk factor ${fixed(f.factor_raw, 3)}× · damped with weight 0.35`}
            />
            <StatCard
              label="Weighted century rate (shrunk)"
              value={pct(f.weighted_rate_shrunk)}
              tone="blue"
              hint={`Raw weighted rate ${pct(f.weighted_rate_raw)}`}
            />
            <StatCard
              label={`Centuries in last ${f.window_used} innings`}
              value={f.recent_centuries}
              tone={f.recent_centuries > 0 ? "orange" : "default"}
              hint={`${f.recent_innings} innings, exponential weights (λ = ${f.lambda})`}
            />
            <StatCard
              label="Effective innings"
              value={fixed(f.effective_innings, 2)}
              hint={`Σ λ^j weights ka sum — recent innings ko zyada weight, κ_form = ${f.kappa}`}
            />
          </div>

          <Card>
            <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">Last {form.rolling.points.length} innings — runs, rolling average aur EWMA</h2>
                <p className="text-xs text-[var(--muted)]">
                  Bars: gold = century (100+), blue = fifty (50–99), grey = 50 se kam. Yellow dashed line = 100 ka mark.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--muted)]">
                <span className="chip">Green line: rolling {form.rolling.window}-innings avg</span>
                <span className="chip">Purple dashed: EWMA</span>
              </div>
            </div>
            <InningsRunsChart points={form.rolling.points} window={form.rolling.window} height={310} />
          </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--ink)]">Innings-by-innings (most recent first)</h2>
                <p className="text-xs text-[var(--muted)]">Last {form.innings.length} ODI batting innings.</p>
              </div>
              <div className="flex gap-1.5 text-[11px]">
                <span className="chip chip-amber">💯 Century</span>
                <span className="chip chip-blue">50+</span>
              </div>
            </div>
            <div className="grid gap-2.5 md:grid-cols-2">
              {form.innings.map((inn, index) => (
                <div
                  key={`${inn.date}-${index}`}
                  className={`rounded-xl border px-3.5 py-3 ${
                    inn.is_century
                      ? "border-[var(--saffron-line)] bg-[var(--saffron-soft)]"
                      : inn.is_fifty
                        ? "border-[var(--blue-line)] bg-[var(--blue-soft)]"
                        : "border-[var(--line)] bg-[var(--paper-2)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--ink)]">
                        <span className={inn.is_century ? "text-[var(--saffron)]" : inn.is_fifty ? "text-[var(--blue)]" : ""}>
                          {inn.runs}
                          {inn.is_out ? "" : "*"}
                        </span>{" "}
                        <span className="font-normal text-[var(--muted)]">
                          ({inn.balls ?? "—"}b{inn.strike_rate !== null ? `, SR ${inn.strike_rate}` : ""})
                        </span>
                        {inn.is_century && <span className="ml-1.5">💯</span>}
                      </p>
                      <p className="mt-1 truncate text-xs text-[var(--ink-2)]">
                        vs <span className="font-semibold text-[var(--ink)]">{inn.opponent}</span> · {inn.venue}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                        {formatDate(inn.date)} · {inn.is_out ? inn.dismissal_type || "out" : "not out"}
                      </p>
                    </div>
                    <span className="chip shrink-0">{inn.opponent_short || inn.opponent.slice(0, 3).toUpperCase()}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Explainer title="Form factor kaise banta hai?">
              <p>
                Last {f.window_used} innings ko most-recent-first order karte hain. Inning <code className="rounded bg-[var(--paper-3)] px-1">j</code> (0 = sabse
                recent) ka weight <code className="rounded bg-[var(--paper-3)] px-1">λ^j</code> hai, λ = {f.lambda}. Weighted centuries ={" "}
                <code className="rounded bg-[var(--paper-3)] px-1">Σ w_j · century_j</code>, weighted innings ={" "}
                <code className="rounded bg-[var(--paper-3)] px-1">Σ w_j</code> = {fixed(f.effective_innings, 3)}.
              </p>
              <p className="mt-2">
                Phir Beta-Binomial shrinkage: <code className="rounded bg-[var(--paper-3)] px-1">(weighted centuries + κ_form·p₀) / (weighted innings + κ_form)</code>,
                yahan κ_form = {f.kappa}. Raw factor = shrunk rate / p₀ = {fixed(f.factor_raw, 3)}×.
              </p>
              <p className="mt-2">
                Model mein factor ko damp kiya jata hai: <code className="rounded bg-[var(--paper-3)] px-1">factor ** form_weight</code>. Isliye applied factor{" "}
                <strong className="text-[var(--ink)]">{fixed(f.form_factor, 3)}×</strong> hai (raw {fixed(f.factor_raw, 3)}× se chhota).
              </p>
            </Explainer>
            <Explainer title="Iska matlab kya hai?">
              <p>
                Form factor 1.0 se upar = recent innings baseline se thoda better (calculator mein future century rate thoda upar), 1.0 se neeche = recent
                form thodi slow. Kyunki last {f.window_used} innings ka sample chhota hai, shrinkage aur damping iska asar modest rakhte hain — ek ya do
                achhi innings se probability jump nahi karti.
              </p>
              <p className="mt-2">
                Aur haan: form future mein decay karti hai. Agar aaj factor 1.03× hai, to har agle innings ke saath ye{" "}
                <code className="rounded bg-[var(--paper-3)] px-1">0.85^(t−1)</code> se 1.0 ki taraf aata jata hai. Ye conservative assumption hai taaki ek
                achha phase hamesha ke liye assume na kar liya jaye.
              </p>
            </Explainer>
          </div>
        </div>
      )}
    </div>
  );
}
