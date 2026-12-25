import { addDays, getDateKeyWeekday, localDateTimeToInstant, PLANNING_TIME_ZONE } from "./dates";
import type { PlanningPerson, PlanningShift } from "./types";

export const SAMPLE_PEOPLE: PlanningPerson[] = [
  { id: "person-lena", name: "Lena Hartmann", initials: "LH", color: "#246b8e", position: 0, accountId: null },
  { id: "person-jonas", name: "Jonas Richter", initials: "JR", color: "#28766d", position: 1, accountId: null },
  { id: "person-aylin", name: "Aylin Demir", initials: "AD", color: "#a65351", position: 2, accountId: null },
  { id: "person-weber", name: "Dr. Weber", initials: "W", color: "#66558a", position: 3, accountId: null },
  { id: "person-yilmaz", name: "Dr. Yilmaz", initials: "Y", color: "#8a641e", position: 4, accountId: null },
  { id: "person-nele", name: "Nele Fischer", initials: "NF", color: "#496f3a", position: 5, accountId: null },
  { id: "person-tom", name: "Tom Berger", initials: "TB", color: "#a14f76", position: 6, accountId: null },
  { id: "person-kim", name: "Kim Seidel", initials: "KS", color: "#526779", position: 7, accountId: null },
];

type ShiftPattern = { personId: string; start: string; end: string };

const WEEKLY_PATTERN: ShiftPattern[][] = [
  [
    { personId: "person-lena", start: "07:00", end: "13:00" },
    { personId: "person-nele", start: "07:00", end: "12:30" },
    { personId: "person-weber", start: "08:00", end: "12:30" },
    { personId: "person-jonas", start: "08:00", end: "12:00" },
    { personId: "person-jonas", start: "15:00", end: "18:00" },
    { personId: "person-kim", start: "09:00", end: "15:00" },
    { personId: "person-yilmaz", start: "13:00", end: "18:00" },
    { personId: "person-tom", start: "12:30", end: "17:30" },
  ],
  [
    { personId: "person-lena", start: "07:30", end: "13:00" },
    { personId: "person-nele", start: "07:30", end: "12:30" },
    { personId: "person-weber", start: "08:00", end: "13:00" },
    { personId: "person-aylin", start: "08:00", end: "12:00" },
    { personId: "person-aylin", start: "14:30", end: "18:00" },
    { personId: "person-kim", start: "09:00", end: "13:00" },
    { personId: "person-yilmaz", start: "13:00", end: "18:00" },
    { personId: "person-tom", start: "13:00", end: "18:00" },
  ],
  [
    { personId: "person-lena", start: "07:00", end: "13:00" },
    { personId: "person-nele", start: "08:00", end: "13:00" },
    { personId: "person-weber", start: "08:00", end: "12:00" },
    { personId: "person-jonas", start: "08:00", end: "12:30" },
    { personId: "person-kim", start: "09:00", end: "15:00" },
    { personId: "person-yilmaz", start: "13:00", end: "18:00" },
    { personId: "person-tom", start: "13:00", end: "17:00" },
  ],
  [
    { personId: "person-aylin", start: "07:30", end: "11:30" },
    { personId: "person-weber", start: "09:00", end: "13:00" },
    { personId: "person-lena", start: "10:00", end: "15:00" },
    { personId: "person-nele", start: "10:00", end: "15:00" },
    { personId: "person-kim", start: "10:00", end: "14:00" },
    { personId: "person-jonas", start: "12:00", end: "18:00" },
    { personId: "person-yilmaz", start: "13:00", end: "18:00" },
  ],
  [
    { personId: "person-lena", start: "07:30", end: "13:00" },
    { personId: "person-nele", start: "07:30", end: "13:00" },
    { personId: "person-weber", start: "08:00", end: "13:00" },
    { personId: "person-aylin", start: "08:00", end: "12:00" },
    { personId: "person-kim", start: "08:00", end: "12:00" },
    { personId: "person-yilmaz", start: "14:00", end: "18:00" },
    { personId: "person-tom", start: "13:00", end: "17:00" },
  ],
  [
    { personId: "person-jonas", start: "08:00", end: "12:00" },
    { personId: "person-weber", start: "08:00", end: "12:00" },
    { personId: "person-nele", start: "08:00", end: "12:00" },
  ],
  [],
];

export function getSyntheticShiftsForRange(
  startDate: string,
  endDate: string,
): PlanningShift[] {
  const shifts: PlanningShift[] = [];
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    const weekday = (getDateKeyWeekday(date) + 6) % 7;
    for (const [index, pattern] of WEEKLY_PATTERN[weekday].entries()) {
      const nextDay = pattern.end <= pattern.start ? addDays(date, 1) : date;
      shifts.push({
        id: `${date}-${pattern.personId}-${index}`,
        sourceId: "demo",
        personId: pattern.personId,
        startAt: localDateTimeToInstant(date, pattern.start),
        endAt: localDateTimeToInstant(nextDay, pattern.end),
        timeZone: PLANNING_TIME_ZONE,
        label: null,
        startDate: date,
        startTime: pattern.start,
        endDate: nextDay,
        endTime: pattern.end,
      });
    }
  }
  return shifts;
}