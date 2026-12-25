import { getPlanningDataForRange } from "./data";
import { PLANNING_TIME_ZONE } from "./dates";
import type { OrganizationPlanWorkloadBaseline } from "./organizationPlanSnapshot";
import { validDateKey } from "./organizationPlanSnapshot";

type BaselineCaptureResult = {
  baseline: OrganizationPlanWorkloadBaseline | null;
  warning?: string;
};

export async function captureOrganizationPlanWorkloadBaseline(
  practiceId: string,
  startDate: string,
  endDate: string,
): Promise<BaselineCaptureResult> {
  if (!validateBaselinePeriod(startDate, endDate)) {
    return { baseline: null, warning: "Der Zeitraum der Baseline ist ungültig. Der Organisationsplan wurde ohne neue Baseline gespeichert." };
  }
  try {
    const result = await getPlanningDataForRange(practiceId, startDate, endDate);
    if ((result.status !== "complete" && result.status !== "empty") || !result.provider || !result.sourceId) {
      return { baseline: null, warning: result.error ?? "Der externe Schichtplan konnte nicht vollständig bestätigt werden. Der Organisationsplan wurde ohne neue Baseline gespeichert." };
    }
    if ((result.status === "empty" && result.shifts.length > 0) ||
      (result.status === "complete" && result.shifts.length === 0) || result.shifts.length > 2000) {
      return { baseline: null, warning: "Der Schichtplanabruf lieferte keinen konsistenten vollständigen Stand. Der Organisationsplan wurde ohne neue Baseline gespeichert." };
    }

    const people = new Map(result.people.map((person) => [person.id, person.name]));
    const intervals: OrganizationPlanWorkloadBaseline["intervals"] = [];
    for (const shift of result.shifts) {
      const personName = people.get(shift.personId);
      if (shift.sourceId !== result.sourceId || !personName || !isCanonicalInstant(shift.startAt) ||
        !isCanonicalInstant(shift.endAt) || shift.endAt <= shift.startAt || !validTimeZone(shift.timeZone)) {
        return { baseline: null, warning: "Der Schichtplan enthält nicht vergleichbare Intervalle. Der Organisationsplan wurde ohne neue Baseline gespeichert." };
      }
      intervals.push({
        personId: shift.personId,
        personName,
        startAt: shift.startAt,
        endAt: shift.endAt,
        timeZone: shift.timeZone,
      });
    }
    intervals.sort((left, right) => left.personId.localeCompare(right.personId) || left.startAt.localeCompare(right.startAt) || left.endAt.localeCompare(right.endAt));
    return {
      baseline: {
        baselineVersion: 1,
        completeness: "complete",
        capturedAt: new Date().toISOString(),
        source: { provider: result.provider, id: result.sourceId },
        period: { startDate, endDate, timeZone: PLANNING_TIME_ZONE },
        intervals,
      },
    };
  } catch {
    return { baseline: null, warning: "Der externe Schichtplan konnte nicht abgerufen werden. Der Organisationsplan wurde ohne neue Baseline gespeichert." };
  }
}

function isCanonicalInstant(value: string): boolean {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value.length <= 100;
  } catch {
    return false;
  }
}

export function validateBaselinePeriod(startDate: string, endDate: string): boolean {
  if (!validDateKey(startDate) || !validDateKey(endDate) || endDate < startDate) return false;
  return (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000 <= 6;
}
