import { addDays, dateTimeInTimeZone, formatPlanningDate, getDateKeyWeekday, getWeekDateKeys } from "./dates";
import type { OrganizationPlanRegularStaffing, OrganizationPlanSnapshot } from "./organizationPlanSnapshot";
import { snapshotFunctionSuitabilityDetails } from "./impactAnalysis";
import type { PlanningDataResult, PlanningShift } from "./types";

export type RegularStaffingAssignmentInput = {
  id: string;
  sourceShiftId: string;
  functionId: string;
  personId: string;
  startAt: string;
  endAt: string;
};

export function staffingFunctionOptions(snapshot: OrganizationPlanSnapshot) {
  const dated = snapshot.groups.flatMap((group) => {
    const date = formatPlanningDate(group.date, { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
    return group.functions.map((fn) => ({ fn, group, label: `${date} · ${group.name} · ${fn.title}` }));
  }).sort((left, right) => left.group.date.localeCompare(right.group.date) ||
    (left.fn.staffingRequirement?.startMinuteOfDay ?? left.group.startMinuteOfDay ?? 1440) -
    (right.fn.staffingRequirement?.startMinuteOfDay ?? right.group.startMinuteOfDay ?? 1440) ||
    left.group.sortOrder - right.group.sortOrder || left.fn.sortOrder - right.fn.sortOrder);
  return [...dated, ...snapshot.ungroupedFunctions.map((fn) => ({ fn, group: undefined, label: fn.title }))];
}

export function staffingFunctionSuitabilityDetails(snapshot: OrganizationPlanSnapshot, option: ReturnType<typeof staffingFunctionOptions>[number],
  entry: RegularStaffingAssignmentInput, zone: string) {
  const start = Date.parse(entry.startAt);
  const end = Date.parse(entry.endAt);
  if (!(start < end)) return { status: "unknown" as const, excluded: [], tasks: [] };
  const { date, time } = dateTimeInTimeZone(entry.startAt, zone);
  const minute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const taskDate = option.group?.startMinuteOfDay != null && option.group.endMinuteOfDay != null &&
    option.group.endMinuteOfDay < option.group.startMinuteOfDay && minute <= option.group.endMinuteOfDay
    ? addDays(date, -1) : date;
  return snapshotFunctionSuitabilityDetails(snapshot, option.fn, option.group, entry.personId, { start, end }, taskDate, zone);
}

export function staffingFunctionSuitability(...args: Parameters<typeof staffingFunctionSuitabilityDetails>) {
  return staffingFunctionSuitabilityDetails(...args).status;
}

export function isUsableTimeMonkeyWeek(value: PlanningDataResult | null | undefined): value is PlanningDataResult & {
  provider: "TIMEMONKEY";
  sourceId: string;
  period: NonNullable<PlanningDataResult["period"]>;
  retrievedAt: string;
  coverageUnproven: true;
} {
  if (!value || typeof value !== "object" || value.provider !== "TIMEMONKEY" || typeof value.sourceId !== "string" ||
    !value.sourceId || typeof value.retrievedAt !== "string" || !value.period || typeof value.period.startDate !== "string" ||
    typeof value.period.endDate !== "string" || typeof value.period.timeZone !== "string" || !Array.isArray(value.people) ||
    !Array.isArray(value.shifts) || value.status !== "incomplete" || value.coverageUnproven !== true || value.shifts.length === 0) return false;
  const dates = getWeekDateKeys(value.period.startDate);
  return dates[0] === value.period.startDate && dates[6] === value.period.endDate && addDays(dates[0], 6) === value.period.endDate &&
    value.shifts.every((shift) => shift.sourceId === value.sourceId);
}

export function timeMonkeyWeekSignature(value: PlanningDataResult): string {
  return JSON.stringify({
    provider: value.provider,
    sourceId: value.sourceId,
    period: value.period,
    coverageUnproven: value.coverageUnproven === true,
    coverage: value.coverage ?? null,
    shifts: [...value.shifts].map(({ id, sourceId, personId, startAt, endAt, timeZone, availabilityUnclear }) => ({
      id, sourceId, personId, startAt, endAt, timeZone, availabilityUnclear: availabilityUnclear === true,
    })).sort((left, right) => left.id.localeCompare(right.id)),
  });
}

export function createRegularStaffingSnapshot(input: {
  wishPlanId: string;
  wishPlanVersion: number;
  confirmedBy: string;
  schedule: PlanningDataResult & { provider: "TIMEMONKEY"; sourceId: string; period: NonNullable<PlanningDataResult["period"]>; retrievedAt: string; coverageUnproven: true };
  assignments: RegularStaffingAssignmentInput[];
  functionIds: ReadonlySet<string>;
  plan?: OrganizationPlanSnapshot;
  onInvalid?: (message: string) => void;
}): OrganizationPlanRegularStaffing | null {
  if (!isUsableTimeMonkeyWeek(input.schedule)) return null;
  const assignments = validateRegularStaffingAssignments({
    period: input.schedule.period,
    shifts: input.schedule.shifts,
    assignments: input.assignments,
    functionIds: input.functionIds,
    plan: input.plan,
    onInvalid: input.onInvalid,
  });
  if (!assignments) return null;
  return {
    version: 1,
    sourceWishPlanId: input.wishPlanId,
    sourceWishPlanVersion: input.wishPlanVersion,
    confirmedBy: input.confirmedBy,
    confirmedAt: new Date().toISOString(),
    source: {
      provider: "TIMEMONKEY",
      id: input.schedule.sourceId,
      capturedAt: input.schedule.retrievedAt,
      period: input.schedule.period,
      coverageUnproven: true,
      ...(input.schedule.coverage ? { coverage: input.schedule.coverage } : {}),
    },
    people: input.schedule.people.map(({ id, name, initials, color }) => ({ id, name, initials, color })),
    shifts: input.schedule.shifts.map(({ id, personId, startAt, endAt, timeZone, availabilityUnclear }) => ({
      id, personId, startAt, endAt, timeZone, ...(availabilityUnclear ? { availabilityUnclear: true as const } : {}),
    })),
    assignments,
  };
}

export function validateRegularStaffingAssignments(input: {
  period: NonNullable<PlanningDataResult["period"]>;
  shifts: PlanningShift[] | OrganizationPlanRegularStaffing["shifts"];
  assignments: RegularStaffingAssignmentInput[];
  functionIds: ReadonlySet<string>;
  plan?: OrganizationPlanSnapshot;
  onInvalid?: (message: string) => void;
}): OrganizationPlanRegularStaffing["assignments"] | null {
  const start = Date.parse(`${input.period.startDate}T00:00:00Z`);
  const shifts = new Map(input.shifts.map((shift) => [shift.id, shift]));
  const ids = new Set<string>();
  const occupied = new Map<string, { entry: RegularStaffingAssignmentInput; retained: boolean }[]>();
  const prior = new Map(input.plan?.regularStaffing?.assignments.map((entry) => [entry.id, entry]));
  const options = new Map(input.plan && staffingFunctionOptions(input.plan).map((option) => [option.fn.id, option]));
  const assignments: OrganizationPlanRegularStaffing["assignments"] = [];
  const fail = (reason: string) => {
    input.onInvalid?.(`Zugeordneter Abschnitt ${assignments.length + 1}: ${reason}`);
    return null;
  };
  for (const entry of input.assignments) {
    const shift = shifts.get(entry.sourceShiftId);
    if (!isShortId(entry.id) || ids.has(entry.id)) return fail("Die Abschnittskennung ist ungültig oder doppelt. Bitte teilen Sie die Schicht erneut auf.");
    if (!shift || shift.personId !== entry.personId) return fail("Die ausgewählte Person passt nicht zur TimeMonkey-Schicht.");
    if (!input.functionIds.has(entry.functionId)) return fail("Die Funktion gehört nicht zur gewählten Wunschorganisation.");
    if (!isCanonicalMinute(entry.startAt) || !isCanonicalMinute(entry.endAt) || entry.startAt < shift.startAt || entry.endAt > shift.endAt ||
      entry.startAt >= entry.endAt || shift.timeZone !== input.period.timeZone) return fail("Beginn und Ende müssen minutengenau innerhalb derselben TimeMonkey-Schicht liegen.");
    const startMinuteOfWeek = minuteOfWeek(entry.startAt, input.period.startDate, start, input.period.timeZone);
    const endMinuteOfWeek = minuteOfWeek(entry.endAt, input.period.startDate, start, input.period.timeZone);
    if (startMinuteOfWeek === null || endMinuteOfWeek === null || startMinuteOfWeek < 0 || endMinuteOfWeek > 10_080 || startMinuteOfWeek >= endMinuteOfWeek) return fail("Die Zeiten liegen außerhalb der Referenzwoche oder sind zeitlich nicht eindeutig.");
    const original = prior.get(entry.id);
    const retained = original?.personId === entry.personId && original.sourceShiftId === entry.sourceShiftId &&
      original.functionId === entry.functionId && original.startAt === entry.startAt && original.endAt === entry.endAt;
    const option = options.get(entry.functionId);
    if (!retained && shift.availabilityUnclear) return fail("Die Verfügbarkeit für diesen Abschnitt ist nicht bestätigt.");
    if (!retained && input.plan && (!option || staffingFunctionSuitability(input.plan, option, entry, input.period.timeZone) !== "included")) return fail("Die fachliche Eignung für diese Funktion und Zeit ist nicht bestätigt.");
    const ranges = occupied.get(entry.personId) ?? [];
    if (ranges.some(({ entry: other, retained: otherRetained }) => entry.startAt < other.endAt && entry.endAt > other.startAt &&
      (entry.sourceShiftId === other.sourceShiftId || entry.functionId !== other.functionId && !(retained && otherRetained)))) return fail("Die Person ist in diesem Zeitraum bereits zugeteilt.");
    ranges.push({ entry, retained });
    occupied.set(entry.personId, ranges);
    ids.add(entry.id);
    assignments.push({ ...entry, startMinuteOfWeek, endMinuteOfWeek });
  }
  return assignments;
}

export function regularStaffingAssignmentInput(value: unknown, onInvalid?: (message: string) => void): RegularStaffingAssignmentInput[] | null {
  if (!Array.isArray(value) || value.length > 20_000) {
    onInvalid?.("Die Liste der zugeordneten Abschnitte fehlt oder ist zu groß.");
    return null;
  }
  const result: RegularStaffingAssignmentInput[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !isShortId(entry.id) || !isShortId(entry.sourceShiftId) || !isShortId(entry.functionId) ||
      !isShortId(entry.personId) || typeof entry.startAt !== "string" || typeof entry.endAt !== "string") {
      const reason = isRecord(entry) && !isShortId(entry.id)
        ? "Die Abschnittskennung fehlt oder ist zu lang. Bitte teilen Sie die Schicht erneut auf."
        : "Schicht, Funktion, Person oder Zeitangaben fehlen oder sind ungültig.";
      onInvalid?.(`Zugeordneter Abschnitt ${result.length + 1}: ${reason}`);
      return null;
    }
    result.push({ id: entry.id, sourceShiftId: entry.sourceShiftId, functionId: entry.functionId,
      personId: entry.personId, startAt: entry.startAt, endAt: entry.endAt });
  }
  return result;
}

export function regularStaffingAssignmentStart(shift: PlanningShift, periodStart: string): number | null {
  const minute = minuteOfWeek(shift.startAt, periodStart, Date.parse(`${periodStart}T00:00:00Z`), shift.timeZone);
  return minute !== null && minute >= 0 && minute < 10_080 ? minute : null;
}

export function compareRegularStaffingWeek(
  baseline: OrganizationPlanRegularStaffing,
  current: PlanningDataResult | null,
): { additional: { personId: string; startMinuteOfWeek: number; endMinuteOfWeek: number }[]; missing: { personId: string; startMinuteOfWeek: number; endMinuteOfWeek: number }[]; coverageUnproven: boolean } | null {
  if (!current || current.provider !== baseline.source.provider || current.sourceId !== baseline.source.id || !current.period ||
    current.period.timeZone !== baseline.source.period.timeZone || !["complete", "empty", "incomplete"].includes(current.status)) return null;
  const week = getWeekDateKeys(current.period.startDate);
  if (week[0] !== current.period.startDate || week[6] !== current.period.endDate) return null;
  const baselineIntervals = staffingWeekIntervals(baseline.shifts, baseline.source.period.startDate, baseline.source.period.timeZone);
  const currentIntervals = staffingWeekIntervals(current.shifts.filter(({ availabilityUnclear }) => !availabilityUnclear),
    current.period.startDate, current.period.timeZone);
  if (!baselineIntervals || !currentIntervals) return null;
  const baselineKeys = new Set(baselineIntervals.map(intervalKey));
  const currentKeys = new Set(currentIntervals.map(intervalKey));
  const coverageUnproven = baseline.source.coverageUnproven || current.coverageUnproven === true || current.status !== "complete" && current.status !== "empty";
  return {
    additional: currentIntervals.filter((entry) => !baselineKeys.has(intervalKey(entry))),
    missing: coverageUnproven ? [] : baselineIntervals.filter((entry) => !currentKeys.has(intervalKey(entry))),
    coverageUnproven,
  };
}

function staffingWeekIntervals(shifts: readonly { personId: string; startAt: string; endAt: string; timeZone: string }[], periodStart: string, timeZone: string) {
  const start = Date.parse(`${periodStart}T00:00:00Z`);
  const result: { personId: string; startMinuteOfWeek: number; endMinuteOfWeek: number }[] = [];
  for (const shift of shifts) {
    const startMinuteOfWeek = minuteOfWeek(shift.startAt, periodStart, start, timeZone);
    const endMinuteOfWeek = minuteOfWeek(shift.endAt, periodStart, start, timeZone);
    if (startMinuteOfWeek === null || endMinuteOfWeek === null || startMinuteOfWeek >= endMinuteOfWeek) return null;
    result.push({ personId: shift.personId, startMinuteOfWeek, endMinuteOfWeek });
  }
  return result;
}

function intervalKey(interval: { personId: string; startMinuteOfWeek: number; endMinuteOfWeek: number }): string {
  return `${interval.personId}:${interval.startMinuteOfWeek}:${interval.endMinuteOfWeek}`;
}

function minuteOfWeek(value: string, periodStart: string, start: number, timeZone: string): number | null {
  if (!isCanonicalMinute(value)) return null;
  const local = dateTimeInTimeZone(value, timeZone);
  const dayOffset = (Date.parse(`${local.date}T00:00:00Z`) - start) / 86_400_000;
  if (!Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset > 7) return null;
  if (dayOffset === 7) return local.time === "00:00" ? 10_080 : null;
  const weekday = (getDateKeyWeekday(local.date) + 6) % 7;
  const periodWeekday = (getDateKeyWeekday(periodStart) + 6) % 7;
  const localMinute = Number(local.time.slice(0, 2)) * 60 + Number(local.time.slice(3, 5));
  return (weekday - periodWeekday + 7) % 7 * 1440 + localMinute;
}

function isCanonicalMinute(value: string): boolean {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
}

function isShortId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 191;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
