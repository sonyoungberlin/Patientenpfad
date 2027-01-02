import { compareRegularStaffingWeek, createRegularStaffingSnapshot, isUsableTimeMonkeyWeek, staffingFunctionOptions, staffingFunctionSuitability, timeMonkeyWeekSignature } from "@/lib/office/planning/regularStaffing";
import { snapshotPlanningTasks } from "@/lib/office/planning/impactAnalysis";
import { buildOrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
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
  it("verwendet das Gruppenpaket für Rezeption, MFA-Assistenz und ärztlichen Dienst, aber nicht für explizites Labor", () => {
    const process = (id: string) => ({ kind: "process" as const, id, title: id, description: null, version: null, notices: [] });
    const [reception, assistance, laboratory, doctor] = ["Terminannahme", "Impfung", "Blutentnahme", "Ärztliche Prüfung"].map(process);
    const slot = (id: string, startMinuteOfDay: number, endMinuteOfDay: number, content: ReturnType<typeof process>[] = []) => ({
      id, title: id, content, sortOrder: 0, note: "", assignedPerson: null, suggestedPerson: null,
      staffingRequirement: { count: 1, startMinuteOfDay, endMinuteOfDay },
    });
    const date = week.period.startDate;
    const planGroup = (id: string, content: ReturnType<typeof process>[], functions: ReturnType<typeof slot>[]): OrganizationPlanSnapshot["groups"][number] => ({
      id, name: id, date, sourceGroupId: id, sortOrder: 0, note: "", startMinuteOfDay: 480, endMinuteOfDay: 1080,
      areaIds: [], areaNames: [], people: [], content, functions,
    });
    const plan: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: null, ungroupedFunctions: [], groups: [
      planGroup("Rezeption", [reception], [slot("Rezeption Früh", 480, 840), slot("Rezeption Spät", 840, 1080)]),
      planGroup("MFA/Labor", [assistance, laboratory], [slot("Labor", 540, 780, [laboratory]), slot("Assistenz Früh", 540, 780), slot("Assistenz Spät", 780, 1020)]),
      planGroup("Ärzte", [doctor], [slot("Ärztlicher Dienst", 540, 1050)]),
      planGroup("Mehrdeutig", [reception], [slot("Parallel 1", 480, 840), slot("Parallel 2", 540, 840)]),
    ], taskProfiles: [{ personId: "person-1", included: [reception, assistance, laboratory, doctor], excluded: [] }] };
    const sorted = staffingFunctionOptions(plan);
    const options = plan.groups.flatMap(({ functions }) => functions.map(({ id }) => sorted.find(({ fn }) => fn.id === id)!));
    expect(options.map(({ fn, group }) => snapshotPlanningTasks(fn, group).map(({ content }) => content.id))).toEqual([
      [reception.id], [reception.id], [laboratory.id], [assistance.id], [assistance.id], [doctor.id], [], [],
    ]);
    const assignment = { id: "assignment", sourceShiftId: "shift-1", functionId: options[0].fn.id, personId: "person-1",
      startAt: "2026-12-28T08:00:00.000Z", endAt: "2026-12-28T09:00:00.000Z" };
    expect(options.map((option) => {
      const startAt = Date.parse(`${date}T00:00:00+01:00`) + option.fn.staffingRequirement!.startMinuteOfDay * 60_000;
      return staffingFunctionSuitability(plan, option, { ...assignment, startAt: new Date(startAt).toISOString(), endAt: new Date(startAt + 60_000).toISOString() }, week.period.timeZone);
    }))
      .toEqual(["included", "included", "included", "included", "included", "included", "unknown", "unknown"]);
    expect(staffingFunctionSuitability(plan, options[1], assignment, week.period.timeZone)).toBe("unknown");
    const regularStaffing = createRegularStaffingSnapshot({ wishPlanId: "wish-1", wishPlanVersion: 1, confirmedBy: "owner-1", schedule: week,
      functionIds: new Set(options.map(({ fn }) => fn.id)), assignments: [assignment], plan });
    expect(regularStaffing?.assignments).toHaveLength(1);
    const team = buildOrganizationPlanTeamView({ snapshot: { ...plan, regularStaffing: regularStaffing! }, sourceSnapshot: null, sourceAvailable: false,
      plan: { id: "staffing", title: "Besetzung", start_date: date, end_date: date, updated_at: date, version: 1 } });
    expect(team.members.flatMap(({ tasks }) => tasks)).toEqual([expect.objectContaining({ title: reception.title, packageName: "Rezeption · Rezeption Früh" })]);
    expect(plan.groups[0].functions.every(({ content }) => content.length === 0)).toBe(true);
    expect(snapshotPlanningTasks(plan.groups[3], plan.groups[3])).toHaveLength(1);
    const friday = { ...plan.groups[1], date: "2027-01-01", functions: [slot("Labor", 540, 780)] };
    const monday = { ...plan.groups[1], functions: [slot("Labor", 720, 900), slot("Labor", 540, 720)] };
    const repeated = staffingFunctionOptions({ ...plan, groups: [friday, monday] });
    expect(repeated.map(({ label }) => label)).toEqual([
      "Montag, 28.12.2026 · MFA/Labor · Labor", "Montag, 28.12.2026 · MFA/Labor · Labor", "Freitag, 01.01.2027 · MFA/Labor · Labor",
    ]);
    expect(repeated.map(({ fn }) => fn.staffingRequirement?.startMinuteOfDay)).toEqual([540, 720, 540]);
  });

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
