// Formatting helpers (Hinglish-friendly labels).

export function pct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

export function fixed(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

export function num(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function factorText(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (Math.abs(value - 1) < 0.0005) return "1.00× (neutral)";
  const arrow = value > 1 ? "▲" : "▼";
  return `${value.toFixed(2)}× ${arrow}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Format an ISO date/datetime as "18 Aug 2008" (or with time when requested). */
export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  if (!withTime) return base;
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${base}, ${hh}:${mm}`;
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`;
}

export function pitchLabel(pitch: string | null | undefined): string {
  switch ((pitch || "unknown").toLowerCase()) {
    case "batting":
      return "Batting-friendly";
    case "bowling":
      return "Bowling-friendly";
    case "balanced":
      return "Balanced";
    default:
      return "Unknown";
  }
}

export function pitchChipClass(pitch: string | null | undefined): string {
  switch ((pitch || "unknown").toLowerCase()) {
    case "batting":
      return "chip chip-green";
    case "bowling":
      return "chip chip-red";
    case "balanced":
      return "chip chip-amber";
    default:
      return "chip";
  }
}

export function verdict(p: number): { label: string; tone: string } {
  if (p >= 0.7) return { label: "Bahut sambhavna", tone: "chip chip-green" };
  if (p >= 0.4) return { label: "Theek-thaak chance", tone: "chip chip-amber" };
  if (p >= 0.15) return { label: "Kam chance", tone: "chip chip-red" };
  return { label: "Bahut kam chance", tone: "chip chip-red" };
}

export function formLabel(mode: string): string {
  switch (mode) {
    case "hot":
      return "Hot form (1.30×)";
    case "average":
      return "Average form (1.00×)";
    case "cold":
      return "Cold form (0.75×)";
    default:
      return "Auto (actual recent form)";
  }
}
