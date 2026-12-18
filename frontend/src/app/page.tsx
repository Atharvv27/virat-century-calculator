"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { fixed, formatDate, pct, shortDate } from "@/lib/format";
import { HERO_PHOTO } from "@/lib/kohliPhotos";
import type { BacktestPayload, ConfigPayload, SimulatePayload, SummaryPayload } from "@/lib/types";
import { DisclaimerBanner } from "@/components/Disclaimer";
import { DistributionChart } from "@/components/charts";
import { Card, ErrorBox, Explainer, Loading, StatCard } from "@/components/ui";

const FEATURES = [
  {
    href: "/calculator",
    icon: "🧮",
    title: "Century Calculator",
    text: "Remaining years aur ODIs per year set karo, 10,000 simulations se P(100 centuries) aur expected total dekho.",
  },
  {
    href: "/venues",
    icon: "🏟️",
    title: "Venue Analyzer",
    text: "72 venues par Kohli ka record, pitch type aur shrunk century probability — har venue ke saath Kohli ki asli photo bhi.",
  },
  {
    href: "/opposition",
    icon: "🆚",
    title: "Opposition Analyzer",
    text: "Har team ke khilaf innings, runs, centuries aur model-adjusted century probability.",
  },
  {
    href: "/form",
    icon: "📈",
    title: "Form Tracker",
    text: "Last 10 innings, rolling average aur exponentially-weighted form factor jo future simulations mein use hota hai.",
  },
  {
    href: "/next-match",
    icon: "🎯",
    title: "Next Match Predictor",
    text: "Upcoming fixture + venue + opposition + form select karke ek match ki century probability nikalo.",
  },
  {
    href: "/what-if",
    icon: "🔀",
    title: "What-if Scenarios",
    text: "'2027 World Cup tak', '2028 tak' jaise presets compare karo ya apne custom scenarios banao.",
  },
];

const STEPS = [
  { n: 1, title: "Data", text: "Cricsheet ki 2,651 ODI ball-by-ball files parse hoti hain; Kohli ki har batting innings database mein jaati hai." },
  { n: 2, title: "Baseline + factors", text: "ODI centuries/innings baseline banta hai. Venue, opposition, pitch, home/away, chasing aur form factors Beta-Binomial shrinkage se baseline ki taraf khinche jaate hain." },
  { n: 3, title: "Monte Carlo", text: "10,000 simulations. Har simulation mein baseline rate khud posterior se draw hota hai, form dheere-dheere baseline ki taraf decay karti hai." },
  { n: 4, title: "Backtest", text: "Walk-forward backtest se Brier score, calibration aur 80% interval coverage check karke site par publish kiya gaya hai." },
];

export default function HomePage() {
  const [data, setData] = useState<{
    config: ConfigPayload;
    summary: SummaryPayload;
    sim: SimulatePayload;
    backtest: BacktestPayload;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    setError(null);
    api
      .home()
      .then((payload) => setData(payload))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <Loading label="Kohli ka data aur model load ho raha hai…" />;
  if (error || !data) return <ErrorBox message={error || "Data load nahi hua"} onRetry={load} />;

  const { config, summary, sim, backtest } = data;
  const progress = Math.min(100, (config.current_centuries / config.target_centuries) * 100);
  const bt = backtest.available ? backtest.metrics : null;

  return (
    <div className="space-y-9">
      {/* Hero */}
      <section className="grid items-center gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-8">
        <div>
          <p className="label mb-2.5 flex items-center gap-2 text-[var(--saffron)]">
            <span className="inline-block h-[2px] w-5 bg-[var(--saffron)]" aria-hidden />
            Virat Kohli · 100 international centuries · ODI-only simulation
          </p>
          <h1 className="text-[2rem] font-bold leading-[1.1] tracking-tight text-[var(--ink)] sm:text-4xl lg:text-[2.85rem]">
            Kya Kohli <span className="marker">100 centuries</span> tak pahunch payenge?
          </h1>
          <p className="mt-3.5 max-w-2xl text-[15px] leading-relaxed text-[var(--ink-2)]">
            Seedhi baat: abhi <strong className="font-semibold text-[var(--ink)]">{config.needed} centuries</strong> baaki hain. Hum unke poore ODI
            career ka record, venue aur opposition ke numbers, current form aur thoda Bayesian shrinkage mila kar 10,000 baar future simulate karte
            hain — aur single number ke saath hamesha 80% range bhi dikhate hain. Model sirf ODI innings par chalta hai, kyunki Tests aur T20Is se
            wo retire ho chuke hain.
          </p>
          <div className="mt-4">
            <DisclaimerBanner />
          </div>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link href="/calculator" className="btn btn-primary">
              Calculator kholo →
            </Link>
            <Link href="/venues" className="btn btn-ghost">
              Venues &amp; photos dekho
            </Link>
          </div>
        </div>

        <figure className="venue-art-frame mx-auto w-full max-w-[390px]">
          <div className="aspect-[4/5] overflow-hidden rounded-[0.25rem] bg-[var(--paper-2)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={HERO_PHOTO.src}
              alt={HERO_PHOTO.alt}
              className="h-full w-full object-cover"
              style={{ objectPosition: HERO_PHOTO.position }}
            />
          </div>
          <figcaption className="px-1 pb-0.5 pt-2 text-[11px] leading-snug text-[var(--muted)]">
            <span className="block">
              <span className="font-display text-[13px] font-semibold text-[var(--ink)]">{HERO_PHOTO.caption}</span>
            </span>
            <span className="mt-1 flex items-baseline justify-between gap-3">
              <span>
                Photo:{" "}
                <a
                  href={HERO_PHOTO.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-[var(--line-strong)] underline-offset-2 hover:text-[var(--ink)]"
                >
                  {HERO_PHOTO.credit}
                </a>{" "}
                · {HERO_PHOTO.license}
              </span>
              <Link href="/venues" className="shrink-0 font-semibold text-[var(--blue)] hover:underline">
                aur photos →
              </Link>
            </span>
          </figcaption>
        </figure>
      </section>

      {/* Scorebook + note */}
      <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[var(--line)] pb-2.5">
            <p className="label">Abhi ka score</p>
            <span className="chip chip-blue">ODI only</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <div className="flex items-end gap-2">
                <span className="font-display text-6xl font-bold leading-none tracking-tight text-[var(--ink)] sm:text-7xl">{config.current_centuries}</span>
                <span className="pb-1.5 font-display text-2xl font-semibold text-[var(--muted)]">/ {config.target_centuries}</span>
              </div>
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                <span className="font-semibold text-[var(--saffron)]">{config.needed} centuries</span> aur chahiye target tak.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
                <p className="text-[var(--muted)]">ODI centuries (data)</p>
                <p className="mt-0.5 font-display text-lg font-bold text-[var(--ink)]">{summary.centuries}</p>
              </div>
              <div className="rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
                <p className="text-[var(--muted)]">ODI innings (data)</p>
                <p className="mt-0.5 font-display text-lg font-bold text-[var(--ink)]">{summary.innings}</p>
              </div>
            </div>
          </div>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[var(--paper-3)]">
            <div className="h-full rounded-full bg-[var(--blue)]" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-[var(--muted)]">
            <span>0</span>
            <span>
              {config.current_centuries} / {config.target_centuries}
            </span>
            <span>{config.target_centuries}</span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
            Data: {formatDate(summary.data_from)} – {formatDate(summary.data_to)} · Cricsheet ODI ball-by-ball. Current count config se aata hai
            (admin panel se updatable).
          </p>
        </Card>

        <aside className="note self-start">
          <p className="label text-[#7a5a16]">Personal note</p>
          <p className="mt-1.5 font-display text-[15px] leading-snug text-[#3b2c10]">
            &ldquo;Main ye site apne liye bana raha hoon — har Sunday scorecard kholne wale ek cricket fan ke liye. Yahan koi &lsquo;pakka 100&rsquo;
            wala number nahi milega. Jo milega wo hai: honest estimate, poori range, aur backtest ke weaknesses bhi khul kar.&rdquo;
          </p>
          <p className="mt-2 text-[11px] text-[#6b5525]">— ek cricket fan, chai ke saath banaya</p>
        </aside>
      </section>

      {/* Default scenario stats */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">Default scenario: 5 saal × 20 ODI/saal</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Yani {sim.inputs.remaining_innings} future innings ({sim.simulations.toLocaleString("en-IN")} simulations, model {sim.model_version}).
            </p>
          </div>
          <Link href="/calculator" className="text-xs font-semibold text-[var(--blue)] hover:underline">
            Apne numbers try karo →
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={`P(reach ${config.target_centuries})`}
            value={pct(sim.p_reach_100)}
            tone={sim.p_reach_100 >= 0.5 ? "green" : "orange"}
            hint="10,000 paths mein se kitne target tak pahunche"
          />
          <StatCard
            label="Expected total (P10–P90)"
            value={`${sim.total_centuries_range.p10}–${sim.total_centuries_range.p90}`}
            tone="blue"
            hint={`Median ${sim.total_centuries_range.p50} · expected value ${fixed(sim.expected_total, 1)}`}
          />
          <StatCard
            label="Baseline ODI century rate"
            value={pct(summary.century_rate)}
            hint={`${summary.centuries} centuries / ${summary.innings} innings (Cricsheet)`}
          />
          <StatCard
            label="Current form factor"
            value={`${fixed(summary.form.form_factor, 2)}×`}
            tone={summary.form.form_factor >= 1 ? "green" : "orange"}
            hint={`Last ${summary.form.window_used} innings se, shrunk (raw ${fixed(summary.form.factor_raw, 2)}×)`}
          />
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Card>
          <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--ink)]">Total centuries ka distribution (5 saal × 20 ODI/saal)</h2>
              <p className="text-xs text-[var(--muted)]">Green bars = target {config.target_centuries} ya usse zyada.</p>
            </div>
            <span className="chip chip-blue">
              80% range: {sim.total_centuries_range.p10}–{sim.total_centuries_range.p90}
            </span>
          </div>
          <DistributionChart distribution={sim.distribution} target={config.target_centuries} height={270} />
        </Card>

        <div className="space-y-3">
          <Card>
            <p className="label">Backtest snapshot (walk-forward)</p>
            {bt ? (
              <>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2">
                    <p className="text-xs text-[var(--muted)]">Brier Skill</p>
                    <p className={`text-lg font-extrabold tabular-nums ${bt.brier_skill_score >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
                      {bt.brier_skill_score >= 0 ? "+" : ""}
                      {fixed(bt.brier_skill_score, 4)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2">
                    <p className="text-xs text-[var(--muted)]">Coverage</p>
                    <p className="text-lg font-extrabold tabular-nums text-[var(--blue)]">{pct(backtest.coverage?.coverage_rate, 1)}</p>
                  </div>
                  <div className="rounded-lg bg-[var(--paper-2)] px-2 py-2">
                    <p className="text-xs text-[var(--muted)]">AUC</p>
                    <p className="text-lg font-extrabold tabular-nums text-[var(--ink-2)]">{fixed(bt.auc, 2)}</p>
                  </div>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--muted)]">
                  {backtest.coverage?.covered}/{backtest.coverage?.cutoffs} cutoffs par actual centuries predicted 80% interval ke andar (nominal
                  80%). BSS +0.005 matlab baseline se bas halka sa better — factors damped hain, asli kaam baseline rate karta hai.{" "}
                  <Link href="/model" className="font-semibold text-[var(--blue)] hover:underline">
                    Poora report →
                  </Link>
                </p>
                <p className="mt-1.5 text-[11px] text-[var(--muted)]">Last run: {formatDate(backtest.created_at, true)}</p>
              </>
            ) : (
              <p className="mt-2 text-sm text-[var(--ink-2)]">
                Backtest abhi run nahi hua. Backend mein <code className="rounded bg-[var(--paper-3)] px-1">python -m app.scripts.run_backtest</code>{" "}
                chalayein.
              </p>
            )}
          </Card>
          <Card>
            <p className="label">Latest ODI innings (form)</p>
            <p className="mt-1.5 text-sm text-[var(--ink-2)]">
              Last {summary.form.recent_innings} innings mein <span className="font-bold text-[var(--saffron)]">{summary.form.recent_centuries}</span>{" "}
              century{summary.form.recent_centuries === 1 ? "" : "s"} — weighted rate {pct(summary.form.weighted_rate_shrunk)} vs baseline{" "}
              {pct(summary.century_rate)}.
            </p>
            <Link href="/form" className="mt-2 inline-block text-xs font-semibold text-[var(--blue)] hover:underline">
              Form tracker dekho →
            </Link>
          </Card>
        </div>
      </section>

      {/* Features */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">Site par kya-kya milta hai</h2>
          <p className="text-xs text-[var(--muted)]">Har page ka apna kaam hai — koi bhi kholo, sab kuch backend se live aata hai.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <Link
              key={feature.href}
              href={feature.href}
              className="card-soft group transition hover:-translate-y-0.5 hover:border-[var(--blue-line)] hover:bg-[var(--card)]"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--paper-2)] text-lg"
                  aria-hidden
                >
                  {feature.icon}
                </span>
                <h3 className="text-sm font-bold text-[var(--ink)] group-hover:text-[var(--blue)]">{feature.title}</h3>
              </div>
              <p className="mt-2 text-[13px] leading-relaxed text-[var(--ink-2)]">{feature.text}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section>
        <h2 className="mb-3 text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">Model kaise kaam karta hai (4 steps)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <div key={step.n} className="card-soft">
              <span className="font-display flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--ink)] text-sm font-bold text-[var(--ink)]">
                {step.n}
              </span>
              <h3 className="mt-2 text-sm font-bold text-[var(--ink)]">{step.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-2)]">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      <Explainer title="Zaroori baat">
        Ye site ek statistical estimate deta hai — future mein kaunsi innings mein century aayegi ye koi model guarantee nahi kar sakta. Isliye har
        jagah single number ke saath 80% uncertainty range (P10–P90 ya 10th–90th percentile) dikhti hai. Data ka last update:{" "}
        {shortDate(summary.data_to)} · model {config.model_version}.
      </Explainer>
    </div>
  );
}
