import { addDays, localDateTimeToInstant, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";
import type { ImpactWorkInterval } from "@/lib/office/planning/impactAnalysis";
import { PlanningProviderError, type NormalizedPlanningShift, type PlanningProviderRequest } from "@/lib/office/planning/provider";
import { subtractPlanningIntervals } from "@/lib/office/planning/workloadComparison";
import { createTimeMonkeyClient, invalidTimeMonkeyData, timeMonkeyId, timeMonkeyRecord } from "./apiClient";

type Interval = Pick<ImpactWorkInterval, "startAt" | "endAt">;

function instant(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value) || !Number.isFinite(Date.parse(value))) throw invalidTimeMonkeyData();
  const normalized = new Date(value).toISOString();
  if (normalized.slice(0, 19) !== value.slice(0, 19)) throw invalidTimeMonkeyData();
  return normalized;
}

function interval(value: Record<string, unknown>): Interval {
  const startAt = instant(value.start);
  const endAt = instant(value.end);
  if (endAt <= startAt) throw invalidTimeMonkeyData();
  return { startAt, endAt };
}

function localDay(date: string): Interval {
  return { startAt: localDateTimeToInstant(date, "00:00"), endAt: localDateTimeToInstant(addDays(date, 1), "00:00") };
}

function overlap(left: Interval, right: Interval): Interval | null {
  const startAt = left.startAt > right.startAt ? left.startAt : right.startAt;
  const endAt = left.endAt < right.endAt ? left.endAt : right.endAt;
  return startAt < endAt ? { startAt, endAt } : null;
}

function parseShift(value: unknown) {
  const row = timeMonkeyRecord(value);
  if (!Array.isArray(row.breaks) || !Array.isArray(row.employeeIds)) throw invalidTimeMonkeyData();
  const shift = interval(row);
  const breaks = row.breaks.map((entry) => {
    const pause = interval(timeMonkeyRecord(entry));
    if (pause.startAt < shift.startAt || pause.endAt > shift.endAt) throw invalidTimeMonkeyData();
    return pause;
  });
  return { ...shift, id: timeMonkeyId(row.id), weekplanId: timeMonkeyId(row.weekplanId), breaks, employeeIds: [...new Set(row.employeeIds.map(timeMonkeyId))].sort() };
}

const ABSENCE_STATUSES = new Set(["approved", "requested", "rejected", "cancellation_requested", "cancelled"]);

function parseAbsence(value: unknown) {
  const row = timeMonkeyRecord(value);
  if (row.type === "ProfessionalSchool") return null;
  if (typeof row.status !== "string" || !ABSENCE_STATUSES.has(row.status)) throw invalidTimeMonkeyData();
  if (row.status !== "approved") return null;
  if (!Array.isArray(row.halfDays)) throw invalidTimeMonkeyData();
  const absence = interval(row);
  const halfDays = row.halfDays.map((date) => {
    if (typeof date !== "string") throw invalidTimeMonkeyData();
    const affected = overlap(localDay(date), absence);
    if (!affected) throw invalidTimeMonkeyData();
    return affected;
  });
  return { ...absence, employeeId: timeMonkeyId(row.employeeId), halfDays };
}

export async function fetchTimeMonkeySchedule(client: ReturnType<typeof createTimeMonkeyClient>, request: PlanningProviderRequest) {
  const { startDate, endDate, practiceId, sourceId, resources } = request;
  const window = { startAt: localDay(startDate).startAt, endAt: localDay(endDate).endAt };
  const from = addDays(startDate, -1);
  if (endDate < startDate || endDate > addDays(from, 365)) throw invalidTimeMonkeyData();
  const [shifts, absenceResult] = await Promise.all([
    client.list("shifts", { from, to: endDate }, parseShift),
    client.list("absences", { from: startDate, to: endDate }, parseAbsence)
      .then((data) => ({ data, warning: null }))
      .catch((error: unknown) => ({ data: [], warning: error instanceof PlanningProviderError ? error.message : "TimeMonkey-Abwesenheiten konnten nicht geladen werden." })),
  ]);
  const people = new Map(resources.flatMap(({ externalResourceId, personId }) => personId ? [[externalResourceId, personId]] : []));
  const knownAbsences: ImpactWorkInterval[] = [];
  const uncertainAbsences: ImpactWorkInterval[] = [];
  for (const absence of absenceResult.data) {
    const personId = absence && people.get(absence.employeeId);
    if (!absence || !personId) continue;
    const halfDays = absence.halfDays.map((day) => ({ ...day, personId }));
    uncertainAbsences.push(...halfDays);
    knownAbsences.push(...subtractPlanningIntervals([{ personId, startAt: absence.startAt, endAt: absence.endAt }], halfDays));
  }
  const result: NormalizedPlanningShift[] = [];
  const seen = new Map<string, string>();
  for (const shift of shifts) {
    const payload = JSON.stringify(shift);
    if (seen.has(shift.id)) {
      if (seen.get(shift.id) !== payload) throw invalidTimeMonkeyData();
      continue;
    }
    seen.set(shift.id, payload);
    const clipped = overlap(shift, window);
    if (!clipped) continue;
    for (const personId of new Set(shift.employeeIds.map((id) => people.get(id)))) {
      if (!personId) continue;
      const blocks = [...shift.breaks.map((pause) => ({ ...pause, personId })), ...knownAbsences.filter((absence) => absence.personId === personId)];
      for (const piece of subtractPlanningIntervals([{ ...clipped, personId }], blocks)) {
        result.push({ ...piece, practiceId, sourceId, timeZone: PLANNING_TIME_ZONE, label: null,
          externalRef: JSON.stringify([shift.weekplanId, shift.id, personId]), occurrenceKey: piece.startAt,
          availabilityUnclear: Boolean(absenceResult.warning) || uncertainAbsences.some((absence) => absence.personId === personId && overlap(piece, absence)),
        });
      }
    }
  }
  return {
    shifts: result,
    resources: resources.map(({ externalResourceId }) => ({ externalResourceId, status: "incomplete" as const })),
    coverageUnproven: true,
    ...(absenceResult.warning ? { coverageNotice: `Verfügbarkeit unklar. ${absenceResult.warning}` } : {}),
  };
}