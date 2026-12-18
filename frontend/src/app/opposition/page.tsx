"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { factorText, fixed, formatDate, num, pct } from "@/lib/format";
import type { OpponentDetail, OpponentRow } from "@/lib/types";
import { Card, ErrorBox, Explainer, Loading, ProbBar, StatCard } from "@/components/ui";

export default function OppositionPage() {
  const [opponents, setOpponents] = useState<OpponentRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<OpponentDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadOpponents = () => {
    setListError(null);
    api
      .getOpponents()
      .then((rows) => {
        setOpponents(rows);
        if (rows.length > 0) setSelectedId(rows[0].team_id);
      })
      .catch((err: Error) => setListError(err.message));
  };

  useEffect(() => {
    loadOpponents();
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    api
      .getOpponent(selectedId)
      .then((payload) => {
        if (!cancelled) setDetail(payload);
      })
      .catch((err: Error) => {
        if (!cancelled) setDetailError(err.message);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  if (listError) return <ErrorBox message={listError} onRetry={loadOpponents} />;
  if (!opponents) return <Loading label="Oppositions load ho rahi hain…" />;

  const k = detail?.kohli;

  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">Opposition Analyzer</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Kis team ke khilaf Kohli sabse zyada dangerous?</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Har opposition ke khilaf Kohli ka ODI record. Table mein raw century rate, shrunk probability (80% credible interval ke saath) aur model ka
          damped opposition factor dono dikhte hain. Row par click karke last 15 innings dekho.
        </p>
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Opposition-wise record ({opponents.length} teams)</h2>
            <p className="text-xs text-[var(--muted)]">
              Probability bars ke upar outline whisker = 80% credible interval. Innings ke hisaab se sorted.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-[var(--muted)]">
            <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-[var(--green)] align-middle" />Shrunk century probability</span>
            <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-[var(--blue)] align-middle" />Model probability (damped factor)</span>
          </div>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="data min-w-[860px]">
            <thead>
              <tr>
                <th>Opposition</th>
                <th className="num">Innings</th>
                <th className="num">Runs</th>
                <th className="num">Avg</th>
                <th className="num">SR</th>
                <th className="num">HS</th>
                <th className="num">100s</th>
                <th className="num">Raw rate</th>
                <th className="w-[190px]">Shrunk century probability (80% CI)</th>
                <th className="num">Model prob.</th>
                <th className="num">Factor</th>
              </tr>
            </thead>
            <tbody>
              {opponents.map((team) => {
                const s = team.kohli;
                const active = team.team_id === selectedId;
                return (
                  <tr
                    key={team.team_id}
                    className={`clickable ${active ? "selected" : ""}`}
                    onClick={() => setSelectedId(team.team_id)}
                  >
                    <td>
                      <span className="font-semibold text-[var(--ink)]">{team.name}</span>{" "}
                      {team.short_name && <span className="chip ml-1">{team.short_name}</span>}
                    </td>
                    <td className="num">{s.innings}</td>
                    <td className="num">{num(s.runs)}</td>
                    <td className="num">{fixed(s.average, 1)}</td>
                    <td className="num">{fixed(s.strike_rate, 1)}</td>
                    <td className="num">{s.highest_score ?? "—"}</td>
                    <td className="num font-bold text-[var(--saffron)]">{s.centuries}</td>
                    <td className="num">{pct(s.century_rate_raw)}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <div className="w-24 shrink-0">
                          <ProbBar value={s.century_probability} low={s.ci80[0]} high={s.ci80[1]} color="#1c6b45" height={7} />
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-[var(--green)]">{pct(s.century_probability)}</span>
                      </div>
                      <span className="mt-0.5 block text-[10px] tabular-nums text-[var(--muted)]">
                        {pct(s.ci80[0])} – {pct(s.ci80[1])}
                      </span>
                    </td>
                    <td className="num font-semibold text-[var(--blue)]">{pct(s.model_probability)}</td>
                    <td className="num text-[var(--ink-2)]">{factorText(s.factor)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {detailError && <ErrorBox message={detailError} onRetry={() => setSelectedId(detail?.team_id ?? null)} />}
      {detail && k && (
        <div className={`space-y-4 transition-opacity ${detailLoading ? "opacity-60" : "opacity-100"}`}>
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="label">Selected opposition</p>
                <h2 className="mt-1 text-xl font-black tracking-tight text-[var(--ink)] sm:text-2xl">
                  {detail.name} {detail.short_name && <span className="chip chip-blue ml-1 align-middle">{detail.short_name}</span>}
                </h2>
                {k.last_played && <p className="mt-1 text-xs text-[var(--muted)]">Last played: {formatDate(k.last_played)}</p>}
              </div>
              <div className="text-right text-xs leading-relaxed text-[var(--muted)]">
                <p>
                  Posterior: Beta({fixed(detail.posterior.alpha, 1)}, {fixed(detail.posterior.beta, 1)}) · κ = {detail.posterior.kappa}
                </p>
                <p>
                  Opposition factor: <span className="font-semibold text-[var(--ink-2)]">{factorText(k.factor)}</span> (raw {fixed(k.factor_raw, 2)}×, weight {k.weight})
                </p>
              </div>
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Innings" value={k.innings} hint={`${k.centuries} centuries · ${k.outs ?? 0} dismissals`} />
            <StatCard label="Runs" value={num(k.runs)} tone="blue" hint={`Highest score ${k.highest_score ?? "—"}`} />
            <StatCard label="Average · SR" value={fixed(k.average, 2)} hint={`Strike rate ${fixed(k.strike_rate, 1)}`} />
            <StatCard
              label="Shrunk century probability"
              value={pct(k.century_probability)}
              tone="green"
              hint={`80% CI: ${pct(k.ci80[0])} – ${pct(k.ci80[1])}`}
            />
          </div>

          <Card>
            <h3 className="text-base font-bold text-[var(--ink)]">Last {detail.innings_list.length} innings vs {detail.name}</h3>
            <div className="scroll-thin mt-2 overflow-x-auto">
              <table className="data min-w-[620px]">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Venue</th>
                    <th className="num">Runs</th>
                    <th className="num">Balls</th>
                    <th>Dismissal</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.innings_list.map((inn, index) => (
                    <tr key={`${inn.date}-${index}`}>
                      <td>{formatDate(inn.date)}</td>
                      <td className="max-w-[280px] truncate">{inn.venue}</td>
                      <td className={`num font-bold ${inn.is_century ? "text-[var(--saffron)]" : inn.runs >= 50 ? "text-[var(--blue)]" : "text-[var(--ink-2)]"}`}>
                        {inn.runs}
                        {inn.is_century ? " 💯" : ""}
                      </td>
                      <td className="num">{inn.balls ?? "—"}</td>
                      <td className="capitalize text-[var(--ink-2)]">{inn.is_out ? inn.dismissal_type || "out" : "not out"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Explainer title="Raw rate vs shrunk vs model probability — teeno kyun?">
        <p>
          <strong>Raw rate</strong> = centuries / innings (jo actually hua). <strong>Shrunk probability</strong> = Beta-Binomial ke baad ka estimate jo
          chhote sample ko baseline 18.2% ki taraf khincha hai. <strong>Model probability</strong> = baseline × damped factor (factor ** weight), jo
          next-match predictor mein use hota hai. Innings kam hain to raw rate sabse zyada noisy hota hai.
        </p>
      </Explainer>
    </div>
  );
}
