const mockState = { role: "OWNER" as string | null, isAdmin: false };
const mockPrisma = {
  $transaction: jest.fn(),
  practicePlanningPerson: {
    findMany: jest.fn(), findFirst: jest.fn(), count: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn(),
  },
  practicePlanningArea: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationGroup: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationBlock: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationTemplate: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationRule: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
  practicePlanningPersonArea: { count: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  practicePlanningPersonGroup: { count: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationGroupArea: { count: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationTemplateGroup: { count: jest.fn(), createMany: jest.fn(), deleteMany: jest.fn() },
  practiceOrganizationPlan: { findMany: jest.fn() },
  practicePlanningResourceMapping: { count: jest.fn() },
  googleCalendarSelection: { count: jest.fn() },
  practiceCatalogEntry: { findMany: jest.fn() },
  libraryCaseProfile: { findMany: jest.fn() },
  libraryCheckpoint: { findMany: jest.fn() },
  practiceCaseChain: { findMany: jest.fn() },
};
mockPrisma.$transaction.mockImplementation((callback: (transaction: unknown) => unknown) => callback(mockPrisma));

jest.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
jest.mock("@/lib/authz", () => ({
  requirePracticeRole: jest.fn(async (_request: unknown, roles: string[]) => {
    if (!mockState.role || !roles.includes(mockState.role)) {
      const { NextResponse } = await import("next/server");
      return { account: null, error: NextResponse.json({ ok: false }, { status: 403 }) };
    }
    return {
      account: {
        id: "account-1",
        is_approved: true,
        is_admin: mockState.isAdmin,
        current_practice: { id: "practice-1", is_approved: true, disabled_at: null },
        memberships: [{ practice_id: "practice-1", role: mockState.role }],
      },
      error: null,
    };
  }),
  requirePracticeRoleFromCookies: jest.fn(),
}));

import { NextRequest } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import { emptyTaskProfile } from "@/lib/practiceOrganization/taskProfile";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "@/app/api/practice/organization/route";
import { DELETE, PATCH, POST as duplicateEntry } from "@/app/api/practice/organization/[kind]/[id]/route";

const db = prisma as unknown as Record<string, Record<string, jest.Mock>> & { $transaction: jest.Mock };
const authMock = requirePracticeRole as jest.Mock;
const blockedFoundationCases = [
  { kind: "person", delegate: "practicePlanningPerson", setup: () => db.practicePlanningResourceMapping.count.mockResolvedValueOnce(1) },
  { kind: "area", delegate: "practicePlanningArea", setup: () => db.practicePlanningPersonArea.count.mockResolvedValueOnce(1) },
  { kind: "group", delegate: "practiceOrganizationGroup", setup: () => db.practicePlanningPersonGroup.count.mockResolvedValueOnce(1) },
  { kind: "block", delegate: "practiceOrganizationBlock", setup: () => db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ content_refs: [blockRef] }]) },
  { kind: "template", delegate: "practiceOrganizationTemplate", setup: () => db.practicePlanningPerson.findMany.mockResolvedValueOnce([{ task_profile: { templateIds: ["template-1"] } }]) },
  { kind: "rule", delegate: "practiceOrganizationRule", setup: () => db.practiceOrganizationPlan.findMany.mockResolvedValueOnce([{ snapshot: { rules: [{ ruleId: "rule-1" }] } }]) },
] as const;

function request(method: string, body?: unknown): NextRequest {
  return new NextRequest("https://patientenpfad.teamwork.contact/api/practice/organization", {
    method,
    ...(body === undefined ? {} : {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
}

function params(kind: string, id: string) {
  return { params: Promise.resolve({ kind, id }) };
}

const processRef = { kind: "process", id: "process-1" } as const;
const chainRef = { kind: "chain", id: "chain-1" } as const;
const blockRef = { kind: "block", id: "block-1" } as const;
const processEntry = {
  id: processRef.id, title: "Sprechstundenvorbereitung", description: null, version: 2,
  is_catalog_active: true, is_current_version: true,
  snapshot: { processKind: "practice-workflow", snapshotVersion: 2, caseProfileId: "profile-1", caseProfileTitle: "Vorbereitung",
    completedAt: "2026-12-25", checkpoints: [{ checkpointId: "check-1", checkpointTitle: "Arbeitsplatz", decision: "OPTIONAL",
      definition: { checkpointId: "check-1", checkpointTitle: "Arbeitsplatz", checkpointAnchors: [], selectedAnchorIds: [], implementation: "Material bereitstellen" } }] },
};
const chainEntry = {
  id: chainRef.id, name: "Vormittag", status: "READY", version: 1, revisions: [],
  definition: { startStepId: "step-1", steps: [{ id: "step-1", catalogEntryId: processRef.id }],
    transitions: [{ id: "end", fromStepId: "step-1", kind: "DIRECT", targetStepId: null }] },
};

describe("Owner-geschützte Organisationsgrundlagen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.role = "OWNER";
    mockState.isAdmin = false;
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningPerson.count.mockResolvedValue(0);
    db.practicePlanningPerson.create.mockResolvedValue({ id: "person-new", name: "Alex Team" });
    db.practicePlanningPerson.findFirst.mockResolvedValue({ id: "person-1", archived_at: null, area_memberships: [], group_memberships: [] });
    db.practicePlanningPerson.updateMany.mockResolvedValue({ count: 1 });
    db.practicePlanningPerson.deleteMany.mockResolvedValue({ count: 1 });
    db.practicePlanningPersonGroup.count.mockResolvedValue(0);
    db.practicePlanningPersonArea.count.mockResolvedValue(0);
    db.practiceOrganizationGroupArea.count.mockResolvedValue(0);
    db.practiceOrganizationTemplateGroup.count.mockResolvedValue(0);
    db.practicePlanningArea.findMany.mockResolvedValue([]);
    db.practicePlanningArea.create.mockResolvedValue({ id: "area-new" });
    db.practicePlanningArea.updateMany.mockResolvedValue({ count: 1 });
    db.practicePlanningArea.findFirst.mockResolvedValue({ archived_at: null });
    db.practicePlanningArea.deleteMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationGroup.findMany.mockResolvedValue([]);
    db.practiceOrganizationGroup.findFirst.mockResolvedValue({ id: "group-1", archived_at: null, content_refs: [], replacement_rules: [], task_timings: [], area_memberships: [], person_memberships: [] });
    db.practiceOrganizationGroup.create.mockResolvedValue({ id: "group-new" });
    db.practiceOrganizationGroup.updateMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationGroup.deleteMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationGroupArea.deleteMany.mockResolvedValue({ count: 0 });
    db.practiceOrganizationBlock.findMany.mockResolvedValue([]);
    db.practiceOrganizationBlock.findFirst.mockResolvedValue({ archived_at: null });
    db.practiceOrganizationBlock.deleteMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationBlock.create.mockResolvedValue({ id: "block-new" });
    db.practiceOrganizationTemplate.findMany.mockResolvedValue([]);
    db.practiceOrganizationTemplate.findFirst.mockResolvedValue({ archived_at: null, structure: {} });
    db.practiceOrganizationTemplate.create.mockResolvedValue({ id: "template-new" });
    db.practiceOrganizationTemplate.deleteMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationPlan.findMany.mockResolvedValue([]);
    db.practiceOrganizationRule.findMany.mockResolvedValue([]);
    db.practiceOrganizationRule.findFirst.mockResolvedValue({
      definition: { type: "prerequisite_check", instruction: "Gerät freigegeben", scope: null }, is_active: true, archived_at: null,
    });
    db.practiceOrganizationRule.create.mockResolvedValue({ id: "rule-new" });
    db.practiceOrganizationRule.updateMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationRule.deleteMany.mockResolvedValue({ count: 1 });
    db.practicePlanningPersonArea.createMany.mockResolvedValue({ count: 1 });
    db.practicePlanningPersonGroup.createMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationGroupArea.createMany.mockResolvedValue({ count: 1 });
    db.practiceOrganizationTemplateGroup.createMany.mockResolvedValue({ count: 1 });
    db.practicePlanningResourceMapping.count.mockResolvedValue(0);
    db.googleCalendarSelection.count.mockResolvedValue(0);
    db.practiceCatalogEntry.findMany.mockResolvedValue([]);
    db.libraryCaseProfile.findMany.mockResolvedValue([]);
    db.libraryCheckpoint.findMany.mockResolvedValue([]);
    db.practiceCaseChain.findMany.mockResolvedValue([]);
  });

  it("liefert null für bestehende Planpersonen und speichert Zusatzeignung ohne Standardbestätigung oder Änderung übriger Personendaten", async () => {
    const person = { id: "person-1", archived_at: null, area_memberships: [], group_memberships: [], task_profile: null };
    db.practicePlanningPerson.findMany.mockResolvedValue([person]);
    expect((await (await GET(request("GET"))).json()).people[0]).toMatchObject({ archived_at: null, taskProfile: null });

    const group = { id: "labor", name: "Labor", archived_at: null, content_refs: [processRef] };
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ ...group, area_memberships: [], person_memberships: [] }]);
    db.practiceCatalogEntry.findMany.mockResolvedValue([processEntry]);
    const profile = { ...emptyTaskProfile(), groupIds: [group.id], added: [processRef] };
    const response = await PATCH(request("PATCH", profile), params("task-profile", person.id));
    expect(response.status).toBe(200);
    expect(db.practicePlanningPerson.updateMany).toHaveBeenCalledWith({
      where: { id: person.id, practice_id: "practice-1" }, data: { task_profile: profile },
    });
    const stored = db.practicePlanningPerson.updateMany.mock.calls[0][0].data.task_profile;
    db.practicePlanningPerson.findMany.mockResolvedValue([{ ...person, task_profile: stored }]);
    expect((await (await GET(request("GET"))).json()).people[0].taskProfile).toEqual(profile);
  });

  it("verweigert Profiländerungen für USER sowie für praxisfremde Personen, Grundlagen und Inhalte", async () => {
    const routeParams = params("task-profile", "person-1");
    const profile = emptyTaskProfile();
    mockState.role = "USER";
    expect((await PATCH(request("PATCH", profile), routeParams)).status).toBe(403);
    expect(db.practicePlanningPerson.findFirst).not.toHaveBeenCalled();
    mockState.role = "OWNER";
    db.practicePlanningPerson.findFirst.mockResolvedValueOnce(null);
    expect((await PATCH(request("PATCH", profile), routeParams)).status).toBe(404);
    expect(db.practicePlanningPerson.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "person-1", practice_id: "practice-1" } }));
    expect((await PATCH(request("PATCH", { ...profile, groupIds: ["other-group"] }), routeParams)).status).toBe(422);
    expect((await PATCH(request("PATCH", { ...profile, templateIds: ["other-template"] }), routeParams)).status).toBe(422);
    expect((await PATCH(request("PATCH", { ...profile, added: [blockRef] }), routeParams)).status).toBe(422);
    for (const model of [db.practiceOrganizationGroup, db.practiceOrganizationTemplate, db.practiceOrganizationBlock]) {
      expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    }
    expect(db.practicePlanningPerson.updateMany).not.toHaveBeenCalled();
  });

  it("verweigert ein neues Aufgabenprofil-Template mit archivierten internen Referenzen", async () => {
    db.practicePlanningPerson.findFirst.mockResolvedValueOnce({ task_profile: emptyTaskProfile() });
    db.practiceOrganizationTemplate.findMany.mockResolvedValueOnce([{ id: "template-1", title: "Vorlage", archived_at: null,
      structure: { version: 3, groups: [], ungroupedFunctions: [{ id: "slot-1", title: "Labor", blockIds: [blockRef.id], suggestedPersonId: null, sortOrder: 0 }] } }]);
    db.practiceOrganizationBlock.findMany.mockResolvedValueOnce([{ id: blockRef.id, archived_at: new Date() }]);

    const response = await PATCH(request("PATCH", { ...emptyTaskProfile(), templateIds: ["template-1"] }), params("task-profile", "person-1"));
    expect(response.status).toBe(422);
    expect(db.practicePlanningPerson.updateMany).not.toHaveBeenCalled();
  });

  it("speichert nur validierte Organisationsregeln mit Praxisbezug und OWNER-Recht", async () => {
    const definition = { type: "prerequisite_check", instruction: "Gerät freigegeben", scope: null };
    const created = await POST(request("POST", { kind: "rule", definition }));
    expect(created.status).toBe(201);
    expect(db.practiceOrganizationRule.create).toHaveBeenCalledWith({ data: {
      practice_id: "practice-1", definition, is_active: true,
    } });
    expect((await POST(request("POST", { kind: "rule", definition: { ...definition, instruction: " " } }))).status).toBe(422);
    mockState.role = "USER";
    expect((await POST(request("POST", { kind: "rule", definition }))).status).toBe(403);
    expect(db.practiceOrganizationRule.create).toHaveBeenCalledTimes(1);
  });

  it("aktualisiert eine Regel einschließlich ihres Aktivstatus nur innerhalb der Praxis", async () => {
    const definition = { type: "prerequisite_check", instruction: "Gerät freigegeben", scope: null };
    const response = await PATCH(request("PATCH", { definition, isActive: false }), params("rule", "rule-1"));
    expect(response.status).toBe(200);
    expect(db.practiceOrganizationRule.updateMany).toHaveBeenCalledWith({
      where: { id: "rule-1", practice_id: "practice-1" }, data: { definition, is_active: false, archived_at: null },
    });
  });

  it("archiviert Regeln ohne ihren Aktivstatus zu verändern und stellt sie ohne Aktivitätsänderung wieder her", async () => {
    const definition = { type: "prerequisite_check", instruction: "Gerät freigegeben", scope: null };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition, is_active: true, archived_at: null });
    expect((await PATCH(request("PATCH", { definition, isActive: true, archived: true }), params("rule", "rule-1"))).status).toBe(200);
    expect(db.practiceOrganizationRule.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ is_active: true, archived_at: expect.any(Date) }),
    }));
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition, is_active: true, archived_at: new Date() });
    expect((await PATCH(request("PATCH", { definition, isActive: true, archived: false }), params("rule", "rule-1"))).status).toBe(200);
    expect(db.practiceOrganizationRule.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ is_active: true, archived_at: null }),
    }));
  });

  it("deaktiviert eine Regel trotz unveränderter archivierter Bereichs- und Bibliotheksreferenzen", async () => {
    const definition = {
      type: "minimum_count", trigger: blockRef, triggerCount: 1,
      target: { kind: "area", id: "area-archived" }, requiredCount: 2,
      startMinuteOfDay: null, endMinuteOfDay: null,
    };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition, is_active: true });
    db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: "area-archived", archived_at: new Date() }]);
    db.practiceOrganizationBlock.findMany.mockResolvedValueOnce([{ id: blockRef.id, title: "Archivierter Inhalt", archived_at: new Date() }]);
    const response = await PATCH(request("PATCH", { definition, isActive: false }), params("rule", "rule-1"));
    expect(response.status).toBe(200);
    expect(db.practicePlanningArea.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { practice_id: "practice-1", id: { in: ["area-archived"] } } }));
    expect(db.practiceOrganizationRule.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "rule-1", practice_id: "practice-1" } }));
  });

  it("deaktiviert eine Regel mit archivierter Gruppe und erlaubt Feldänderungen bei unveränderter Bereichsreferenz", async () => {
    const groupDefinition = { type: "prerequisite_check", instruction: "Check", scope: { kind: "group", id: "group-archived" } };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: groupDefinition, is_active: true });
    db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ id: "group-archived", archived_at: new Date() }]);
    expect((await PATCH(request("PATCH", { definition: groupDefinition, isActive: false }), params("rule", "rule-1"))).status).toBe(200);

    const areaDefinition = { type: "prerequisite_check", instruction: "Alt", scope: { kind: "area", id: "area-archived" } };
    const changedAreaDefinition = { ...areaDefinition, instruction: "Neu" };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: areaDefinition, is_active: true });
    db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: "area-archived", archived_at: new Date() }]);
    expect((await PATCH(request("PATCH", { definition: changedAreaDefinition, isActive: true }), params("rule", "rule-1"))).status).toBe(200);
    expect(db.practiceOrganizationRule.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: { definition: changedAreaDefinition, is_active: true } }));
  });

  it.each([
    ["area", { kind: "area", id: "area-archived" }],
    ["group", { kind: "group", id: "group-archived" }],
    ["library", { kind: "block", id: "block-archived" }],
  ])("weist neu hinzugefügte archivierte %s-Referenzen ab", async (kind, ref) => {
    const definition = { type: "prerequisite_check", instruction: "Check", scope: null };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition, is_active: false });
    if (kind === "area") db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: ref.id, archived_at: new Date() }]);
    if (kind === "group") db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ id: ref.id, archived_at: new Date() }]);
    if (kind === "library") db.practiceOrganizationBlock.findMany.mockResolvedValueOnce([{ id: ref.id, title: "Archiviert", archived_at: new Date() }]);
    const response = await PATCH(request("PATCH", { definition: { ...definition, scope: ref }, isActive: false }), params("rule", "rule-1"));
    expect(response.status).toBe(422);
    expect(db.practiceOrganizationRule.updateMany).not.toHaveBeenCalled();
  });

  it("verlangt bereinigte Referenzen zur Reaktivierung und erlaubt Entfernen oder Ersetzen", async () => {
    const archived = { kind: "area", id: "area-archived" } as const;
    const active = { kind: "area", id: "area-active" } as const;
    const oldDefinition = { type: "prerequisite_check", instruction: "Check", scope: archived };
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: oldDefinition, is_active: false });
    db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: archived.id, archived_at: new Date() }]);
    expect((await PATCH(request("PATCH", { definition: oldDefinition, isActive: true }), params("rule", "rule-1"))).status).toBe(422);

    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: oldDefinition, is_active: false });
    expect((await PATCH(request("PATCH", { definition: { ...oldDefinition, scope: null }, isActive: false }), params("rule", "rule-1"))).status).toBe(200);

    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: oldDefinition, is_active: false });
    db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: active.id, archived_at: null }]);
    expect((await PATCH(request("PATCH", { definition: { ...oldDefinition, scope: active }, isActive: true }), params("rule", "rule-1"))).status).toBe(200);

    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce({ definition: oldDefinition, is_active: true, archived_at: new Date() });
    db.practicePlanningArea.findMany.mockResolvedValueOnce([{ id: archived.id, archived_at: new Date() }]);
    expect((await PATCH(request("PATCH", { definition: oldDefinition, isActive: true, archived: false }), params("rule", "rule-1"))).status).toBe(422);
  });

  it("prüft OWNER und Praxisgrenze vor dem Lesen eines Regelstands", async () => {
    mockState.role = "USER";
    const definition = { type: "prerequisite_check", instruction: "Check", scope: null };
    expect((await PATCH(request("PATCH", { definition, isActive: false }), params("rule", "rule-1"))).status).toBe(403);
    expect(db.practiceOrganizationRule.findFirst).not.toHaveBeenCalled();
    mockState.role = "OWNER";
    db.practiceOrganizationRule.findFirst.mockResolvedValueOnce(null);
    expect((await PATCH(request("PATCH", { definition, isActive: false }), params("rule", "foreign-rule"))).status).toBe(404);
    expect(db.practiceOrganizationRule.findFirst).toHaveBeenCalledWith({ where: { id: "foreign-rule", practice_id: "practice-1" }, select: { definition: true, is_active: true, archived_at: true } });
  });

  it("weist veraltete Bestätigungen und neue Zuordnungen nicht auswählbarer Fassungen ab", async () => {
    const routeParams = params("task-profile", "person-1");
    const profile = { ...emptyTaskProfile(), groupIds: ["labor"], confirmed: [{ ref: processRef, sourceIds: ['["group","labor"]'] }] };
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "labor", name: "Labor", archived_at: null, content_refs: [] }]);
    expect((await PATCH(request("PATCH", profile), routeParams)).status).toBe(409);

    db.practiceCatalogEntry.findMany.mockResolvedValue([{ ...processEntry, is_current_version: false }]);
    db.practiceOrganizationBlock.findMany.mockResolvedValue([{ id: blockRef.id, title: "Archiv", archived_at: new Date() }]);
    for (const ref of [processRef, blockRef]) {
      expect((await PATCH(request("PATCH", { ...emptyTaskProfile(), added: [ref] }), routeParams)).status).toBe(422);
    }
    expect(db.practicePlanningPerson.updateMany).not.toHaveBeenCalled();
  });

  it("erlaubt Ersatzvorgaben nur OWNER und nur mit praxisgebundenen Alternativen", async () => {
    const group = { id: "alternative", name: "Alternativgruppe", archived_at: null };
    const replacements = [{ id: "replacement-1", action: null, task: null, groupId: group.id, areaId: "area-1" }];
    const body = { kind: "group", name: "Frühdienst", replacements };
    mockState.role = "USER";
    expect((await POST(request("POST", body))).status).toBe(403);
    mockState.role = "OWNER";
    expect((await POST(request("POST", body))).status).toBe(422);
    expect(db.practiceOrganizationGroup.create).not.toHaveBeenCalled();
    db.practiceOrganizationGroup.findMany.mockResolvedValue([group]);
    db.practicePlanningArea.findMany.mockResolvedValue([{ id: "area-1" }]);
    expect((await POST(request("POST", body))).status).toBe(201);
    expect(db.practiceOrganizationGroup.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ replacement_rules: replacements }) }));
    expect(db.practiceOrganizationGroup.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { practice_id: "practice-1", archived_at: null, id: { in: [group.id] } } }));
    expect(db.practicePlanningArea.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { practice_id: "practice-1", archived_at: null, id: { in: ["area-1"] } } }));
  });

  it("speichert alle drei Inhaltsarten in Reihenfolge und löst nur praxisgebundene Fassungen auf", async () => {
    db.practiceCatalogEntry.findMany.mockResolvedValue([processEntry]);
    db.practiceCaseChain.findMany.mockResolvedValue([chainEntry]);
    db.practiceOrganizationBlock.findMany.mockResolvedValue([{ id: blockRef.id, title: "Kurzinfo", archived_at: null }]);
    const content = [chainRef, blockRef, processRef];
    const response = await POST(request("POST", { kind: "group", name: "Vormittag", content }));
    expect(response.status).toBe(201);
    expect(db.practiceOrganizationGroup.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ content_refs: content }) }));
    for (const model of [db.practiceCaseChain, db.practiceCatalogEntry, db.practiceOrganizationBlock]) {
      expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    }
  });

  it.each([processRef, chainRef, blockRef])("weist nicht zur Praxis gehörenden Inhalt $kind ab", async (ref) => {
    const response = await POST(request("POST", { kind: "group", name: "Vormittag", content: [ref] }));
    expect(response.status).toBe(422);
    expect(db.practiceOrganizationGroup.create).not.toHaveBeenCalled();
  });

  it("ordnet zentrale Profile ohne Veröffentlichung zu und bietet nur markierte Tätigkeiten separat an", async () => {
    db.libraryCaseProfile.findMany.mockResolvedValue([{ id: "profile-1", title: "Vorbereitung", description: null,
      checkpoint_refs: [{ checkpointId: "check-1" }, { checkpointId: "unmarked" }] }]);
    db.libraryCheckpoint.findMany.mockResolvedValue([
      { id: "check-1", title: "Arbeitsplatz vorbereiten", organizationally_delegable: true, anchors: [{ id: "anchor-1", text: "Fachliches Kriterium" }] },
      { id: "unmarked", title: "Prüfen", organizationally_delegable: false, anchors: [] },
    ]);
    const profile = { kind: "case-profile", id: "profile-1" };
    const delegated = { kind: "delegated-task", id: "profile-1:check-1" };
    const unmarked = { kind: "delegated-task", id: "profile-1:unmarked" };
    const content = [profile, delegated];
    expect((await POST(request("POST", { kind: "group", name: "Früh", content }))).status).toBe(201);
    expect(db.practiceOrganizationGroup.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ content_refs: content }) }));
    expect((await POST(request("POST", { kind: "group", name: "Früh", content: [unmarked] }))).status).toBe(422);

    const linked = { ...profile, standardEntryId: processEntry.id };
    const requestLink = () => POST(request("POST", { kind: "group", name: "Früh", content: [linked] }));
    expect((await requestLink()).status).toBe(422);
    db.practiceCatalogEntry.findMany.mockResolvedValue([{ ...processEntry, source_case_profile_id: "other-profile" }]);
    expect((await requestLink()).status).toBe(422);
    db.practiceCatalogEntry.findMany.mockResolvedValue([
      { ...processEntry, catalog_case_id: "series-a", source_case_profile_id: "profile-1" },
      { ...processEntry, id: "process-2", catalog_case_id: "series-b", source_case_profile_id: "profile-1" },
    ]);
    expect((await requestLink()).status).toBe(201);
    expect(db.practiceCatalogEntry.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({ practice_id: "practice-1" }) }));
    const { library } = await (await GET(request("GET"))).json();
    expect(library).toEqual(expect.arrayContaining([
      expect.objectContaining({ ...profile, notices: ["Kein veröffentlichter Praxisstandard verknüpft"] }),
      expect.objectContaining({ ...delegated, description: null }),
      expect.objectContaining({ ...linked, standards: [expect.objectContaining({ implementation: "Material bereitstellen" })] }),
      expect.objectContaining({ kind: "process", id: processEntry.id, origin: "Praxiskatalog" }),
      expect.objectContaining({ kind: "process", id: "process-2", origin: "Praxiskatalog" }),
    ]));
    expect(library.find((item: { id: string }) => item.id === delegated.id)).not.toHaveProperty("standards");
    expect(library).not.toContainEqual(expect.objectContaining(unmarked));
  });

  it("weist eine praxisfremde oder fehlende Prozessfassung innerhalb einer Kette ab", async () => {
    db.practiceCaseChain.findMany.mockResolvedValue([chainEntry]);
    const response = await POST(request("POST", { kind: "group", name: "Vormittag", content: [chainRef] }));
    expect(response.status).toBe(422);
    expect(db.practiceCatalogEntry.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
      practice_id: "practice-1", OR: [{ id: { in: [processRef.id] } }],
    } }));
    expect(db.practiceOrganizationGroup.create).not.toHaveBeenCalled();
  });

  it("zeigt deaktivierte und ersetzte Fassungen ohne automatische Ersetzung", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-1", content_refs: [processRef, chainRef], area_memberships: [], person_memberships: [] }]);
    db.practiceCatalogEntry.findMany.mockResolvedValue([{ ...processEntry, is_catalog_active: false, is_current_version: false },
      { ...processEntry, id: "new-process", version: 3 }]);
    db.practiceCaseChain.findMany.mockResolvedValue([{ ...chainEntry, status: "DEACTIVATED", revisions: [{ id: "new-chain" }] }]);
    const response = await GET(request("GET"));
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.groups[0].content_refs).toEqual([processRef, chainRef]);
    expect(payload.library).toEqual(expect.arrayContaining([
      expect.objectContaining({ ...processRef, selectable: false, notices: ["Deaktiviert", "Durch neuere Fassung ersetzt"],
        standards: [expect.objectContaining({ decision: "OPTIONAL", implementation: "Material bereitstellen" })] }),
      expect.objectContaining({ id: "new-process", version: 3, selectable: true }),
      expect.objectContaining({ ...chainRef, selectable: false, steps: [expect.objectContaining({ processId: processRef.id, version: 2 })],
        notices: expect.arrayContaining(["Deaktiviert", "Durch neuere Kettenfassung ersetzt", "Enthält deaktivierte Prozessfassungen"]) }),
    ]));
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("weist nicht veröffentlichte oder ersetzte Prozessfassungen bei einer Neuzuordnung ab", async () => {
    for (const entry of [{ ...processEntry, is_current_version: false }, { ...processEntry, snapshot: { ...processEntry.snapshot, completedAt: undefined } }]) {
      db.practiceCatalogEntry.findMany.mockResolvedValue([entry]);
      const response = await POST(request("POST", { kind: "group", name: "Vormittag", content: [processRef] }));
      expect(response.status).toBe(422);
    }
    expect(db.practiceOrganizationGroup.create).not.toHaveBeenCalled();
  });

  it("sortiert und entfernt vorhandene Zuordnungen ohne Bibliothekszugriff oder Quelllöschung", async () => {
    db.practiceOrganizationGroup.findFirst.mockResolvedValue({ archived_at: null, content_refs: [processRef, chainRef, blockRef], replacement_rules: [], task_timings: [], area_memberships: [], person_memberships: [] });
    const response = await PATCH(request("PATCH", { name: "Vormittag", sortOrder: 0, content: [blockRef, processRef] }), params("group", "group-1"));
    expect(response.status).toBe(200);
    expect(db.practiceOrganizationGroup.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ content_refs: [blockRef, processRef] }) }));
    expect(db.practiceCaseChain.findMany).not.toHaveBeenCalled();
    expect(db.practiceCatalogEntry.findMany).not.toHaveBeenCalled();
    expect(db.practiceOrganizationBlock.findMany).not.toHaveBeenCalled();
  });

  it("speichert in V2 nur Ergänzungen und Auslassungen, keine Kopie der Gruppenstandards", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-1", content_refs: [chainRef] }]);
    db.practiceCatalogEntry.findMany.mockResolvedValue([processEntry]);
    const structure = { version: 2, groups: [{ groupId: "group-1", sortOrder: 0, sharedBlockIds: [],
      functions: [], additionalContent: [processRef], omittedContent: [chainRef] }], ungroupedFunctions: [] };
    const response = await POST(request("POST", { kind: "template", title: "Vormittag", structure }));
    expect(response.status).toBe(201);
    expect(db.practiceOrganizationTemplate.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ structure }) }));
  });

  it.each([{ additionalContent: [processRef] }, { omittedContent: [chainRef] }])("weist unzulässige Vorlagenreferenzen ab: %j", async (overrides) => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-1", content_refs: [] }]);
    const structure = { version: 2, groups: [{ groupId: "group-1", sortOrder: 0, sharedBlockIds: [],
      functions: [], ...overrides }], ungroupedFunctions: [] };
    const response = await POST(request("POST", { kind: "template", title: "Vormittag", structure }));
    expect(response.status).toBe(422);
    expect(db.practiceOrganizationTemplate.create).not.toHaveBeenCalled();
  });

  it.each(["USER", "ADMIN", "INBOX_ONLY", "KIOSK"])("verweigert %s die Verwaltung des Grundgerüsts", async (role) => {
    mockState.role = role;
    const response = await POST(request("POST", { kind: "area", name: "MFA" }));

    expect(response.status).toBe(403);
    expect(authMock).toHaveBeenCalledWith(expect.any(NextRequest), [PracticeRole.OWNER]);
    expect(db.practicePlanningArea.create).not.toHaveBeenCalled();
  });

  it("verweigert einem Plattformadministrator ohne Praxis-Owner-Mitgliedschaft den Zugriff", async () => {
    mockState.role = null;
    mockState.isAdmin = true;
    const response = await GET(request("GET"));

    expect(response.status).toBe(403);
    expect(db.practicePlanningArea.findMany).not.toHaveBeenCalled();
  });

  it("legt Planpersonen ohne Google-Verbindung an", async () => {
    const response = await POST(request("POST", { kind: "person", name: "Alex Team" }));

    expect(response.status).toBe(201);
    expect(db.practicePlanningPerson.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ practice_id: "practice-1", name: "Alex Team" }),
    }));
    expect(db.practicePlanningResourceMapping.count).not.toHaveBeenCalled();
  });

  it("speichert mehrere Berufsbereichs- und Gruppenzuordnungen derselben Praxis", async () => {
    db.practicePlanningArea.findMany.mockResolvedValue([{ id: "area-1" }, { id: "area-2" }]);
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-1" }, { id: "group-2" }]);
    const response = await POST(request("POST", {
      kind: "person",
      name: "Alex Team",
      areaIds: ["area-1", "area-2"],
      groupIds: ["group-1", "group-2"],
    }));

    expect(response.status).toBe(201);
    expect(db.practicePlanningPersonArea.createMany).toHaveBeenCalledWith({
      data: [
        { practice_id: "practice-1", person_id: "person-new", area_id: "area-1" },
        { practice_id: "practice-1", person_id: "person-new", area_id: "area-2" },
      ],
    });
    expect(db.practicePlanningPersonGroup.createMany).toHaveBeenCalledWith({
      data: [
        { practice_id: "practice-1", person_id: "person-new", group_id: "group-1" },
        { practice_id: "practice-1", person_id: "person-new", group_id: "group-2" },
      ],
    });
  });

  it("verwirft praxisfremde Zuordnungen vor dem Schreiben", async () => {
    const response = await POST(request("POST", {
      kind: "group",
      name: "Labor",
      areaIds: ["area-from-another-practice"],
      personIds: [],
      startTime: "08:00",
      endTime: "12:00",
    }));

    expect(response.status).toBe(422);
    expect(db.practiceOrganizationGroup.create).not.toHaveBeenCalled();
  });

  it("speichert ein Gruppenzeitfenster über Mitternacht als lokale Minuten", async () => {
    const response = await POST(request("POST", {
      kind: "group",
      name: "Praxisabschluss",
      areaIds: [],
      personIds: [],
      startTime: "22:00",
      endTime: "06:00",
    }));

    expect(response.status).toBe(201);
    expect(db.practiceOrganizationGroup.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ start_minute_of_day: 1320, end_minute_of_day: 360 }),
    }));
  });

  it("speichert Gruppenvorgaben und entfernt sie zusammen mit der Aufgabenzuordnung", async () => {
    db.practiceOrganizationBlock.findMany.mockResolvedValue([{ id: blockRef.id, title: "Material", archived_at: null }]);
    const taskTimings = [{ ref: blockRef, timing: { mode: "period", start: 480, end: 540, minimum: 2 } }];
    const response = await POST(request("POST", { kind: "group", name: "Früh", content: [blockRef], taskTimings }));
    expect(response.status).toBe(201);
    expect(db.practiceOrganizationGroup.create).toHaveBeenCalledWith({ data: expect.objectContaining({ task_timings: taskTimings }) });

    db.practiceOrganizationGroup.findFirst.mockResolvedValue({ archived_at: null, content_refs: [blockRef], task_timings: taskTimings, replacement_rules: [], area_memberships: [], person_memberships: [] });
    const patched = await PATCH(request("PATCH", { name: "Früh", sortOrder: 0, archived: false, content: [] }), params("group", "group-1"));
    expect(patched.status).toBe(200);
    expect(db.practiceOrganizationGroup.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ content_refs: [], task_timings: [] }) }));
  });

  it("speichert gemeinsame Gruppenbausteine und individuelle Funktionsplätze in einer Vorlage", async () => {
    db.practiceOrganizationGroup.findMany.mockResolvedValue([{ id: "group-1" }]);
    db.practiceOrganizationBlock.findMany.mockResolvedValue([{ id: "block-shared" }, { id: "block-individual" }]);
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1" }]);
    const taskTimings = [{ ref: { kind: "block", id: "block-individual" }, timing: { mode: "point", minute: 480, minimum: 1 } }];
    const staffingRequirement = { count: 2, startMinuteOfDay: 480, endMinuteOfDay: 720 };
    const response = await POST(request("POST", {
      kind: "template",
      title: "Standard-Montag",
      structure: {
        version: 3,
        standardWeekdays: [1, 3, 5],
        groups: [{
          groupId: "group-1",
          sortOrder: 0,
          sharedBlockIds: ["block-shared"],
          functions: [{ id: "slot-1", title: "Labor", blockIds: ["block-individual"], suggestedPersonId: "person-1", sortOrder: 0, taskTimings, staffingRequirement }],
        }],
        ungroupedFunctions: [],
      },
    }));

    expect(response.status).toBe(201);
    expect(db.practiceOrganizationTemplate.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ practice_id: "practice-1", title: "Standard-Montag", structure: expect.objectContaining({
        groups: [expect.objectContaining({ functions: [expect.objectContaining({ taskTimings, staffingRequirement })] })],
      }) }),
    }));
    expect(db.practiceOrganizationTemplateGroup.createMany).toHaveBeenCalledWith({
      data: [{ practice_id: "practice-1", template_id: "template-new", group_id: "group-1", sort_order: 0 }],
    });
  });

  it("verwirft praxisfremde Gruppenreferenzen in einer Vorlagenstruktur", async () => {
    const response = await POST(request("POST", {
      kind: "template",
      title: "Fremdvorlage",
      structure: {
        version: 1,
        groups: [{ groupId: "foreign-group", sortOrder: 0, sharedBlockIds: [], functions: [] }],
        ungroupedFunctions: [],
      },
    }));

    expect(response.status).toBe(422);
    expect(db.practiceOrganizationTemplate.create).not.toHaveBeenCalled();
  });

  it.each(["block", "person"] as const)("verweigert neue Vorlagen-Funktionsplätze mit archiviertem %s", async (kind) => {
    const oldStructure = { version: 3, groups: [], ungroupedFunctions: [{
      id: "old-slot", title: "Bestand", blockIds: kind === "block" ? ["archived-block"] : [],
      suggestedPersonId: kind === "person" ? "archived-person" : null, sortOrder: 0,
    }] };
    const newStructure = { ...oldStructure, ungroupedFunctions: [{
      ...oldStructure.ungroupedFunctions[0], id: "new-slot",
    }] };
    db.practiceOrganizationTemplate.findFirst.mockResolvedValueOnce({ structure: oldStructure });
    if (kind === "block") db.practiceOrganizationBlock.findMany.mockResolvedValueOnce([{ id: "archived-block", archived_at: new Date() }]);
    else db.practicePlanningPerson.findMany.mockResolvedValueOnce([{ id: "archived-person", archived_at: new Date() }]);

    const response = await PATCH(request("PATCH", { title: "Vorlage", description: null, sortOrder: 0, structure: newStructure }), params("template", "template-1"));
    expect(response.status).toBe(422);
    expect(db.practiceOrganizationTemplate.updateMany).not.toHaveBeenCalled();
  });

  it("lässt bestehende externe Kalenderzuordnungen beim Bearbeiten einer Planperson unangetastet", async () => {
    const response = await PATCH(request("PATCH", {
      name: "Alex Team",
      color: "#246b8e",
      position: 1,
      areaIds: [],
      groupIds: [],
    }), params("person", "person-1"));

    expect(response.status).toBe(200);
    expect(db.practicePlanningPerson.updateMany).toHaveBeenCalled();
    expect(db.practicePlanningPerson.updateMany.mock.calls[0][0].data).not.toHaveProperty("work_time_frame");
    expect(db.practicePlanningResourceMapping.count).not.toHaveBeenCalled();
  });

  it("speichert nur gültige Arbeitszeitrahmen zur Planperson derselben Praxis", async () => {
    const person = { name: "Alex Team", color: "#246b8e", position: 1 };
    const frame = { weeklyMinutes: 1800, windows: [{ weekday: 1, startMinuteOfDay: 480, endMinuteOfDay: 840 }] };
    const update = (workTimeFrame: unknown) => PATCH(request("PATCH", { ...person, workTimeFrame }), params("person", "person-1"));
    expect((await update({ ...frame, weeklyMinutes: -1 })).status).toBe(422);
    expect(db.practicePlanningPerson.updateMany).not.toHaveBeenCalled();
    expect((await update(frame)).status).toBe(200);
    expect(db.practicePlanningPerson.updateMany).toHaveBeenLastCalledWith({
      where: { id: "person-1", practice_id: "practice-1" }, data: expect.objectContaining({ work_time_frame: frame }),
    });
    expect((await update(null)).status).toBe(200);
    expect(db.practicePlanningPerson.updateMany.mock.calls[1][0].data.work_time_frame).toBeDefined();
  });

  it("verhindert das Löschen einer Planperson mit bestehender Kalenderzuordnung", async () => {
    db.practicePlanningResourceMapping.count.mockResolvedValue(1);
    const response = await DELETE(request("DELETE"), params("person", "person-1"));

    expect(response.status).toBe(409);
    expect(db.practicePlanningPerson.deleteMany).not.toHaveBeenCalled();
  });

  it("löscht nur archivierte Gruppen ohne Referenzen und ausschließlich praxisgebunden", async () => {
    db.practiceOrganizationGroup.findFirst.mockResolvedValueOnce({ id: "group-1", archived_at: new Date() });
    const response = await DELETE(request("DELETE"), params("group", "group-1"));

    expect(response.status).toBe(200);
    expect(db.practiceOrganizationGroup.deleteMany).toHaveBeenCalledWith({
      where: { id: "group-1", practice_id: "practice-1", archived_at: { not: null } },
    });
    expect(db.practicePlanningResourceMapping.count).not.toHaveBeenCalled();
    expect(db.googleCalendarSelection.count).not.toHaveBeenCalled();
  });

  it.each(["person", "area", "group", "block", "template", "rule"])("löscht archivierte %s ohne Abhängigkeiten über den jeweiligen Praxisdatensatz", async (kind) => {
    const delegates = {
      person: "practicePlanningPerson",
      area: "practicePlanningArea",
      group: "practiceOrganizationGroup",
      block: "practiceOrganizationBlock",
      template: "practiceOrganizationTemplate",
      rule: "practiceOrganizationRule",
    } as const;
    const delegate = delegates[kind as keyof typeof delegates];
    db[delegate].findFirst.mockResolvedValueOnce({ archived_at: new Date() });
    const response = await DELETE(request("DELETE"), params(kind, "foundation-1"));
    expect(response.status).toBe(200);
    expect(db[delegate].deleteMany).toHaveBeenCalledWith({
      where: { id: "foundation-1", practice_id: "practice-1", archived_at: { not: null } },
    });
  });

  it.each(blockedFoundationCases)("blockiert die endgültige Löschung einer verwendeten $kind", async ({ kind, delegate, setup }) => {
    db[delegate].findFirst.mockResolvedValueOnce({ archived_at: new Date() });
    setup();
    const response = await DELETE(request("DELETE"), params(kind, `${kind}-1`));
    expect(response.status).toBe(409);
    expect(db[delegate].deleteMany).not.toHaveBeenCalled();
  });

  it("blockiert Gruppenlöschung bei bestehenden Verweisen und Plansnapshots", async () => {
    db.practiceOrganizationGroup.findFirst.mockResolvedValueOnce({ id: "group-1", archived_at: new Date() });
    db.practicePlanningPersonGroup.count.mockResolvedValueOnce(1);
    db.practiceOrganizationGroupArea.count.mockResolvedValueOnce(1);
    db.practiceOrganizationTemplateGroup.count.mockResolvedValueOnce(1);
    db.practiceOrganizationTemplate.findMany.mockResolvedValueOnce([{ structure: { groups: [{ groupId: "group-1" }] } }]);
    db.practicePlanningPerson.findMany.mockResolvedValueOnce([{ task_profile: { groupIds: ["group-1"] } }]);
    db.practiceOrganizationRule.findMany.mockResolvedValueOnce([{ definition: { scope: { kind: "group", id: "group-1" } } }]);
    db.practiceOrganizationGroup.findMany.mockResolvedValueOnce([{ replacement_rules: [{ groupId: "group-1" }] }]);
    const snapshot = { groups: [{ sourceGroupId: "group-1" }] };
    db.practiceOrganizationPlan.findMany.mockResolvedValueOnce([{ snapshot }]);

    const response = await DELETE(request("DELETE"), params("group", "group-1"));
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.error).toContain("Planpersonen-Zuordnungen");
    expect(payload.error).toContain("Organisationsvorlagen");
    expect(payload.error).toContain("Aufgabenprofile");
    expect(payload.error).toContain("Organisationsregeln");
    expect(payload.error).toContain("Ersatzregeln anderer Gruppen");
    expect(payload.error).toContain("gespeicherte Organisationspläne");
    expect(db.practiceOrganizationGroup.deleteMany).not.toHaveBeenCalled();
    expect(db.practiceOrganizationPlan.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { practice_id: "practice-1" }, select: { source_template_id: true, snapshot: true },
    }));
    expect(snapshot.groups[0].sourceGroupId).toBe("group-1");
  });

  it("verweigert Gruppenlöschungen für Nicht-OWNER und für nicht archivierte Gruppen", async () => {
    mockState.role = "ADMIN";
    expect((await DELETE(request("DELETE"), params("group", "group-1"))).status).toBe(403);
    expect(db.practiceOrganizationGroup.findFirst).not.toHaveBeenCalled();

    mockState.role = "OWNER";
    db.practiceOrganizationGroup.findFirst.mockResolvedValueOnce({ id: "group-1", archived_at: null });
    const response = await DELETE(request("DELETE"), params("group", "group-1"));
    expect(response.status).toBe(409);
    expect(db.practiceOrganizationGroup.deleteMany).not.toHaveBeenCalled();
  });

  it("archiviert einen Bereich praxisgebunden und kann ihn wieder aktivieren", async () => {
    const archiveResponse = await PATCH(request("PATCH", { name: "MFA", sortOrder: 0, archived: true }), params("area", "area-1"));
    expect(archiveResponse.status).toBe(200);
    expect(db.practicePlanningArea.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: "area-1", practice_id: "practice-1" },
      data: expect.objectContaining({ archived_at: expect.any(Date) }),
    }));

    const restoreResponse = await PATCH(request("PATCH", { name: "MFA", sortOrder: 0, archived: false }), params("area", "area-1"));
    expect(restoreResponse.status).toBe(200);
    expect(db.practicePlanningArea.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ archived_at: null }),
    }));
  });

  it("dupliziert Vorlagen mit unabhängigen Funktionsplatz-IDs", async () => {
    db.practiceOrganizationTemplate.findFirst.mockResolvedValue({
      id: "template-1",
      title: "Standard-Montag",
      description: null,
      sort_order: 0,
      structure: {
        version: 3,
        standardWeekdays: [1, 3, 5],
        groups: [{
          groupId: "group-1",
          sortOrder: 0,
          sharedBlockIds: ["block-1"],
          functions: [{ id: "slot-original", title: "Labor", blockIds: ["block-1"], suggestedPersonId: null, assignedPersonId: "person-1", sortOrder: 0 }],
        }],
        ungroupedFunctions: [],
      },
      groups: [{ group_id: "group-1", sort_order: 0 }],
    });

    const response = await duplicateEntry(request("POST"), params("template", "template-1"));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(db.practiceOrganizationTemplate.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ title: "Kopie von Standard-Montag" }),
    }));
    const createdStructure = db.practiceOrganizationTemplate.create.mock.calls[0][0].data.structure;
    expect(createdStructure.groups[0].functions[0].id).not.toBe("slot-original");
    expect(createdStructure).toMatchObject({ version: 3, standardWeekdays: [1, 3, 5], groups: [{ functions: [{ assignedPersonId: "person-1" }] }] });
    expect(payload.ok).toBe(true);
  });
});
