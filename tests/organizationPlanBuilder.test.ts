const mockPrisma = {
  practiceOrganizationGroup: { findMany: jest.fn() },
  practicePlanningArea: { findMany: jest.fn() },
  practicePlanningPerson: { findMany: jest.fn() },
  practiceOrganizationTemplate: { findFirst: jest.fn(), findMany: jest.fn() },
  practiceOrganizationRule: { findMany: jest.fn() },
};
const mockReadLibrary = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/practiceOrganization/library", () => ({ readOrganizationLibrary: mockReadLibrary }));

import { buildOrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanBuilder";
import { readPlanTaskProfiles } from "@/lib/office/planning/organizationPlanProfiles";
import { materializeStandardOrganization } from "@/lib/office/planning/organizationPlanTemplateApplication";
import { isOrganizationPlanSnapshot, parseOrganizationPlanDraft, planTaskSuitability, type OrganizationPlanDraft } from "@/lib/office/planning/organizationPlanSnapshot";
import { emptyTaskProfile } from "@/lib/practiceOrganization/taskProfile";
import { validateTemplateStructure } from "@/lib/practiceOrganization/validation";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as typeof mockPrisma;
const ref = { kind: "block" as const, id: "block-1" };
const action = { kind: "block" as const, id: "block-action" };
const secondAction = { kind: "block" as const, id: "block-action-2" };
const alex = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
const robin = { id: "person-2", name: "Robin", initials: "R", color: "#000000" };
const build = (input: OrganizationPlanDraft, extra: Partial<Parameters<typeof buildOrganizationPlanSnapshot>[0]> = {}) =>
  buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft: input, workloadBaseline: null, ...extra });
const task = (id: string, context: string, assignedPersonId: string | null = null) => ({
  id, ref, context, assignedPersonId, startMinuteOfDay: 480, endMinuteOfDay: 510,
});
const draft = {
  snapshotVersion: 2 as const,
  groups: [{ id: "draft-group-1", sourceGroupId: null, date: "2026-12-28", name: "Früh", sortOrder: 0,
    startMinuteOfDay: 480, endMinuteOfDay: 720, areaIds: ["area-1"], personIds: ["person-1"], note: "",
    content: [ref], functions: [{ id: "function-1", title: "Anmeldung", sortOrder: 0,
      assignedPersonId: null, suggestedPersonId: "person-1", note: "", content: [] }] }],
  ungroupedFunctions: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  db.practicePlanningArea.findMany.mockResolvedValue([{ id: "area-1", name: "Empfang" }]);
  db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" }]);
  db.practiceOrganizationRule.findMany.mockResolvedValue([]);
  mockReadLibrary.mockResolvedValue([{ ...ref, title: "Kurzinfo", description: null, version: undefined, notices: [], availableForPlan: true }]);
});

describe("Organisationsplan-Snapshotbuilder", () => {
  it("prüft konkrete Funktionsaufgaben fachlich, operative Teilzeiten zeitlich und lässt die Wunschplanung kalenderfrei", async () => {
    const group = draft.groups[0];
    const assigned = { ...group.functions[0], content: [ref], assignedPersonId: alex.id };
    const plan = { ...draft, groups: [{ ...group, functions: [assigned] }] };
    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...alex, task_profile: { ...emptyTaskProfile(), excluded: [ref] } }]);
    expect(await build(plan)).toBeNull();

    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...alex, task_profile: { ...emptyTaskProfile(), added: [ref] } }]);
    const wish = await build(plan);
    expect(wish?.groups[0].functions[0].assignedPerson?.id).toBe(alex.id);
    const loadAssignmentWork = jest.fn(async () => ({ intervals: [{ personId: alex.id,
      startAt: "2026-12-28T07:00:00Z", endAt: "2026-12-28T09:00:00Z" }] }));
    expect(await build(plan, { loadAssignmentWork })).toBeNull();
    expect(loadAssignmentWork).toHaveBeenCalledTimes(1);

    const section = { id: "section", personId: alex.id, startMinuteOfDay: 480, endMinuteOfDay: 600 };
    const split = { ...draft, groups: [{ ...group, functions: [{ ...assigned, assignedPersonId: null, assignments: [section] }] }] };
    const saved = await build(split, { loadAssignmentWork });
    expect(saved?.groups[0].functions[0].assignments?.[0].person.id).toBe(alex.id);
    loadAssignmentWork.mockClear();
    expect(await build(split, { previous: saved, loadAssignmentWork })).toEqual(saved);
    expect(loadAssignmentWork).not.toHaveBeenCalled();

    const outside = { ...split, groups: [{ ...split.groups[0], startMinuteOfDay: 540 }] };
    expect(await build(outside, { loadAssignmentWork })).toBeNull();
    expect(loadAssignmentWork).not.toHaveBeenCalled();

    const double = { ...split, groups: [{ ...split.groups[0], functions: [split.groups[0].functions[0], { ...assigned, id: "overlapping" }] }] };
    expect(await build(double, { previous: saved })).toBeNull();
    const historical = { ...saved!, groups: [{ ...saved!.groups[0], functions: [saved!.groups[0].functions[0],
      { ...saved!.groups[0].functions[0], id: "overlapping", assignedPerson: alex, assignments: undefined,
        tasks: saved!.groups[0].functions[0].tasks?.map((task) => ({ ...task, id: `overlapping-${task.id}` })) }] }] };
    expect(await build(double, { previous: historical })).not.toBeNull();
  });

  it("friert eine von fünf Paketpositionen als Kette ein, ohne historische Fassungen neu aufzulösen", async () => {
    const chain = { kind: "chain" as const, id: "chain-v2" };
    const definition = { startStepId: "start", steps: [{ id: "start", catalogEntryId: "pin-v5" }, { id: "video", catalogEntryId: "video-v1" }], transitions: [
      { id: "choice", fromStepId: "start", kind: "QUESTION", question: { prompt: "Termin", answers: [
        { id: "video", label: "Video", targetStepId: "video" }, { id: "end", label: "Ende", targetStepId: null },
      ] } }, { id: "end", fromStepId: "video", kind: "DIRECT", targetStepId: null },
    ] };
    const steps = [{ id: "start", processId: "pin-v5", title: "Start", version: 5, required: true, standards: [] },
      { id: "video", processId: "video-v1", title: "Video", version: 1, required: false, standards: [] }];
    const standalone = ["eins", "zwei", "drei", "vier"].map((id) => ({ kind: "process" as const, id }));
    const group = { ...draft.groups[0], content: [...standalone, chain], functions: [] };
    mockReadLibrary.mockResolvedValue([
      { ...chain, title: "Sprechstunde", description: null, version: 2, notices: [], availableForPlan: true, chainDefinition: definition, steps },
      ...standalone.map((item) => ({ ...item, title: item.id, description: null, version: 1, notices: [], availableForPlan: true })),
    ]);
    const saved = await build({ ...draft, groups: [group] });
    expect(saved?.groups[0].content).toHaveLength(5);
    expect(saved?.groups[0].tasks?.filter(({ content }) => content.kind === "chain").map(({ content }) => content)).toMatchObject([
      { ...chain, stepId: "start", processId: "pin-v5", required: true }, { ...chain, stepId: "video", processId: "video-v1", required: false },
    ]);
    const repeated = await build({ ...draft, groups: [group, { ...group, id: "anderer-kontext", sortOrder: 1 }] });
    expect(repeated?.groups.map((item) => item.tasks?.length)).toEqual([6, 6]);
    const pinnedProcess = { kind: "process" as const, id: "pin-v5" };
    const library = await mockReadLibrary();
    const otherChain = { kind: "chain" as const, id: "another-chain" };
    const libraryChain = library.find((item: { kind: string }) => item.kind === "chain");
    mockReadLibrary.mockResolvedValueOnce([...library, { ...libraryChain, ...otherChain },
      { ...pinnedProcess, title: "Start", description: null, version: 5, notices: [], availableForPlan: true }]);
    const sharedPin = await build({ ...draft, groups: [{ ...group, content: [...group.content, pinnedProcess, otherChain] }] });
    expect(sharedPin?.groups[0].tasks?.filter(({ content }) => content.id === pinnedProcess.id || content.processId === pinnedProcess.id)).toHaveLength(3);
    mockReadLibrary.mockResolvedValueOnce(library);
    expect(await build({ ...draft, groups: [{ ...group, content: [...group.content, group.content.at(-1)!] }] })).toBeNull();
    mockReadLibrary.mockClear().mockResolvedValue([]);
    const restored = await build({ ...draft, groups: [group] }, { previous: saved });
    expect(restored?.groups[0].tasks).toEqual(saved?.groups[0].tasks);
    expect(mockReadLibrary).not.toHaveBeenCalled();
    const forged = { ...task("forged", ""), ref: { ...chain, stepId: "not-in-chain" }, fromPackage: true as const };
    expect(await build({ ...draft, groups: [{ ...group, tasks: [forged] }] }, { previous: saved })).toBeNull();
  });
  it("friert für denselben Baustein verschiedene Zeitbindungen je Zuordnung ein", async () => {
    const groupTiming = { mode: "point" as const, minute: 480, minimum: 1 };
    const functionTiming = { mode: "flexible" as const, start: 540, end: 660 };
    const source = { id: "source", name: "Früh", startMinuteOfDay: 480, endMinuteOfDay: 720, content: [ref],
      areaIds: ["area-1"], personIds: [alex.id], taskTimings: [{ ref, timing: groupTiming }] };
    const slot = { id: "slot", title: "Material", sortOrder: 0, suggestedPersonId: null, blockIds: [ref.id], taskTimings: [{ ref, timing: functionTiming }] };
    const structure = validateTemplateStructure({ version: 3, standardWeekdays: [1],
      groups: [{ groupId: source.id, sortOrder: 0, sharedBlockIds: [], functions: [slot] }], ungroupedFunctions: [] })!;
    const day = "2026-12-28";
    let id = 0;
    const materialized = materializeStandardOrganization({ startDate: day, endDate: day, groups: [source], templates: [{ id: "template", title: "Früh", description: null, structure }],
      areas: [{ id: "area-1" }], people: [alex], createId: () => `instance-${++id}` })!;
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: source.id, name: source.name, content_refs: [ref] }]);
    const ungroupedDraft = { ...materialized, groups: materialized.groups.map((group) => ({ ...group, functions: group.functions.map((fn) => ({ ...fn, originTemplate: undefined })) })) };
    const saved = await build(ungroupedDraft);
    expect(saved?.groups[0].tasks?.[0].timing).toEqual(groupTiming);
    expect(saved?.groups[0].functions[0].tasks?.[0].timing).toEqual(functionTiming);
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(saved)))).toBe(true);
  });
  it("friert Fallprofil und Standardfassung getrennt ein und zählt delegierte Arbeit nur einmal je Paket", async () => {
    const profile = { kind: "case-profile", id: "profile-1" } as const;
    const delegated = { kind: "delegated-task", id: "profile-1:check-1" } as const;
    const linked = { ...profile, standardEntryId: "process-1" };
    const base = { ...profile, title: "Vorbereitung", description: null, availableForPlan: true, notices: ["Kein Standard verknüpft"] };
    const standards = [{ title: "Arbeitsplatz", criteria: ["Kriterium"], implementation: "Material bereitstellen" }];
    const linkedItem = { ...base, ...linked, version: 2, standards, notices: [] };
    mockReadLibrary.mockResolvedValue([base, { ...delegated, title: "Arbeitsplatz vorbereiten", availableForPlan: true, description: null, notices: [] }]);
    const input = { ...draft, groups: [{ ...draft.groups[0], content: [profile, delegated] }] };
    const saved = await build(input);
    expect(saved?.groups[0].tasks?.map(({ content }) => content.kind)).toEqual([profile.kind, delegated.kind]);
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(saved)))).toBe(true);

    mockReadLibrary.mockClear().mockResolvedValue([linkedItem]);
    const unchanged = await build(input, { previous: saved! });
    expect(mockReadLibrary).not.toHaveBeenCalled();
    expect(unchanged?.groups[0].content).toEqual(saved?.groups[0].content);

    const explicit = await build({ ...input, groups: [{ ...input.groups[0], content: [linked, delegated] }] }, { previous: saved! });
    expect(explicit?.groups[0].content[0]).toMatchObject({ ...linked, version: 2, standards });
    expect(explicit?.groups[0].tasks?.[0].content).toMatchObject({ ...linked, standards });
    expect(explicit?.groups[0].tasks?.[1].content).not.toHaveProperty("standards");
    expect(explicit?.groups[0].tasks).toHaveLength(2);
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(explicit)))).toBe(true);

    const duplicate = { ...task("duplicate", "Doppelt"), ref: delegated };
    const invalid = { ...input, groups: [{ ...input.groups[0], tasks: [duplicate] }] };
    expect(await build(invalid, { previous: saved! })).toBeNull();
  });

  it("materialisiert nur ausdrücklich gesetzte Standardtage mit eindeutigen Instanzen und erhaltener Slot-Herkunft", () => {
    let id = 0;
    const group = { id: "group-1", name: "Früh", startMinuteOfDay: 480, endMinuteOfDay: 720,
      content: [ref], areaIds: ["area-1"], personIds: ["person-1"] };
    const template = {
      id: "template-1", title: "Frühteam", description: null,
      structure: { version: 3 as const, standardWeekdays: [1, 3, 5], groups: [{ groupId: group.id, sortOrder: 0,
        sharedBlockIds: [], additionalContent: [action], omittedContent: [ref], functions: [{ id: "slot-1", title: "Anmeldung",
          blockIds: [ref.id], suggestedPersonId: "person-1", assignedPersonId: "person-2", sortOrder: 0 }] }],
        ungroupedFunctions: [{ id: "slot-2", title: "Telefon", blockIds: [], suggestedPersonId: null, sortOrder: 0 }] },
    };
    const secondTemplate = { ...template, id: "template-2", title: "Zusatz", structure: { ...template.structure,
      standardWeekdays: [1], groups: template.structure.groups, ungroupedFunctions: [] } };
    const materialized = materializeStandardOrganization({ startDate: "2026-01-05", endDate: "2026-01-11",
      templates: [template, secondTemplate, template], groups: [group], areas: [{ id: "area-1" }],
      people: [{ id: "person-1" }], createId: () => `instance-${++id}` });
    expect(materialized?.groups.map(({ date, name }) => [date, name])).toEqual([
      ["2026-01-05", "Früh"], ["2026-01-05", "Frühteam · Weitere Funktionen"], ["2026-01-05", "Früh"],
      ["2026-01-07", "Früh"], ["2026-01-07", "Frühteam · Weitere Funktionen"],
      ["2026-01-09", "Früh"], ["2026-01-09", "Frühteam · Weitere Funktionen"],
    ]);
    const functions = materialized?.groups.flatMap((entry) => entry.functions) ?? [];
    expect(new Set(materialized?.groups.map((entry) => entry.id)).size).toBe(materialized?.groups.length);
    expect(new Set(functions.map((entry) => entry.id)).size).toBe(functions.length);
    expect(functions[0]).toMatchObject({ assignedPersonId: null, suggestedPersonId: "person-1", originTemplate: { templateId: "template-1", slotId: "slot-1" } });
    expect(materialized?.groups[0].content).toEqual([action]);
    expect(materializeStandardOrganization({ startDate: "2026-01-05", endDate: "2026-01-05",
      templates: [{ ...template, structure: { ...template.structure, version: 2 as const, standardWeekdays: undefined } }],
      groups: [group], areas: [], people: [], createId: () => "legacy" })?.groups).toEqual([]);
  });

  it("speichert ein vollständiges Mo–Fr-Muster mit wiederholten umfangreichen Paketreferenzen und leeren Sollplätzen", async () => {
    const startDate = "2027-01-04";
    const endDate = "2027-01-08";
    const groups = [["Rezeption", 7], ["MFA/Labor", 7], ["Ärzte", 4]].map(([name, count], index) => ({
      id: `package-${index}`, name: String(name), startMinuteOfDay: 480, endMinuteOfDay: 1080, areaIds: [], personIds: [],
      content: Array.from({ length: Number(count) }, (_, taskIndex) => ({ kind: "process" as const, id: `process-${index}-${taskIndex}` })),
    }));
    const slotNames = [["Rezeption Früh", "Rezeption Spät"], ["Labor", "Assistenz Früh", "Assistenz Spät"], ["Ärztlicher Dienst"]];
    const labTasks = groups[1].content.slice(0, 2);
    const template = { id: "weekly-template", title: "Musterplan", description: null, structure: { version: 3 as const,
      standardWeekdays: [1, 2, 3, 4, 5], ungroupedFunctions: [], groups: groups.map((group, index) => ({ groupId: group.id,
        sortOrder: index, sharedBlockIds: [], functions: slotNames[index].map((title, slotIndex) => ({
          id: `slot-${index}-${slotIndex}`, title, blockIds: [], sortOrder: slotIndex, suggestedPersonId: null,
          ...(title === "Labor" ? { selectedContent: labTasks } : {}),
          staffingRequirement: { count: 1, startMinuteOfDay: 480, endMinuteOfDay: 720 },
        })),
      })),
    } };
    db.practiceOrganizationGroup.findMany.mockResolvedValue(groups.map(({ id }) => ({ id, archived_at: null })));
    db.practiceOrganizationTemplate.findFirst.mockResolvedValue(template);
    db.practiceOrganizationTemplate.findMany.mockResolvedValue([template]);
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    mockReadLibrary.mockResolvedValue(groups.flatMap(({ content }) => content.map((ref) => ({ ...ref, title: ref.id,
      description: null, version: 1, notices: [], availableForPlan: true, standards: Array.from({ length: 3 }, () => ({
        title: "Arbeitsstandard", criteria: [], implementation: "Ausführlicher Standard. ".repeat(90),
      })),
    }))));
    const parsed = { ...template, structure: validateTemplateStructure(template.structure)! };
    const materialize = (endDate: string) => materializeStandardOrganization({ startDate, endDate, groups, areas: [], people: [], templates: [parsed] })!;
    expect(await build(materialize(startDate), { startDate, endDate: startDate, sourceTemplateId: template.id })).not.toBeNull();
    const week = materialize(endDate);
    for (const sourceTemplateId of [template.id, undefined]) {
      const saved = await build(week, { startDate, endDate, sourceTemplateId });
      expect(saved).not.toBeNull();
      expect(JSON.stringify(saved).length).toBeGreaterThan(750_000);
      expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(saved)))).toBe(true);
      expect(new Set(saved?.groups.map(({ date }) => date)).size).toBe(5);
      expect(saved?.groups.map(({ tasks }) => tasks?.map(({ content }) => content.id))).toEqual(
        Array.from({ length: 5 }, () => groups.map(({ content }) => content.map(({ id }) => id))).flat(),
      );
      expect(saved?.groups.flatMap(({ functions }) => functions)).toHaveLength(30);
      const functions = saved!.groups.flatMap((group) => group.functions);
      expect(functions.every(({ assignedPerson }) => !assignedPerson)).toBe(true);
      expect(functions.filter(({ title }) => title === "Labor").map(({ content }) => content.map(({ id }) => id)))
        .toEqual(Array.from({ length: 5 }, () => labTasks.map(({ id }) => id)));
      expect(functions.filter(({ title }) => title !== "Labor").every(({ content }) => !content.length)).toBe(true);
    }
  });

  it("löst Praxisreferenzen auf und hält Vorschläge von manueller Besetzung getrennt", async () => {
    const result = await buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft, workloadBaseline: null });
    expect(result?.groups[0]).toMatchObject({ areaNames: ["Empfang"], people: [{ name: "Alex Team" }] });
    expect(result?.groups[0].functions[0]).toMatchObject({ assignedPerson: null, suggestedPerson: { id: "person-1" } });
    expect(result?.groups[0].content[0]).toMatchObject({ title: "Kurzinfo", kind: "block" });
    expect(db.practicePlanningArea.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    expect(db.practicePlanningPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    expect(mockReadLibrary).toHaveBeenCalledWith("practice-1", [ref]);
  });

  it("friert zeitabschnittsbezogene Funktionszuständigkeiten mit Personenreferenzen ein", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([alex, robin]);
    const assignments = [
      { id: "morning", personId: alex.id, startMinuteOfDay: 480, endMinuteOfDay: 720 },
      { id: "afternoon", personId: robin.id, startMinuteOfDay: 720, endMinuteOfDay: 960 },
    ];
    const input = { ...draft, groups: [{ ...draft.groups[0], endMinuteOfDay: 960, functions: [{
      ...draft.groups[0].functions[0], assignments,
    }] }] };
    const result = await build(input);
    expect(result?.groups[0].functions[0].assignments).toEqual([
      { id: "morning", person: alex, startMinuteOfDay: 480, endMinuteOfDay: 720 },
      { id: "afternoon", person: robin, startMinuteOfDay: 720, endMinuteOfDay: 960 },
    ]);
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(result)))).toBe(true);
  });

  it("friert vorgesehene, noch zu prüfende Laborfähigkeiten getrennt von fehlender Profilinformation ein", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "labor", name: "Labor", archived_at: null, content_refs: [ref] }]);
    const [pending, missing] = await Promise.all([
      readPlanTaskProfiles("practice-1", [{ id: alex.id, task_profile: { ...emptyTaskProfile(), groupIds: ["labor"] } }]),
      readPlanTaskProfiles("practice-1", [{ id: robin.id, task_profile: emptyTaskProfile() }]),
    ]);
    expect(pending[0]).toMatchObject({ personId: alex.id, included: [], pending: [ref] });
    expect(planTaskSuitability(pending, alex.id, ref)).toBe("pending");
    expect(missing[0]).toMatchObject({ personId: robin.id, included: [], pending: [] });
    expect(planTaskSuitability(missing, robin.id, ref)).toBe("unknown");
  });

  it("friert aktive relevante Regeln bei neuen Plänen ein und bewahrt sie bei Bearbeitung", async () => {
    const definition = {
      type: "minimum_count", trigger: ref, triggerCount: 2, target: { kind: "area", id: "area-1" },
      requiredCount: 3, startMinuteOfDay: 480, endMinuteOfDay: 720,
    };
    db.practiceOrganizationRule.findMany.mockResolvedValue([{ id: "rule-1", definition }]);
    const created = await build(draft);
    expect(created?.organizationRules).toEqual([{
      id: "rule-1", definition,
      referenceLabels: { trigger: "Kurzinfo", target: "Empfang" },
    }]);
    db.practiceOrganizationRule.findMany.mockResolvedValue([{ id: "rule-2", definition: { type: "prerequisite_check", instruction: "Neu", scope: null } }]);
    const edited = await build(draft, { previous: created! });
    expect(edited?.organizationRules).toEqual(created?.organizationRules);
    expect(db.practiceOrganizationRule.findMany).toHaveBeenCalledTimes(1);
  });

  it("bewahrt aktivierte Ausfallantworten beim Snapshot-Roundtrip", async () => {
    const taskInput = { ...task("absence-task", "Empfang", alex.id), fromPackage: true as const,
      appliedAbsenceResponse: { ruleId: "absence-rule", outcome: "omit" as const } };
    const withTask = { ...draft, ungroupedFunctions: [{ id: "absence-function", title: "Empfang", sortOrder: 0,
      assignedPersonId: null, suggestedPersonId: null, note: "", content: [ref], tasks: [taskInput] }] };
    const result = await build(withTask);
    expect(result?.ungroupedFunctions[0].tasks?.[0]).toMatchObject({
      id: taskInput.id, assignedPerson: { id: alex.id }, appliedAbsenceResponse: { ruleId: "absence-rule", outcome: "omit" },
    });
  });

  it("bewahrt archivierte Regelreferenzen in einem bestehenden Plansnapshot unverändert", async () => {
    const snapshot = await build(draft);
    const frozenRules = [{
      id: "rule-frozen",
      definition: { type: "minimum_count" as const, trigger: ref, triggerCount: 1, target: { kind: "group" as const, id: "group-archived" }, requiredCount: 2, startMinuteOfDay: null, endMinuteOfDay: null },
      referenceLabels: { trigger: "Frühere Aufgabe", target: "Archivierte Gruppe" },
    }];
    const previous = { ...snapshot!, organizationRules: frozenRules };
    db.practiceOrganizationRule.findMany.mockClear();
    const edited = await build(draft, { previous });
    expect(edited?.organizationRules).toEqual(frozenRules);
    expect(db.practiceOrganizationRule.findMany).not.toHaveBeenCalled();
  });

  it("behält eingefrorene Personen-, Bereichs- und Bibliotheksnamen trotz späterer Archivierung bei", async () => {
    const previous = {
      snapshotVersion: 2,
      workloadBaseline: null,
      groups: [{ id: "draft-group-1", sourceGroupId: "group-archived", date: "2026-12-28", name: "Früh", sortOrder: 0,
        startMinuteOfDay: 480, endMinuteOfDay: 720, areaIds: ["area-1"], areaNames: ["Alter Empfang"],
        people: [{ id: "person-1", name: "Frühere Person", initials: "FP", color: "#246b8e" }], note: "",
        content: [{ kind: "block", id: "block-1", title: "Frühere Kurzinfo", description: null, version: null, notices: [] }],
        functions: [] }],
      ungroupedFunctions: [],
    };
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-archived", archived_at: new Date() }]);
    const sameDraft = { ...draft, groups: [{ ...draft.groups[0], sourceGroupId: "group-archived" }] };
    const result = await buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft: sameDraft, workloadBaseline: null, previous });
    expect(result?.groups[0]).toMatchObject({ areaNames: ["Alter Empfang"], people: [{ name: "Frühere Person" }], content: [{ title: "Frühere Kurzinfo" }] });
    expect(mockReadLibrary).not.toHaveBeenCalled();
  });

  it("behält bestehende archivierte Personenzuordnungen und weist neue Planzuordnungen ab", async () => {
    const previous = await build(draft);
    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...alex, archived_at: new Date() }]);

    const unchanged = await build(draft, { previous: previous! });
    expect(unchanged?.groups[0].people).toEqual(previous?.groups[0].people);
    expect(unchanged?.groups[0].functions[0].suggestedPerson).toEqual(previous?.groups[0].functions[0].suggestedPerson);

    const newAssignment = { ...draft, groups: [{ ...draft.groups[0], functions: [{
      ...draft.groups[0].functions[0], id: "new-function", assignedPersonId: alex.id, suggestedPersonId: null,
    }] }] };
    expect(await build(newAssignment, { previous: previous! })).toBeNull();
  });

  it("lehnt praxisfremde Quellgruppen ab", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([]);
    const invalidDraft = { ...draft, groups: [{ ...draft.groups[0], sourceGroupId: "foreign-group" }] };
    const result = await buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft: invalidDraft, workloadBaseline: null });
    expect(result).toBeNull();
    expect(db.practiceOrganizationGroup.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
  });

  it("bewahrt Einzelzuständigkeiten, Kontexte und Profilstand bei Wechsel der Paketperson", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([
      { ...alex, task_profile: { ...emptyTaskProfile(), added: [ref] } },
      { ...robin, task_profile: { ...emptyTaskProfile(), excluded: [ref] } },
    ]);
    const group = { ...draft.groups[0], areaIds: [], packagePersonId: alex.id,
      tasks: [{ ...task("standard", "Anmeldung", robin.id), fromPackage: true as const }, task("labor", "Labor")] };
    const first = await build({ ...draft, groups: [group] });
    expect(first?.groups[0]).toMatchObject({ packagePerson: alex, tasks: [
      { id: "standard", context: "Anmeldung", assignedPerson: robin }, { id: "labor", context: "Labor", assignedPerson: null },
    ] });
    expect(planTaskSuitability(first?.taskProfiles, alex.id, ref)).toBe("unknown");
    expect(planTaskSuitability(first?.taskProfiles, alex.id, ref, "additional")).toBe("included");
    expect(planTaskSuitability(first?.taskProfiles, robin.id, ref)).toBe("excluded");
    expect(planTaskSuitability(first?.taskProfiles, robin.id, action)).toBe("unknown");

    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...robin, task_profile: { ...emptyTaskProfile(), added: [ref] } }]);
    mockReadLibrary.mockClear();
    const result = await build({ ...draft, groups: [{ ...group, packagePersonId: robin.id, tasks: undefined }] }, { previous: first });
    expect(result?.groups[0]).toMatchObject({ packagePerson: robin, tasks: first?.groups[0].tasks });
    expect(result?.taskProfiles).toEqual(first?.taskProfiles);
    expect(mockReadLibrary).not.toHaveBeenCalled();
    expect(await build({ ...draft, groups: [{ ...group, tasks: [task("foreign", "Labor", "foreign-person")] }] })).toBeNull();
  });

  it("friert Gruppen- und Vorlagenvorgaben ein, übernimmt aber nur ausdrücklich ausgewählte Ersatzhandlungen", async () => {
    const action = { kind: "process", id: "published-package-replacement" } as const;
    const secondAction = { kind: "process", id: "published-task-replacement" } as const;
    const process = { kind: "process", id: "published-task" } as const;
    const forPackage = { id: "group-rule", action, task: null, groupId: "alternative", areaId: "area-1" };
    const forTask = { id: "task-rule", action: secondAction, task: process, groupId: null, areaId: null };
    const legacy = { ...forTask, id: "legacy-rule", task: ref };
    const forFunction = { id: "slot-rule", action: null, task: null, groupId: "alternative", areaId: null };
    db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ id: "source-group", archived_at: null, replacement_rules: [forPackage, forTask, legacy] }])
      .mockResolvedValueOnce([{ id: "alternative", name: "Ersatzteam" }]);
    db.practiceOrganizationTemplate.findFirst.mockResolvedValue({ id: "template-1", structure: { version: 2, groups: [{ groupId: "source-group", sortOrder: 0,
      sharedBlockIds: [], functions: [{ id: "function-1", title: "Anmeldung", sortOrder: 0, blockIds: [], replacements: [forFunction] }] }], ungroupedFunctions: [] } });
    db.practicePlanningPerson.findMany.mockResolvedValue([alex, robin]);
    mockReadLibrary.mockResolvedValue([process, action, secondAction].map((item) => ({ ...item, title: item.id, description: null, notices: [], availableForPlan: true })));
    const group = { ...draft.groups[0], sourceGroupId: "source-group", areaIds: [], packagePersonId: alex.id,
      content: [process], tasks: [{ ...task("standard", "Anmeldung"), ref: process, fromPackage: true as const }, { ...task("labor", "Labor"), ref: process }] };
    const first = await build({ ...draft, groups: [group] }, { sourceTemplateId: "template-1" });
    expect(first?.groups[0].tasks?.map(({ id }) => id)).toEqual(["standard", "labor"]);
    expect(first?.groups[0].replacements).toMatchObject([
      { ...forPackage, groupName: "Ersatzteam", areaName: "Empfang", content: { title: action.id } },
      { ...forTask, content: { title: secondAction.id } },
    ]);
    expect(first?.groups[0].functions[0].replacements).toMatchObject([{ ...forFunction, content: null }]);
    expect(db.practiceOrganizationTemplate.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));

    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "source-group", archived_at: null, replacement_rules: [] }]);
    mockReadLibrary.mockClear();
    const manual = [
      { ...task("manual-package", "", alex.id), ref: action, replacementId: "group-rule" },
      { ...task("manual-lab", "Labor", robin.id), ref: secondAction, replacementId: "task-rule", replacesTaskId: "labor" },
    ];
    const adopted = await build({ ...draft, groups: [{ ...group, tasks: [...group.tasks, ...manual] }] }, { previous: first });
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(adopted)))).toBe(true);
    expect(adopted?.groups[0].tasks?.slice(2)).toMatchObject([
      { replacementId: "group-rule", assignedPerson: alex, content: { title: action.id } },
      { replacementId: "task-rule", replacesTaskId: "labor", assignedPerson: robin },
    ]);
    expect(adopted?.groups[0].replacements).toEqual(first?.groups[0].replacements);
    expect(mockReadLibrary).not.toHaveBeenCalled();
    expect(await build({ ...draft, groups: [{ ...group, tasks: [...group.tasks, { ...manual[1], replacesTaskId: "missing" }] }] }, { previous: first })).toBeNull();
  });

  it("löst bei wiederholten Funktionsinstanzen die Regeln über jede konkrete Vorlagenherkunft auf", async () => {
    const replacement = (id: string) => ({ id, action: null, task: null, groupId: "alternative", areaId: null });
    db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ id: "source-group", archived_at: null, replacement_rules: [] }])
      .mockResolvedValueOnce([{ id: "alternative", name: "Ersatzteam" }]);
    db.practiceOrganizationTemplate.findMany.mockResolvedValue([
      { id: "template-1", structure: { version: 3, standardWeekdays: [1], groups: [{ groupId: "source-group", sortOrder: 0,
        sharedBlockIds: [], functions: [{ id: "slot-1", title: "Telefon", blockIds: [], sortOrder: 0, replacements: [replacement("rule-1")] }] }], ungroupedFunctions: [] } },
      { id: "template-2", structure: { version: 3, standardWeekdays: [1], groups: [{ groupId: "source-group", sortOrder: 0,
        sharedBlockIds: [], functions: [{ id: "slot-1", title: "Anmeldung", blockIds: [], sortOrder: 0, replacements: [replacement("rule-2")] }] }], ungroupedFunctions: [] } },
    ]);
    const repeated = { ...draft, groups: [{ ...draft.groups[0], sourceGroupId: "source-group", areaIds: [],
      functions: [
        { ...draft.groups[0].functions[0], id: "instance-1", originTemplate: { templateId: "template-1", slotId: "slot-1" } },
        { ...draft.groups[0].functions[0], id: "instance-2", originTemplate: { templateId: "template-2", slotId: "slot-1" } },
      ] }] };
    const result = await build(repeated);
    expect(db.practiceOrganizationTemplate.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: ["template-1", "template-2"] } }) }));
    const templates = await db.practiceOrganizationTemplate.findMany.mock.results[0].value;
    expect(validateTemplateStructure(templates[0].structure)?.groups[0].functions[0].replacements).toEqual([replacement("rule-1")]);
    expect(result?.groups[0].functions.map(({ id, originTemplate, replacements }) => ({ id, originTemplate, rules: replacements?.map((rule) => rule.id) }))).toEqual([
      { id: "instance-1", originTemplate: { templateId: "template-1", slotId: "slot-1" }, rules: ["rule-1"] },
      { id: "instance-2", originTemplate: { templateId: "template-2", slotId: "slot-1" }, rules: ["rule-2"] },
    ]);
    expect(isOrganizationPlanSnapshot(JSON.parse(JSON.stringify(result)))).toBe(true);
  });

  it("prüft eindeutige Aufgabeninstanzen und belässt ein historisches Profil unbekannt", async () => {
    const group = { ...draft.groups[0], tasks: [task("same", "Anmeldung"), task("same", "Labor")] };
    expect(parseOrganizationPlanDraft({ ...draft, groups: [group] })).toBeNull();
    const newPlan = await build(draft);
    const previous = { ...newPlan, taskProfiles: undefined };
    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...alex, task_profile: { ...emptyTaskProfile(), added: [ref] } }]);
    const result = await build(draft, { previous });
    expect(result?.taskProfiles).toBeUndefined();
    expect(planTaskSuitability(result?.taskProfiles, alex.id, ref)).toBe("unknown");
  });
});
