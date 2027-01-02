import { compareRegularStaffingWeek, createRegularStaffingSnapshot, isUsableTimeMonkeyWeek, timeMonkeyWeekSignature } from "@/lib/office/planning/regularStaffing";
import type { PlanningDataResult } from "@/lib/office/planning/types";

const week = {
  status: "incomplete",
  provider: "TIMEMONKEY",
  sourceId: "source-1",
  retrievedAt: "2026-12-29T09:00:00.000Z",
  period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" },
  coverageUnproven: true,
  people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
  shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
    timeZone: "Europe/Berlin", label: null, startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "12:00" }],
} satisfies PlanningDataResult;

describe("Reguläre Personalbesetzung", () => {
  it("nimmt nur eine explizit als unvollständig markierte TimeMonkey-Woche an", () => {
    expect(isUsableTimeMonkeyWeek(week)).toBe(true);
    expect(isUsableTimeMonkeyWeek({ ...week, coverageUnproven: false })).toBe(false);
    expect(isUsableTimeMonkeyWeek({ ...week, provider: "GOOGLE_CALENDAR" })).toBe(false);
    expect(isUsableTimeMonkeyWeek({ ...week, status: "error" })).toBe(false);
  });

  it("friert den bestätigten Abruf ein und ordnet Zeitsegmente in lokalen Wochenminuten zu", () => {
    const staffing = createRegularStaffingSnapshot({
      wishPlanId: "wish-1", wishPlanVersion: 2, confirmedBy: "owner-1", schedule: week,
      functionIds: new Set(["function-1"]),
      assignments: [{ id: "assignment-1", sourceShiftId: "shift-1", functionId: "function-1", personId: "person-1",
        startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T09:00:00.000Z" }],
    });
    expect(staffing).toMatchObject({ sourceWishPlanId: "wish-1", sourceWishPlanVersion: 2,
      source: { provider: "TIMEMONKEY", coverageUnproven: true }, assignments: [{ startMinuteOfWeek: 480, endMinuteOfWeek: 600 }] });
    expect(staffing?.shifts).toHaveLength(1);
  });

  it("verwirft ungültige Funktionszuordnungen und überlappende Segmente", () => {
    const assignment = { id: "assignment-1", sourceShiftId: "shift-1", functionId: "function-1", personId: "person-1",
      startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T09:00:00.000Z" };
    const input = { wishPlanId: "wish-1", wishPlanVersion: 1, confirmedBy: "owner-1", schedule: week,
      functionIds: new Set(["function-1", "function-2"]) };
    expect(createRegularStaffingSnapshot({ ...input, assignments: [{ ...assignment, functionId: "missing" }] })).toBeNull();
    expect(createRegularStaffingSnapshot({ ...input, assignments: [assignment, { ...assignment, id: "assignment-2", functionId: "function-2",
      startAt: "2026-12-28T08:00:00.000Z", endAt: "2026-12-28T10:00:00.000Z" }] })).toBeNull();
  });

  it("erkennt Änderungen am geladenen Referenzstand", () => {
    expect(timeMonkeyWeekSignature(week)).toBe(timeMonkeyWeekSignature(structuredClone(week)));
    expect(timeMonkeyWeekSignature(week)).not.toBe(timeMonkeyWeekSignature({ ...week, shifts: [] }));
  });

  it("erkennt Doppelbelegung derselben Person über unterschiedliche Schichten und weist unklare Zeiten ab", () => {
    const first = { id: "assignment-1", sourceShiftId: "shift-1", functionId: "function-1", personId: "person-1",
      startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T09:00:00.000Z" };
    const second = { ...first, id: "assignment-2", sourceShiftId: "shift-2", functionId: "function-2",
      startAt: "2026-12-28T08:00:00.000Z", endAt: "2026-12-28T10:00:00.000Z" };
    const secondShift = { ...week.shifts[0], id: "shift-2" };
    const input = { wishPlanId: "wish-1", wishPlanVersion: 1, confirmedBy: "owner-1",
      schedule: { ...week, shifts: [...week.shifts, secondShift] }, functionIds: new Set([first.functionId, second.functionId]) };
    expect(createRegularStaffingSnapshot({ ...input, assignments: [first, second] })).toBeNull();
    expect(createRegularStaffingSnapshot({ ...input, assignments: [first, { ...second, startAt: first.endAt }] })?.assignments).toHaveLength(2);
    expect(createRegularStaffingSnapshot({ ...input, schedule: { ...week, shifts: [...week.shifts, { ...secondShift, availabilityUnclear: true }] },
      assignments: [second] })).toBeNull();
  });

  it("meldet bei unveröffentlichter Abdeckung keine fehlenden Zeiten als Abwesenheit", () => {
    const baseline = createRegularStaffingSnapshot({ wishPlanId: "wish-1", wishPlanVersion: 1, confirmedBy: "owner-1", schedule: week,
      assignments: [], functionIds: new Set() })!;
    const comparison = compareRegularStaffingWeek(baseline, { ...week, shifts: [{ ...week.shifts[0], id: "different-shift",
      startAt: "2026-12-28T08:00:00.000Z", endAt: "2026-12-28T10:00:00.000Z", startTime: "09:00", endTime: "11:00" }] });

    expect(comparison?.coverageUnproven).toBe(true);
    expect(comparison?.additional).toHaveLength(1);
    expect(comparison?.missing).toEqual([]);
  });
});
