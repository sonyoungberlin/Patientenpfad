import { analyzeOrganizationImpact, compareFunctionStaffing, functionAssignmentConflicts, functionSuitability, functionWorkCoverage, impactIntervals, impactWorkFromBaseline, projectPlanningTasks, type ImpactState } from "@/lib/office/planning/impactAnalysis";
import type { OrganizationPlanDraft, OrganizationPlanRuleSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import { assumePersonAbsent, variantWork, variantWorkFromSchedule } from "@/lib/office/planning/organizationPlanVariant";

const empty: ImpactState = { plan: { snapshotVersion: 2, groups: [], ungroupedFunctions: [] }, people: [] };

it("zerlegt beide Stände an tatsächlichen Arbeits- und Änderungsgrenzen", () => {
  const day = "2026-12-28";
  const at = (time: string) => `${day}T${time}:00+01:00`;
  const work = (startAt: string, endAt: string): ImpactState => ({ ...empty, work: { intervals: [{ personId: "person", startAt, endAt }] } });
  const intervals = impactIntervals({ startDate: day, endDate: day, timeZone: "Europe/Berlin",
    before: work(at("08:00"), at("09:00")), after: work(at("08:17"), at("09:17")), changeBoundaries: [at("08:23")] });
  expect(intervals.slice(1, -1).map(({ start, end }) => [start, end])).toEqual([
    ["08:00", "08:17"], ["08:17", "08:23"], ["08:23", "09:00"], ["09:00", "09:17"],
  ].map((pair) => pair.map((time) => Date.parse(at(time)))));
});

const day = "2026-12-28";
const at = (time: string) => `${day}T${time}:00+01:00`;
const taskRef = { kind: "block", id: "material" } as const;
const otherRef = { kind: "process", id: "laboraufgabe" } as const;
const group = (id: string, personIds: string[], area = id): OrganizationPlanDraft["groups"][number] => ({
  id, name: id, sourceGroupId: id, areaIds: [area], personIds, date: day, startMinuteOfDay: 480, endMinuteOfDay: 600,
  functions: [], sortOrder: 0, note: "", content: [],
});
const rule = (target: string, requiredCount = 1): OrganizationPlanRuleSnapshot => ({
  id: target, referenceLabels: { trigger: "Ärzteteam", target },
  definition: { type: "minimum_count", trigger: { kind: "group", id: "Arzt" }, triggerCount: 1,
    target: { kind: "area", id: target }, requiredCount, startMinuteOfDay: 480, endMinuteOfDay: 600 },
});
const state = (groups: OrganizationPlanDraft["groups"], rules: ImpactState["rules"]): ImpactState => ({
  ...empty, plan: { ...empty.plan, groups }, rules, taskProfiles: [],
  people: ["arzt", "alex", "bea", "chris", "deniz"].map((id) => ({ id, name: id })),
  work: { completeFor: { startAt: at("00:00"), endAt: "2026-12-29T00:00:00+01:00" },
    intervals: ["arzt", "alex", "bea", "chris"].map((personId) => ({ personId, startAt: at("08:00"), endAt: at("10:00") })) },
});
const analyze = (after: ImpactState, before?: ImpactState, date = day) => analyzeOrganizationImpact({ startDate: date, endDate: date, timeZone: "Europe/Berlin", after, before });

it("zählt Teil-Eignung als Funktionsbesetzung und deckt ausgeschlossene Aufgaben nur durch tatsächliche Zuordnung", () => {
  const vaccine = { kind: "process", id: "impfung" } as const;
  const sample = { kind: "process", id: "probenannahme" } as const;
  const patient = { kind: "process", id: "patientenstatus" } as const;
  const tasks = [vaccine, sample, patient].map((ref) => ({ id: ref.id, ref, fromPackage: true as const, context: "", assignedPersonId: null,
    startMinuteOfDay: null, endMinuteOfDay: null, timing: ref === vaccine ? { mode: "period" as const, start: 480, end: 600, minimum: 1 }
      : { mode: "flexible" as const, start: 480, end: 600 } }));
  const labor = { id: "lab", title: "Labor", note: "", sortOrder: 0, assignedPersonId: null, suggestedPersonId: null,
    content: [otherRef, vaccine, sample, patient], tasks, staffingRequirement: { count: 1, startMinuteOfDay: 480, endMinuteOfDay: 600 } };
  const base = state([{ ...group("Labor", []), functions: [labor] }], []);
  const period = { startDate: day, endDate: day, timeZone: "Europe/Berlin" };
  const assignment = (personId: string) => ({ personId, functionId: labor.id, window: { start: Date.parse(at("08:00")), end: Date.parse(at("10:00")) } });
  const after = { ...base, actualAssignments: [assignment("alex")], taskProfiles: [
    { personId: "alex", included: [otherRef, sample, patient], excluded: [vaccine] },
    { personId: "bea", included: [otherRef, vaccine, sample, patient], excluded: [] },
  ] };
  expect(compareFunctionStaffing(after, period, after.actualAssignments).slots[0].segments).toEqual([expect.objectContaining({ covered: ["alex"] })]);
  const findings = analyze(after, { ...after, actualAssignments: [] }).findings;
  expect(findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "staffing:lab", planned: 1, change: "closed" }),
    expect.objectContaining({ key: `task:lab:process:${vaccine.id}`, status: "gap", planned: 0, people: ["alex"],
      candidates: expect.arrayContaining([expect.objectContaining({ id: "bea", suitability: "included" })]) }),
    ...[sample, patient].map(({ id }) => expect.objectContaining({ key: `task:lab:process:${id}`, change: "movable" })),
  ]));
  expect(analyze({ ...after, actualAssignments: [...after.actualAssignments, assignment("bea")] }, after).findings)
    .toContainEqual(expect.objectContaining({ key: `task:lab:process:${vaccine.id}`, planned: 1, change: "closed" }));
});

it("übernimmt nur eindeutig gebundene Gruppenaufgaben mit ihrem Aufgabenfenster", () => {
  const blood = { id: "blood", content: [otherRef] };
  const parent = { id: "mfa", sourceGroupId: "mfa", content: [otherRef, taskRef], functions: [blood],
    tasks: [{ id: "blood-window", ref: otherRef, fromPackage: true as const, context: "", assignedPersonId: null,
      startMinuteOfDay: 540, endMinuteOfDay: 660 }] };
  expect(projectPlanningTasks(parent, parent).map(({ ref }) => ref)).toEqual([taskRef]);
  expect(projectPlanningTasks(blood, parent)[0]).toMatchObject({ startMinuteOfDay: 540, endMinuteOfDay: 660 });
  expect(functionSuitability(blood, parent, "alex", [{ personId: "alex", included: [otherRef], excluded: [taskRef] }], undefined)).toBe("included");
  const ambiguous = { ...parent, functions: [blood, { ...blood, id: "assistance" }] };
  expect(projectPlanningTasks(ambiguous, ambiguous).map(({ ref }) => ref)).toEqual([otherRef, taskRef]);
});

it("bewertet geerbte Paketinhalte nur in der passenden Schicht und lässt optionale Kettenschritte offen", () => {
  const chain = { kind: "chain" as const, id: "reception-chain" };
  const chains: ImpactState["chainContents"] = new Map([["chain:reception-chain", {
    ...chain, chainDefinition: { startStepId: "optional", steps: [{ id: "optional", catalogEntryId: "optional-process" }], transitions: [] },
    steps: [{ id: "optional", processId: "optional-process", title: "Optionaler Rückruf", version: 1, standards: [], required: false }],
  }]]);
  const slot = (id: string, startMinuteOfDay: number, endMinuteOfDay: number) => ({ id, title: id, sortOrder: 0, note: "", content: [],
    assignedPersonId: null, suggestedPersonId: null, staffingRequirement: { count: 1, startMinuteOfDay, endMinuteOfDay } });
  const early = slot("früh", 480, 540);
  const late = slot("spät", 540, 600);
  const reception = { ...group("Rezeption", []), content: [otherRef, chain], functions: [early, late], tasks: [{
    id: "late-only", ref: otherRef, fromPackage: true as const, context: "", assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null,
    timing: { mode: "period" as const, start: 540, end: 600, minimum: 1 },
  }] };
  const after = { ...state([reception], []), chainContents: chains,
    taskProfiles: [{ personId: "alex", included: [otherRef], excluded: [] }], actualAssignments: [] };
  const window = (from: string, until: string) => ({ start: Date.parse(at(from)), end: Date.parse(at(until)) });
  expect(functionSuitability(early, reception, "alex", after.taskProfiles, chains, window("08:00", "09:00"), day, "Europe/Berlin")).toBe("unknown");
  expect(functionSuitability(late, reception, "alex", after.taskProfiles, chains, window("09:00", "10:00"), day, "Europe/Berlin")).toBe("included");
  const result = analyze(after);
  expect(result.findings.filter(({ key }) => key.startsWith("task:")).map(({ key }) => key)).toEqual([`task:spät:process:${otherRef.id}`]);
  expect(result.potentialGaps?.every(({ title }) => title === "Optionaler Rückruf")).toBe(true);
});

it("wertet neun gelieferte Intervalle ohne gesicherte Wochenabdeckung und ohne Wunschzuteilungen als Ist aus", () => {
  const slot = { id: "labor", title: "Blutentnahme", sortOrder: 0, note: "", content: [otherRef],
    assignedPersonId: "wish", suggestedPersonId: null, staffingRequirement: { count: 2, startMinuteOfDay: 540, endMinuteOfDay: 720 } };
  const period = { startDate: day, endDate: day, timeZone: "Europe/Berlin" };
  const shifts = ["alex", "bea", "chris", "deniz", "a", "b", "c", "d", "e"].map((personId, index) => ({
    id: personId, personId, sourceId: "source", label: "", timeZone: period.timeZone, allDay: false,
    startDate: day, startTime: "09:00", endDate: day, endTime: "12:00",
    startAt: at("09:00"), endAt: at("12:00"), availabilityUnclear: index === 1,
  }));
  const work = variantWorkFromSchedule({ provider: "TIMEMONKEY", status: "incomplete", coverageUnproven: true,
    period, sourceId: "source", shifts, people: [] }, period);
  const active = { ...empty, plan: { ...empty.plan, ungroupedFunctions: [slot] }, work,
    taskProfiles: [{ personId: "alex", included: [otherRef], excluded: [] }] };
  expect(compareFunctionStaffing(active, period, []).free).toHaveLength(8);
  const assignment = (functionId: string, personId: string, from: string, until: string) => ({ functionId, personId,
    window: { start: Date.parse(at(from)), end: Date.parse(at(until)) } });
  const result = compareFunctionStaffing(active, period, [assignment(slot.id, "alex", "09:00", "12:00"),
    assignment("other", "alex", "10:00", "11:00"), assignment(slot.id, "bea", "11:00", "12:00")]);
  expect(result.slots[0].segments).toMatchObject([
    { covered: ["alex"], unassigned: 1 }, { covered: [], conflicts: ["alex"], unassigned: 1 }, { covered: ["alex"], unknown: ["bea"], unassigned: 0 },
  ]);
  expect(result.free.map(({ personId }) => personId)).not.toContain("bea");
});

it("bewertet Funktionsaufgaben vor Gruppeninhalten und respektiert Ergänzungen und Ausschlüsse", () => {
  const clinic = { ...group("Empfang", []), content: [taskRef] };
  const profiles = [
    { personId: "alex", included: [taskRef], additional: [otherRef], excluded: [] },
    { personId: "bea", included: [], pending: [taskRef], excluded: [] },
    { personId: "chris", included: [taskRef], excluded: [otherRef] },
  ];
  const emptyFunction = { content: [] };
  expect(functionSuitability(emptyFunction, clinic, "alex", profiles, undefined)).toBe("unknown");
  expect(functionSuitability({ content: [taskRef] }, clinic, "bea", profiles, undefined)).toBe("pending");
  expect(functionSuitability(emptyFunction, clinic, "deniz", profiles, undefined)).toBe("unknown");
  const own = { content: [otherRef] };
  expect(functionSuitability(own, clinic, "alex", profiles, undefined)).toBe("included");
  expect(functionSuitability(own, clinic, "chris", profiles, undefined)).toBe("excluded");
  expect(functionSuitability(own, clinic, "alex", [{ personId: "alex", included: [otherRef], excluded: [taskRef] }], undefined)).toBe("included");
  expect(functionSuitability({ ...own, tasks: [{ id: "own", ref: otherRef, context: "", assignedPersonId: null,
    startMinuteOfDay: null, endMinuteOfDay: null, excludedAssigneeIds: ["alex"] }] }, clinic, "alex", profiles, undefined)).toBe("excluded");
});

it("zeigt nur belegte Teilabschnitte und schneidet konkurrierende Funktionszeiten aus", () => {
  const timeZone = "Europe/Berlin";
  const staffing = (id: string, startMinuteOfDay: number, endMinuteOfDay: number) => ({ id, title: id, sortOrder: 0,
    assignedPersonId: null, suggestedPersonId: null, note: "", content: [],
    assignments: [{ id, personId: "alex", startMinuteOfDay, endMinuteOfDay }] });
  const plan = { ...empty.plan, groups: [{ ...group("Empfang", []), functions: [staffing("A", 480, 570), staffing("B", 540, 600)] }] };
  const conflicts = functionAssignmentConflicts(plan, timeZone, day);
  expect(conflicts).toHaveLength(1);
  const window = { start: Date.parse(at("08:00")), end: Date.parse(at("10:00")) };
  const working = { intervals: [{ personId: "alex", startAt: at("08:00"), endAt: at("09:15") }] };
  expect(functionWorkCoverage(working, "alex", window, [conflicts[0].right.window])).toEqual({ status: "partial",
    segments: [{ start: window.start, end: Date.parse(at("09:00")) }] });
  expect(functionWorkCoverage(working, "alex", { ...window, end: Date.parse(at("09:00")) }).status).toBe("full");
  expect(functionWorkCoverage(working, "unmapped", window).status).toBe("unknown");
  expect(functionWorkCoverage({ ...working, completeFor: { startAt: at("08:00"), endAt: at("10:00") } }, "unmapped", window).status).toBe("none");
  expect(functionAssignmentConflicts({ ...plan, groups: [{ ...plan.groups[0], functions: [staffing("A", 480, 540), staffing("B", 540, 600)] }] }, timeZone, day)).toEqual([]);
});

it("meldet einen offenen Zweig nur als mögliche Lücke und beachtet paketbezogene Profilausnahmen", () => {
  const chain = { kind: "chain" as const, id: "chain-v2" };
  const video = { ...chain, stepId: "video" };
  const clinic = { ...group("Sprechstunde", ["alex"]), content: [chain], tasks: [{
    id: "video-slot", ref: video, context: "", assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null,
    fromPackage: true as const, timing: { mode: "period" as const, start: 480, end: 600, minimum: 2 },
  }] };
  const chainContents: ImpactState["chainContents"] = new Map([["chain:chain-v2", {
    ...chain, chainDefinition: { startStepId: "video", steps: [{ id: "video", catalogEntryId: "process-v1" }], transitions: [] },
    steps: [{ id: "video", title: "Videosprechstunde", processId: "process-v1", version: 1, standards: [], required: false }],
  }]]);
  const after = { ...state([clinic], []), chainContents, taskProfiles: [{ personId: "alex", included: [chain], excluded: [],
    chainExclusions: [{ groupId: clinic.id, ref: video }] }] };
  const scheduledFunction = { content: [chain], tasks: [{ ...clinic.tasks[0], chainScheduled: true as const }] };
  const process = { kind: "process" as const, id: "process-v1" };
  expect(functionSuitability(scheduledFunction, clinic, "alex", [{ personId: "alex", included: [process], excluded: [] }], chainContents)).toBe("included");
  expect(functionSuitability(scheduledFunction, clinic, "alex", [{ personId: "alex", included: [chain], excluded: [process] }], chainContents)).toBe("excluded");
  expect(functionSuitability({ content: [] }, clinic, "alex", after.taskProfiles, chainContents)).toBe("unknown");
  expect(functionSuitability({ content: [], tasks: [{ ...clinic.tasks[0], fromPackage: undefined, chainScheduled: true }] }, clinic,
    "alex", after.taskProfiles, chainContents)).toBe("excluded");
  const result = analyze(after);
  expect(result.potentialGaps).toEqual([expect.objectContaining({ title: "Videosprechstunde", context: "Sprechstunde" })]);
  expect(result.findings).toEqual([]);
  const covered = { ...after, taskProfiles: [{ ...after.taskProfiles[0], chainExclusions: [{ groupId: "other-package", ref: video }] }] };
  expect(analyze(covered).potentialGaps).toBeUndefined();
  const scheduled = { ...after, plan: { ...after.plan, groups: [{ ...clinic, tasks: [{ ...clinic.tasks[0], chainScheduled: true as const }] }] } };
  expect(analyze(scheduled).findings.some(({ status }) => status === "gap")).toBe(true);
});

it("bestätigt eine bisher unklare Besetzungslücke auch ohne zu entfernendes Arbeitsintervall", () => {
  const before = state([group("Arzt", ["arzt"]), group("Labor", ["alex"])], [rule("Labor")]);
  before.work = { intervals: [{ personId: "arzt", startAt: at("08:00"), endAt: at("10:00") }] };
  const after = { ...before, work: assumePersonAbsent(before.work, "alex", day, day, "Europe/Berlin") };
  const laborFindings = (result: ReturnType<typeof analyze>) => result.findings.filter(({ key }) => key === "rule:Labor");
  expect(laborFindings(analyze(before))).toEqual([expect.objectContaining({ status: "unknown", possible: 1 })]);
  expect(laborFindings(analyze(after, before))).toEqual([expect.objectContaining({ status: "gap", change: "uncertain", possible: 0 })]);
  expect(after.work.intervals).toEqual([{ personId: "arzt", startAt: new Date(at("08:00")).toISOString(), endAt: new Date(at("10:00")).toISOString() }]);
});

it("zählt gelieferte TimeMonkey-Zeiten positiv, ohne die restliche Besetzung als fehlend zu werten", () => {
  const period = { startDate: day, endDate: day, timeZone: "Europe/Berlin" };
  const input = state([group("Arzt", ["arzt"]), group("Labor", ["alex", "bea"])], [rule("Labor", 2)]);
  const work = variantWorkFromSchedule({
    status: "incomplete", coverageUnproven: true, sourceId: "time-monkey", provider: "TIMEMONKEY", period, people: [],
    shifts: ["arzt", "alex"].map((personId) => ({ id: personId, personId, sourceId: "time-monkey", label: null,
      startAt: at("08:00"), endAt: at("10:00"), timeZone: period.timeZone, startDate: day, endDate: day, startTime: "08:00", endTime: "10:00" })),
  }, period);
  expect(analyze({ ...input, work }).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({
    status: "unknown", triggerPlanned: 1, planned: 1, possible: 2, required: 2,
  });
});

it("meldet auch ohne Zielgruppe eine Lücke und ignoriert nicht erreichte Auslöseschwellen", () => {
  const absent = rule("Anmeldung", 2);
  const unmet = rule("Labor");
  if (unmet.definition.type === "minimum_count") unmet.definition.triggerCount = 2;
  const input = state([group("Arzt", ["arzt"])], [absent, unmet]);
  const result = analyze(input);
  expect(result.findings.filter(({ key }) => key.startsWith("rule:"))).toEqual([expect.objectContaining({
    key: "rule:Anmeldung", change: "existing", triggerPlanned: 1, planned: 0, required: 2,
    interval: { start: Date.parse(at("08:00")), end: Date.parse(at("10:00")) },
  })]);
  expect(analyze(input)).toEqual(result);
});

it("wertet eine nachgewiesene gleichzeitige Besetzungskollision nicht als mögliche Mindestbesetzung", () => {
  const minimum = rule("Labor", 2);
  const input = state([
    group("Arzt", ["arzt"]),
    group("Labor", ["alex", "bea"]),
    group("Anmeldung", ["bea"]),
  ], [minimum]);

  expect(analyze(input).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({
    status: "gap", planned: 1, possible: 1, required: 2,
    reason: "Die geplante Besetzung unterschreitet die Mindestbesetzung.",
  });

  const uncertain = { ...input, work: { intervals: input.work!.intervals.filter(({ personId }) => personId !== "bea") } };
  expect(analyze(uncertain).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({
    status: "unknown", planned: 1, possible: 2, required: 2,
  });

  const conflictedTrigger = state([
    group("Arzt", ["arzt"]),
    group("Sprechzimmer", ["arzt"]),
    group("Labor", ["alex"]),
  ], [rule("Labor")]);
  expect(analyze(conflictedTrigger).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({
    status: "unknown", triggerPlanned: 0, triggerPossible: 1,
  });
});

it("zählt eine Person nicht doppelt über gleichzeitige Sollfunktionen, aber getrennte Zeitfenster einzeln", () => {
  const staffedFunction = (id: string, title: string, startMinuteOfDay: number, endMinuteOfDay: number, count = 1) => ({
    id, title, sortOrder: 0, assignedPersonId: null, suggestedPersonId: null, note: "", content: [],
    staffingRequirement: { count, startMinuteOfDay, endMinuteOfDay },
    assignments: [{ id: `${id}-assignment`, personId: "alex", startMinuteOfDay, endMinuteOfDay }],
  });
  const groupWithFunctions = (functions: ReturnType<typeof staffedFunction>[]) => ({
    ...group("Praxis", []), functions,
  });
  const simultaneous = state([groupWithFunctions([
    staffedFunction("labor", "Labor", 480, 540), staffedFunction("reception", "Rezeption", 480, 540),
  ])], []);
  simultaneous.work = { completeFor: { startAt: at("00:00"), endAt: "2026-12-29T00:00:00+01:00" },
    intervals: [{ personId: "alex", startAt: at("08:00"), endAt: at("09:00") }] };
  expect(analyze(simultaneous).findings.filter(({ key }) => key.startsWith("staffing:"))).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "staffing:labor", status: "gap", planned: 0, required: 1, causes: expect.arrayContaining(["overlapping_assignment"]) }),
    expect.objectContaining({ key: "staffing:reception", status: "gap", planned: 0, required: 1, causes: expect.arrayContaining(["overlapping_assignment"]) }),
  ]));

  const consecutive = state([groupWithFunctions([
    staffedFunction("labor", "Labor", 480, 540, 2), staffedFunction("reception", "Rezeption", 540, 600, 2),
  ])], []);
  consecutive.work = { completeFor: { startAt: at("00:00"), endAt: "2026-12-29T00:00:00+01:00" },
    intervals: [{ personId: "alex", startAt: at("08:00"), endAt: at("10:00") }] };
  expect(analyze(consecutive).findings.filter(({ key }) => key.startsWith("staffing:"))).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "staffing:labor", status: "gap", planned: 1, required: 2, causes: undefined }),
    expect.objectContaining({ key: "staffing:reception", status: "gap", planned: 1, required: 2, causes: undefined }),
  ]));
});

it("unterscheidet Vertragsrahmenüberschreitungen von fehlenden Arbeitszeitrahmen", () => {
  const person = { id: "alex", name: "Alex", workTimeFrame: { weeklyMinutes: 60,
    windows: [{ weekday: 1, startMinuteOfDay: 540, endMinuteOfDay: 720 }] } };
  const planned: ImpactState = { ...empty, plan: { ...empty.plan, groups: [group("Labor", ["alex"])] }, people: [person],
    work: { intervals: [{ personId: "alex", startAt: at("08:00"), endAt: at("10:00") }] } };
  const findings = analyze(planned).findings;
  expect(findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: "contract-window:alex:2026-12-28", change: "existing", status: "gap", causes: ["work_time_frame_exceeded"] }),
    expect.objectContaining({ key: "contract-week:alex:2026-12-28", change: "existing", status: "gap", causes: ["weekly_work_limit_exceeded"] }),
  ]));

  const unknown = analyze({ ...planned, people: [{ id: "alex", name: "Alex", workTimeFrame: null }] });
  expect(unknown.findings.filter(({ key }) => key.startsWith("contract-"))).toEqual([]);
  expect(unknown.missing).toContain("Für einzelne Planpersonen fehlt der optionale Arbeitszeitrahmen. Die Aufgabenplanung bleibt möglich; vertragliche Arbeitszeitgrenzen werden für diese Personen nicht geprüft.");
});

it("trennt neue, geschlossene und unveränderte Lücken beim Wechsel vom Labor zur Anmeldung", () => {
  const rules = [rule("Anmeldung"), rule("Labor"), rule("Weitere")];
  const before = state([group("Arzt", ["arzt"]), group("Labor", ["alex"]), group("Anmeldung", [])], rules);
  const after = state([group("Arzt", ["arzt"]), group("Labor", []), group("Anmeldung", ["alex"])], rules);
  const result = analyze(after, before).findings;
  expect(result.filter(({ key }) => key.startsWith("rule:")).map(({ key, change }) => [key, change])).toEqual([
    ["rule:Anmeldung", "closed"], ["rule:Labor", "new"], ["rule:Weitere", "continuing"],
  ]);
  expect(result.filter(({ key }) => key.startsWith("roster:")).map(({ title }) => title)).toEqual(["Labor", "Anmeldung"]);
  const overlap = state([group("Arzt", ["arzt"]), group("Labor", ["alex"]), group("Anmeldung", ["alex"])], rules.slice(0, 2));
  expect(analyze(overlap).findings.filter(({ key }) => key.startsWith("rule:"))).toEqual([
    expect.objectContaining({ status: "gap", planned: 0, possible: 0 }),
    expect.objectContaining({ status: "gap", planned: 0, possible: 0 }),
  ]);
});

it("erkennt verschobene Arbeitszeit trotz unveränderter Dauer und fasst identische Teilintervalle zusammen", () => {
  const original = state([group("Arzt", ["arzt"]), group("Labor", ["alex"])], [rule("Labor")]);
  const work = (startAt: string, endAt: string) => ({ ...original.work!, intervals: original.work!.intervals.map((entry) => entry.personId === "alex" ? { ...entry, startAt, endAt } : entry) });
  const result = analyzeOrganizationImpact({ startDate: day, endDate: day, timeZone: "Europe/Berlin", changeBoundaries: [at("08:07")],
    before: { ...original, work: work(at("08:00"), at("09:00")) }, after: { ...original, work: work(at("08:17"), at("09:17")) } });
  expect(result.findings.filter(({ key }) => key === "rule:Labor").map(({ change, interval }) => [change, interval])).toEqual([
    ["new", { start: Date.parse(at("08:00")), end: Date.parse(at("08:17")) }],
    ["closed", { start: Date.parse(at("09:00")), end: Date.parse(at("09:17")) }],
    ["continuing", { start: Date.parse(at("09:17")), end: Date.parse(at("10:00")) }],
  ]);
});

it("wertet entfernte und ergänzte Arbeitszeit nur innerhalb ausdrücklich geänderter Intervalle aus", () => {
  const interval = (personId: string, start: string, end: string) => ({ personId, startAt: at(start), endAt: at(end) });
  const before = { ...state([group("Arzt", ["arzt"]), group("Labor", ["alex"])], [rule("Labor")]), work: {
    intervals: [interval("arzt", "08:00", "10:00"), interval("alex", "08:30", "09:30")],
  } };
  const after = { ...before, work: variantWork(before.work, [interval("arzt", "08:00", "10:00"), interval("alex", "09:00", "10:00")]) };
  expect(after.work.personCoverage).toBeUndefined();
  expect(analyze(after, before).findings.filter(({ key }) => key === "rule:Labor").map(({ change, status, interval }) => ({ change, status, interval }))).toEqual([
    { change: "uncertain", status: "unknown", interval: { start: Date.parse(at("08:00")), end: Date.parse(at("08:30")) } },
    { change: "new", status: "gap", interval: { start: Date.parse(at("08:30")), end: Date.parse(at("09:00")) } },
    { change: "changed", status: "ok", interval: { start: Date.parse(at("09:30")), end: Date.parse(at("10:00")) } },
  ]);
  expect(variantWork(before.work, after.work.intervals).assumedNotPlanned).toEqual([
    { personId: "alex", startAt: "2026-12-28T07:30:00.000Z", endAt: "2026-12-28T08:00:00.000Z" },
  ]);
});

it("führt Nachtfenster durch die Sommerzeit und markiert mehrdeutige lokale Grenzen", () => {
  const overnight = { ...group("Arzt", ["arzt"]), date: "2026-03-28", startMinuteOfDay: 23 * 60, endMinuteOfDay: 4 * 60 };
  const spring = analyze({ ...state([overnight], []), work: undefined }, undefined, overnight.date);
  expect(spring.findings.find(({ key }) => key === "package:Arzt")?.interval).toEqual({ start: Date.parse("2026-03-28T22:00Z"), end: Date.parse("2026-03-29T02:00Z") });
  const ambiguous = { ...overnight, date: "2026-10-25", startMinuteOfDay: 150 };
  expect(analyze(state([ambiguous], []), undefined, ambiguous.date).findings).toContainEqual(expect.objectContaining({ status: "unknown", interval: undefined }));
});

it("bewertet Eignung je Aufgabe und zeigt Arbeitszeit, konkurrierende Zuordnung und Ersatzvorgaben getrennt", () => {
  const labor = group("Labor", ["alex"]);
  labor.tasks = [
    { id: "timed", ref: taskRef, context: "", assignedPersonId: null, startMinuteOfDay: 480, endMinuteOfDay: 540, replacementId: "adopted" },
    { id: "flex", ref: otherRef, context: "", assignedPersonId: "alex", startMinuteOfDay: null, endMinuteOfDay: null },
  ];
  const after = state([labor, group("Anmeldung", ["bea"])], [{ id: "manual", definition: { type: "prerequisite_check", instruction: "Schlüssel prüfen", scope: { kind: "area", id: "Labor" } }, referenceLabels: { scope: "Labor" } }]);
  after.taskProfiles = [{ personId: "bea", included: [], additional: [taskRef], excluded: [otherRef] },
    { personId: "chris", included: [otherRef], excluded: [] }, { personId: "deniz", included: [taskRef], excluded: [] }];
  after.replacements = new Map([[labor.id, [
    { id: "action", task: taskRef, action: otherRef, groupId: null, areaId: null, groupName: null, areaName: null },
    { id: "alternative", task: taskRef, action: null, groupId: "other", areaId: null, groupName: "Andere Gruppe", areaName: null },
  ]]]);
  const result = analyze(after);
  expect(result.manualChecks).toEqual([{ id: "manual", instruction: "Schlüssel prüfen", scope: "Labor", unresolved: false }]);
  expect(result.findings.find(({ key }) => key === "task:Labor:timed")).toMatchObject({
    status: "gap", prerequisites: ["Schlüssel prüfen"], replacements: [{ id: "action" }, { id: "alternative" }],
    candidates: expect.arrayContaining([
      expect.objectContaining({ id: "bea", suitability: "included", availability: "planned", otherAssignments: ["Anmeldung"] }),
      expect.objectContaining({ id: "chris", suitability: "unknown" }),
      expect.objectContaining({ id: "deniz", suitability: "included", availability: "not_planned" }),
    ]),
  });
  expect(result.findings.find(({ key }) => key === "task:Labor:flex")).toMatchObject({
    status: "unknown", candidates: expect.arrayContaining([expect.objectContaining({ id: "bea", suitability: "excluded" }), expect.objectContaining({ id: "chris", suitability: "included", availability: "planned" })]),
  });
});

it("wertet Entfall und aktivierte Alternativen nicht als offene Originalaufgabe, Einschränkung nicht als volle Abdeckung", () => {
  const labor = group("Labor", ["alex"]);
  labor.content = [taskRef];
  labor.tasks = [{ id: "omitted", ref: taskRef, context: "", assignedPersonId: "alex", startMinuteOfDay: 480, endMinuteOfDay: 540,
    appliedAbsenceResponse: { ruleId: "omit-rule", outcome: "omit" } }];
  const input = state([labor], []);
  input.taskProfiles = [{ personId: "alex", included: [taskRef], excluded: [] }];
  const omitted = analyze(input);
  expect(omitted.findings.some(({ key }) => key === "task:Labor:block:material")).toBe(false);

  labor.tasks = [{ ...labor.tasks[0], id: "alternative-source", fromPackage: true, appliedAbsenceResponse: { ruleId: "alternative-rule", outcome: "alternative" } },
    { id: "alternative", ref: otherRef, context: "", assignedPersonId: "alex", startMinuteOfDay: 480, endMinuteOfDay: 540 }];
  input.taskProfiles = [{ personId: "alex", included: [taskRef], additional: [otherRef], excluded: [] }];
  input.work = { ...input.work!, intervals: input.work!.intervals.filter(({ personId }) => personId !== "alex") };
  const alternative = analyze(input);
  expect(alternative.findings.some(({ key }) => key === "task:Labor:block:material")).toBe(false);
  expect(alternative.findings.find(({ key }) => key === "task:Labor:alternative")).toMatchObject({
    status: "gap",
  });

  labor.tasks = [{ ...labor.tasks![0], id: "restricted", fromPackage: true,
    appliedAbsenceResponse: { ruleId: "restrict-rule", outcome: "restrict", note: "Nur Notfälle." } }];
  const restricted = analyze(input);
  expect(restricted.findings.find(({ key }) => key === "task:Labor:block:material")).toMatchObject({
    status: "unknown", reason: "Versorgungseinschränkung aktiviert: Nur Notfälle.", causes: ["care_restricted"],
  });
});

it("führt eine ausgefallene ausführende Person bei offener Impfaufgabe nicht als Kandidatin auf", () => {
  const vaccination = { kind: "block", id: "vaccination" } as const;
  const functionPlan = { id: "vaccination-function", title: "Impfberatung", sortOrder: 0, assignedPersonId: null,
    suggestedPersonId: null, note: "", content: [vaccination], tasks: [{ id: "vaccination-task", ref: vaccination,
      context: "", assignedPersonId: null, startMinuteOfDay: 480, endMinuteOfDay: 540, flexible: false,
      needsReassignment: true as const, excludedAssigneeIds: ["narin"] }] };
  const supervision = { id: "supervision", definition: { type: "prerequisite_check" as const,
    instruction: "Impfung nur unter ärztlicher Aufsicht durchführen.", scope: vaccination }, referenceLabels: { scope: "Impfung" } };
  const after = state([{ ...group("Praxis", ["narin"]), functions: [functionPlan] }], [supervision]);
  after.people = [{ id: "narin", name: "Narin" }, { id: "doctor", name: "Ärztin" }];
  after.taskProfiles = after.people.map(({ id }) => ({ personId: id, included: [vaccination], excluded: [] }));
  after.contentTitles = new Map([["block:vaccination", "Impfung"]]);

  const finding = analyze(after).findings.find(({ key }) => key.startsWith("task:vaccination-function:"));

  expect(finding).toMatchObject({ title: "Impfung", people: [], prerequisites: [supervision.definition.instruction] });
  expect(finding?.candidates).toEqual(expect.arrayContaining([expect.objectContaining({ id: "doctor" })]));
  expect(finding?.candidates).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "narin" })]));
});

it("lässt eine ausdrücklich ausgeschlossene Aufgabe trotz vererbter Funktionszuweisung offen", () => {
  const video = { kind: "process", id: "video-consultation" } as const;
  const fn = { id: "doctor-function", title: "Ärztliche Funktion", sortOrder: 0, assignedPersonId: "alex", suggestedPersonId: null,
    note: "", content: [video], tasks: [{ id: "video-task", ref: video, context: "", startMinuteOfDay: null, endMinuteOfDay: null,
      assignedPersonId: null, flexible: true, fromPackage: true as const }] };
  const team = { ...group("Ärzteteam", ["alex"]), functions: [fn] };
  const after = state([team], []);
  after.taskProfiles = [{ personId: "alex", included: [], excluded: [video] }];
  after.rules = [{ id: "video-minimum", referenceLabels: { trigger: "Ärzteteam", target: "Videosprechstunde" },
    definition: { type: "minimum_count", trigger: { kind: "group", id: "Ärzteteam" }, triggerCount: 1,
      target: video, requiredCount: 1, startMinuteOfDay: 480, endMinuteOfDay: 600 } }];
  const finding = analyze(after).findings.find(({ key }) => key === "task:doctor-function:process:video-consultation");
  expect(finding).toMatchObject({ status: "gap", reason: expect.stringContaining("ausdrücklich ausgeschlossen") });
  expect(analyze(after).findings.find(({ key }) => key === "rule:video-minimum")).toMatchObject({ status: "gap", possible: 0 });
});

it("trennt eine Laborfähigkeit zu Prüfung von fehlender Profilinformation", () => {
  const labor = { kind: "block", id: "labor-organization" } as const;
  const packageWithTask = { ...group("Labor", ["alex"]), content: [labor], tasks: [{ id: "labor-task", ref: labor, context: "",
    startMinuteOfDay: null, endMinuteOfDay: null, assignedPersonId: "alex", flexible: true, fromPackage: true as const }] };
  const missing = state([packageWithTask], []);
  const pending = state([packageWithTask], []);
  pending.taskProfiles = [{ personId: "alex", included: [], excluded: [], pending: [labor] }];
  expect(analyze(pending).findings.find(({ key }) => key === "task:Labor:block:labor-organization")).toMatchObject({
    status: "unknown", reason: "Fähigkeit zu prüfen; eine bestätigte Abdeckung liegt nicht vor.",
  });
  expect(analyze(missing).findings.find(({ key }) => key === "task:Labor:block:labor-organization")).toMatchObject({
    status: "unknown", reason: "Profilinformation zur Fähigkeit fehlt; eine bestätigte Abdeckung liegt nicht vor.",
  });
});

it("zählt flexible Aufgaben nicht als zeitlich belegte Mindestbesetzung", () => {
  const task = { kind: "block", id: "lab-sample" } as const;
  const packageWithTask = { ...group("Labor", ["alex"]), content: [task], tasks: [{ id: "flexible-lab-task", ref: task, context: "",
    startMinuteOfDay: null, endMinuteOfDay: null, assignedPersonId: "alex", flexible: true, fromPackage: true as const }] };
  const base = state([packageWithTask], []);
  base.taskProfiles = [{ personId: "alex", included: [task], excluded: [] }];
  const noShift = { ...base, work: { ...base.work!, intervals: base.work!.intervals.filter(({ personId }) => personId !== "alex") } };
  const continuous = { ...noShift, plan: { ...noShift.plan, groups: [{ ...packageWithTask,
    tasks: packageWithTask.tasks.map((entry) => ({ ...entry, flexible: false })) }] } };
  expect(analyze(noShift, continuous).findings.find(({ key }) => key === "task:Labor:block:lab-sample")).toMatchObject({
    status: "unknown", change: "uncertain",
    reason: expect.stringContaining("Kapazität bleibt unklar"),
  });
  expect(analyze(continuous).findings.find(({ key }) => key === "task:Labor:block:lab-sample")).toMatchObject({ status: "gap" });

  const countRule = rule("Labor");
  if (countRule.definition.type === "minimum_count") countRule.definition.target = task;
  const withRule = state([group("Arzt", ["arzt"]), packageWithTask], [countRule]);
  withRule.taskProfiles = base.taskProfiles;
  withRule.work = noShift.work;
  const continuousRule = { ...withRule, plan: { ...withRule.plan, groups: withRule.plan.groups.map((entry) => entry.name === "Labor"
    ? { ...entry, tasks: entry.tasks?.map((item) => ({ ...item, flexible: false })) } : entry) } };
  expect(analyze(withRule, continuousRule).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({
    status: "gap", change: "continuing", planned: 0, possible: 0,
  });
});

it("lässt eine feste Rezeption durch eine flexible MFA-Aufgabe unberührt", () => {
  const reception = { ...group("Empfang", ["alex"]), endMinuteOfDay: 540 };
  const flexible: OrganizationPlanDraft["groups"][number] = { ...group("Labor", ["alex"]), content: [taskRef], tasks: [{
    id: "material-task", ref: taskRef, context: "", assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null, fromPackage: true,
    timing: { mode: "flexible", start: 480, end: 600 },
  }] };
  const after = state([reception, flexible], []);
  after.taskProfiles = [{ personId: "alex", included: [taskRef], excluded: [] }];
  const findings = () => analyze(after).findings;
  expect(findings()).toEqual([expect.objectContaining({ key: "task:Labor:block:material", change: "movable", reason: expect.stringContaining("Ob er für die Erledigung ausreicht") })]);
  after.plan.groups[0].endMinuteOfDay = 600;
  expect(findings()).toEqual([expect.objectContaining({ key: "task:Labor:block:material", status: "unknown", change: "uncertain" })]);
  flexible.personIds = [];
  expect(findings()).toEqual([expect.objectContaining({ key: "task:Labor:block:material", status: "gap" })]);
});

it("prüft den exakten Übergabezeitpunkt und zählt pro Zeitraum jede Person nur einmal", () => {
  const task: NonNullable<OrganizationPlanDraft["groups"][number]["tasks"]>[number] = {
    id: "opening", ref: taskRef, context: "", assignedPersonId: null, fromPackage: true,
    startMinuteOfDay: null, endMinuteOfDay: null, timing: { mode: "point", minute: 540, minimum: 1 },
  };
  const entry = { ...group("Empfang", []), functions: [{ id: "service", title: "Rezeption", sortOrder: 0,
    assignedPersonId: null, suggestedPersonId: null, note: "", content: [taskRef], tasks: [task], assignments: [
      { id: "until-nine", personId: "alex", startMinuteOfDay: 480, endMinuteOfDay: 540 },
      { id: "from-nine", personId: "bea", startMinuteOfDay: 540, endMinuteOfDay: 600 },
    ] }] };
  const after = state([entry], []);
  after.taskProfiles = ["alex", "bea"].map((personId) => ({ personId, included: [taskRef], excluded: [] }));
  const taskFindings = () => analyze(after).findings.filter(({ key }) => key.startsWith("task:service:"));
  expect(taskFindings()).toEqual([]);
  entry.functions[0].assignments.pop();
  expect(taskFindings()).toEqual([expect.objectContaining({ status: "gap", point: true, interval: { start: Date.parse(at("09:00")), end: Date.parse(at("09:00")) + 1 } })]);
  task.timing = { mode: "period", start: 480, end: 600, minimum: 2 };
  entry.functions[0].assignments.push({ id: "duplicate", personId: "alex", startMinuteOfDay: 480, endMinuteOfDay: 540 },
    { id: "second", personId: "bea", startMinuteOfDay: 540, endMinuteOfDay: 600 },
    { id: "overlap", personId: "alex", startMinuteOfDay: 540, endMinuteOfDay: 600 });
  expect(taskFindings()).toEqual([expect.objectContaining({ status: "gap", planned: 1, required: 2, interval: { start: Date.parse(at("08:00")), end: Date.parse(at("09:00")) } })]);
});

it("teilt die Rezeption innerhalb derselben Funktion manuell zwischen Diogo und Narin", () => {
  const reception = { kind: "block", id: "reception" } as const;
  const shiftGroup = { ...group("Empfang", []), endMinuteOfDay: 960, functions: [{ id: "reception-function", title: "Rezeption",
    sortOrder: 0, assignedPersonId: null, suggestedPersonId: null, note: "", content: [reception],
    assignments: [
      { id: "morning", personId: "diogo", startMinuteOfDay: 480, endMinuteOfDay: 720 },
      { id: "afternoon", personId: "narin", startMinuteOfDay: 720, endMinuteOfDay: 960 },
    ],
    tasks: [{ id: "reception-task", ref: reception, context: "", startMinuteOfDay: null, endMinuteOfDay: null,
      assignedPersonId: null, flexible: false, fromPackage: true as const }],
  }] };
  const after = state([shiftGroup], []);
  after.people.push({ id: "diogo", name: "Diogo" }, { id: "narin", name: "Narin" });
  after.taskProfiles = ["diogo", "narin"].map((personId) => ({ personId, included: [reception], excluded: [] }));
  after.work = { ...after.work!, intervals: [
    ...after.work!.intervals,
    { personId: "diogo", startAt: at("08:00"), endAt: at("12:00") },
    { personId: "narin", startAt: at("12:00"), endAt: at("16:00") },
  ] };
  const before = structuredClone(after);
  before.taskProfiles = [];
  before.plan.groups[0].functions[0].assignments = before.plan.groups[0].functions[0].assignments?.map((assignment) => ({ ...assignment, personId: "alex" }));
  const findings = analyze(after, before).findings.filter(({ key }) => key.startsWith("task:reception-function:block:reception:assignment:"));
  expect(findings).toHaveLength(2);
  expect(findings.map(({ status, change, people, interval }) => ({ status, change, people, interval }))).toEqual([
    { status: "ok", change: "changed", people: ["Diogo"], interval: { start: Date.parse(at("08:00")), end: Date.parse(at("12:00")) } },
    { status: "ok", change: "changed", people: ["Narin"], interval: { start: Date.parse(at("12:00")), end: Date.parse(at("16:00")) } },
  ]);
});

it("unterscheidet leere historische Wissensstände von fehlenden und meldet unvollständige Intervalle", () => {
  expect(analyze(empty).missing).toHaveLength(3);
  expect(analyze(state([], [])).missing).toEqual([]);
  expect(analyze({ ...state([], []), rules: undefined }).missing).toContain("Für mindestens einen Planungsstand sind keine Organisationsregeln gespeichert.");
  expect(analyze({ ...state([], []), taskProfiles: undefined }).missing).toContain("Für mindestens einen Planungsstand sind keine Aufgabenprofile gespeichert.");
  expect(analyze({ ...state([], []), rules: [] }).missing).toEqual([]);
  const planned = state([group("Arzt", ["arzt"]), group("Labor", ["alex"])], [rule("Labor")]);
  const incomplete = { ...planned, work: { intervals: planned.work!.intervals.filter(({ personId }) => personId === "arzt") } };
  expect(analyze(incomplete).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({ status: "unknown", planned: 0, possible: 1 });
  const unresolved = rule("Labor");
  unresolved.referenceLabels.target = "Nicht mehr verfügbar";
  expect(analyze({ ...planned, rules: [unresolved] }).findings.find(({ key }) => key === "rule:Labor")).toMatchObject({ status: "unknown", reason: "Regelbezug nicht auflösbar." });
});

it("leitet aus einer vollständigen Baseline keine negative Verfügbarkeit für unbelegte Personen ab", () => {
  const plan = state([group("Arzt", ["arzt"]), group("Labor", ["deniz"])], [rule("Labor")]);
  const work = impactWorkFromBaseline({ baselineVersion: 1, completeness: "complete", capturedAt: at("00:00"),
    source: { provider: "GOOGLE_CALENDAR", id: "fixture" }, period: { startDate: day, endDate: day, timeZone: "Europe/Berlin" },
    intervals: [{ personId: "arzt", personName: "Arzt", startAt: at("08:00"), endAt: at("10:00"), timeZone: "Europe/Berlin" }],
  });
  const result = analyze({ ...plan, work });
  expect(result.missing).toContain("Für einzelne Planpersonen ist keine vollständige Arbeitszeitabdeckung belegt.");
  expect(result.findings.find(({ key }) => key === "rule:Labor")).toMatchObject({ status: "unknown", planned: 0, possible: 1 });
});

it("setzt Gruppen mit mehreren Bereichen nicht mit eindeutiger Personenbesetzung pro Bereich gleich", () => {
  const combined = { ...group("Verbund", ["alex"]), areaIds: ["Anmeldung", "Labor"] };
  const result = analyze(state([group("Arzt", ["arzt"]), combined], [rule("Labor"), rule("Anmeldung")]));
  expect(result.findings.filter(({ key }) => key.startsWith("rule:"))).toEqual([
    expect.objectContaining({ status: "unknown", planned: 0, possible: 1 }),
    expect.objectContaining({ status: "unknown", planned: 0, possible: 1 }),
  ]);
});

it("meldet einen alten Bedarf außerhalb des Entwurfszeitraums nicht als geschlossene Lücke", () => {
  const nextDay = "2026-01-20";
  const before = state([group("Arzt", ["arzt"])], [rule("Labor")]);
  const after = state([], [rule("Labor")]);
  const result = analyzeOrganizationImpact({ startDate: nextDay, endDate: nextDay, timeZone: "Europe/Berlin",
    beforePeriod: { startDate: day, endDate: day }, before, after });
  expect(result.findings.filter(({ key }) => key === "rule:Labor")).toEqual([
    expect.objectContaining({ change: "uncertain", status: "unknown", reason: expect.stringContaining("gespeicherten Zeitraum") }),
  ]);
});