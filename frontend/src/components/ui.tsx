// Small presentational building blocks shared by all pages.

import type { ReactNode } from "react";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
}) {
  return (
    <div className="mb-6">
      {eyebrow && (
        <p className="label mb-2 flex items-center gap-2 text-[var(--saffron)]">
          <span className="inline-block h-[2px] w-5 bg-[var(--saffron)]" aria-hidden />
          {eyebrow}
        </p>
      )}
      <h1 className="text-[1.7rem] font-bold leading-tight tracking-tight text-[var(--ink)] sm:text-4xl">{title}</h1>
      {subtitle && <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-[var(--ink-2)]">{subtitle}</p>}
    </div>
  );
}

export function Card({
  children,
  className = "",
  soft = false,
}: {
  children: ReactNode;
  className?: string;
  soft?: boolean;
}) {
  return <div className={`${soft ? "card-soft" : "card"} ${className}`}>{children}</div>;
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "blue" | "green" | "orange" | "red";
}) {
  const toneClass: Record<string, string> = {
    default: "text-[var(--ink)]",
    blue: "text-[var(--blue)]",
    green: "text-[var(--green)]",
    orange: "text-[var(--saffron)]",
    red: "text-[var(--red)]",
  };
  return (
    <div className="card-soft">
      <p className="label">{label}</p>
      <p className={`mt-1.5 text-[1.55rem] font-bold leading-tight tabular-nums tracking-tight ${toneClass[tone]}`}>{value}</p>
      {hint && <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

export function Loading({ label = "Load ho raha hai…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--card)] px-4 py-6 text-sm text-[var(--ink-2)]">
      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--blue)] border-t-transparent" />
      {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-[var(--red-line)] bg-[var(--red-soft)] px-4 py-3.5 text-sm text-[var(--red)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="leading-relaxed">
          <span className="mr-1.5 font-bold">!</span>
          {message}
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="btn btn-ghost px-3 py-1.5 text-xs">
            Dobara try karein
          </button>
        )}
      </div>
    </div>
  );
}

/** Horizontal 0–100% probability bar with a thin uncertainty whisker (low–high). */
export function ProbBar({
  value,
  low,
  high,
  color = "#1e4f8f",
  height = 8,
}: {
  value: number;
  low?: number;
  high?: number;
  color?: string;
  height?: number;
}) {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const left = clamp(value);
  const lo = low !== undefined ? clamp(low) : left;
  const hi = high !== undefined ? clamp(high) : left;
  return (
    <div className="relative w-full" style={{ height }}>
      <div className="absolute inset-0 overflow-hidden rounded-full bg-[var(--paper-3)]">
        <div className="h-full rounded-full" style={{ width: `${left * 100}%`, background: color }} />
      </div>
      {low !== undefined && high !== undefined && (
        <div
          className="absolute rounded-full border-[1.5px] border-[var(--ink)] bg-transparent"
          style={{ left: `${lo * 100}%`, width: `${Math.max((hi - lo) * 100, 0.8)}%`, top: -2.5, bottom: -2.5 }}
          title={`80% credible interval: ${(lo * 100).toFixed(1)}% – ${(hi * 100).toFixed(1)}%`}
        />
      )}
    </div>
  );
}

export function RangePill({ p10, p50, p90 }: { p10: number; p50: number; p90: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--blue-line)] bg-[var(--blue-soft)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--blue)]">
      {Math.round(p10)} <span className="text-[var(--muted)]">–</span> {Math.round(p50)}
      <span className="text-[var(--muted)]">–</span> {Math.round(p90)}
    </span>
  );
}

export function SectionTitle({ title, hint }: { title: string; hint?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-lg font-bold tracking-tight text-[var(--ink)] sm:text-xl">{title}</h2>
      {hint && <p className="text-xs text-[var(--muted)]">{hint}</p>}
    </div>
  );
}

/** Explanation strip used at the bottom of pages ("Iska matlab kya hai?"). */
export function Explainer({ title = "Iska matlab kya hai?", children }: { title?: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-[var(--blue-line)] border-l-[3px] border-l-[var(--blue)] bg-[var(--blue-soft)]/60 px-4 py-3.5 text-[13px] leading-relaxed text-[var(--ink-2)]">
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--blue)]">{title}</p>
      {children}
    </div>
  );
}
