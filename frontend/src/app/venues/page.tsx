"use client";

import { useEffect, useMemo, useState } from "react";

import { api } from "@/lib/api";
import { factorText, fixed, formatDate, num, pct, pitchChipClass, pitchLabel } from "@/lib/format";
import { KOHLI_PHOTOS, pickKohliPhoto } from "@/lib/kohliPhotos";
import type { VenueDetail, VenueRow } from "@/lib/types";
import { Card, ErrorBox, Explainer, Loading, ProbBar, StatCard } from "@/components/ui";

export default function VenuesPage() {
  const [venues, setVenues] = useState<VenueRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [pitchFilter, setPitchFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<VenueDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadVenues = () => {
    setListError(null);
    api
      .getVenues()
      .then((rows) => {
        setVenues(rows);
        if (rows.length > 0) setSelectedId((current) => current ?? rows[0].venue_id);
      })
      .catch((err: Error) => setListError(err.message));
  };

  useEffect(() => {
    loadVenues();
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    let cancelled = false;
    setDetailLoading(true);
    setDetailError(null);
    api
      .getVenue(selectedId)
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

  const filtered = useMemo(() => {
    if (!venues) return [];
    const needle = query.trim().toLowerCase();
    return venues.filter((venue) => {
      const matchesQuery =
        !needle ||
        venue.name.toLowerCase().includes(needle) ||
        (venue.city || "").toLowerCase().includes(needle) ||
        (venue.country || "").toLowerCase().includes(needle);
      const matchesPitch = pitchFilter === "all" || venue.pitch_type === pitchFilter;
      return matchesQuery && matchesPitch;
    });
  }, [venues, query, pitchFilter]);

  if (listError) return <ErrorBox message={listError} onRetry={loadVenues} />;
  if (!venues) return <Loading label="Venues load ho rahe hain…" />;

  const k = detail?.kohli;
  const photo = detail ? pickKohliPhoto(detail) : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">
          <span className="inline-block h-[2px] w-5 bg-[var(--saffron)]" aria-hidden />
          Venue Analyzer
        </p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Kis venue par Kohli ka century chance zyada?</h1>
        <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Har venue ke liye Kohli ka actual ODI record, curated pitch type, aur Beta-Binomial shrinkage ke baad ka century probability. Chhote sample
          (kam innings) wale venues ka estimate baseline ki taraf khincha jata hai, isliye wide credible interval dikhta hai. Kisi venue par click karke
          detail dekho — har ground ke saath Kohli ki asli photo bhi dikhti hai (Wikimedia Commons / Flickr ki freely licensed photos, credits page
          ke neeche).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        {/* Venue list */}
        <Card className="self-start p-3.5">
          <div className="mb-2.5 flex gap-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Venue, city ya country search karo…"
              className="input"
              aria-label="Search venues"
            />
          </div>
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            {["all", "batting", "balanced", "bowling", "unknown"].map((pitch) => (
              <button
                key={pitch}
                type="button"
                onClick={() => setPitchFilter(pitch)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                  pitchFilter === pitch ? "bg-[var(--blue-soft)] text-[var(--blue)] ring-1 ring-[var(--blue-line)]" : "bg-[var(--paper-2)] text-[var(--ink-2)] hover:bg-[var(--paper-3)]"
                }`}
              >
                {pitch === "all" ? `All (${venues.length})` : pitchLabel(pitch)}
              </button>
            ))}
          </div>
          <div className="scroll-thin max-h-[560px] space-y-1.5 overflow-y-auto pr-1">
            {filtered.length === 0 && <p className="px-2 py-4 text-sm text-[var(--muted)]">Koi venue match nahi hua.</p>}
            {filtered.map((venue) => {
              const active = venue.venue_id === selectedId;
              const venuePhoto = pickKohliPhoto(venue);
              return (
                <button
                  key={venue.venue_id}
                  type="button"
                  onClick={() => setSelectedId(venue.venue_id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition ${
                    active ? "border-[var(--blue)] bg-[var(--blue-soft)]" : "border-transparent bg-[var(--paper-2)] hover:border-[var(--line)] hover:bg-[var(--paper-3)]"
                  }`}
                >
                  <span
                    className={`block h-[46px] w-[68px] shrink-0 overflow-hidden rounded-[5px] border bg-[var(--paper-3)] ${
                      active ? "border-[var(--blue)]" : "border-[var(--line)]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={venuePhoto.src}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                      style={{ objectPosition: venuePhoto.position }}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--ink)]">{venue.name}</span>
                        <span className="block truncate text-[11px] text-[var(--muted)]">
                          {[venue.city, venue.country].filter(Boolean).join(", ") || "Location unknown"}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-extrabold tabular-nums text-[var(--blue)]">{pct(venue.kohli.model_probability)}</span>
                        <span className="block text-[10px] text-[var(--muted)]">model prob.</span>
                      </span>
                    </span>
                    <span className="mt-1.5 flex items-center gap-2 text-[11px] text-[var(--ink-2)]">
                      <span className={pitchChipClass(venue.pitch_type)}>{pitchLabel(venue.pitch_type)}</span>
                      <span className="tabular-nums">
                        {venue.kohli.innings} inn · {venue.kohli.centuries} 💯
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 px-1 text-[11px] text-[var(--muted)]">
            {filtered.length} / {venues.length} venues · innings ke hisaab se sorted.
          </p>
        </Card>

        {/* Detail */}
        <div className="space-y-4">
          {detailError && <ErrorBox message={detailError} onRetry={() => setSelectedId((id) => id)} />}
          {!detail && detailLoading && <Loading label="Venue detail load ho rahi hai…" />}
          {detail && k && (
            <>
              <Card className="overflow-hidden p-0">
                <figure className="venue-art-frame m-3 mb-0">
                  <div className="relative aspect-[16/9] overflow-hidden rounded-[0.25rem] bg-[var(--paper-2)] sm:aspect-[16/7]">
                    {/* Blurred fill from the same photo: keeps portrait shots from being cropped to a forehead strip. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo?.src}
                      alt=""
                      aria-hidden
                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-xl"
                      style={{ objectPosition: photo?.position }}
                    />
                    <div className="absolute inset-0 bg-[var(--paper-2)]/25" aria-hidden />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo?.src}
                      alt={photo?.alt ?? detail.name}
                      className="relative h-full w-full object-contain"
                    />
                  </div>
                  <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-1 pb-0.5 pt-2 text-[11px] leading-snug text-[var(--muted)]">
                    <span>
                      <span className="font-display text-[13px] font-semibold text-[var(--ink)]">{detail.name}.</span> {photo?.caption}
                    </span>
                    {photo && (
                      <span className="shrink-0">
                        Photo:{" "}
                        <a href={photo.sourceUrl} target="_blank" rel="noreferrer" className="text-[var(--ink-2)] underline-offset-2 hover:underline">
                          {photo.credit}
                        </a>{" "}
                        · {photo.license}
                      </span>
                    )}
                  </figcaption>
                </figure>

                <div className="p-4 pt-3.5 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold tracking-tight text-[var(--ink)] sm:text-2xl">{detail.name}</h2>
                      <p className="mt-0.5 text-sm text-[var(--muted)]">
                        {[detail.city, detail.country].filter(Boolean).join(", ") || "Location unknown"}
                        {k.last_played ? ` · Last played: ${formatDate(k.last_played)}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className={pitchChipClass(detail.pitch_type)}>
                        {pitchLabel(detail.pitch_type)} pitch
                      </span>
                      <span className="text-[11px] text-[var(--muted)]">
                        Model factor: <span className="font-semibold text-[var(--ink-2)]">{factorText(k.factor)}</span> (raw {fixed(k.factor_raw, 2)}×, weight {k.weight})
                      </span>
                    </div>
                  </div>
                  {detail.pitch_note && (
                    <p className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--paper-2)] px-3 py-2 text-[13px] leading-relaxed text-[var(--ink-2)]">
                      <span className="font-semibold text-[var(--ink)]">Pitch note:</span> {detail.pitch_note}
                    </p>
                  )}
                  {detailLoading && <div className="mt-2 h-0.5 w-full animate-pulse rounded bg-[var(--blue-line)]" />}
                </div>
              </Card>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Innings" value={k.innings} hint={`${k.centuries} centuries · ${k.outs ?? 0} dismissals`} />
                <StatCard label="Runs" value={num(k.runs)} tone="blue" hint={`Highest score ${k.highest_score ?? "—"}`} />
                <StatCard label="Average" value={fixed(k.average, 2)} hint={`Strike rate ${fixed(k.strike_rate, 1)}`} />
                <StatCard
                  label="Raw rate (actual)"
                  value={pct(k.century_rate_raw)}
                  tone="orange"
                  hint={`${k.centuries} centuries / ${k.innings} innings`}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h3 className="text-base font-bold text-[var(--ink)]">Century probability is venue par</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    Shrunk posterior rate (Beta-Binomial, κ = {detail.posterior.kappa}) — chhote sample ko baseline (18.2%) ki taraf khincha gaya hai.
                  </p>
                  <div className="mt-4 space-y-4">
                    <div>
                      <div className="mb-1.5 flex items-end justify-between gap-2">
                        <span className="text-sm text-[var(--ink-2)]">Shrunk century probability</span>
                        <span className="text-2xl font-extrabold tabular-nums text-[var(--green)]">{pct(k.century_probability)}</span>
                      </div>
                      <ProbBar value={k.century_probability} low={k.ci80[0]} high={k.ci80[1]} color="#1c6b45" height={10} />
                      <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                        80% credible interval: {pct(k.ci80[0])} – {pct(k.ci80[1])} (outline whisker). Posterior Beta({fixed(detail.posterior.alpha, 1)}, {fixed(detail.posterior.beta, 1)}).
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-end justify-between gap-2">
                        <span className="text-sm text-[var(--ink-2)]">Next-match model probability (venue factor only)</span>
                        <span className="text-2xl font-extrabold tabular-nums text-[var(--blue)]">{pct(k.model_probability)}</span>
                      </div>
                      <ProbBar value={k.model_probability} color="#1e4f8f" height={10} />
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                        = baseline {pct(0.18182)} × damped factor {fixed(k.factor, 3)}. Backtest mein factors ka asar modest rakha gaya hai (weight {k.weight}), isliye
                        ye shrunk probability se thoda different hota hai.
                      </p>
                    </div>
                  </div>
                </Card>

                <Card>
                  <h3 className="text-base font-bold text-[var(--ink)]">Recent innings is venue par</h3>
                  <p className="mt-1 text-xs text-[var(--muted)]">Latest {detail.innings_list.length} batting innings (most recent first).</p>
                  <div className="scroll-thin mt-2 max-h-[290px] overflow-auto">
                    <table className="data">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Vs</th>
                          <th className="num">Runs</th>
                          <th className="num">Balls</th>
                          <th>Dismissal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.innings_list.map((inn, index) => (
                          <tr key={`${inn.date}-${index}`}>
                            <td>{formatDate(inn.date)}</td>
                            <td>{inn.opponent}</td>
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

              <Explainer title="Shrinkage kyun?">
                <p>
                  Maan lo kisi venue par Kohli ne sirf 3 innings kheli hain aur 1 century lagi — raw rate 33% dikhega, par 3 innings par bharosa karna
                  galat hoga. Beta-Binomial shrinkage formula:
                  <code className="mx-1 rounded bg-[var(--paper-3)] px-1">p_shrunk = (C + κ·p₀) / (I + κ)</code>
                  yahan C = centuries, I = innings, p₀ = 0.182, κ = {detail.posterior.kappa}. Isliye 1/3 innings wala venue ~19–20% par aa jata hai aur
                  {detail.kohli.innings >= 10 ? " 10+ innings wale venue par data zyada bharosemand hota hai." : " wide interval ke saath."}
                </p>
              </Explainer>
            </>
          )}
        </div>
      </div>

      {/* Photo credits (required by the free licenses) */}
      <details id="photo-credits" className="card text-xs leading-relaxed text-[var(--muted)]">
        <summary className="cursor-pointer font-semibold text-[var(--ink)]">
          Photo credits &amp; licenses — Kohli ki ye {KOHLI_PHOTOS.length} asli photos Wikimedia Commons aur Flickr se hain
        </summary>
        <p className="mt-2 max-w-3xl">
          Har venue ko uske naam se ek photo assign hoti hai (same venue = same photo). Photos ko web ke liye resize kiya gaya hai aur CSS se crop
          karke dikhaya jata hai. CC BY / CC BY-SA photos ke liye credit zaroori hai; CC BY-SA wali photos ka license wahi rehta hai. Poori list{" "}
          <code className="rounded bg-[var(--paper-3)] px-1">frontend/public/images/kohli/CREDITS.md</code> mein bhi hai.
        </p>
        <ul className="mt-2.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {KOHLI_PHOTOS.map((item) => (
            <li key={item.id} className="min-w-0">
              <span className="text-[var(--ink-2)]">{item.caption}</span>{" "}
              <span className="whitespace-nowrap">
                —{" "}
                <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-[var(--line-strong)] underline-offset-2 hover:text-[var(--ink)]">
                  {item.credit}
                </a>{" "}
                ·{" "}
                <a href={item.licenseUrl} target="_blank" rel="noreferrer" className="underline decoration-[var(--line-strong)] underline-offset-2 hover:text-[var(--ink)]">
                  {item.license}
                </a>
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
