import { addDays, localDateTimeToInstant } from "./dates";
import type { ImpactWork, ImpactWorkInterval } from "./impactAnalysis";
import { isPlanningCoverage, validDateKey, type OrganizationPlanWorkloadBaseline } from "./organizationPlanSnapshot";
import type { PlanningDataResult } from "./types";

type Range = { start: number; end: number };
type WorkplacePeriod = OrganizationPlanWorkloadBaseline["period"];
type Limitation = "unmapped" | "incomplete" | "unknown" | "assignment_changed" | "outside_period" | "partial_period";
type Comparison = {
  reason?: "no_baseline" | "historical" | "pending" | "not_connected" | "authorization" | "error" | "unknown" | "source_changed" | "zone_changed" | "outside_period";
  people: { personId: string; limitation: Limitation; window?: ImpactWorkInterval }[];
  removed: ImpactWorkInterval[];
  added: ImpactWorkInterval[];
  work?: { before: ImpactWork; after: ImpactWork };
};

export function comparePlanningWorkload(baseline: OrganizationPlanWorkloadBaseline | null, current: PlanningDataResult | null, planPeriod: WorkplacePeriod, personIds: readonly string[]): Comparison {
  const empty: Comparison = { people: [], removed: [], added: [] };
  if (current?.status === "demo" || current?.status === "not_configured") return { ...empty, reason: "not_connected" };
  if (current?.status === "authorization_error") return { ...empty, reason: "authorization" };
  if (current?.status === "error") return { ...empty, reason: "error" };
  if (!baseline) return { ...empty, reason: "no_baseline" };
  if (!current) return { ...empty, reason: "pending" };
  if (baseline.baselineVersion !== 2) return { ...empty, reason: "historical" };
  if (current.sourceId !== baseline.source.id || current.provider !== baseline.source.provider) return { ...empty, reason: "source_changed" };
  if (!current.period || !isPlanningCoverage(current.coverage)) return { ...empty, reason: current.status === "incomplete" ? undefined : "unknown",
    people: current.status === "incomplete" ? personIds.map((personId) => ({ personId, limitation: "incomplete" })) : [] };
  if (current.coverage.sourceKey !== baseline.coverage.sourceKey) return { ...empty, reason: "source_changed" };
  if (current.period.timeZone !== baseline.period.timeZone || current.period.timeZone !== planPeriod.timeZone) return { ...empty, reason: "zone_changed" };
  const plan = rangeFor(planPeriod);
  const priorPeriod = rangeFor(baseline.period);
  const recentPeriod = rangeFor(current.period);
  if (!plan || !priorPeriod || !recentPeriod) return { ...empty, reason: "unknown" };
  const common = intersection(plan, priorPeriod, recentPeriod);
  if (!common) return { ...empty, reason: "outside_period" };
  const oldProof = new Map(baseline.coverage.people.map((person) => [person.personId, person]));
  const newProof = new Map(current.coverage.people.map((person) => [person.personId, person]));
  const coverage: ImpactWorkInterval[] = [];
  const before: ImpactWorkInterval[] = [];
  const after: ImpactWorkInterval[] = [];
  const recorded = byPerson(baseline.intervals);
  const fetched = byPerson(current.shifts);
  for (const personId of new Set(personIds)) {
    const old = oldProof.get(personId);
    const recent = newProof.get(personId);
    const note = (limitation: Limitation) => empty.people.push({ personId, limitation });
    if (old?.status !== "complete" || recent?.status !== "complete") {
      note(old?.status === "incomplete" || recent?.status === "incomplete" ? "incomplete" : old?.status === "unmapped" || recent?.status === "unmapped" ? "unmapped" : "unknown");
      continue;
    }
    if (old.assignmentKey !== recent.assignmentKey) { note("assignment_changed"); continue; }
    const window = intersection(common, toRange(old), toRange(recent));
    if (!window) { note("outside_period"); continue; }
    const originalIntervals = recorded.get(personId) ?? [];
    const updatedIntervals = fetched.get(personId) ?? [];
    if (updatedIntervals.some(({ sourceId }) => sourceId !== current.sourceId) || [...originalIntervals, ...updatedIntervals].some((entry) => {
      const { start, end } = toRange(entry);
      return !(start < end);
    })) { note("unknown"); continue; }
    const original = normalize(originalIntervals, window);
    const updated = normalize(updatedIntervals, window);
    const proven = toInterval(personId, window);
    if (window.start !== plan.start || window.end !== plan.end) empty.people.push({ personId, limitation: "partial_period", window: proven });
    coverage.push(proven);
    before.push(...original.map((entry) => toInterval(personId, entry)));
    after.push(...updated.map((entry) => toInterval(personId, entry)));
    empty.removed.push(...subtract(original, updated).map((entry) => toInterval(personId, entry)));
    empty.added.push(...subtract(updated, original).map((entry) => toInterval(personId, entry)));
  }
  return { ...empty, ...(coverage.length ? { work: { before: { intervals: before, personCoverage: coverage }, after: { intervals: after, personCoverage: coverage } } }
    : empty.people.length ? {} : { reason: "unknown" }) };
}

function rangeFor(period: WorkplacePeriod): Range | null {
  if (!validDateKey(period.startDate) || !validDateKey(period.endDate) || period.startDate > period.endDate) return null;
  try {
    return toRange({ startAt: localDateTimeToInstant(period.startDate, "00:00", period.timeZone),
      endAt: localDateTimeToInstant(addDays(period.endDate, 1), "00:00", period.timeZone) });
  } catch { return null; }
}

const toRange = ({ startAt, endAt }: { startAt: string; endAt: string }): Range => ({ start: Date.parse(startAt), end: Date.parse(endAt) });
const toInterval = (personId: string, { start, end }: Range): ImpactWorkInterval => ({ personId, startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() });

function intersection(...ranges: Range[]): Range | null {
  const start = Math.max(...ranges.map((entry) => entry.start));
  const end = Math.min(...ranges.map((entry) => entry.end));
  return start < end ? { start, end } : null;
}

function byPerson<Interval extends ImpactWorkInterval>(intervals: readonly Interval[]): Map<string, Interval[]> {
  const result = new Map<string, Interval[]>();
  for (const interval of intervals) {
    const entries = result.get(interval.personId);
    if (entries) entries.push(interval);
    else result.set(interval.personId, [interval]);
  }
  return result;
}

function normalize(intervals: readonly ImpactWorkInterval[], window: Range): Range[] {
  const sorted = intervals.map((entry) => intersection(toRange(entry), window))
    .filter((entry): entry is Range => entry !== null).sort((left, right) => left.start - right.start);
  const result: Range[] = [];
  for (const entry of sorted) {
    const last = result.at(-1);
    if (last && entry.start <= last.end) last.end = Math.max(last.end, entry.end);
    else result.push(entry);
  }
  return result;
}

function subtract(original: Range[], other: Range[]): Range[] {
  const result: Range[] = [];
  let index = 0;
  for (const { start, end } of original) {
    let cursor = start;
    while (index < other.length && other[index].end <= cursor) index++;
    for (; index < other.length && other[index].start < end; index++) {
      const overlap = other[index];
      if (overlap.start > cursor) result.push({ start: cursor, end: overlap.start });
      cursor = Math.max(cursor, overlap.end);
      if (cursor >= end) break;
    }
    if (cursor < end) result.push({ start: cursor, end });
  }
  return result;
}

export function subtractPlanningIntervals(original: readonly ImpactWorkInterval[], other: readonly ImpactWorkInterval[]): ImpactWorkInterval[] {
  const updated = byPerson(other);
  const window = { start: -Infinity, end: Infinity };
  return [...byPerson(original)].flatMap(([personId, intervals]) =>
    subtract(normalize(intervals, window), normalize(updated.get(personId) ?? [], window)).map((range) => toInterval(personId, range)));
}