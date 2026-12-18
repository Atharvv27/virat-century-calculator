"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import type { CalibrationBin, DistributionPoint, FormRollingPoint } from "@/lib/types";

const AXIS = "#5c685f";
const GRID = "rgba(60, 74, 67, 0.14)";
const INK = "#15241e";
const BLUE = "#1e4f8f";
const GREEN = "#1c6b45";
const GOLD = "#c07a12";
const RED = "#a5312e";
const SAND = "#c9c1ae";
const PLUM = "#7a5aa6";

function PaperTooltip({
  active,
  payload,
  label,
  labelPrefix = "",
  asPercent = true,
  digits = 1,
}: {
  active?: boolean;
  payload?: Array<{ value?: number | string; name?: string; color?: string; payload?: Record<string, unknown> }>;
  label?: string | number;
  labelPrefix?: string;
  asPercent?: boolean;
  digits?: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-[var(--ink)]">
        {labelPrefix}
        {label}
      </p>
      {payload.map((item, index) => (
        <p key={index} className="tabular-nums" style={{ color: item.color || INK }}>
          {item.name}: {typeof item.value === "number" ? (asPercent ? `${(item.value * 100).toFixed(digits)}%` : item.value.toFixed(digits)) : item.value}
        </p>
      ))}
    </div>
  );
}

/** Histogram: distribution of total international centuries across Monte Carlo paths. */
export function DistributionChart({
  distribution,
  target,
  height = 280,
}: {
  distribution: DistributionPoint[];
  target: number;
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={distribution} margin={{ top: 14, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="total_centuries" tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis
            tickFormatter={(value: number) => `${Math.round(value * 100)}%`}
            tick={{ fill: AXIS, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(30,79,143,0.06)" }}
            content={<PaperTooltip labelPrefix="Total centuries: " asPercent digits={2} />}
          />
          <ReferenceLine
            x={target - 1}
            stroke={RED}
            strokeDasharray="5 4"
            label={{ value: `Target ${target}`, fill: RED, fontSize: 11, position: "insideTopRight" }}
          />
          <Bar dataKey="probability" name="Probability" radius={[3, 3, 0, 0]}>
            {distribution.map((entry) => (
              <Cell
                key={entry.total_centuries}
                fill={entry.total_centuries >= target ? GREEN : BLUE}
                fillOpacity={entry.total_centuries >= target ? 0.92 : 0.7}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Form tracker chart: runs per innings (bars) + rolling average + EWMA. */
export function InningsRunsChart({
  points,
  window,
  height = 300,
}: {
  points: FormRollingPoint[];
  window: number;
  height?: number;
}) {
  const data = points.map((point) => ({
    ...point,
    label: point.date ? point.date.slice(5, 10) : "",
  }));
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 12, left: -14, bottom: 4 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} />
          <YAxis tick={{ fill: AXIS, fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: "rgba(30,79,143,0.06)" }} content={<PaperTooltip asPercent={false} digits={0} />} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={100} stroke={GOLD} strokeDasharray="5 4" />
          <Bar dataKey="runs" name="Runs" radius={[3, 3, 0, 0]} barSize={22}>
            {data.map((entry, index) => (
              <Cell key={index} fill={entry.runs >= 100 ? GOLD : entry.runs >= 50 ? BLUE : SAND} />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="avg_runs"
            name={`Rolling ${window}-innings avg`}
            stroke={GREEN}
            strokeWidth={2.2}
            dot={false}
          />
          <Line type="monotone" dataKey="ewma_runs" name="EWMA runs" stroke={PLUM} strokeWidth={1.6} strokeDasharray="4 4" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Backtest calibration: predicted vs observed century rate with the perfect-calibration diagonal. */
export function CalibrationChart({ bins, height = 320 }: { bins: CalibrationBin[]; height?: number }) {
  const data = bins.map((bin) => ({
    mean_pred: Number((bin.mean_pred * 100).toFixed(2)),
    observed_rate: Number((bin.observed_rate * 100).toFixed(2)),
    count: bin.count,
    range: `${(bin.bin_low * 100).toFixed(1)}–${(bin.bin_high * 100).toFixed(1)}%`,
  }));
  const maxValue = Math.max(30, ...data.map((d) => Math.max(d.mean_pred, d.observed_rate))) + 5;
  const domainMax = Math.ceil(maxValue / 5) * 5;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
        <span>↑ Y: observed century rate</span>
        <span>X: mean predicted probability →</span>
      </div>
      <div style={{ width: "100%", height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 18, left: -2, bottom: 4 }}>
            <CartesianGrid stroke={GRID} />
            <XAxis
              type="number"
              dataKey="mean_pred"
              name="Predicted"
              domain={[0, domainMax]}
              tickFormatter={(value: number) => `${value}%`}
              tick={{ fill: AXIS, fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: GRID }}
            />
            <YAxis
              type="number"
              dataKey="observed_rate"
              name="Observed"
              domain={[0, domainMax]}
              tickFormatter={(value: number) => `${value}%`}
              tick={{ fill: AXIS, fontSize: 11 }}
              tickLine={false}
              axisLine={false}
            />
            <ZAxis type="number" dataKey="count" range={[80, 320]} />
            <Tooltip
              cursor={{ strokeDasharray: "3 3", stroke: "var(--line-strong)" }}
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              content={({ active, payload }: any) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as { mean_pred: number; observed_rate: number; count: number; range: string };
                return (
                  <div className="rounded-md border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-xs shadow-lg">
                    <p className="mb-1 font-semibold text-[var(--ink)]">Predicted bin: {p.range}</p>
                    <p style={{ color: BLUE }}>Mean predicted: {p.mean_pred.toFixed(1)}%</p>
                    <p style={{ color: GREEN }}>Observed rate: {p.observed_rate.toFixed(1)}%</p>
                    <p className="text-[var(--muted)]">Innings in bin: {p.count}</p>
                  </div>
                );
              }}
            />
            <ReferenceLine
              segment={[
                { x: 0, y: 0 },
                { x: domainMax, y: domainMax },
              ]}
              stroke="#8f958a"
              strokeDasharray="5 4"
            />
            <Scatter name="Calibration bins" data={data} fill={BLUE} fillOpacity={0.9} stroke="#fffdf7" strokeWidth={1.5} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-center text-[11px] text-[var(--muted)]">
        Points dashed diagonal ke paas = better calibration. Har point ek quantile bin (~35 innings) hai.
      </p>
    </div>
  );
}
