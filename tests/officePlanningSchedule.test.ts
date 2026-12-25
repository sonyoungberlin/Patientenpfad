import {
  addDays,
  getIsoWeekNumber,
  getTodayDateInTimeZone,
  getWeekDateKeys,
  localDateTimeToInstant,
  PLANNING_TIME_ZONE,
} from "@/lib/office/planning/dates";
import { getSyntheticShiftsForRange, SAMPLE_PEOPLE } from "@/lib/office/planning/sampleData";
import {
  countPeopleAtMinute,
  getDayStaffingSummary,
  getShiftSegmentsForDate,
  layoutShiftLanes,
} from "@/lib/office/planning/schedule";
import type { PlanningShift } from "@/lib/office/planning/types";

function planningShift(
  id: string,
  personId: string,
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): PlanningShift {
  return {
    id,
    sourceId: "test-source",
    personId,
    startAt: localDateTimeToInstant(startDate, startTime),
    endAt: localDateTimeToInstant(endDate, endTime),
    timeZone: PLANNING_TIME_ZONE,
    label: null,
    startDate,
    startTime,
    endDate,
    endTime,
  };
}

describe("Office-Planung: Beispieldaten und Besetzung", () => {
  it("behält eine feste Personenreihenfolge unabhängig von Schichtzeiten", () => {
    const people = [...SAMPLE_PEOPLE].sort((a, b) => a.position - b.position);
    const shifts = getSyntheticShiftsForRange("2026-12-28", "2026-12-28");

    expect(people.map((person) => person.id)).toEqual([
      "person-lena",
      "person-jonas",
      "person-aylin",
      "person-weber",
      "person-yilmaz",
      "person-nele",
      "person-tom",
      "person-kim",
    ]);
    expect(shifts.some((shift) => shift.personId === "person-aylin")).toBe(false);
    expect(people).toHaveLength(8);
  });

  it("enthält geteilte Schichten und zeigt den schwächer besetzten Donnerstag neutral", () => {
    const monday = getSyntheticShiftsForRange("2026-12-28", "2026-12-28");
    const thursday = getSyntheticShiftsForRange("2026-12-31", "2026-12-31");

    expect(monday.filter((shift) => shift.personId === "person-jonas")).toHaveLength(2);
    expect(countPeopleAtMinute(monday, "2026-12-28", 8 * 60 + 30)).toBe(4);
    expect(countPeopleAtMinute(thursday, "2026-12-31", 8 * 60)).toBe(1);
    expect(countPeopleAtMinute(monday, "2026-12-28", 8 * 60)).toBeGreaterThan(
      countPeopleAtMinute(thursday, "2026-12-31", 8 * 60),
    );
  });

  it("weist überlappende Schichten innerhalb einer Personenspalte getrennte Lanes zu", () => {
    const segments = getShiftSegmentsForDate(
      [
        planningShift("a", "one", "2026-05-04", "08:00", "2026-05-04", "12:00"),
        planningShift("b", "one", "2026-05-04", "09:00", "2026-05-04", "11:00"),
        planningShift("c", "two", "2026-05-04", "09:00", "2026-05-04", "11:00"),
      ],
      "2026-05-04",
    );
    const lanes = layoutShiftLanes(segments);

    expect(lanes.find((lane) => lane.shift.id === "a")).toMatchObject({ lane: 0, laneCount: 2 });
    expect(lanes.find((lane) => lane.shift.id === "b")).toMatchObject({ lane: 1, laneCount: 2 });
    expect(lanes.find((lane) => lane.shift.id === "c")).toMatchObject({ lane: 0, laneCount: 1 });
  });

  it("zählt gleichzeitig eingeplante Personen statt überlappender Schichtblöcke", () => {
    const shifts: PlanningShift[] = [
      planningShift("a", "one", "2026-05-04", "08:00", "2026-05-04", "11:00"),
      planningShift("b", "one", "2026-05-04", "09:00", "2026-05-04", "10:00"),
      planningShift("c", "two", "2026-05-04", "09:00", "2026-05-04", "10:00"),
    ];

    expect(countPeopleAtMinute(shifts, "2026-05-04", 9 * 60 + 15)).toBe(2);
    expect(countPeopleAtMinute(shifts, "2026-05-04", 11 * 60)).toBe(0);
  });

  it("teilt eine Schicht über Mitternacht korrekt auf beide Kalendertage", () => {
    const shifts: PlanningShift[] = [
      planningShift("night", "one", "2026-05-04", "22:30", "2026-05-05", "02:00"),
    ];

    expect(getShiftSegmentsForDate(shifts, "2026-05-04")[0]).toMatchObject({ startMinute: 1350, endMinute: 1440 });
    expect(getShiftSegmentsForDate(shifts, "2026-05-05")[0]).toMatchObject({ startMinute: 0, endMinute: 120 });
    expect(countPeopleAtMinute(shifts, "2026-05-05", 90)).toBe(1);
    expect(countPeopleAtMinute(shifts, "2026-05-05", 120)).toBe(0);
  });

  it("navigiert über Wochen- und Sommerzeitgrenzen nach Berliner Kalenderdatum", () => {
    expect(getTodayDateInTimeZone(new Date("2026-03-29T23:30:00.000Z"))).toBe("2026-03-30");
    expect(getWeekDateKeys("2026-03-29")).toEqual([
      "2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29",
    ]);
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(getIsoWeekNumber("2021-01-01")).toBe(53);
  });
});