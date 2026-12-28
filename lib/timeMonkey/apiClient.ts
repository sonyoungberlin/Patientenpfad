import { createHash } from "crypto";
import { PlanningProviderError } from "@/lib/office/planning/provider";

const BASE_URL = "https://api.time.monkeymed.de/api/v1/";
type Collection = "employees" | "shifts" | "absences";
const requestHistory = new Map<string, number[]>();

function reserveRequest(keyId: string) {
  const now = Date.now();
  const cutoff = now - 60_000;
  for (const [id, timestamps] of requestHistory) {
    if (timestamps[timestamps.length - 1] <= cutoff) requestHistory.delete(id);
  }
  const recent = (requestHistory.get(keyId) ?? []).filter((timestamp) => timestamp > cutoff);
  if (recent.length >= 60) throw new PlanningProviderError("incomplete", "TimeMonkey-Abruflimit erreicht. Bitte später erneut versuchen.");
  requestHistory.set(keyId, [...recent, now]);
}

export const invalidTimeMonkeyData = () => new PlanningProviderError("incomplete", "TimeMonkey hat unvollständige oder ungültige Daten geliefert.");

export function timeMonkeyRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidTimeMonkeyData();
  return value as Record<string, unknown>;
}

export function timeMonkeyId(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 200) throw invalidTimeMonkeyData();
  return value;
}

export function createTimeMonkeyClient(apiKey: string) {
  const deadline = Date.now() + 15_000;
  const keyId = createHash("sha256").update(apiKey).digest("hex");
  let requests = 0;
  async function get(path: Collection | "company", params?: URLSearchParams): Promise<unknown> {
    const remaining = deadline - Date.now();
    if (++requests > 20 || remaining <= 0) throw invalidTimeMonkeyData();
    const url = new URL(path, BASE_URL);
    if (params) url.search = params.toString();
    let response: Response;
    reserveRequest(keyId);
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}` }, cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(Math.min(remaining, 5000)),
      });
    } catch {
      throw new PlanningProviderError("technical", "TimeMonkey ist derzeit nicht erreichbar.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new PlanningProviderError("authorization", "TimeMonkey hat den Lesezugriff verweigert.");
    }
    if (response.status === 429) {
      const delay = response.headers.get("Retry-After");
      const seconds = delay && /^\d{1,6}$/.test(delay) ? Number(delay) : null;
      throw new PlanningProviderError("incomplete", seconds === null
        ? "TimeMonkey-Abruflimit erreicht. Bitte später erneut versuchen."
        : `TimeMonkey-Abruflimit erreicht. Bitte nach ${seconds} Sekunden erneut versuchen.`);
    }
    if (!response.ok) throw new PlanningProviderError("technical", "Der TimeMonkey-Abruf ist fehlgeschlagen.");
    return response.json().catch(() => { throw invalidTimeMonkeyData(); });
  }

  async function list<Result>(path: Collection, filters: Record<string, string>, parse: (value: unknown) => Result): Promise<Result[]> {
    const params = new URLSearchParams({ ...filters, limit: "500" });
    const result: Result[] = [];
    const seen = new Set<string>();
    for (;;) {
      const { data, nextCursor } = timeMonkeyRecord(await get(path, params));
      if (!Array.isArray(data) || data.length > 500) throw invalidTimeMonkeyData();
      result.push(...data.map(parse));
      if (nextCursor === null) return result;
      if (typeof nextCursor !== "string" || !nextCursor || seen.has(nextCursor)) throw invalidTimeMonkeyData();
      seen.add(nextCursor);
      params.set("cursor", nextCursor);
    }
  }

  return {
    list,
    async company() {
      const { id, name, timeZone } = timeMonkeyRecord(await get("company"));
      if (typeof name !== "string" || timeZone !== "Europe/Berlin") throw invalidTimeMonkeyData();
      return { id: timeMonkeyId(id), name, timeZone };
    },
    employees: () => list("employees", { status: "all" }, (value) => {
      const { id, prename, name, status } = timeMonkeyRecord(value);
      if (typeof prename !== "string" || typeof name !== "string" || (status !== "active" && status !== "inactive")) {
        throw invalidTimeMonkeyData();
      }
      return { id: timeMonkeyId(id), prename, name, status };
    }),
  };
}