import {
  ORGANIZATION_PLAN_SNAPSHOT_VERSION,
  createOrganizationPlanAssignmentBaseline,
  isOrganizationPlanSnapshot,
  organizationPlanTaskKey,
  parseOrganizationPlanDraft,
  planTaskSuitability,
  validDateKey,
  type OrganizationPlanSnapshot,
} from "@/lib/office/planning/organizationPlanSnapshot";
import { parseReplacements } from "@/lib/practiceOrganization/validation";

const draft = {
  snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
  groups: [{
    id: "group-draft-1",
    sourceGroupId: null,
    date: "2026-12-28",
    name: "Vormittag",
    sortOrder: 0,
    startMinuteOfDay: 480,
    endMinuteOfDay: 720,
    areaIds: ["area-1"],
    personIds: ["person-1"],
    note: "",
    content: [{ kind: "block", id: "block-1" }],
    functions: [{ id: "fn-1", title: "Empfang", sortOrder: 0, assignedPersonId: null, suggestedPersonId: "person-1", note: "", content: [] }],
  }],
  ungroupedFunctions: [{ id: "fn-2", title: "Telefon", sortOrder: 1, assignedPersonId: "person-1", suggestedPersonId: null, note: "", content: [] }],
};

const snapshot = {
  snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
  workloadBaseline: {
    baselineVersion: 1,
    completeness: "complete",
    capturedAt: "2026-12-25T10:00:00.000Z",
    source: { provider: "GOOGLE_CALENDAR", id: "source-1" },
    period: { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin" },
    intervals: [{ personId: "person-1", personName: "Alex Team", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T12:00:00.000Z", timeZone: "Europe/Berlin" }],
  },
  groups: [{
    id: "group-draft-1", sourceGroupId: null, date: "2026-12-28", name: "Vormittag", sortOrder: 0,
    startMinuteOfDay: 480, endMinuteOfDay: 720, areaIds: ["area-1"], areaNames: ["Empfang"],
    people: [{ id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" }], note: "",
    content: [{ kind: "block", id: "block-1", title: "Kurzinfo", description: null, version: null, notices: [] }],
    functions: [{ id: "fn-1", title: "Empfang", sortOrder: 0, assignedPerson: null,
      suggestedPerson: { id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" }, note: "", content: [] }],
  }],
  ungroupedFunctions: [{ id: "fn-2", title: "Telefon", sortOrder: 1,
    assignedPerson: { id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" }, suggestedPerson: null, note: "", content: [] }],
};

describe("Organisationsplan-Snapshots", () => {
  it("unterscheidet bestätigte, ausgeschlossene, zu prüfende und unbekannte Aufgabenprofile", () => {
    const ref = { kind: "block", id: "labor" } as const;
    const profiles = [
      { personId: "confirmed", included: [ref], excluded: [], additional: [] },
      { personId: "excluded", included: [], excluded: [ref] },
      { personId: "pending", included: [], excluded: [], pending: [ref] },
      { personId: "additional", included: [], excluded: [], additional: [ref] },
    ];
    expect(planTaskSuitability(profiles, "confirmed", ref)).toBe("included");
    expect(planTaskSuitability(profiles, "excluded", ref)).toBe("excluded");
    expect(planTaskSuitability(profiles, "pending", ref)).toBe("pending");
    expect(planTaskSuitability(profiles, "missing", ref)).toBe("unknown");
    expect(planTaskSuitability(profiles, "additional", ref)).toBe("unknown");
    expect(planTaskSuitability(profiles, "additional", ref, "additional")).toBe("included");
    expect(planTaskSuitability(profiles, "confirmed", ref, "additional")).toBe("included");
  });

  it("friert ursprüngliche Personen je konkreter Aufgabe ein, ohne Zeiten zu ergänzen", () => {
    const person = { id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" };
    const ref = snapshot.groups[0].content[0];
    const source = {
      ...snapshot,
      groups: [{ ...snapshot.groups[0], people: [person], packagePerson: person, tasks: [{
        id: "task-1", content: ref, context: "Empfang", startMinuteOfDay: 480, endMinuteOfDay: 540,
        assignedPerson: null, fromPackage: true as const,
      }] }],
    } as unknown as OrganizationPlanSnapshot;
    const baseline = createOrganizationPlanAssignmentBaseline(source);
    expect(baseline).toEqual({ version: 1, assignments: [{
      taskKey: organizationPlanTaskKey("group-draft-1", source.groups[0].tasks![0]), personId: person.id, personName: person.name,
      startMinuteOfDay: 480, endMinuteOfDay: 540,
    }] });
    const unknownTime = createOrganizationPlanAssignmentBaseline({ ...source, groups: [{ ...source.groups[0], tasks: undefined }] });
    expect(unknownTime.assignments[0]).toMatchObject({ personId: person.id, startMinuteOfDay: null, endMinuteOfDay: null });
  });

  it("akzeptiert einen vollständigen editierbaren Entwurf mit unbesetzten Funktionen", () => {
    expect(parseOrganizationPlanDraft(draft)).toMatchObject(draft);
    expect(draft).not.toHaveProperty("workloadBaseline");
  });

  it("weist doppelte Kennungen, doppelte Inhalte und ungültige Datumswerte ab", () => {
    const duplicateId = structuredClone(draft);
    duplicateId.ungroupedFunctions[0].id = "fn-1";
    const duplicateContent = structuredClone(draft);
    duplicateContent.groups[0].content.push({ kind: "block", id: "block-1" });
    const invalidDate = structuredClone(draft);
    invalidDate.groups[0].date = "2026-02-30";

    expect(parseOrganizationPlanDraft(duplicateId)).toBeNull();
    expect(parseOrganizationPlanDraft(duplicateContent)).toBeNull();
    expect(parseOrganizationPlanDraft(invalidDate)).toBeNull();
    expect(validDateKey("2024-02-29")).toBe(true);
    expect(validDateKey("2025-02-29")).toBe(false);
  });

  it("prüft gespeicherte Snapshots rekursiv und begrenzt ihre Größe", () => {
    expect(isOrganizationPlanSnapshot(snapshot)).toBe(true);
    const malformed = structuredClone(snapshot);
    malformed.groups[0].people[0].color = "red";
    const oversized = { snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION, workloadBaseline: null, groups: [], ungroupedFunctions: [], padding: "x".repeat(2_000_000) };
    const onSizeLimitExceeded = jest.fn();
    expect(isOrganizationPlanSnapshot(malformed)).toBe(false);
    expect(isOrganizationPlanSnapshot(oversized, onSizeLimitExceeded)).toBe(false);
    expect(onSizeLimitExceeded).toHaveBeenCalledTimes(1);
    expect(parseOrganizationPlanDraft(draft)).not.toBeNull();
    expect(parseOrganizationPlanDraft({ ...draft, padding: "x".repeat(800_000) })).toBeNull();
  });

  it("lehnt nicht vergleichbare oder beschädigte Baseline-Intervalle ab", () => {
    const unknownSource = structuredClone(snapshot);
    unknownSource.workloadBaseline!.source.provider = "unknown";
    const invalidInterval = structuredClone(snapshot);
    invalidInterval.workloadBaseline!.intervals[0].endAt = invalidInterval.workloadBaseline!.intervals[0].startAt;
    const incomplete = structuredClone(snapshot);
    incomplete.workloadBaseline!.completeness = "incomplete";
    expect(isOrganizationPlanSnapshot(unknownSource)).toBe(false);
    expect(isOrganizationPlanSnapshot(invalidInterval)).toBe(false);
    expect(isOrganizationPlanSnapshot(incomplete)).toBe(false);
  });

  it("validiert eine getrennte reguläre Besetzung samt unsicherem TimeMonkey-Referenzabruf", () => {
    const regularStaffing = {
      version: 1,
      sourceWishPlanId: "wish-1",
      sourceWishPlanVersion: 1,
      confirmedBy: "owner-1",
      confirmedAt: "2026-12-29T10:00:00.000Z",
      source: {
        provider: "TIMEMONKEY" as const,
        id: "source-1",
        capturedAt: "2026-12-29T09:00:00.000Z",
        period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" },
        coverageUnproven: true,
      },
      people: [{ id: "person-1", name: "Alex Team", initials: "AT", color: "#246b8e" }],
      shifts: [{ id: "shift-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z", timeZone: "Europe/Berlin" }],
      assignments: [{ id: "segment-1", sourceShiftId: "shift-1", functionId: "fn-1", personId: "person-1",
        startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z", startMinuteOfWeek: 480, endMinuteOfWeek: 720 }],
    };
    const saved = { ...snapshot, regularStaffing };

    expect(isOrganizationPlanSnapshot(saved)).toBe(true);
    expect(isOrganizationPlanSnapshot({ ...saved, regularStaffing: { ...regularStaffing, source: { ...regularStaffing.source, coverageUnproven: undefined } } })).toBe(false);
    expect(isOrganizationPlanSnapshot({ ...saved, regularStaffing: { ...regularStaffing, assignments: [...regularStaffing.assignments,
      { ...regularStaffing.assignments[0], id: "segment-2", functionId: "fn-2", startMinuteOfWeek: 600, endMinuteOfWeek: 660 }] } })).toBe(false);
    expect(isOrganizationPlanSnapshot({ ...saved, regularStaffing: { ...regularStaffing, assignments: [{ ...regularStaffing.assignments[0], functionId: "missing-function" }] } })).toBe(false);
  });

  it("behält historische JSON-Baselines lesbar und validiert die Abdeckung neuer Versionen", () => {
    const person = { personId: "person-1", status: "complete", assignmentKey: "a".repeat(64),
      startAt: "2026-12-27T23:00:00.000Z", endAt: "2026-12-28T23:00:00.000Z" };
    const upgraded = { ...snapshot.workloadBaseline, baselineVersion: 2, coverage: { sourceKey: "b".repeat(64), people: [person] } };
    expect(isOrganizationPlanSnapshot(snapshot)).toBe(true);
    expect(isOrganizationPlanSnapshot({ ...snapshot, workloadBaseline: upgraded })).toBe(true);
    expect(isOrganizationPlanSnapshot({ ...snapshot, workloadBaseline: { ...upgraded, coverage: undefined } })).toBe(false);
    expect(isOrganizationPlanSnapshot({ ...snapshot, workloadBaseline: { ...upgraded, coverage: { ...upgraded.coverage, people: [person, person] } } })).toBe(false);
  });

  it("verlangt Variantendaten für hypothetische Personen in Task-Zuweisungen", () => {
    const hypothetical = { id: "variant:extra", name: "Zusätzliche MFA", initials: "ZM", color: "#64748b", hypothetical: true as const };
    const withTaskAssignment: typeof snapshot & { groups: Array<(typeof snapshot.groups)[number] & { tasks?: unknown[] }> } = structuredClone(snapshot);
    withTaskAssignment.groups[0].tasks = [{ id: "task-extra", content: {
      kind: "block", id: "block-1", title: "Kurzinfo", description: null, version: null, notices: [],
    }, context: "", startMinuteOfDay: null, endMinuteOfDay: null, assignedPerson: hypothetical }];
    const strategicVariant = { source: "Keine externen Daten", sourceIntervals: [], intervals: [], people: [{
      ...hypothetical, areaIds: [], profile: { personId: hypothetical.id, included: [], excluded: [] },
    }] };

    expect(isOrganizationPlanSnapshot({ ...withTaskAssignment, strategicVariant })).toBe(true);
    expect(isOrganizationPlanSnapshot(withTaskAssignment)).toBe(false);
    expect(isOrganizationPlanSnapshot({ ...withTaskAssignment, strategicVariant: { ...strategicVariant, people: [] } })).toBe(false);
  });

  it("validiert zeitweise Bereichsschließungen innerhalb bestehender Ersatzvorgaben", () => {
    const rule = { id: "closure-1", action: null, task: null, groupId: "alt-group", areaId: "alt-area",
      closure: { areaId: "closed-area", startMinuteOfDay: 720, endMinuteOfDay: 840 } };
    expect(parseReplacements([rule])).toEqual([rule]);
    expect(parseReplacements([{ ...rule, action: { kind: "block", id: "alternative" } }])).toEqual([
      { ...rule, action: { kind: "block", id: "alternative" } },
    ]);
    expect(parseReplacements([{ ...rule, closure: { ...rule.closure, endMinuteOfDay: 720 } }])).toBeNull();
    expect(parseReplacements([{ ...rule, closure: { ...rule.closure, areaId: "" } }])).toBeNull();
  });
});
