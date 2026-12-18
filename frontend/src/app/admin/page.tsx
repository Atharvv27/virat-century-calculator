"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { ConfigPayload } from "@/lib/types";
import { Card, ErrorBox, Loading } from "@/components/ui";

export default function AdminPage() {
  const [config, setConfig] = useState<ConfigPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [adminKey, setAdminKey] = useState("");
  const [currentCenturies, setCurrentCenturies] = useState("");
  const [targetCenturies, setTargetCenturies] = useState("");
  const [note, setNote] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = () => {
    setLoadError(null);
    api
      .getConfig()
      .then((payload) => {
        setConfig(payload);
        setCurrentCenturies(String(payload.current_centuries));
        setTargetCenturies(String(payload.target_centuries));
        setNote(payload.note ?? "");
      })
      .catch((err: Error) => setLoadError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitError(null);
    setSuccess(null);
    if (!adminKey.trim()) {
      setSubmitError("Pehle admin key enter karo (backend .env mein ADMIN_API_KEY).");
      return;
    }
    const current = Number.parseInt(currentCenturies, 10);
    const target = Number.parseInt(targetCenturies, 10);
    if (!Number.isFinite(current) || current < 0 || current > 200) {
      setSubmitError("Current centuries 0 se 200 ke beech ka integer hona chahiye.");
      return;
    }
    if (!Number.isFinite(target) || target < 1 || target > 200) {
      setSubmitError("Target centuries 1 se 200 ke beech ka integer hona chahiye.");
      return;
    }
    if (target < current) {
      setSubmitError("Target centuries current centuries se kam nahi ho sakta.");
      return;
    }
    setSubmitting(true);
    try {
      const updated = await api.updateAdminConfig(
        { current_centuries: current, target_centuries: target, note: note.trim() || undefined },
        adminKey.trim(),
      );
      setConfig(updated);
      setSuccess(`Saved! Ab config mein current centuries = ${updated.current_centuries}, target = ${updated.target_centuries} (needed ${updated.needed}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update fail ho gaya";
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) return <ErrorBox message={loadError} onRetry={load} />;
  if (!config) return <Loading label="Config load ho raha hai…" />;

  return (
    <div className="space-y-5">
      <div>
        <p className="label mb-1.5 text-[var(--saffron)]">Admin Panel</p>
        <h1 className="text-[2rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">Centuries config aur auto-update status</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">
          Kohli ki international centuries ka count code mein hardcoded nahi hai — ye database ke <code className="rounded bg-[var(--paper-3)] px-1">player_settings</code>{" "}
          table se aata hai. Ab ye <strong>apne aap update</strong> hota hai: Vercel Cron rozana Cricsheet se naye ODI matches import karta hai, century banne par
          count khud badh jata hai, aur poora site turant naya count use karta hai. Neeche ka form sirf manual override ke liye hai (zaroorat pade tabhi use karo).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <h2 className="text-base font-bold text-[var(--ink)]">Update config</h2>
          <form className="mt-4 space-y-4" onSubmit={submit}>
            <div>
              <label htmlFor="adminKey" className="label">Admin key (X-Admin-Key)</label>
              <input
                id="adminKey"
                type="password"
                autoComplete="off"
                className="input mt-1.5"
                placeholder="backend/.env ka ADMIN_API_KEY"
                value={adminKey}
                onChange={(event) => setAdminKey(event.target.value)}
              />
              <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--muted)]">
                Key sirf is page ki memory (React state) mein rehti hai — browser storage mein save nahi hoti, aur page refresh par mit jaati hai.
                Production mein key Vercel ke <code className="rounded bg-[var(--paper-3)] px-1">ADMIN_API_KEY</code> env var se aati hai
                (<code className="rounded bg-[var(--paper-3)] px-1">change-me-admin-key</code> sirf local dev default hai).
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adminCurrent" className="label">Current international centuries</label>
                <input
                  id="adminCurrent"
                  type="number"
                  min={0}
                  max={200}
                  className="input mt-1.5"
                  value={currentCenturies}
                  onChange={(event) => setCurrentCenturies(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="adminTarget" className="label">Target centuries</label>
                <input
                  id="adminTarget"
                  type="number"
                  min={1}
                  max={200}
                  className="input mt-1.5"
                  value={targetCenturies}
                  onChange={(event) => setTargetCenturies(event.target.value)}
                />
              </div>
            </div>

            <div>
              <label htmlFor="adminNote" className="label">Note (optional)</label>
              <input
                id="adminNote"
                type="text"
                maxLength={500}
                className="input mt-1.5"
                placeholder="e.g. Updated after ODI century vs Australia, 2026-12-20"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>

            {submitError && (
              <p className="rounded-lg border border-[var(--red-line)] bg-[var(--red-soft)] px-3 py-2 text-[13px] text-[var(--red)]">⚠️ {submitError}</p>
            )}
            {success && (
              <p className="rounded-lg border border-[var(--green-line)] bg-[var(--green-soft)] px-3 py-2 text-[13px] text-[var(--green)]">✓ {success}</p>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? "Save ho raha hai…" : "Save config"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setCurrentCenturies(String(config.current_centuries));
                  setTargetCenturies(String(config.target_centuries));
                  setNote(config.note ?? "");
                  setSubmitError(null);
                  setSuccess(null);
                }}
              >
                Form reset karo
              </button>
            </div>
          </form>
        </Card>

        <div className="space-y-4">
          <Card>
            <h2 className="text-base font-bold text-[var(--ink)]">Live config</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Player</dt>
                <dd className="font-semibold text-[var(--ink)]">{config.player}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Current centuries</dt>
                <dd className="font-extrabold tabular-nums text-[var(--saffron)]">{config.current_centuries}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Target centuries</dt>
                <dd className="font-bold tabular-nums text-[var(--ink)]">{config.target_centuries}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Needed</dt>
                <dd className="font-bold tabular-nums text-[var(--blue)]">{config.needed}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Source</dt>
                <dd className="text-xs text-[var(--ink-2)]">{config.current_centuries_source}</dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--muted)]">Updated at</dt>
                <dd className="text-xs text-[var(--ink-2)]">{formatDate(config.updated_at, true)}</dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Note</dt>
                <dd className="mt-1 rounded-lg bg-[var(--paper-2)] px-2.5 py-2 text-xs leading-relaxed text-[var(--ink-2)]">{config.note || "—"}</dd>
              </div>
            </dl>
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--ink)]">Auto-update (Cricsheet)</h2>
            <dl className="mt-2.5 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Last checked</dt>
                <dd className="text-xs text-[var(--ink-2)]">{formatDate(config.auto_sync.last_checked_at, true)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Last success</dt>
                <dd className="text-xs text-[var(--ink-2)]">{formatDate(config.auto_sync.last_success_at, true)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Last change</dt>
                <dd className="text-xs text-[var(--ink-2)]">{formatDate(config.auto_sync.last_change_at, true)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">New matches last run</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">{config.auto_sync.last_new_matches}</dd>
              </div>
            </dl>
            {config.auto_sync.last_error ? (
              <p className="mt-2.5 rounded-lg border border-[var(--red-line)] bg-[var(--red-soft)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--red)]">
                Last warning: {config.auto_sync.last_error}
              </p>
            ) : (
              <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--muted)]">
                Daily cron (Vercel) Cricsheet ka newest ODI archive check karta hai. Koi failure ho to purana data hi serve hota rahega.
              </p>
            )}
          </Card>

          <Card>
            <h2 className="text-base font-bold text-[var(--ink)]">Data snapshot</h2>
            <dl className="mt-2.5 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">ODI innings in DB</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">{config.odi_innings_in_data}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">ODI centuries in DB</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">{config.odi_centuries_in_data}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Data last updated</dt>
                <dd className="font-semibold text-[var(--ink)]">{formatDate(config.data_last_updated)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Model version</dt>
                <dd className="font-semibold text-[var(--ink)]">{config.model_version}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--muted)]">Last backtest</dt>
                <dd className="text-xs text-[var(--ink-2)]">{formatDate(config.last_backtest_at, true)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
              Note: upar ka form sirf international centuries count aur target ko manually override karta hai. Cricsheet ka ODI centuries count ({config.odi_centuries_in_data}) alag data-derived number hai jo
              model baseline ke liye use hota hai — wo auto-refresh ingestion se aata hai, is form se nahi badalta.
            </p>
          </Card>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--paper-2)] px-4 py-3.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Emergency manual override (CLI)</p>
        <code className="block overflow-x-auto rounded-lg bg-[var(--paper-3)] px-3 py-2 text-xs text-[var(--blue)]">
          {`curl -X PATCH https://virat-century-api.vercel.app/api/v1/admin/config -H "Content-Type: application/json" -H "X-Admin-Key: $ADMIN_API_KEY" -d '{"current_centuries": 88, "note": "Manual override"}'`}
        </code>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
          Rozana automatic update ke liye kuch karna nahi padta. Turant refresh karwana ho to cron endpoint
          <code className="mx-1 rounded bg-[var(--paper-3)] px-1">POST /api/v1/cron/refresh</code> ko
          <code className="mx-1 rounded bg-[var(--paper-3)] px-1">X-Admin-Key</code> header ke saath call kar sakte ho.
        </p>
      </div>
    </div>
  );
}
