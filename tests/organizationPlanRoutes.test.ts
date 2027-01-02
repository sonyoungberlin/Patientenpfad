const mockState = { role: "OWNER" as string };
const mockAccount = { id: "account-1", current_practice: { id: "practice-1" } };
const mockPlanFindMany = jest.fn();
const mockPlanFindFirst = jest.fn();
const mockPlanUpdateMany = jest.fn();
const mockPlanDeleteMany = jest.fn();
const mockPlanCreate = jest.fn();
const mockCaptureBaseline = jest.fn();
const mockGetPlanningData = jest.fn();
const mockPeopleFindMany = jest.fn();
const mockAreasFindMany = jest.fn();
const mockGroupsFindMany = jest.fn();
const mockTemplatesFindMany = jest.fn();
const mockBlocksFindMany = jest.fn();
const mockRulesFindMany = jest.fn();
const mockReadLibrary = jest.fn();

jest.mock("@/lib/prisma", () => ({ prisma: {
  practiceOrganizationPlan: { findMany: mockPlanFindMany, findFirst: mockPlanFindFirst, updateMany: mockPlanUpdateMany, deleteMany: mockPlanDeleteMany, create: mockPlanCreate },
  $transaction: (callback: (tx: unknown) => unknown) => callback({ practiceOrganizationPlan: {
    findMany: mockPlanFindMany, findFirst: mockPlanFindFirst, deleteMany: mockPlanDeleteMany,
  } }),
  practicePlanningPerson: { findMany: mockPeopleFindMany },
  practicePlanningArea: { findMany: mockAreasFindMany },
  practiceOrganizationGroup: { findMany: mockGroupsFindMany },
  practiceOrganizationTemplate: { findMany: mockTemplatesFindMany },
  practiceOrganizationBlock: { findMany: mockBlocksFindMany },
  practiceOrganizationRule: { findMany: mockRulesFindMany },
} }));
jest.mock("@/lib/office/planning/organizationPlanBaseline", () => ({ captureOrganizationPlanWorkloadBaseline: mockCaptureBaseline }));
jest.mock("@/lib/office/planning/data", () => ({ getPlanningDataForRange: mockGetPlanningData }));
jest.mock("@/lib/practiceOrganization/library", () => ({ readOrganizationLibrary: mockReadLibrary }));
jest.mock("@/lib/office/planning/organizationPlanAccess", () => ({
  ...jest.requireActual("@/lib/office/planning/organizationPlanAccess"),
  requireOrganizationPlanAccess: jest.fn(async () => ({ account: mockAccount, error: null })),
}));
jest.mock("@/lib/authz", () => ({ getCurrentPracticeRole: jest.fn(() => mockState.role) }));

import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import OrganizationPlanTeamShare from "@/components/office/OrganizationPlanTeamShare";
import { canAccessOrganizationPlans } from "@/lib/office/planning/organizationPlanAccess";
import { isOperationalPlanChange } from "@/lib/office/planning/organizationPlanApi";
import { buildOrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import { planTaskSuitability, type OrganizationPlanTask, type OrganizationPlanTaskInput } from "@/lib/office/planning/organizationPlanSnapshot";
import { analyzeOrganizationImpact } from "@/lib/office/planning/impactAnalysis";
import { createRegularStaffingSnapshot } from "@/lib/office/planning/regularStaffing";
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
    mockGetPlanningData.mockReset();
    mockPeopleFindMany.mockReset().mockResolvedValue([]);
    mockAreasFindMany.mockReset().mockResolvedValue([]);
    mockGroupsFindMany.mockReset().mockResolvedValue([]);
    mockTemplatesFindMany.mockReset().mockResolvedValue([]);
    mockBlocksFindMany.mockReset().mockResolvedValue([]);
    mockRulesFindMany.mockReset().mockResolvedValue([]);
    mockReadLibrary.mockReset().mockResolvedValue([]);
  });

  it("erlaubt nur exakt vorbereitete USER-Ausfallantworten im operativen Aufgabenentwurf", () => {
    const ref = { kind: "block" as const, id: "opening" };
    const task = { id: "task-1", content: { ...ref, title: "Praxis öffnen", description: null, version: null, notices: [] },
      context: "", startMinuteOfDay: null, endMinuteOfDay: null, flexible: true, fromPackage: true as const, assignedPerson: null };
    const rule = { id: "omit-opening", action: null, task: ref, groupId: null, areaId: null,
      absenceResponse: { outcome: "omit" as const }, content: null, groupName: null, areaName: null };
    const saved = { snapshotVersion: 2 as const, workloadBaseline: null, groups: [], ungroupedFunctions: [{
      id: "function-1", title: "Empfang", sortOrder: 0, assignedPerson: null, suggestedPerson: null,
      note: "", content: [task.content], tasks: [task], replacements: [rule],
    }] };
    const baseTask = { id: task.id, ref, context: "", startMinuteOfDay: null, endMinuteOfDay: null, flexible: true, fromPackage: true as const, assignedPersonId: null };
    const draft = (appliedAbsenceResponse?: { ruleId: string; outcome: "omit" | "restrict" | "alternative" }) => ({
      snapshotVersion: 2 as const, groups: [], ungroupedFunctions: [{
        id: "function-1", title: "Empfang", sortOrder: 0, assignedPersonId: null, suggestedPersonId: null,
        note: "", content: [ref], tasks: [{ ...baseTask, ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}) }],
      }],
    });
    expect(isOperationalPlanChange(draft({ ruleId: rule.id, outcome: "omit" }), saved)).toBe(true);
    expect(isOperationalPlanChange(draft({ ruleId: "forged", outcome: "omit" }), saved)).toBe(false);
    expect(isOperationalPlanChange(draft({ ruleId: rule.id, outcome: "restrict" }), saved)).toBe(false);

    const implicitSaved = { ...saved, ungroupedFunctions: [{ ...saved.ungroupedFunctions[0], tasks: undefined }] };
    const implicitDraft = (ruleId: string) => ({ ...draft(), ungroupedFunctions: [{
      ...draft().ungroupedFunctions[0], tasks: [{ ...baseTask, id: "materialized-task",
        appliedAbsenceResponse: { ruleId, outcome: "omit" as const } }],
    }] });
    expect(isOperationalPlanChange(implicitDraft(rule.id), implicitSaved)).toBe(true);
    expect(isOperationalPlanChange(implicitDraft("forged"), implicitSaved)).toBe(false);
  });

  it("erlaubt die interne Teamansicht nur für OWNER und USER einer aktiven Praxis mit Organisationsplanung", () => {
    const account = (practice = {}) => ({ current_practice: {
      id: "practice-1", is_approved: true, disabled_at: null, organization_planning_enabled: true, ...practice,
    }, memberships: [] }) as unknown as Parameters<typeof canAccessOrganizationPlans>[0];
    mockState.role = "OWNER";
    expect(canAccessOrganizationPlans(account())).toBe(true);
    mockState.role = "USER";
    expect(canAccessOrganizationPlans(account())).toBe(true);
    mockState.role = "ADMIN";
    expect(canAccessOrganizationPlans(account())).toBe(false);
    mockState.role = "USER";
    expect(canAccessOrganizationPlans(account({ organization_planning_enabled: false }))).toBe(false);
    expect(canAccessOrganizationPlans(account({ disabled_at: new Date() }))).toBe(false);
  });

  it("begrenzt Planlisten immer auf die Praxis aus der Session", async () => {
    const response = await listPlans(request("https://patientenpfad.teamwork.contact/api/office/organization-plans?from=2026-12-01&until=2026-12-31"));
    expect(response.status).toBe(200);
    expect(mockPlanFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ practice_id: "practice-1" }),
    }));
  });

  it("filtert Planlisten nach Typ, Archivstatus und Zeitraum und liefert Seitenmetadaten", async () => {
    const makePlan = (id: string, snapshot: unknown) => ({ id, title: id,
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2027-01-03T00:00:00.000Z"),
      source_template_title: null, updated_at: new Date("2026-12-29T00:00:00.000Z"), version: 1,
      archived_at: new Date("2026-12-30T00:00:00.000Z"), snapshot });
    const rows = [
      makePlan("op-1", { operationalPlan: { sourcePlanId: "wish-1" } }),
      makePlan("op-2", { operationalPlan: { sourcePlanId: "wish-1" } }),
      makePlan("op-3", { operationalPlan: { sourcePlanId: "wish-1" } }),
    ];
    mockPlanFindMany.mockImplementation(async ({ skip, take }) => rows.slice(skip, skip + take));
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans?kind=operational&archived=true&from=2026-12-28&until=2027-01-03&page=2&pageSize=2";
    const response = await listPlans(request(url));
    const result = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({ page: 2, pageSize: 2, hasMore: false, nextPage: null,
      plans: [{ id: "op-3", kind: "operational", archived_at: expect.any(String) }] });
    expect(mockPlanFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ practice_id: "practice-1", archived_at: { not: null },
        end_date: { gte: new Date("2026-12-28T00:00:00.000Z") }, start_date: { lte: new Date("2027-01-03T00:00:00.000Z") },
        snapshot: { path: ["operationalPlan"], not: expect.anything() } }),
      skip: 2, take: 3,
    }));
  });

  it("verweigert USERn die OWNER-Archivliste", async () => {
    mockState.role = "USER";
    const response = await listPlans(request("https://patientenpfad.teamwork.contact/api/office/organization-plans?archived=true"));
    expect(response.status).toBe(403);
    expect(mockPlanFindMany).not.toHaveBeenCalled();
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
    mockPlanFindFirst.mockResolvedValue({ id: "plan-1", practice_id: "practice-1", version: 2 });
    mockPlanFindMany.mockResolvedValue([]);
    const allowed = await deletePlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans/plan-1", "DELETE", { version: 2 }), args);
    expect(allowed.status).toBe(200);
    expect(mockPlanDeleteMany).toHaveBeenCalledWith({ where: { id: "plan-1", practice_id: "practice-1", version: 2 } });
  });

  it("erlaubt OWNER-Umbenennen, Archivieren und Wiederherstellen mit Versionsschutz", async () => {
    const snapshot = { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [] };
    mockPlanFindFirst.mockResolvedValue({ id: "plan-1", practice_id: "practice-1", title: "Plan", version: 2,
      archived_at: null, snapshot });
    mockPlanUpdateMany.mockResolvedValue({ count: 1 });
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans/plan-1";
    const args = { params: Promise.resolve({ id: "plan-1" }) };

    const renamed = await updatePlan(request(url, "PATCH", { action: "rename", version: 2, title: "Neuer Titel" }), args);
    expect(renamed.status).toBe(200);
    expect(mockPlanUpdateMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { id: "plan-1", practice_id: "practice-1", version: 2 },
      data: { title: "Neuer Titel", version: { increment: 1 } },
    }));
    const archived = await updatePlan(request(url, "PATCH", { action: "archive", version: 2 }), args);
    expect(archived.status).toBe(200);
    expect(mockPlanUpdateMany.mock.calls[1][0].data.archived_at).toEqual(expect.any(Date));
    mockPlanFindFirst.mockResolvedValue({ id: "plan-1", practice_id: "practice-1", title: "Plan", version: 2,
      archived_at: new Date("2026-12-30T00:00:00.000Z"), snapshot });
    const restored = await updatePlan(request(url, "PATCH", { action: "restore", version: 2 }), args);
    expect(restored.status).toBe(200);
    expect(mockPlanUpdateMany.mock.calls[2][0].data.archived_at).toBeNull();

    mockState.role = "USER";
    const denied = await updatePlan(request(url, "PATCH", { action: "archive", version: 2 }), args);
    expect(denied.status).toBe(403);
  });

  it("blockiert das Löschen von Plänen mit aktiven oder archivierten abhängigen Plänen", async () => {
    mockPlanFindFirst.mockResolvedValue({ id: "wish-1", practice_id: "practice-1", version: 4 });
    mockPlanFindMany.mockResolvedValue([
      { id: "op-1", title: "Operativer Plan", archived_at: null, snapshot: { operationalPlan: { sourcePlanId: "wish-1" } } },
      { id: "staffing-1", title: "Archivierte Besetzung", archived_at: new Date("2026-12-20T00:00:00.000Z"),
        snapshot: { regularStaffing: { sourceWishPlanId: "wish-1" } } },
    ]);
    const response = await deletePlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans/wish-1", "DELETE", { version: 4 }),
      { params: Promise.resolve({ id: "wish-1" }) });
    const result = await response.json();

    expect(response.status).toBe(409);
    expect(result).toMatchObject({ code: "PLAN_HAS_DEPENDENCIES", dependencies: [
      { id: "op-1", kind: "operational", archived: false },
      { id: "staffing-1", kind: "staffing", archived: true },
    ] });
    expect(mockPlanDeleteMany).not.toHaveBeenCalled();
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

  it("speichert die OWNER-bestätigte TimeMonkey-Woche getrennt von der Wunschorganisation", async () => {
    const schedule = {
      status: "incomplete", provider: "TIMEMONKEY", sourceId: "source-1", retrievedAt: "2026-12-29T09:00:00.000Z",
      period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" }, coverageUnproven: true,
      people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
      shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
        timeZone: "Europe/Berlin", label: null, startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "12:00" }],
    };
    const reception = { kind: "process" as const, id: "reception" };
    const wish = {
      id: "wish-1", practice_id: "practice-1", title: "Wunschorganisation", version: 3,
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2027-01-03T00:00:00.000Z"),
      time_zone: "Europe/Berlin", note: null, source_template_id: null, source_template_title: null,
      snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [{ id: "function-1", title: "Empfang", sortOrder: 0,
        assignedPerson: null, suggestedPerson: null, note: "", content: [{ ...reception, title: "Empfang", description: null, version: null, notices: [] }] }] },
    };
    mockPlanFindFirst.mockResolvedValue(wish);
    mockGetPlanningData.mockResolvedValue(schedule);
    const body = {
      regularStaffingFromId: "wish-1", weekStart: "2026-12-28", confirmed: true, expectedSchedule: schedule,
      assignments: [{ id: "segment-1", sourceShiftId: "shift-1", functionId: "function-1", personId: "person-1",
        startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z" }],
    };
    const submit = () => createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", body));
    expect((await submit()).status).toBe(422);
    expect(mockPlanCreate).not.toHaveBeenCalled();
    mockPlanFindFirst.mockResolvedValue({ ...wish, snapshot: { ...wish.snapshot,
      taskProfiles: [{ personId: "person-1", included: [reception], excluded: [] }] } });
    const response = await submit();

    expect(response.status).toBe(201);
    const created = mockPlanCreate.mock.calls[0][0].data;
    expect(created.title).toBe("Grundbesetzung · Wunschorganisation");
    expect(created.snapshot.regularStaffing).toMatchObject({ sourceWishPlanId: "wish-1", sourceWishPlanVersion: 3,
      confirmedBy: "account-1", source: { provider: "TIMEMONKEY", coverageUnproven: true },
      assignments: [{ functionId: "function-1", startMinuteOfWeek: 480, endMinuteOfWeek: 720 }] });
    expect(created.snapshot.groups).toEqual(wish.snapshot.groups);
    expect(wish.snapshot).not.toHaveProperty("regularStaffing");
  });

  it("schützt reguläre Besetzungen vor USER-Änderungen und kopiert sie nur für OWNER", async () => {
    const schedule = {
      status: "incomplete" as const, provider: "TIMEMONKEY" as const, sourceId: "source-1", retrievedAt: "2026-12-29T09:00:00.000Z",
      period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" }, coverageUnproven: true,
      people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
      shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
        timeZone: "Europe/Berlin", label: null, startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "12:00" }],
    } satisfies Parameters<typeof createRegularStaffingSnapshot>[0]["schedule"];
    const regularStaffing = createRegularStaffingSnapshot({ wishPlanId: "wish-1", wishPlanVersion: 3, confirmedBy: "account-1",
      schedule, assignments: [], functionIds: new Set() })!;
    const source = { id: "staffing-1", practice_id: "practice-1", title: "Grundbesetzung", version: 1,
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2027-01-03T00:00:00.000Z"),
      time_zone: "Europe/Berlin", note: null, source_template_id: null, source_template_title: null,
      snapshot: { snapshotVersion: 2 as const, workloadBaseline: null, groups: [], ungroupedFunctions: [], regularStaffing } };
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans";
    mockPlanFindFirst.mockResolvedValue(source);

    mockState.role = "USER";
    const deniedCopy = await createPlan(request(url, "POST", { copyFromId: source.id,
      startDate: "2027-01-11", endDate: "2027-01-17" }));
    expect(deniedCopy.status).toBe(403);
    const deniedPatch = await updatePlan(request(`${url}/${source.id}`, "PATCH", {
      version: 1, title: "Andere Belegung", startDate: "2026-12-28", endDate: "2027-01-03", note: "",
      sourceTemplateId: null, workloadBaselineAction: "preserve", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [] },
    }), { params: Promise.resolve({ id: source.id }) });
    expect(deniedPatch.status).toBe(403);
    expect(mockPlanCreate).not.toHaveBeenCalled();
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();

    mockState.role = "OWNER";
    const copied = await createPlan(request(url, "POST", { copyFromId: source.id,
      startDate: "2027-01-11", endDate: "2027-01-17" }));
    expect(copied.status).toBe(201);
    expect(mockPlanCreate.mock.calls[0][0].data.snapshot).toMatchObject({ workloadBaseline: null, regularStaffing });
  });

  it("verlangt OWNER-Bestätigung und lehnt seit der Bestätigung geänderte Abrufe ab", async () => {
    const schedule = {
      status: "incomplete", provider: "TIMEMONKEY", sourceId: "source-1", retrievedAt: "2026-12-29T09:00:00.000Z",
      period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" }, coverageUnproven: true,
      people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
      shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
        timeZone: "Europe/Berlin", label: null, startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "12:00" }],
    };
    const body = { regularStaffingFromId: "wish-1", weekStart: "2026-12-28", confirmed: true, expectedSchedule: schedule, assignments: [] };
    mockPlanFindFirst.mockResolvedValue({
      id: "wish-1", practice_id: "practice-1", title: "Wunschorganisation", version: 1,
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2027-01-03T00:00:00.000Z"),
      time_zone: "Europe/Berlin", note: null, source_template_id: null, source_template_title: null,
      snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [] },
    });
    mockGetPlanningData.mockResolvedValue({ ...schedule, shifts: [] });
    const changed = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", body));
    expect(changed.status).toBe(409);
    expect(mockPlanCreate).not.toHaveBeenCalled();

    mockState.role = "USER";
    const denied = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", { ...body, confirmed: false }));
    expect(denied.status).toBe(403);
    expect(mockGetPlanningData).toHaveBeenCalledTimes(1);
  });

  it("speichert Montag in Teilabschnitten und lässt die restliche TimeMonkey-Woche frei", async () => {
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
    const process = { kind: "process" as const, id: "reception" };
    const shift = (id: string, date: string) => ({ id, personId: person.id, sourceId: "source-1", timeZone: "Europe/Berlin",
      startAt: `${date}T07:00:00.000Z`, endAt: `${date}T13:00:00.000Z` });
    const shifts = [shift("a".repeat(64), "2027-01-04"), shift("b".repeat(64), "2027-01-05")];
    const schedule = { status: "incomplete", provider: "TIMEMONKEY", sourceId: "source-1", retrievedAt: "2027-01-02T09:00:00.000Z",
      period: { startDate: "2027-01-04", endDate: "2027-01-10", timeZone: "Europe/Berlin" }, coverageUnproven: true, people: [person], shifts };
    const monday = { id: "monday", sourceGroupId: null, date: "2027-01-04", name: "Empfang", sortOrder: 0,
      startMinuteOfDay: null, endMinuteOfDay: null, areaIds: [], areaNames: [], people: [], note: "", content: [],
      functions: [{ id: "function-1", title: "Empfang", sortOrder: 0, assignedPerson: null, suggestedPerson: null, note: "",
        content: [{ ...process, title: "Empfang", description: null, version: null, notices: [] }] }] };
    mockPlanFindFirst.mockResolvedValue({ id: "wish-1", practice_id: "practice-1", title: "Wunschorganisation", version: 1,
      start_date: new Date("2027-01-04"), snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [monday, {
        ...monday, id: "tuesday", date: "2027-01-05", functions: [{ ...monday.functions[0], id: "function-2" }],
      }], ungroupedFunctions: [], taskProfiles: [{ personId: person.id, included: [process], excluded: [] }] } });
    mockGetPlanningData.mockResolvedValue(schedule);
    const section = { id: "section-1", sourceShiftId: shifts[0].id, functionId: "function-1", personId: person.id,
      startAt: shifts[0].startAt, endAt: "2027-01-04T09:00:00.000Z" };
    const submit = (assignments: typeof section[]) => createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", {
      regularStaffingFromId: "wish-1", weekStart: "2027-01-04", confirmed: true, expectedSchedule: schedule, assignments,
    }));
    const oldId = `${shifts[0].id}-segment${"-split-1799067600000".repeat(7)}`;
    const invalid = await submit([{ ...section, id: oldId }]);
    expect(invalid.status).toBe(422);
    expect(await invalid.json()).toMatchObject({ error: expect.stringContaining("Abschnittskennung fehlt oder ist zu lang") });
    expect(mockPlanCreate).not.toHaveBeenCalled();

    expect((await submit([section, { ...section, id: "section-2", startAt: section.endAt, endAt: "2027-01-04T11:00:00.000Z" }])).status).toBe(201);
    const staffing = mockPlanCreate.mock.calls[0][0].data.snapshot.regularStaffing;
    expect(staffing.shifts).toHaveLength(2);
    expect(staffing.assignments).toMatchObject([{ startMinuteOfWeek: 480, endMinuteOfWeek: 600 }, { startMinuteOfWeek: 600, endMinuteOfWeek: 720 }]);
    expect((await submit([])).status).toBe(201);
    expect(mockPlanCreate.mock.calls[1][0].data.snapshot.regularStaffing.assignments).toEqual([]);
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

  it("schützt USER-Ausgangspläne vor PATCH und erlaubt das separate Kopieren samt eingefrorenem Snapshot", async () => {
    mockState.role = "USER";
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
    const action = { id: "process-1", kind: "process" };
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
    mockPeopleFindMany.mockResolvedValue([person]);
    mockPlanFindFirst.mockResolvedValueOnce(source).mockResolvedValue(source);
    const response = await updatePlan(request(url, "PATCH", {
      version: 3, title: "Plan", startDate: "2026-12-28", endDate: "2026-12-28", note: "", sourceTemplateId: null,
      workloadBaselineAction: "preserve", snapshot: { snapshotVersion: 2, groups: [], ungroupedFunctions: [
        { ...fn, assignedPersonId: null, suggestedPersonId: null, tasks: [task] },
      ] },
    }), args);
    expect(response.status).toBe(403);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect((await (await getPlan(request(url), args)).json()).plan.snapshot).toEqual(source.snapshot);
    const copy = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", { copyFromId: source.id }));
    expect(copy.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ snapshot: source.snapshot }) }));
    expect(mockPlanFindFirst).toHaveBeenLastCalledWith({ where: { id: source.id, practice_id: "practice-1" } });
    expect(mockReadLibrary).not.toHaveBeenCalled();
    expect(mockCaptureBaseline).not.toHaveBeenCalled();
  });

  it("behält Ersatzaufgabe, Aufgabenübernahme und Zusatzeignung nach Speicherung und erneutem Öffnen einer operativen Variante", async () => {
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans";
    const day = "2026-12-28";
    const regular = { kind: "process", id: "regular" } as const;
    const moved = { kind: "process", id: "moved" } as const;
    const original = { kind: "process", id: "original" } as const;
    const replacement = { kind: "process", id: "replacement" } as const;
    const unavailable = { kind: "process", id: "unconfirmed" } as const;
    const makePerson = (id: string, name: string) => ({ id, name, initials: name[0], color: "#246b8e" });
    const alex = makePerson("alex", "Alex");
    const sam = makePerson("sam", "Sam");
    const rule = { id: "response", task: original, action: replacement, groupId: null, areaId: null,
      absenceResponse: { outcome: "alternative" } };
    const sourceGroup = { id: "basis", name: "Empfang", archived_at: null, replacement_rules: [rule], content_refs: [regular, moved, original, replacement] };
    const savedProfile = { version: 1, groupIds: [sourceGroup.id], templateIds: [], excluded: [], added: [replacement],
      confirmed: [{ ref: regular, sourceIds: ['["group","basis"]'] }] };
    mockGroupsFindMany.mockResolvedValue([sourceGroup]);
    mockPeopleFindMany.mockResolvedValue([{ ...alex, task_profile: null }, { ...sam, task_profile: savedProfile }]);
    mockReadLibrary.mockResolvedValue([regular, moved, original, replacement].map((ref) => ({ ...ref, title: ref.id,
      description: null, version: null, notices: [], selectable: true, availableForPlan: true })));
    const makeTask = (ref: typeof regular | typeof moved | typeof original | typeof replacement, personId: string): OrganizationPlanTaskInput => ({
      id: `${ref.id}-task`, ref, context: "", assignedPersonId: personId, startMinuteOfDay: 480, endMinuteOfDay: 540,
      ...(ref === replacement ? { replacementId: rule.id, replacesTaskId: "original-task" } : { fromPackage: true }),
    });
    const group = { id: "desk", name: "Empfang", sourceGroupId: sourceGroup.id, date: day, areaIds: [],
      personIds: [], startMinuteOfDay: 480, endMinuteOfDay: 540, note: "", sortOrder: 0, functions: [],
      content: [regular, moved, original], tasks: [makeTask(regular, sam.id), makeTask(moved, alex.id),
        { ...makeTask(original, alex.id), appliedAbsenceResponse: { ruleId: rule.id, outcome: "alternative" } }, makeTask(replacement, sam.id)] };
    const draft = { snapshotVersion: 2 as const, groups: [group], ungroupedFunctions: [] };
    const body = { title: "Variante", startDate: day, endDate: day, note: "", snapshot: draft };
    expect((await createPlan(request(url, "POST", { ...body, workloadBaselineAction: "clear",
      strategicVariant: { source: "Manuell", sourceIntervals: [], intervals: [], people: [] } }))).status).toBe(201);
    const strategic = { id: "strategic", version: 1, updated_at: new Date(), ...mockPlanCreate.mock.calls[0][0].data };
    mockPlanFindFirst.mockResolvedValue(strategic);
    const reopen = (id: string) => getPlan(request(`${url}/${id}`), { params: Promise.resolve({ id }) });
    mockState.role = "USER";
    expect((await (await reopen(strategic.id)).json()).plan.snapshot.strategicVariant).toBeDefined();
    const operational = structuredClone(draft);
    operational.groups[0].tasks[1].assignedPersonId = sam.id;
    expect((await createPlan(request(url, "POST", { ...body, title: "Operativ", operationalFromId: strategic.id, snapshot: operational }))).status).toBe(201);
    const stored = { id: "operational", version: 1, updated_at: new Date(), ...mockPlanCreate.mock.calls[1][0].data };
    mockPlanFindFirst.mockResolvedValue(stored);
    const { plan } = await (await reopen(stored.id)).json();
    const { snapshot } = plan;
    const view = buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot: strategic.snapshot, sourceAvailable: true });
    expect(snapshot.operationalPlan.assignmentBaseline.assignments).toContainEqual(expect.objectContaining({
      taskKey: "desk:replacement:response:original-task", personId: sam.id,
    }));
    const member = view.members.find(({ id }) => id === sam.id)!;
    expect(member.regularTasks.map(({ title }) => title)).toEqual([regular.id]);
    expect(member.additionalTasks.map(({ title }) => title)).toEqual([moved.id, replacement.id]);
    const printed = renderToStaticMarkup(createElement(OrganizationPlanTeamShare, { view }));
    const tables = printed.match(/<table\b.*?<\/table>/g) ?? [];
    const regularTable = tables.find((table) => table.includes("Reguläre Aufgaben") && table.includes(">regular</a>"));
    expect(regularTable).toBeDefined();
    expect(regularTable).not.toContain(">replacement</a>");
    expect(regularTable).not.toContain(">moved</a>");
    const additionalTable = tables.find((table) => table.includes("Zusätzliche Aufgaben – Operativ") && table.includes(">replacement</a>"));
    expect(additionalTable).toContain(">moved</a>");
    expect(planTaskSuitability(snapshot.taskProfiles, sam.id, replacement)).toBe("pending");
    expect(planTaskSuitability(snapshot.taskProfiles, sam.id, replacement, "additional")).toBe("included");
    expect(planTaskSuitability(snapshot.taskProfiles, sam.id, unavailable, "additional")).toBe("unknown");
    const reopenedTasks = snapshot.groups[0].tasks.map(({ assignedPerson, content, ...task }: OrganizationPlanTask) => ({
      ...task, assignedPersonId: assignedPerson?.id ?? null, ref: content,
    }));
    const after = { plan: { ...operational, groups: [{ ...operational.groups[0], tasks: reopenedTasks }] },
      people: [alex, sam], taskProfiles: snapshot.taskProfiles, rules: [],
      work: { intervals: [{ personId: sam.id, startAt: `${day}T08:00:00+01:00`, endAt: `${day}T09:00:00+01:00` }] } };
    const impact = (state: typeof after) => analyzeOrganizationImpact({ startDate: day, endDate: day,
      timeZone: "Europe/Berlin", after: state }).findings.find(({ key }) => key === "task:desk:replacement-task");
    expect(impact(after)).toBeUndefined();
    expect(impact({ ...after, taskProfiles: [] })).toMatchObject({ status: "unknown", causes: ["missing_task_profile"] });
  });

  it("speichert operative USER-Änderungen als neuen Plan und lehnt Strukturänderungen ohne Schreibzugriff ab", async () => {
    mockState.role = "USER";
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e", task_profile: null };
    const ref = { kind: "process", id: "process-1" };
    const content = { ...ref, title: "Telefonannahme", description: null, version: null, notices: [] };
    const task = { id: "task-1", content, context: "", startMinuteOfDay: 480, endMinuteOfDay: 540,
      flexible: true, fromPackage: true, assignedPerson: person };
    const source = { id: "plan-1", practice_id: "practice-1", title: "Wunschorganisation",
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2026-12-28T00:00:00.000Z"),
      time_zone: "Europe/Berlin", note: null, source_template_id: null, source_template_title: null, version: 1,
      snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [{
        id: "function-1", title: "Empfang", sortOrder: 0, assignedPerson: null, suggestedPerson: null,
        note: "", content: [content], tasks: [task],
      }] } };
    const draft = { snapshotVersion: 2, groups: [], ungroupedFunctions: [{
      id: "function-1", title: "Empfang", sortOrder: 0, assignedPersonId: null, suggestedPersonId: null,
      note: "", content: [ref], tasks: [{ ...task, ref, assignedPerson: undefined, assignedPersonId: person.id }],
    }] };
    const url = "https://patientenpfad.teamwork.contact/api/office/organization-plans";
    mockPlanFindFirst.mockResolvedValue(source);
    mockPeopleFindMany.mockResolvedValue([person]);
    const body = { operationalFromId: source.id, title: "Operativer Plan · Ausfall Empfang",
      startDate: "2026-12-28", endDate: "2026-12-28", note: "Vertretung abgestimmt.", snapshot: draft };
    const created = await createPlan(request(url, "POST", body));
    expect(created.status).toBe(201);
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);
    expect(mockPlanCreate.mock.calls[0][0].data).toMatchObject({ title: body.title, snapshot: {
      operationalPlan: { sourcePlanId: source.id, assignmentBaseline: { version: 1, assignments: [
        { taskKey: "function-1:package:process:process-1", personId: person.id, personName: person.name, startMinuteOfDay: 480, endMinuteOfDay: 540 },
      ] } },
      ungroupedFunctions: [{ tasks: [{ assignedPerson: { id: person.id, name: person.name, initials: person.initials, color: person.color } }] }],
    } });
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect(source.snapshot.ungroupedFunctions[0].tasks[0].assignedPerson).toEqual(person);

    const changedStructure = structuredClone(draft);
    changedStructure.ungroupedFunctions[0].title = "Andere Funktion";
    const denied = await createPlan(request(url, "POST", { ...body, snapshot: changedStructure }));
    expect(denied.status).toBe(403);
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);

    const legacy = structuredClone(source);
    legacy.snapshot.ungroupedFunctions[0].content[0].kind = "block";
    mockPlanFindFirst.mockResolvedValue(legacy);
    expect((await createPlan(request(url, "POST", body))).status).toBe(422);
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);
  });

  it("speichert den Ausfall aus der Grundbesetzung separat und behält bestätigte Fremdsegmente", async () => {
    mockState.role = "USER";
    const first = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
    const second = { id: "person-2", name: "Sam", initials: "S", color: "#246b8e" };
    const day = "2027-01-04";
    const timeZone = "Europe/Berlin";
    const period = { startDate: day, endDate: "2027-01-10", timeZone };
    const ref = { kind: "process", id: "intake" };
    const content = { ...ref, title: "Probenannahme", description: null, version: null, notices: [] };
    const functions = [first, second].map((person, index) => ({ id: `slot-${index}`, title: person.name, sortOrder: index,
      assignedPerson: null, suggestedPerson: null, note: "", content: [], staffingRequirement: { count: 1,
        startMinuteOfDay: 480 + index * 120, endMinuteOfDay: 600 + index * 120 } }));
    const shifts = [first, second].map(({ id }, index) => ({ id: `shift-${index}`, personId: id,
      startAt: `${day}T0${7 + index * 2}:00:00.000Z`, endAt: `${day}T${index ? "11" : "09"}:00:00.000Z`, timeZone }));
    const assignments = shifts.map(({ id, personId, startAt, endAt }, index) => ({ id: `assignment-${index}`, sourceShiftId: id,
      functionId: functions[index].id, personId, startAt, endAt, startMinuteOfWeek: 480 + index * 120, endMinuteOfWeek: 600 + index * 120 }));
    const group = { id: "reception", sourceGroupId: null, date: day, name: "Rezeption", sortOrder: 0, note: "", startMinuteOfDay: 480,
      endMinuteOfDay: 720, areaIds: [], areaNames: [], people: [], content: [content], functions };
    const source = { id: "staffing", practice_id: "practice-1", start_date: new Date(day), end_date: new Date(period.endDate), time_zone: timeZone,
      source_template_id: null, source_template_title: null, snapshot: { snapshotVersion: 2, workloadBaseline: null,
        groups: [group], ungroupedFunctions: [], regularStaffing: { version: 1, sourceWishPlanId: "wish", sourceWishPlanVersion: 1,
          confirmedBy: "owner", confirmedAt: shifts[0].startAt, shifts, assignments, people: [first, second],
          source: { provider: "TIMEMONKEY", id: "source", capturedAt: shifts[0].startAt, coverageUnproven: true, period } } } };
    mockPlanFindFirst.mockResolvedValue(source);
    mockPeopleFindMany.mockResolvedValue([first, second]);
    const draft = { snapshotVersion: 2, groups: [{ ...group, content: [], personIds: [], functions: functions.map((fn, index) => ({
      ...fn, assignedPersonId: null, suggestedPersonId: null, content: [ref], assignments: index ? [{ id: assignments[1].id,
        personId: second.id, startMinuteOfDay: 600, endMinuteOfDay: 720 }] : [], tasks: [{ id: `${fn.id}:package:0`, ref, context: "",
        startMinuteOfDay: null, endMinuteOfDay: null, flexible: true, fromPackage: true, assignedPersonId: null,
        ...(index ? {} : { needsReassignment: true, excludedAssigneeIds: [first.id] }) }],
    })) }], ungroupedFunctions: [] };
    const response = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", {
      operationalFromId: source.id, title: "Operativer Ausfall", startDate: day, endDate: period.endDate, snapshot: draft,
    }));
    expect(response.status).toBe(201);
    const stored = mockPlanCreate.mock.calls[0][0].data.snapshot;
    expect(stored.regularStaffing).toBeUndefined();
    expect(stored.operationalPlan.sourcePlanId).toBe(source.id);
    expect(stored.groups[0].functions).toMatchObject([{ assignments: [], tasks: [{ needsReassignment: true }] },
      { assignments: [{ id: "assignment-1", person: { id: second.id } }] }]);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect(source.snapshot.regularStaffing.assignments).toHaveLength(2);
  });

  it("lehnt alle USER-PATCHes ab, damit operative Änderungen als eigener Plan gespeichert werden", async () => {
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
    expect((await updatePlan(request(url, "PATCH", body), args)).status).toBe(403);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
    expect(mockPeopleFindMany).not.toHaveBeenCalled();
  });

  it("erlaubt gemeinsames Aktualisieren operativer Pläne, aber keinen Eingriff in die Ausgangsstruktur", async () => {
    mockState.role = "USER";
    const person = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e", task_profile: null };
    const ref = { kind: "block", id: "block-1" };
    const content = { ...ref, title: "Praxis öffnen", description: null, version: null, notices: [] };
    const task = { id: "task-1", content, context: "", startMinuteOfDay: null, endMinuteOfDay: null,
      flexible: true, fromPackage: true, assignedPerson: null };
    const source = { id: "source-plan", practice_id: "practice-1", title: "Wunschorganisation",
      start_date: new Date("2026-12-28T00:00:00.000Z"), end_date: new Date("2026-12-28T00:00:00.000Z"),
      time_zone: "Europe/Berlin", note: null, source_template_id: null, source_template_title: null, version: 1,
      snapshot: { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [{
        id: "function-1", title: "Empfang", sortOrder: 0, assignedPerson: null, suggestedPerson: null,
        note: "", content: [content], tasks: [task],
      }] } };
    const operational = { ...source, id: "operational-plan", title: "Operativ · Wunschorganisation", version: 1,
      snapshot: { ...source.snapshot, operationalPlan: { sourcePlanId: source.id } } };
    const draft = { snapshotVersion: 2, groups: [], ungroupedFunctions: [{
      id: "function-1", title: "Empfang", sortOrder: 0, assignedPersonId: null, suggestedPersonId: null,
      note: "", content: [ref], tasks: [{ ...task, ref, assignedPerson: undefined, assignedPersonId: person.id }],
    }] };
    const saved = { ...operational, version: 2, snapshot: { ...operational.snapshot,
      ungroupedFunctions: [{ ...operational.snapshot.ungroupedFunctions[0], tasks: [{ ...task, assignedPerson: person }] }] } };
    const url = `https://patientenpfad.teamwork.contact/api/office/organization-plans/${operational.id}`;
    const args = { params: Promise.resolve({ id: operational.id }) };
    mockPlanFindFirst.mockResolvedValueOnce(operational).mockResolvedValue(saved);
    mockPeopleFindMany.mockResolvedValue([person]);
    mockPlanUpdateMany.mockResolvedValue({ count: 1 });
    const response = await updatePlan(request(url, "PATCH", {
      version: 1, title: operational.title, startDate: "2026-12-28", endDate: "2026-12-28", note: "Vertretung abgestimmt.",
      sourceTemplateId: null, workloadBaselineAction: "preserve", snapshot: draft,
    }), args);
    expect(response.status).toBe(200);
    expect(mockPlanUpdateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: operational.id, practice_id: "practice-1", version: 1 },
      data: expect.objectContaining({ snapshot: expect.objectContaining({ operationalPlan: { sourcePlanId: source.id } }) }),
    }));

    mockPlanFindFirst.mockReset().mockResolvedValue(operational);
    mockPlanUpdateMany.mockClear();
    const changedStructure = structuredClone(draft);
    changedStructure.ungroupedFunctions[0].title = "Andere Funktion";
    const denied = await updatePlan(request(url, "PATCH", {
      version: 1, title: operational.title, startDate: "2026-12-28", endDate: "2026-12-28", note: "",
      sourceTemplateId: null, workloadBaselineAction: "preserve", snapshot: changedStructure,
    }), args);
    expect(denied.status).toBe(403);
    expect(mockPlanUpdateMany).not.toHaveBeenCalled();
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
    const legacy = { ...source, snapshot: { ...snapshot, groups: snapshot.groups.map((group) => ({
      ...group, content: [{ kind: "block", id: "legacy", title: "Altaufgabe", description: null, version: null, notices: [] }],
    })) } };
    mockPlanFindFirst.mockResolvedValue(legacy);
    const denied = await createPlan(request("https://patientenpfad.teamwork.contact/api/office/organization-plans", "POST", { copyFromId: source.id }));
    expect(denied.status).toBe(422);
    expect((await denied.json()).error).toContain("ursprüngliche Plan bleibt lesbar");
    expect(mockPlanCreate).toHaveBeenCalledTimes(1);
  });

  it.each([["process", true, "manuell entfernen"], ["block", false, "enthält Altaufgaben"]])(
    "unterscheidet archivierte Prozesse und Altbausteine in Vorlagen (%s)", async (kind, selectable, notice) => {
    const ref = { kind, id: "archived" };
    mockGroupsFindMany.mockResolvedValue([{ id: "group-1", name: "Team", archived_at: null, content_refs: [ref], area_memberships: [], person_memberships: [] }]);
    mockTemplatesFindMany.mockResolvedValue([{ id: "template-1", title: "Tagesstart", description: null, structure: {
      version: 1, groups: [{ groupId: "group-1", sortOrder: 0, sharedBlockIds: [], functions: [] }], ungroupedFunctions: [],
    } }]);
    mockReadLibrary.mockResolvedValue([{ ...ref, title: "Archivierter Hinweis", description: null,
      selectable: false, availableForPlan: false, notices: ["Archiviert"] }]);
    const response = await listPlans(request("https://patientenpfad.teamwork.contact/api/office/organization-plans?catalog=1"));
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.templates[0].selectable).toBe(selectable);
    expect(result.templates[0].notices.join(" ")).toContain(notice);
  });
});
