export const diagnosticHeader = "x-organization-plan-diagnostic";
export const diagnosticKey = "patientenpfad.office.plan-diagnostic.v1";
const lifetime = 86_400_000;
const captureWindow = 300_000;
const perPhase = 6;
const maxBytes = 16_384;
const phases = ["activation", "selection_handler", "confirmation_check", "confirmation_shown", "confirmation_decision", "fetch", "response_json", "server_read", "server_validation", "http_status", "response_bytes",
  "snapshot_draft", "historical_draft", "historical_library", "baseline_work", "baseline_rows", "baseline_intervals", "baseline_version",
  "workload_comparison", "assignment_index", "assignment_rows", "impact_input", "impact_analysis", "impact_cached", "impact_render",
  "impact_commit", "editor_render", "editor_commit", "load_failed", "draft_ready"] as const;
type Phase = typeof phases[number];
type Entry = [Phase, "start" | "end" | "value" | "limit", number, number?];
type Report = { startedAt: number; entries: Entry[] };
export const maxDiagnosticEntries = phases.length * (perPhase * 2 + 1);

export function readPlanDiagnostic(storage: Storage): Report | null {
  try {
    const raw = storage.getItem(diagnosticKey);
    if (!raw) return null;
    if (raw.length > maxBytes) return null;
    const report = JSON.parse(raw) as Report;
    if (!Number.isSafeInteger(report?.startedAt) || Date.now() - report.startedAt >= lifetime) {
      storage.removeItem(diagnosticKey);
      return null;
    }
    if (!Array.isArray(report.entries) || report.entries.length > maxDiagnosticEntries || !report.entries.every((entry) =>
      Array.isArray(entry) && (entry.length === 3 || entry.length === 4) && phases.includes(entry[0]) &&
      ["start", "end", "value", "limit"].includes(entry[1]) && Number.isSafeInteger(entry[2]) &&
      (entry.length === 3 || Number.isSafeInteger(entry[3])))) return null;
    return report;
  } catch { return null; }
}

export function armPlanDiagnostic(storage: Storage) {
  const report: Report = { startedAt: Date.now(), entries: [["activation", "start", 0]] };
  const armedAt = performance.now();
  let start = armedAt;
  const counts = new Map<Phase, number>();
  const selectionKinds = new Set<boolean>();
  let stopped = false;
  let started = false;
  let lastWrite: string | undefined;
  const persist = () => {
    if (lastWrite !== undefined && storage.getItem(diagnosticKey) !== lastWrite) { stopped = true; return; }
    const serialized = JSON.stringify(report);
    if (serialized.length <= maxBytes) {
      storage.setItem(diagnosticKey, serialized);
      lastWrite = serialized;
    } else stopped = true;
  };
  persist();
  if (JSON.stringify(readPlanDiagnostic(storage)) !== lastWrite) throw new Error("Diagnostic activation could not be verified");
  const canRecord = () => !stopped && (started ? performance.now() - start <= captureWindow : Date.now() - report.startedAt < lifetime);
  const record = (phase: Phase, event: Entry[1], value?: number) => {
    if (!canRecord() || report.entries.length >= maxDiagnosticEntries) return;
    const time = Math.round(performance.now() - start);
    report.entries.push(value === undefined ? [phase, event, time] : [phase, event, time, Math.max(0, Math.min(1_000_000_000, Math.round(value)))]);
    try { persist(); } catch { stopped = true; }
  };
  const reserve = (phase: Phase) => {
    if (!canRecord()) return false;
    const count = counts.get(phase) ?? 0;
    if (count === perPhase) {
      counts.set(phase, count + 1);
      record(phase, "limit");
    }
    if (count >= perPhase) return false;
    counts.set(phase, count + 1);
    return true;
  };
  const run = {
    start(phase: Phase) {
      if (!reserve(phase)) return undefined;
      record(phase, "start");
      const began = performance.now();
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        record(phase, "end", performance.now() - began);
      };
    },
    value(phase: Phase, value: number) {
      if (Number.isFinite(value) && reserve(phase)) record(phase, "value", value);
    },
    stop() { stopped = true; },
  };
  return {
    markSelection(saved: boolean) {
      if (stopped || started || selectionKinds.has(saved)) return;
      if (Date.now() - report.startedAt >= lifetime) { stopped = true; return; }
      selectionKinds.add(saved);
      report.entries.push(["selection_handler", "value", Math.round(performance.now() - armedAt), Number(saved)]);
      try { persist(); } catch { stopped = true; }
    },
    markConfirmation(phase: "confirmation_check" | "confirmation_shown" | "confirmation_decision", value: boolean) {
      if (!started) run.value(phase, Number(value));
    },
    begin(): PlanDiagnostic | undefined {
      if (stopped || started) return undefined;
      started = true;
      start = performance.now();
      return run;
    },
  };
}

export type PlanDiagnostic = {
  start(phase: Phase): (() => void) | undefined;
  value(phase: Phase, value: number): void;
  stop(): void;
};

export function measurePlanPhase<T>(diagnostic: PlanDiagnostic | undefined, phase: Phase, action: () => T): T {
  const end = diagnostic?.start(phase);
  try { return action(); } finally { end?.(); }
}

export function recordPlanResponse(diagnostic: PlanDiagnostic, response: Response) {
  diagnostic.value("http_status", response.status);
  const length = response.headers.get("content-length");
  if (length && /^\d+$/.test(length)) diagnostic.value("response_bytes", Number(length));
  const timing = response.headers.get("server-timing") ?? "";
  for (const phase of ["server_read", "server_validation"] as const) {
    const match = new RegExp(`(?:^|,\\s*)${phase};dur=(\\d+(?:\\.\\d+)?)(?=,|$)`).exec(timing);
    if (match) diagnostic.value(phase, Number(match[1]));
  }
}