// Tiny fetch wrapper around the FastAPI backend.
// By default the browser calls the same-origin `/api/v1` path and Next.js rewrites
// (see next.config.mjs) proxy it to the backend, so local dev and share tunnels need
// no CORS or absolute API URL. Set NEXT_PUBLIC_API_BASE_URL for a direct API origin.

import type {
  BacktestPayload,
  ComparePayload,
  ConfigPayload,
  FixturesPayload,
  FormPayload,
  HomePayload,
  ModelInfoPayload,
  NextMatchPayload,
  NextMatchRequest,
  OpponentDetail,
  OpponentRow,
  ScenarioInput,
  ScenarioPreset,
  SimulatePayload,
  SimulateRequest,
  SummaryPayload,
  VenueDetail,
  VenueRow,
} from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parseError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: { loc?: unknown[]; msg?: string }) => `${(item.loc ?? []).slice(1).join(".")}: ${item.msg ?? "invalid"}`)
        .join("; ");
    }
    if (data?.detail) return JSON.stringify(data.detail);
  } catch {
    // ignore JSON parse failure and fall back to status text
  }
  return response.statusText || `Request failed (${response.status})`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      // GETs may carry short Cache-Control headers from the API; mutations stay fresh.
      cache: init?.method && init.method !== "GET" ? "no-store" : "default",
    });
  } catch {
    throw new ApiError(
      `Backend se connect nahi ho pa raha (${API_BASE}). Check karein ki FastAPI server chal raha hai (uvicorn app.main:app --port 8000).`,
      0,
    );
  }
  if (!response.ok) {
    throw new ApiError(await parseError(response), response.status);
  }
  return (await response.json()) as T;
}

export const api = {
  home: () => request<HomePayload>("/home"),
  getConfig: () => request<ConfigPayload>("/config"),
  getSummary: () => request<SummaryPayload>("/players/kohli/summary"),
  simulate: (body: SimulateRequest) =>
    request<SimulatePayload>("/calculator/simulate", { method: "POST", body: JSON.stringify(body) }),
  getScenarios: () => request<ScenarioPreset[]>("/scenarios"),
  compareScenarios: (scenarios: ScenarioInput[], currentCenturies?: number | null) =>
    request<ComparePayload>("/scenarios/compare", {
      method: "POST",
      body: JSON.stringify({ scenarios, current_centuries: currentCenturies ?? null }),
    }),
  getVenues: () => request<VenueRow[]>("/venues"),
  getVenue: (id: number) => request<VenueDetail>(`/venues/${id}`),
  getOpponents: () => request<OpponentRow[]>("/opponents"),
  getOpponent: (id: number) => request<OpponentDetail>(`/opponents/${id}`),
  getForm: (lastN = 10) => request<FormPayload>(`/form?last_n=${lastN}`),
  getFixtures: (limit = 10) => request<FixturesPayload>(`/fixtures?upcoming=true&limit=${limit}`),
  predictNextMatch: (body: NextMatchRequest) =>
    request<NextMatchPayload>("/predict/next-match", { method: "POST", body: JSON.stringify(body) }),
  getModelInfo: () => request<ModelInfoPayload>("/model/info"),
  getBacktest: () => request<BacktestPayload>("/model/backtest"),
  updateAdminConfig: (
    body: { current_centuries?: number; target_centuries?: number; note?: string },
    adminKey: string,
  ) =>
    request<ConfigPayload>("/admin/config", {
      method: "PATCH",
      headers: { "X-Admin-Key": adminKey },
      body: JSON.stringify(body),
    }),
};
