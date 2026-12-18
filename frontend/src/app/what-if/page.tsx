"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { fixed, pct, shortDate, verdict } from "@/lib/format";
import type { ComparePayload, ConfigPayload, ScenarioInput, ScenarioPreset, ScenarioResult } from "@/lib/types";
import { Card, ErrorBox, Explainer, Loading, ProbBar, StatCard } from "@/components/ui";

interface CustomScenario {
  id: number;
  name: string;
  mode: "years" | "end_date";
  years: string;
  endDate: string;
  matchesPerYear: string;
}

const NEW_CUSTOM: Omit<CustomScenario, "id"> = {
  name: "",
  mode: "years",
  years: "3",
  endDate: "2030-12-31",
  matchesPerYear: "20",
};

function todayPlusYears(years: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + Math.floor(years), d.getMonth(), d.getDate());
  return d.toISOString().slice(0, 10);
}

export default function WhatIfPage() {
  const [presets, setPresets] = useState<ScenarioPreset[] | null>(null);
  const [config, setConfig] = useState<ConfigPayload | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const [selectedPresetIds, setSelectedPresetIds] = useState<number[]>([]);
  const [customs, setCustoms] = useState<CustomScenario[]>([]);
  const [draft, setDraft] = useState<Omit<CustomScenario, "id">>(NEW_CUSTOM);
  const [currentCenturies, setCurrentCenturies] = useState<string>("");
  const [draftError, setDraftError] = useState<string | null>(null);

  const [compare, setCompare] = useState<ComparePayload | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);
  const [runTick, setRunTick] = useState(0);
  const nextCustomId = useRef(1);
  const requestId = useRef(0);
  const bootstrapped = useRef(false);

  const loadBoot = () => {
    setBootError(null);
    Promise.all([api.getScenarios(), api.getConfig()])
      .then(([scenarioRows, cfg]) => {
        setPresets(scenarioRows);
        setConfig(cfg);
        setCurrentCenturies(String(cfg.current_centuries));
        if (!bootstrapped.current) {
          bootstrapped.current = true;
          setSelectedPresetIds(scenarioRows.map((row) => row.id));
        }
      })
      .catch((err: Error) => setBootError(err.message));
  };

  useEffect(() => {
    loadBoot();
  }, []);

  const scenarios = useMemo<ScenarioInput[]>(() => {
    const list: ScenarioInput[] = [];
    if (presets) {
      for (const preset of presets) {
        if (!selectedPresetIds.includes(preset.id)) continue;
        list.push({
          name: preset.name,
          description: preset.description,
          remaining_years: preset.remaining_years,
          end_date: preset.end_date,
          matches_per_year: preset.matches_per_year,
        });
      }
    }
    for (const custom of customs) {
      list.push({
        name: custom.name,
        remaining_years: custom.mode === "years" ? Number(custom.years) : null,
        end_date: custom.mode === "end_date" ? custom.endDate : null,
        matches_per_year: Number(custom.matchesPerYear),
      });
    }
    return list;
  }, [presets, selectedPresetIds, customs]);

  const overrideValue = useMemo(() => {
    const parsed = Number.parseInt(currentCenturies, 10);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 200 ? parsed : null;
  }, [currentCenturies]);

  useEffect(() => {
    if (!presets || !config) return;
    if (scenarios.length === 0) {
      setCompare(null);
      setCompareError(null);
      return;
    }
    const timer = setTimeout(() => {
      const id = ++requestId.current;
      setCompareLoading(true);
      setCompareError(null);
      api
        .compareScenarios(scenarios, overrideValue)
        .then((payload) => {
          if (id === requestId.current) setCompare(payload);
        })
        .catch((err: Error) => {
          if (id === requestId.current) setCompareError(err.message);
        })
        .finally(() => {
          if (id === requestId.current) setCompareLoading(false);
        });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presets, config, selectedPresetIds, customs, overrideValue, runTick]);

  const togglePreset = (id: number) => {
    setSelectedPresetIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const addCustom = () => {
    const name = draft.name.trim();
    if (!name) {
      setDraftError("Scenario ko ek naam do (e.g. 'Sirf 2029 tak').");
      return;
    }
    if (customs.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setDraftError("Is naam ka custom scenario already list mein hai.");
      return;
    }
    if (draft.mode === "years") {
      const years = Number(draft.years);
      if (!Number.isFinite(years) || years <= 0 || years > 30) {
        setDraftError("Remaining years 0 se 30 ke beech hone chahiye.");
        return;
      }
    } else if (!draft.endDate) {
      setDraftError("End date select karo.");
      return;
    }
    const perYear = Number(draft.matchesPerYear);
    if (!Number.isFinite(perYear) || perYear <= 0 || perYear > 60) {
      setDraftError("ODIs per year 0 se 60 ke beech hone chahiye.");
      return;
    }
    setCustoms((current) => [...current, { ...draft, name, id: nextCustomId.current++ }]);
    setDraft({ ...NEW_CUSTOM, matchesPerYear: draft.matchesPerYear });
    setDraftError(null);
  };

  if (bootError) return <ErrorBox message={bootError} onRetry={loadBoot} />;
  if (!presets || !config) return <Loading label="Scenarios load ho rahe hain…" />;

  const results: ScenarioResult[] = compare?.results ?? [];
  const best = results.length > 0 ? results.reduce((a, b) => (b.p_reach_100 > a.p_reach_100 ? b : a)) : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">What-if Scenarios</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Alag-alag timelines compare karo</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Har scenario ke liye remaining years (ya end date) aur ODIs per year set karo. Saare scenarios same random seed (common random numbers) use
          karte hain, isliye comparison fair hota hai. Jo scenarios select hain wahi niche compare hote hain.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        {/* Left: builder */}
        <div className="min-w-0 space-y-4">
          <Card>
            <h2 className="text-base font-bold text-[var(--ink)]">Preset scenarios</h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">Checkbox se compare list mein add/remove karo.</p>
            <div className="mt-3 space-y-2">
              {presets.map((preset) => {
                const checked = selectedPresetIds.includes(preset.id);
                return (
                  <label
                    key={preset.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition ${
                      checked ? "border-[var(--blue-line)] bg-[var(--blue-soft)]" : "border-[var(--line)] bg-[var(--card)] hover:bg-[var(--paper-2)]"
                    }`}
                  >
                    <input type="checkbox" className="mt-0.5" checked={checked} onChange={() => togglePreset(preset.id)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[var(--ink)]">{preset.name}</span>
                      {preset.description && <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-2)]">{preset.description}</span>}
                      <span className="mt-1 block text-[11px] text-[var(--muted)]">
                        {preset.remaining_years !== null ? `${fixed(preset.remaining_years, 2)} saal` : "—"}
                        {preset.end_date ? ` (till ${shortDate(preset.end_date)})` : ""} · {preset.matches_per_year ?? 20} ODI/saal →{" "}
                        {Math.round((preset.remaining_years ?? 0) * (preset.matches_per_year ?? 20))} innings
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--ink)]">Custom scenario banao</h2>
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="customName" className="label">Scenario name</label>
                <input
                  id="customName"
                  className="input mt-1.5"
                  placeholder="e.g. Sirf 2029 tak, 15 ODI/saal"
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="label">Kitne saal?</span>
                  <div className="mt-1.5 flex gap-1.5">
                    <button
                      type="button"
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${draft.mode === "years" ? "bg-[var(--blue-soft)] text-[var(--blue)] ring-1 ring-[var(--blue-line)]" : "bg-[var(--paper-2)] text-[var(--ink-2)]"}`}
                      onClick={() => setDraft({ ...draft, mode: "years" })}
                    >
                      Years
                    </button>
                    <button
                      type="button"
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold ${draft.mode === "end_date" ? "bg-[var(--blue-soft)] text-[var(--blue)] ring-1 ring-[var(--blue-line)]" : "bg-[var(--paper-2)] text-[var(--ink-2)]"}`}
                      onClick={() => setDraft({ ...draft, mode: "end_date" })}
                    >
                      End date
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="customPerYear" className="label">ODIs per year</label>
                  <input
                    id="customPerYear"
                    type="number"
                    min={1}
                    max={60}
                    className="input mt-1.5"
                    value={draft.matchesPerYear}
                    onChange={(event) => setDraft({ ...draft, matchesPerYear: event.target.value })}
                  />
                </div>
              </div>
              <div>
                {draft.mode === "years" ? (
                  <>
                    <label htmlFor="customYears" className="label">Remaining years</label>
                    <input
                      id="customYears"
                      type="number"
                      min={0.5}
                      max={30}
                      step={0.5}
                      className="input mt-1.5"
                      value={draft.years}
                      onChange={(event) => setDraft({ ...draft, years: event.target.value })}
                    />
                  </>
                ) : (
                  <>
                    <label htmlFor="customEndDate" className="label">Kab tak? (end date)</label>
                    <input
                      id="customEndDate"
                      type="date"
                      className="input mt-1.5"
                      value={draft.endDate}
                      onChange={(event) => setDraft({ ...draft, endDate: event.target.value })}
                    />
                  </>
                )}
              </div>
              {draftError && <p className="text-xs text-[var(--red)]">⚠️ {draftError}</p>}
              <button type="button" className="btn btn-primary w-full" onClick={addCustom}>
                + Custom scenario add karo
              </button>
              <button
                type="button"
                className="text-[11px] text-[var(--muted)] underline-offset-2 hover:text-[var(--ink)] hover:underline"
                onClick={() => setDraft({ ...NEW_CUSTOM, name: "3 saal, 20 ODI/saal", endDate: todayPlusYears(3) })}
              >
                Quick fill: "3 saal, 20 ODI/saal"
              </button>
            </div>

            {customs.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-[var(--line)] pt-3">
                <p className="label">Custom scenarios ({customs.length})</p>
                {customs.map((custom) => (
                  <div key={custom.id} className="flex items-start justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">{custom.name}</p>
                      <p className="text-[11px] text-[var(--muted)]">
                        {custom.mode === "years" ? `${custom.years} saal` : `till ${custom.endDate}`} · {custom.matchesPerYear} ODI/saal
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${custom.name}`}
                      className="btn btn-danger px-2 py-1 text-xs"
                      onClick={() => setCustoms((current) => current.filter((item) => item.id !== custom.id))}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <label htmlFor="currentCenturies" className="label">Current centuries (override, optional)</label>
            <input
              id="currentCenturies"
              type="number"
              min={0}
              max={200}
              className="input mt-1.5"
              value={currentCenturies}
              onChange={(event) => setCurrentCenturies(event.target.value)}
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
              Default config ({config.current_centuries}) se aata hai. Yahan sirf comparison ke liye override hota hai — admin config change nahi hota.
            </p>
            <button type="button" className="btn btn-ghost mt-3 w-full" onClick={() => setRunTick((value) => value + 1)} disabled={compareLoading}>
              {compareLoading ? "Compare ho raha hai…" : "↻ Dobara compare karo"}
            </button>
          </Card>
        </div>

        {/* Right: results */}
        <div className="min-w-0 space-y-4">
          {compareError && <ErrorBox message={compareError} onRetry={() => setRunTick((value) => value + 1)} />}
          {scenarios.length === 0 && (
            <Card>
              <p className="text-sm text-[var(--ink-2)]">
                Koi scenario select nahi hai. Preset checkbox tick karo ya custom scenario add karo — phir yahan comparison dikhega.
              </p>
            </Card>
          )}
          {scenarios.length > 0 && !compare && compareLoading && <Loading label="Scenarios simulate ho rahe hain…" />}

          {compare && results.length > 0 && (
            <div className={`space-y-4 transition-opacity ${compareLoading ? "opacity-60" : "opacity-100"}`}>
              <Card>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[var(--ink)]">Comparison — P(reach {config.target_centuries} international centuries)</h2>
                    <p className="text-xs text-[var(--muted)]">
                      Har scenario 10,000 simulations, same seed (12345). Bars ke saath 80% total-centuries range bhi di gayi hai.
                    </p>
                  </div>
                  {compareLoading && <span className="chip chip-blue">updating…</span>}
                </div>

                <div className="space-y-3">
                  {[...results]
                    .sort((a, b) => b.p_reach_100 - a.p_reach_100)
                    .map((result, index) => {
                      const v = verdict(result.p_reach_100);
                      const color = result.p_reach_100 >= 0.7 ? "#1c6b45" : result.p_reach_100 >= 0.4 ? "#c07a12" : result.p_reach_100 >= 0.15 ? "#b45f0a" : "#a8322f";
                      return (
                        <div key={`${result.name}-${index}`} className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-3.5 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[var(--ink)]">{result.name}</p>
                              <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                                {fixed(result.inputs.remaining_years, 2)} saal × {fixed(result.inputs.matches_per_year, 0)} ODI/saal ={" "}
                                {result.inputs.remaining_innings} future innings
                                {result.end_date ? ` · end date ${shortDate(result.end_date)}` : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className={v.tone}>{v.label}</span>
                              <span className="text-2xl font-black tabular-nums" style={{ color }}>
                                {pct(result.p_reach_100)}
                              </span>
                            </div>
                          </div>
                          <div className="mt-2">
                            <ProbBar value={result.p_reach_100} color={color} height={9} />
                          </div>
                          <p className="mt-1.5 text-[11px] text-[var(--ink-2)]">
                            Expected total <span className="font-semibold text-[var(--ink)]">{fixed(result.expected_total, 1)}</span> · 80% range{" "}
                            <span className="font-semibold text-[var(--ink)]">
                              {result.total_centuries_range.p10}–{result.total_centuries_range.p90}
                            </span>{" "}
                            (median {result.total_centuries_range.p50}) · additional {result.additional_centuries_range.p10}–
                            {result.additional_centuries_range.p90}
                          </p>
                        </div>
                      );
                    })}
                </div>
              </Card>

              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                  label="Best scenario"
                  value={best ? pct(best.p_reach_100) : "—"}
                  tone="green"
                  hint={best ? best.name : undefined}
                />
                <StatCard
                  label="Sabse kam chance wala"
                  value={pct(Math.min(...results.map((r) => r.p_reach_100)))}
                  tone="red"
                  hint={[...results].sort((a, b) => a.p_reach_100 - b.p_reach_100)[0]?.name}
                />
                <StatCard
                  label="Target ke liye chahiye"
                  value={Math.max(config.target_centuries - (overrideValue ?? config.current_centuries), 0)}
                  tone="orange"
                  hint={`Current ${overrideValue ?? config.current_centuries} → target ${config.target_centuries}`}
                />
              </div>

              <Card>
                <h2 className="mb-2 text-base font-bold text-[var(--ink)]">Detailed table</h2>
                <div className="scroll-thin overflow-x-auto">
                  <table className="data min-w-[860px]">
                    <thead>
                      <tr>
                        <th>Scenario</th>
                        <th className="num">Years</th>
                        <th className="num">ODI/yr</th>
                        <th className="num">Innings</th>
                        <th className="num">P(reach {config.target_centuries})</th>
                        <th className="num">Expected total</th>
                        <th className="num">Total P10–P90</th>
                        <th className="num">Additional P10–P90</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((result, index) => (
                        <tr key={`${result.name}-${index}`}>
                          <td className="font-semibold text-[var(--ink)]">{result.name}</td>
                          <td className="num">{fixed(result.inputs.remaining_years, 2)}</td>
                          <td className="num">{fixed(result.inputs.matches_per_year, 0)}</td>
                          <td className="num">{result.inputs.remaining_innings}</td>
                          <td className="num font-bold text-[var(--blue)]">{pct(result.p_reach_100)}</td>
                          <td className="num">{fixed(result.expected_total, 1)}</td>
                          <td className="num">
                            {result.total_centuries_range.p10}–{result.total_centuries_range.p90}
                          </td>
                          <td className="num">
                            {result.additional_centuries_range.p10}–{result.additional_centuries_range.p90}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          <Explainer title="Scenario numbers kaise niklate hain?">
            <p>
              End date wale presets ke liye remaining years = <code className="rounded bg-[var(--paper-3)] px-1">(end_date − aaj) / 365.25</code>. Future innings ={" "}
              <code className="rounded bg-[var(--paper-3)] px-1">round(years × ODIs per year)</code>. Har scenario mein wahi 10,000 random paths use hote hain
              (common random numbers), isliye do scenarios ka difference sirf innings ki sankhya se aata hai, random noise se nahi.
            </p>
            <p className="mt-2">
              Dhyan rahe: ye estimate baseline rate (~{pct(0.18182)}) + current form par based hai. Real life mein fitness,
              selection, batting position aur schedule badal sakta hai — isliye result ko range ke saath read karein, single number ki tarah nahi.
            </p>
          </Explainer>
        </div>
      </div>
    </div>
  );
}
