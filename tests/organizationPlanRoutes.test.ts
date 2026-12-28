const mockState = { role: "OWNER" as string };
const mockAccount = { id: "account-1", current_practice: { id: "practice-1" } };
const mockPlanFindMany = jest.fn();
const mockPlanFindFirst = jest.fn();
const mockPlanUpdateMany = jest.fn();
const mockPlanDeleteMany = jest.fn();
const mockPlanCreate = jest.fn();
const mockCaptureBaseline = jest.fn();
const mockPeopleFindMany = jest.fn();
const mockAreasFindMany = jest.fn();
const mockGroupsFindMany = jest.fn();
const mockTemplatesFindMany = jest.fn();
const mockBlocksFindMany = jest.fn();
const mockRulesFindMany = jest.fn();
const mockReadLibrary = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: {
  practiceOrganizationPlan: { findMany: mockPlanFindMany, findFirst: mockPlanFindFirst, updateMany: mockPlanUpdateMany, deleteMany: mockPlanDeleteMany, create: mockPlanCreate },
  practicePlanningPerson: { findMany: mockPeopleFindMany },
  practicePlanningArea: { findMany: mockAreasFindMany },
  practiceOrganizationGroup: { findMany: mockGroupsFindMany },
  practiceOrganizationTemplate: { findMany: mockTemplatesFindMany },
  practiceOrganizationBlock: { findMany: mockBlocksFindMany },
  practiceOrganizationRule: { findMany: mockRulesFindMany },
} }));
jest.mock("@/lib/office/planning/organizationPlanBaseline", () => ({ captureOrganizationPlanWorkloadBaseline: mockCaptureBaseline }));
jest.mock("@/lib/practiceOrganization/library", () => ({ readOrganizationLibrary: mockReadLibrary }));
jest.mock("@/lib/office/planning/organizationPlanAccess", () => ({
  requireOrganizationPlanAccess: jest.fn(async () => ({ account: mockAccount, error: null })),
}));
jest.mock("@/lib/authz", () => ({ getCurrentPracticeRole: jest.fn(() => mockState.role) }));

import { NextRequest } from "next/server";
import { GET as listPlans, POST as createPlan } from "@/app/api/office/organization-plans/route";
import { DELETE as deletePlan, GET as getPlan, PATCH as updatePlan } from "@/app/api/office/organization-plans/[id]/route";

function request(url: string, method = "GET", body?: unknown) {
  return new NextRequest(url, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
}

describe("Organisationsplan-Routen", () => {
  beforeEach(() => {
    mockState.role = "OWNER";
    mockPlanFindMany.mockReset().mockResolvedValue([]);
    mockPlanFindFirst.mockReset();
    mockPlanUpdateMany.mockReset();
    mockPlanDeleteMany.mockReset().mockResolvedValue({ count: 1 });
    mockPlanCreate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: "plan-new", ...data, version: 1, created_at: new Date(), updated_at: new Date() }));
    mockCaptureBaseline.mockReset().mockResolvedValue({ baseline: null, warning: "Abruf nicht bestätigt." });
    mockPeopleFindMany.mockReset().mockResolvedValue([]);
    mockAreasFindMany.mockReset().mockResolvedValue([]);
    mockGroupsFindMany.mockReset().mockResolvedValue([]);
    mockTemplatesFindMany.mockReset().mockResolvedValue([]);
    mockBlocksFindMany.mockReset().mockResolvedValue([]);
    mockRulesFindMany.mockReset().mockResolvedValue([]);
    mockReadLibrary.mockReset().mockResolvedValue([]);
  });

  it("begrenzt Planlisten immer auf die Praxis aus der Session", async () => {
    const response = await listPlans(request("https://patientenpfad.teamwork.contact/api/office/organization-plans?from=2026-12-01&until=2026-12-31"));
    expect(response.status).toBe(200);
    expect(mockPlanFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ practice_id: "practice-1" }),
    }));
  });

  it("gibt vertragliche Arbeitszeitrahmen nur im OWNER-Katalog aus", async () => {
    mockPeopleFindMany.mockResolvedValue([{ id: "person-1", name: "Alex", initials: "A", color: "#123456", task_profile: null,
      work_time_frame: { weeklyMinutes: 2400, windows: [] } }]);
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans?catalog=1";
    const owner = await (await listPlans(request(url))).json();
    expect(owner.people[0].workTimeFrame).toEqual({ weeklyMinutes: 2400, windows: [] });
    expect(mockPeopleFindMany).toHaveBeenCalledWith(expect.objectContaining({ select: expect.objectContaining({ work_time_frame: true }) }));

    mockState.role = "USER";
    const user = await (await listPlans(request(url))).json();
    expect(user.people[0]).not.toHaveProperty("workTimeFrame");
  });

  it("listet Altpläne unabhängig von defekten Snapshots und meldet den Fehler erst beim Einzelabruf", async () => {
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans";
    const old = { id: "old", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [], workloadBaseline: null } };
    const broken = { id: "broken", snapshot: { snapshotVersion: 2, groups: null } };
    mockPlanFindMany.mockImplementation(async ({ select }) => select && !select.snapshot ? [{ id: old.id }, { id: broken.id }] : [old, broken]);
    const list = await listPlans(request(url));
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ plans: [{ id: old.id }, { id: broken.id }] });
    mockPlanFindFirst.mockResolvedValueOnce(old).mockResolvedValueOnce(broken);
    expect((await getPlan(request(`${url}/old`), { params: Promise.resolve({ id: old.id }) })).status).toBe(200);
    expect((await getPlan(request(`${url}/broken`), { params: Promise.resolve({ id: broken.id }) })).status).toBe(500);
  });

  it("beschränkt das Löschen auf OWNER", async () => {
    mockState.role = "USER";
    const args = { params: Promise.resolve({ id: "plan-1" }) };
    const denied = await deletePlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans/plan-1", "DELETE"), args);
    expect(denied.status).toBe(403);
    expect(mockPlanDeleteMany).not.toHaveBeenCalled();

    mockState.role = "OWNER";
    const allowed = await deletePlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans/plan-1", "DELETE"), args);
    expect(allowed.status).toBe(200);
    expect(mockPlanDeleteMany).toHaveBeenCalledWith({ where: { id: "plan-1", practice_id: "practice-1" } });
  });

  it("speichert manuelle Pläne auch ohne Baseline", async () => {
    const response = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", {
      title: "Manueller Plan", startDate: "2026-12-28", endDate: "2026-12-28", note: "", sourceTemplateId: null,
      workloadBaselineAction: "preserve", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [] },
    }));
    expect(response.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ practice_id: "practice-1", snapshot: expect.objectContaining({ workloadBaseline: null }) }) }));
    expect(mockPlanCreate.mock.calls[0][0].data.snapshot.organizationRules).toEqual([]);
    expect(mockCaptureBaseline).not.toHaveBeenCalled();
  });

  it("speichert strategische Varianten separat und nur für OWNER", async () => {
    const hypothetical = { id: "variant:extra", name: "Zusätzliche MFA", initials: "ZM", color: "#64748b", areaIds: [],
      profile: { personId: "variant:extra", included: [], excluded: [] } };
    const body = {
      title: "Variante · Verstärkung", startDate: "2026-12-28", endDate: "2026-12-28", note: "",
      sourceTemplateId: null, workloadBaselineAction: "clear",
      snapshot: { snapshotVersion: 2, groups: [{ id: "scenario-group", sourceGroupId: null, date: "2026-12-28", name: "Anmeldung",
        sortOrder: 0, startMinuteOfDay: 480, endMinuteOfDay: 720, areaIds: [], personIds: [hypothetical.id], note: "", content: [], functions: [] }],
        ungroupedFunctions: [] },
      strategicVariant: { source: "Keine bestätigten Arbeitszeiten", sourceIntervals: [], intervals: [],
        people: [{ ...hypothetical, hypothetical: true }] },
    };
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans";
    const created = await createPlan(request(url, "POST", body));
    expect(created.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect(mockPlanCreate.mock.calls[0][0].data.snapshot).toMatchObject({
      workloadBaseline: null,
      strategicVariant: { people: [{ id: hypothetical.id, hypothetical: true }] },
      groups: [{ people: [{ id: hypothetical.id, name: hypothetical.name, hypothetical: true }] }],
      taskProfiles: [hypothetical.profile],
    });

    mockState.role = "USER";
    const denied = await createPlan(request(url, "POST", body));
    expect(denied.status).toBe(403);
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);
  });

  it("speichert den Plan trotz fehlgeschlagener ausdrücklicher Baseline-Erhebung", async () => {
    const response = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", {
      title: "Manueller Plan", startDate: "2026-12-28", endDate: "2026-12-28", note: "", sourceTemplateId: null,
      workloadBaselineAction: "capture", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [] },
    }));
    const result = await response.json();
    expect(response.status).toBe(201);
    expect(result.plan.snapshot.workloadBaseline).toBeNull();
    expect(result.baselineWarning).toContain("Abruf nicht bestätigt");
    expect(mockCaptureBaseline).toHaveBeenCalledWith("practice-1", "2026-12-28", "2026-12-28");
  });

  it("weist konkurrierendes PATCH mit HTTP 409 zurück und schreibt keine veraltete Version", async () => {
    mockPlanFindFirst
      .mockResolvedValueOnce({
        id: "plan-1", practice_id: "practice-1", title: "Plan", start_date: new Date("2026-12-28T00:00:00.000Z"),
        end_date: new Date("2026-12-28T00:00:00.000Z"), time_zone: "Europe/Berlin", note: null,
        source_template_id: null, source_template_title: null, version: 3,
        snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [] },
      })
      .mockResolvedValueOnce({ version: 4 });
    mockPlanUpdateMany.mockResolvedValue({ count: 0 });
    const response = await updatePlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans/plan-1", "PATCH", {
      version: 3, title: "Plan bearbeitet", startDate: "2026-12-28", endDate: "2026-12-28", note: "", sourceTemplateId: null,
      workloadBaselineAction: "preserve", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [] },
    }), { params: Promise.resolve({ id: "plan-1" }) });
    const result = await response.json();
    expect(response.status).toBe(409);
    expect(result).toMatchObject({ code: "VERSION_CONFLICT", version: 4 });
    expect(mockPlanUpdateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "plan-1", practice_id: "practice-1", version: 3 } }));
  });

  it("erlaubt USER das Speichern und Kopieren konkreter Ersatzhandlungen samt eingefrorenem Snapshot", async () => {
    mockState.role = "USER";
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
    const action = { id: "block-1", kind: "block" };
    const content = { ...action, title: "Termine umorganisieren", description: null, version: null, notices: [] };
    const task = { id: "task-1", ref: action, context: "Anmeldung", startMinuteOfDay: null, endMinuteOfDay: null, assignedPersonId: person.id, replacementId: "rule-1" };
    const prepared = { id: "rule-1", action, task: null, groupId: null, areaId: null, groupName: null, areaName: null, content };
    const fn = { id: "fn-1", title: "Praxisorganisation", sortOrder: 0, note: "", content: [] };
    const source = { id: "plan-1", practice_id: "practice-1", title: "Plan", start_date: new Date("2026-12-28T00:00:00.000Z"),
      end_date: new Date("2026-12-28T00:00:00.000Z"), time_zone: "Europe/Berlin", note: null,
      source_template_id: null, source_template_title: null, version: 3, snapshot: { snapshotVersion: 2, workloadBaseline: null,
        groups: [], ungroupedFunctions: [{ ...fn, assignedPerson: null, suggestedPerson: null, tasks: [], replacements: [prepared] }],
        taskProfiles: [{ personId: person.id, included: [action], excluded: [] }] } };
    const args = { params: Promise.resolve({ id: source.id }) };
    const url = `https://patientenpfad.teamwork.contact/api/office/organization-plans/${source.id}`;
    const retainedTask = { id: task.id, context: task.context, startMinuteOfDay: null, endMinuteOfDay: null,
      replacementId: task.replacementId, assignedPerson: person, content };
    const saved = { ...source, version: 4, snapshot: { ...source.snapshot,
      ungroupedFunctions: [{ ...source.snapshot.ungroupedFunctions[0], tasks: [retainedTask] }] } };
    mockPeopleFindMany.mockResolvedValue([person]);
    mockPlanFindFirst.mockResolvedValueOnce(source).mockResolvedValue(saved);
    mockPlanUpdateMany.mockResolvedValue({ count: 1 });
    const response = await updatePlan(request(url, "PATCH", {
      version: 3, title: "Plan", startDate: "2026-12-28", endDate: "2026-12-28", note: "", sourceTemplateId: null,
      workloadBaselineAction: "preserve", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [
        { ...fn, assignedPersonId: null, suggestedPersonId: null, tasks: [task] },
      ] },
    }), args);
    expect(response.status).toBe(200);
    expect(mockPlanUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: source.id, practice_id: "practice-1", version: 3 }, data: expect.objectContaining({ snapshot: saved.snapshot }),
    }));
    expect((await (await getPlan(request(url), args)).json()).plan.snapshot).toEqual(saved.snapshot);
    const copy = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", { copyFromId: source.id }));
    expect(copy.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ snapshot: saved.snapshot }) }));
    expect(mockPlanFindFirst).toHaveBeenLastCalledWith({ where: { id: source.id, practice_id: "practice-1" } });
    expect(mockReadLibrary).not.toHaveBeenCalled();
    expect(mockCaptureBaseline).not.toHaveBeenCalled();
  });

  it("erlaubt USER den Personenwechsel, aber weder neue Standardaufgaben noch Änderungen an Struktur, Zeitraum oder Quellvorlage", async () => {
    mockState.role = "USER";
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
    const ref = { kind: "block", id: "block-1" };
    const content = { ...ref, title: "Praxis öffnen", description: null, version: null, notices: [] };
    const fn = { id: "front", title: "Rezeption", sortOrder: 0, note: "" };
    const timing = { id: "task-1", context: "", startMinuteOfDay: null, endMinuteOfDay: null, flexible: true, fromPackage: true };
    const source = { id: "plan-1", practice_id: "practice-1", title: "Tagesplan", start_date: new Date("2026-12-28T00:00:00.000Z"),
      end_date: new Date("2026-12-28T00:00:00.000Z"), time_zone: "Europe/Berlin", note: null,
      source_template_id: "template-1", source_template_title: "Standard", version: 3,
      snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [{
        ...fn, assignedPerson: null, suggestedPerson: null, content: [content], tasks: [{ ...timing, content, assignedPerson: null }],
      }] } };
    const url = `https://patientenpfad.teamwork.contact/api/office/organization-plans/${source.id}`;
    const args = { params: Promise.resolve({ id: source.id }) };
    const task = { ...timing, ref, assignedPersonId: person.id };
    const draftFunction = { ...fn, assignedPersonId: null, suggestedPersonId: null, content: [ref], tasks: [task] };
    const snapshot = { snapshotVersion: 2, groups: [], ungroupedFunctions: [draftFunction] };
    const body = { version: 3, title: source.title, startDate: "2026-12-28", endDate: "2026-12-28", note: "", snapshot };
    mockPlanFindFirst.mockResolvedValue(source);
    mockPeopleFindMany.mockResolvedValue([person]);
    mockPlanUpdateMany.mockResolvedValue({ count: 1 });
    const changes = [
      { sourceTemplateId: null },
      { endDate: "2026-12-29" },
      { snapshot: { ...snapshot, ungroupedFunctions: [{ ...draftFunction, title: "Labor" }] } },
      { snapshot: { ...snapshot, ungroupedFunctions: [{ ...draftFunction, tasks: [] }] } },
      { snapshot: { ...snapshot, ungroupedFunctions: [{ ...draftFunction, tasks: [{ ...task, context: "Neuer Standard" }] }] } },
      { snapshot: { ...snapshot, ungroupedFunctions: [{ ...draftFunction, tasks: [task, { ...task, id: "task-2", fromPackage: undefined }] }] } },
    ];
    for (const change of changes) expect((await updatePlan(request(url, "PATCH", { ...body, ...change }), args)).status).toBe(403);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect((await updatePlan(request(url, "PATCH", body), args)).status).toBe(200);
    expect(mockPlanUpdateMany.mock.calls[0][0].data.snapshot.ungroupedFunctions[0].tasks[0]).toMatchObject({ assignedPerson: person });
  });

  it("verschiebt Gruppentage relativ zur Zielwoche und bestätigt keine alte Baseline erneut", async () => {
    const sourcePeriod = { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" };
    const snapshot = { snapshotVersion: 2, workloadBaseline: { baselineVersion: 1, completeness: "complete",
      capturedAt: "2026-12-28T12:00:00.000Z", source: { provider: "GOOGLE_CALENDAR", id: "calendar" }, period: sourcePeriod,
      intervals: [] }, groups: [{ id: "group-1", sourceGroupId: null, date: "2026-12-30", name: "Mittwoch", sortOrder: 0,
      startMinuteOfDay: 480, endMinuteOfDay: 600, areaIds: [], areaNames: [], people: [], note: "", content: [], functions: [] }],
      ungroupedFunctions: [] };
    const source = { id: "source-plan", practice_id: "practice-1", title: "Woche", start_date: new Date("2026-12-28T00:00:00.000Z"),
      end_date: new Date("2027-01-03T00:00:00.000Z"), time_zone: "Europe/Berlin", note: null,
      source_template_id: null, source_template_title: null, snapshot };
    mockPlanFindFirst.mockResolvedValue(source);
    const response = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", {
      copyFromId: source.id, startDate: "2027-01-11", endDate: "2027-01-17",
    }));
    expect(response.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledWith({ data: expect.objectContaining({
      start_date: new Date("2027-01-11T00:00:00.000Z"), end_date: new Date("2027-01-17T00:00:00.000Z"),
      snapshot: expect.objectContaining({ workloadBaseline: null, groups: [expect.objectContaining({ date: "2027-01-13" })] }),
    }) });
    expect(mockCaptureBaseline).not.toHaveBeenCalled();
  });

  it("lässt Vorlagen mit einzelnen archivierten Inhalten offen und kennzeichnet die manuelle Bereinigung", async () => {
    mockGroupsFindMany.mockResolvedValue([{ id: "group-1", name: "Team", archived_at: null, content_refs: [], area_memberships: [], person_memberships: [] }]);
    mockTemplatesFindMany.mockResolvedValue([{ id: "template-1", title: "Tagesstart", description: null, structure: {
      version: 1, groups: [{ groupId: "group-1", sortOrder: 0, sharedBlockIds: ["archived-block"], functions: [] }], ungroupedFunctions: [],
    } }]);
    mockReadLibrary.mockResolvedValue([{ kind: "block", id: "archived-block", title: "Archivierter Hinweis", description: null,
      selectable: false, availableForPlan: false, notices: ["Archiviert"] }]);
    const response = await listPlans(request("https://patientenpfad.teamwork.contact/api/office/organization-plans?catalog=1"));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.templates[0].selectable).toBe(true);
    expect(result.templates[0].notices.join(" ")).toContain("manuell entfernen");
  });
});
