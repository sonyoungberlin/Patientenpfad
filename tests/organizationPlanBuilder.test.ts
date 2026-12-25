const mockPrisma = {
  practiceOrganizationGroup: { findMany: jest.fn() },
  practicePlanningArea: { findMany: jest.fn() },
  practicePlanningPerson: { findMany: jest.fn() },
};
const mockReadLibrary = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/practiceOrganization/library", () => ({ readOrganizationLibrary: mockReadLibrary }));

import { buildOrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanBuilder";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as typeof mockPrisma;
const ref = { kind: "block" as const, id: "block-1" };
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
  mockReadLibrary.mockResolvedValue([{ ...ref, title: "Kurzinfo", description: null, version: undefined, notices: [], availableForPlan: true }]);
});

describe("Organisationsplan-Snapshotbuilder", () => {
  it("löst Praxisreferenzen auf und hält Vorschläge von manueller Besetzung getrennt", async () => {
    const result = await buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft, workloadBaseline: null });
    expect(result?.groups[0]).toMatchObject({ areaNames: ["Empfang"], people: [{ name: "Alex Team" }] });
    expect(result?.groups[0].functions[0]).toMatchObject({ assignedPerson: null, suggestedPerson: { id: "person-1" } });
    expect(result?.groups[0].content[0]).toMatchObject({ title: "Kurzinfo", kind: "block" });
    expect(db.practicePlanningArea.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    expect(db.practicePlanningPerson.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    expect(mockReadLibrary).toHaveBeenCalledWith("practice-1", [ref]);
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

  it("lehnt praxisfremde Quellgruppen ab", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([]);
    const invalidDraft = { ...draft, groups: [{ ...draft.groups[0], sourceGroupId: "foreign-group" }] };
    const result = await buildOrganizationPlanSnapshot({ practiceId: "practice-1", startDate: "2026-12-28", endDate: "2026-12-28", draft: invalidDraft, workloadBaseline: null });
    expect(result).toBeNull();
    expect(db.practiceOrganizationGroup.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
  });
});
