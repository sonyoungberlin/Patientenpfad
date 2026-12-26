import { analyzeOrganizationImpact, type ImpactState } from "@/lib/office/planning/impactAnalysis";
import type { OrganizationPlanSnapshot, OrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanSnapshot";
import type { PlanningDataResult, PlanningPersonCoverage } from "@/lib/office/planning/types";
import { comparePlanningWorkload } from "@/lib/office/planning/workloadComparison";

const period = { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin" };
const at = (time: string) => `2026-12-28T${time}:00.000Z`;
const coverage = (personId: string): Extract<PlanningPersonCoverage, { status: "complete" }> => ({ personId, status: "complete", assignmentKey: "a".repeat(64),
  startAt: "2026-12-27T23:00:00.000Z", endAt: at("23:00") });
const interval = (personId: string, from: string, until: string) => ({ personId, startAt: at(from), endAt: at(until) });
type Interval = ReturnType<typeof interval>;
const baseline = (intervals: Interval[], people: PlanningPersonCoverage[] = [coverage("alex")]): Extract<OrganizationPlanWorkloadBaseline, { baselineVersion: 2 }> => ({
  baselineVersion: 2, completeness: "complete", capturedAt: at("00:00"), source: { id: "source", provider: "GOOGLE_CALENDAR" }, period,
  coverage: { sourceKey: "b".repeat(64), people }, intervals: intervals.map((entry) => ({ ...entry, personName: entry.personId, timeZone: period.timeZone })),
});
const current = (intervals: Interval[], people: PlanningPersonCoverage[] = [coverage("alex")]): PlanningDataResult => ({
  status: intervals.length ? "complete" : "empty", sourceId: "source", provider: "GOOGLE_CALENDAR", retrievedAt: at("16:00"), period,
  coverage: { sourceKey: "b".repeat(64), people }, people: [],
  shifts: intervals.map((entry, index) => ({ ...entry, id: String(index), sourceId: "source", timeZone: period.timeZone, label: null,
    startDate: period.startDate, endDate: period.endDate, startTime: "", endTime: "" })),
});

it("meldet einen vollständig weggefallenen Block nur bei nachweislich leerem Abruf", () => {
  const confirmed = baseline([interval("alex", "08:00", "12:00")]);
  expect(comparePlanningWorkload(confirmed, current([]), period, ["alex"]).removed).toEqual(confirmed.intervals.map(interval => ({ personId: interval.personId, startAt: interval.startAt, endAt: interval.endAt })));
  const missing = comparePlanningWorkload(confirmed, { ...current([]), coverage: undefined }, period, ["alex"]);
  expect(missing).toMatchObject({ reason: "unknown", removed: [] });
  const unmapped = comparePlanningWorkload(confirmed, current([], [{ personId: "alex", status: "unmapped" }]), period, ["alex"]);
  expect(unmapped).toMatchObject({ removed: [], people: [{ personId: "alex", limitation: "unmapped" }] });
});

it("erkennt verschobene Zeiten und veränderte Unterbrechungen statt nur Dauer", () => {
  const result = comparePlanningWorkload(baseline([interval("alex", "08:00", "12:00")]), current([interval("alex", "10:00", "14:00")]), period, ["alex"]);
  expect(result.removed).toEqual([interval("alex", "08:00", "10:00")]);
  expect(result.added).toEqual([interval("alex", "12:00", "14:00")]);
  const breakAdded = comparePlanningWorkload(baseline([interval("alex", "08:00", "12:00")]),
    current([interval("alex", "07:45", "10:15"), interval("alex", "10:35", "13:00")]), period, ["alex"]);
  expect(breakAdded.removed).toEqual([interval("alex", "10:15", "10:35")]);
  expect(breakAdded.added).toEqual([interval("alex", "07:45", "08:00"), interval("alex", "12:00", "13:00")]);
});

it("vereinigt unsortierte, überlappende und angrenzende Ereignisse vor dem Vergleich", () => {
  const result = comparePlanningWorkload(baseline([interval("alex", "08:00", "12:00")]), current([
    interval("alex", "10:00", "12:00"), interval("alex", "08:00", "09:15"), interval("alex", "09:15", "10:30"),
  ]), period, ["alex"]);
  expect(result.added).toEqual([]);
  expect(result.removed).toEqual([]);
  expect(result.work?.after.intervals).toEqual([interval("alex", "08:00", "12:00")]);
});

it("lässt andere Personen und belegte Teilzeiträume bei Zuordnungswechsel und Teilausfall vergleichbar", () => {
  const confirmed = baseline([interval("alex", "08:00", "12:00"), interval("bea", "08:00", "12:00")], [coverage("alex"), coverage("bea"), coverage("chris")]);
  const recent = { ...current([], [
    { ...coverage("alex"), startAt: at("10:00") }, { ...coverage("bea"), assignmentKey: "c".repeat(64) }, { personId: "chris", status: "incomplete" },
  ]), status: "incomplete" as const };
  expect(comparePlanningWorkload(confirmed, recent, period, ["alex", "bea", "chris"])).toMatchObject({
    removed: [interval("alex", "10:00", "12:00")], added: [], people: [
      { personId: "alex", limitation: "partial_period", window: interval("alex", "10:00", "23:00") }, { personId: "bea", limitation: "assignment_changed" }, { personId: "chris", limitation: "incomplete" },
    ],
  });
});

it.each([["demo", "not_connected"], ["not_configured", "not_connected"], ["error", "error"], ["authorization_error", "authorization"]] as const)(
  "ignoriert %s-Daten als echte Arbeitszeiten", (status, reason) => {
    expect(comparePlanningWorkload(baseline([]), { ...current([interval("alex", "08:00", "12:00")]), status }, period, ["alex"]))
      .toMatchObject({ reason, added: [], removed: [] });
  },
);

it("vergleicht keine historischen Baselines oder geänderten Quellen, Zeitzonen und nicht überlappenden Daten", () => {
  const confirmed = baseline([]);
  expect(comparePlanningWorkload({ ...confirmed, baselineVersion: 1 }, current([]), period, ["alex"]).reason).toBe("historical");
  expect(comparePlanningWorkload(confirmed, { ...current([]), sourceId: "other" }, period, ["alex"]).reason).toBe("source_changed");
  expect(comparePlanningWorkload(confirmed, { ...current([]), coverage: { ...confirmed.coverage, sourceKey: "c".repeat(64) } }, period, ["alex"]).reason).toBe("source_changed");
  expect(comparePlanningWorkload(confirmed, current([]), { ...period, timeZone: "UTC" }, ["alex"]).reason).toBe("zone_changed");
  expect(comparePlanningWorkload(confirmed, current([]), { ...period, startDate: "2026-12-29", endDate: "2026-12-29" }, ["alex"]).reason).toBe("outside_period");
});

it("vergleicht ein Mitternachtsintervall über die Sommerzeitgrenze als UTC-Intervall", () => {
  const spring = { ...period, startDate: "2026-03-28", endDate: "2026-03-29" };
  const proof = [{ ...coverage("alex"), startAt: "2026-03-27T23:00:00.000Z", endAt: "2026-03-29T22:00:00.000Z" }];
  const night = { personId: "alex", startAt: "2026-03-28T22:00:00.000Z", endAt: "2026-03-29T03:00:00.000Z" };
  const shortened = { ...night, endAt: "2026-03-29T01:00:00.000Z" };
  const comparison = comparePlanningWorkload({ ...baseline([night], proof), period: spring }, { ...current([shortened], proof), period: spring }, spring, ["alex"]);
  expect(comparison.removed).toEqual([{ ...night, startAt: shortened.endAt }]);
});

it("verwendet dieselben Zuständigkeiten für bestehende, neue und geschlossene Lücken; neue Arbeitszeit weist niemanden zu", () => {
  const ids = ["arzt", "alex", "bea", "chris"];
  const proof = ids.map(coverage);
  const work = comparePlanningWorkload(baseline([interval("arzt", "07:00", "11:00"), interval("alex", "07:00", "11:00")], proof),
    current([interval("arzt", "07:00", "11:00"), interval("bea", "07:00", "11:00"), interval("chris", "07:00", "11:00")], proof), period, ids);
  const rules: OrganizationPlanSnapshot["organizationRules"] = ["Labor", "Anmeldung", "Weitere"].map((id) => ({ id, referenceLabels: { trigger: "Ärzteteam", target: id },
    definition: { type: "minimum_count", trigger: { kind: "group", id: "Arzt" }, triggerCount: 1, target: { kind: "group", id }, requiredCount: 1, startMinuteOfDay: 480, endMinuteOfDay: 720 } }));
  const groups = [["Arzt", ["arzt"]], ["Labor", ["alex"]], ["Anmeldung", ["bea"]], ["Weitere", []]] as const;
  const frozen = { people: ids.map((id) => ({ id, name: id })), rules, taskProfiles: undefined,
    plan: { snapshotVersion: 2 as const, ungroupedFunctions: [], groups: groups.map(([id, people]) => ({ id, name: id, sourceGroupId: id,
      personIds: [...people], date: period.startDate, sortOrder: 0, startMinuteOfDay: 480, endMinuteOfDay: 720, areaIds: [], note: "", content: [], functions: [],
    })) } };
  const saved = JSON.stringify(frozen);
  const impact = analyzeOrganizationImpact({ ...period, before: { ...frozen, work: work.work?.before }, after: { ...frozen, work: work.work?.after } });
  expect(work.added.map(({ personId }) => personId)).toContain("chris");
  expect(impact.findings.filter(({ key }) => key.startsWith("rule:")).map(({ key, change }) => [key, change])).toEqual([
    ["rule:Labor", "new"], ["rule:Anmeldung", "closed"], ["rule:Weitere", "continuing"],
  ]);
  expect(impact.missing).toContain("Kein eingefrorener Aufgabenprofilstand für mindestens einen Planungsstand.");
  expect(JSON.stringify(frozen)).toBe(saved);
});

it("meldet eine betroffene Aufgabe mit geeigneter Ressource und vorbereiteter Ersatzhandlung ohne Übernahme", () => {
  const people = ["alex", "bea"];
  const proof = people.map(coverage);
  const change = comparePlanningWorkload(baseline([interval("alex", "07:00", "10:00")], proof),
    current([interval("bea", "07:00", "10:00")], proof), period, people);
  const task = { kind: "block", id: "labor" } as const;
  const frozen: ImpactState = {
    people: people.map((id) => ({ id, name: id })), taskProfiles: [{ personId: "bea", included: [task], excluded: [] }],
    rules: [{ id: "manual", referenceLabels: { scope: null }, definition: { type: "prerequisite_check", instruction: "Material prüfen", scope: null } }],
    plan: { snapshotVersion: 2, ungroupedFunctions: [], groups: [{ id: "group", sourceGroupId: null, date: period.startDate, name: "Labor",
      sortOrder: 0, areaIds: [], personIds: ["alex"], note: "", functions: [], content: [], startMinuteOfDay: 480, endMinuteOfDay: 660,
      tasks: [{ id: "task", assignedPersonId: "alex", context: "", ref: task, startMinuteOfDay: 480, endMinuteOfDay: 540 }],
    }] },
    replacements: new Map([["group", [{ id: "reserve", task, action: { kind: "block", id: "alternative" }, groupId: null, areaId: null,
      groupName: null, areaName: null }]]]),
  };
  const result = analyzeOrganizationImpact({ ...period, before: { ...frozen, work: change.work?.before }, after: { ...frozen, work: change.work?.after } });
  expect(result.findings.find(({ key }) => key === "task:group:task")).toMatchObject({ change: "new", people: ["alex"],
    candidates: [expect.objectContaining({ id: "bea", availability: "planned", suitability: "included" })],
    replacements: [expect.objectContaining({ id: "reserve" })], prerequisites: ["Material prüfen"] });
  expect(frozen.plan.groups[0].tasks?.map(({ assignedPersonId }) => assignedPersonId)).toEqual(["alex"]);
});