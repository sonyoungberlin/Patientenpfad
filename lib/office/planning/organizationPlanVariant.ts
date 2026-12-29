import { addDays, dateTimeInTimeZone, localDateTimeToInstant } from "./dates";
import type { ImpactWork, ImpactWorkInterval } from "./impactAnalysis";
import type { PlanningDataResult } from "./types";
import { subtractPlanningIntervals } from "./workloadComparison";
import { validDateKey } from "./organizationPlanSnapshot";

type Period = { startDate: string; endDate: string; timeZone: string };

export function variantWorkFromSchedule(schedule: PlanningDataResult | null, period: Period): ImpactWork | undefined {
    if (!schedule?.provider || !schedule.sourceId || !["complete", "empty", "incomplete"].includes(schedule.status) ||
      schedule.period?.startDate !== period.startDate || schedule.period.endDate !== period.endDate ||
      schedule.period.timeZone !== period.timeZone || schedule.shifts.some(({ sourceId }) => sourceId !== schedule.sourceId)) return undefined;
  return {
    intervals: schedule.shifts.flatMap(({ personId, startAt, endAt, availabilityUnclear }) => availabilityUnclear ? [] : [{ personId, startAt, endAt }]),
    personCoverage: schedule.coverage?.people.flatMap((person) => person.status === "complete"
      ? [{ personId: person.personId, startAt: person.startAt, endAt: person.endAt }] : []),
  };
}

export function variantWork(base: ImpactWork | undefined, intervals: readonly ImpactWorkInterval[]): ImpactWork {
  return { ...base, intervals, assumedNotPlanned: subtractPlanningIntervals(base?.intervals ?? [], intervals) };
}

export function removePersonFromPeriod(intervals: readonly ImpactWorkInterval[], personId: string, startDate: string, endDate: string, timeZone: string): ImpactWorkInterval[] {
  return assumePersonAbsent({ intervals }, personId, startDate, endDate, timeZone).intervals.slice();
}

export function assumePersonAbsent(work: ImpactWork | undefined, personId: string, startDate: string, endDate: string, timeZone: string): ImpactWork {
  const intervals = work?.intervals ?? [];
  if (!personId || !validDateKey(startDate) || !validDateKey(endDate) || endDate < startDate) return { ...work, intervals };
  try {
    const absence = {
      personId,
      startAt: localDateTimeToInstant(startDate, "00:00", timeZone),
      endAt: localDateTimeToInstant(addDays(endDate, 1), "00:00", timeZone),
    };
    return { ...work, intervals: subtractPlanningIntervals(intervals, [absence]), assumedNotPlanned: [...(work?.assumedNotPlanned ?? []), absence] };
  } catch {
    return { ...work, intervals };
  }
}

export function variantLocalChoices(value: string, timeZone: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return [];
  const [date, time] = value.split("T");
  try {
    const anchor = Date.parse(localDateTimeToInstant(date, time, timeZone));
    const offsetAt = (timestamp: number) => {
      const local = dateTimeInTimeZone(new Date(timestamp).toISOString(), timeZone);
      return Date.parse(`${local.date}T${local.time}:00Z`) - timestamp;
    };
    return [...new Set([anchor - 86_400_000, anchor, anchor + 86_400_000].map((timestamp) => anchor + offsetAt(anchor) - offsetAt(timestamp)))].sort((left, right) => left - right)
      .map((timestamp) => new Date(timestamp).toISOString())
      .filter((timestamp) => {
        const local = dateTimeInTimeZone(timestamp, timeZone);
        return local.date === date && local.time === time;
      });
  } catch {
    return [];
  }
}