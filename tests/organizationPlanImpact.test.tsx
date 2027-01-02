/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlansPanel from "@/components/office/OrganizationPlansPanel";
import OrganizationPlanTeamShare from "@/components/office/OrganizationPlanTeamShare";
import OrganizationPlanUserResponse, { type OperationalTask } from "@/components/office/OrganizationPlanUserResponse";
import { buildOrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import { getTodayDateInTimeZone, addDays, localDateTimeToInstant } from "@/lib/office/planning/dates";
import { removePersonFromPeriod, variantLocalChoices, variantWorkFromSchedule } from "@/lib/office/planning/organizationPlanVariant";
import { isOrganizationPlanSnapshot, type OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import type { PlanningDataResult } from "@/lib/office/planning/types";
import OrganizationPlanImpact from "@/components/office/OrganizationPlanImpact";
import * as impactAnalysis from "@/lib/office/planning/impactAnalysis";

beforeEach(() => {
  globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ ok: true, plans: [], page: 1, hasMore: false }) } as Response));
});

const detailsByTitle = (container: ParentNode, title: string) => [...container.querySelectorAll("details")]
  .find((element) => element.firstChild?.textContent === title)!;
const openDetails = (details: HTMLDetailsElement) => act(async () => {
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
});
const buttonByName = (container: ParentNode, title: string) => [...container.querySelectorAll("button")]
  .find((button) => button.textContent === title || button.getAttribute("aria-label") === title);
const clickButton = (container: ParentNode, title: string) => act(async () => { buttonByName(container, title)!.click(); });
const openSavedPlan = async (container: ParentNode, title: string, category?: string) => {
  if (category) await clickButton(container, category);
  const row = [...container.querySelectorAll<HTMLLIElement>(".organization-plan-picker-list li")]
    .find((item) => item.querySelector("strong")?.textContent === title);
  await act(async () => row?.querySelector<HTMLButtonElement>(".organization-plan-picker-open")?.click());
};
const inputByLabel = (container: ParentNode, title: string) => [...container.querySelectorAll("label")]
  .find((label) => label.firstChild?.textContent?.trim() === title)?.querySelector("input");
const enter = (input: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
const choose = (select: HTMLSelectElement, value: string) => act(async () => {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});

it("unterscheidet in der Ausfallmeldung offene Aufgaben und verbleibende Zuständigkeiten", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const day = "2026-12-28";
  const tasks: OperationalTask[] = [
    { key: "open", packageId: "vaccination", taskId: "open", ref: { kind: "block", id: "vaccination" }, title: "Impfung",
      context: "", date: day, time: "08:00–09:00", groupName: "Impfberatung", areaNames: [], personIds: [], assignedPersonId: null,
      needsReassignment: true, excludedAssigneeIds: ["narin"], replacements: [] },
    { key: "covered", packageId: "vaccination", taskId: "covered", ref: { kind: "block", id: "vaccination" }, title: "Impfvorbereitung",
      context: "", date: day, time: "09:00–10:00", groupName: "Impfberatung", areaNames: [], personIds: ["sam"], assignedPersonId: null,
      excludedAssigneeIds: ["narin"], replacements: [] },
  ];
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlanUserResponse startDate={day} endDate={day} operationalPlanTitle="Operativ · Plan" plans={[]} selectedId="plan" tasks={tasks}
      people={[{ id: "narin", name: "Narin" }, { id: "sam", name: "Sam" }]} schedule={null} scheduleLoading={false}
      absence={{ personId: "narin", startDate: day, endDate: day }} impact={null} dirty={false} saving={false} opening={false} error="" savedMessage=""
      onPlanSelect={jest.fn()} onAssign={jest.fn()} onAdoptReplacement={jest.fn()} onActivateAbsenceResponse={jest.fn()}
      onAbsence={jest.fn()} onClearAbsence={jest.fn()}
      onRefresh={jest.fn()} onSave={jest.fn()} shareHref={null} savedVersion={null} />));
    expect(container.querySelector('[role="status"]')?.textContent).toContain(
      "Offen zur Neuverteilung: 1; mit weiterhin bestehender Zuständigkeit: 1.");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("führt OWNER durch Wunschorganisation, Team und Ist-Abgleich ohne frühen Dienstplanabruf", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = "2026-12-28";
  const person = { id: "zoe", name: "Zoe", initials: "Z", color: "#225588",
    workTimeFrame: { weeklyMinutes: 2400, windows: [{ weekday: 1, startMinuteOfDay: 480, endMinuteOfDay: 720 }] } };
  const catalog = { ok: true, people: [person], areas: [], groups: [], templates: [], library: [],
    taskProfiles: [{ personId: person.id, included: [{ kind: "block", id: "intake" }], excluded: [], pending: [] }],
    organizationRules: [], canDelete: true, timeZone: "Europe/Berlin" };
  const savedSnapshot = { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [], taskProfiles: [], organizationRules: [] };
  const fetchMock = jest.fn(async (path: string, options?: RequestInit) => ({ ok: true, json: async () => {
    if (path.includes("catalog=1")) return catalog;
    if (path === "/api/office/organization-plans" && options?.method === "POST") return { ok: true, plan: {
      id: "wish-1", title: "Wunschorganisation · Direkter Organisationsabgleich", start_date: `${day}T00:00:00.000Z`,
      end_date: `${day}T00:00:00.000Z`, time_zone: "Europe/Berlin", note: "", source_template_id: null,
      source_template_title: null, snapshot: savedSnapshot, version: 1, updated_at: `${day}T00:00:00.000Z`,
    } };
    if (path === "/api/office/organization-plans") return { ok: true, plans: [] };
    return { ok: true, data: { status: "empty", provider: null, people: [], shifts: [] } };
  } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    expect(container.textContent).toContain("Strategische Praxisplanung");
    expect(buttonByName(container, "1 · Wunschorganisation")!.getAttribute("aria-pressed")).toBe("true");
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith("/api/office/planning?"))).toBe(false);
    await clickButton(container, "Wunschorganisation separat speichern");
    const createCall = fetchMock.mock.calls.find(([path, options]) => path === "/api/office/organization-plans" && options?.method === "POST");
    expect(createCall).toBeDefined();
    const createBody = JSON.parse(createCall![1]!.body as string);
    expect(createBody.title).toMatch(/^Wunschorganisation · /);
    expect(createBody.workloadBaselineAction).toBe("clear");
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "PATCH")).toBe(false);
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith("/api/office/planning?"))).toBe(false);

    await clickButton(container, "2 · Tatsächliches Team");
    expect(container.textContent).toContain("Zoe");
    expect(container.textContent).toContain("40 Std./Woche");
    expect(container.textContent).toContain("Montag 08:00–12:00");
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith("/api/office/planning?"))).toBe(false);

    await clickButton(container, "3 · Soll–Ist-Abgleich");
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith("/api/office/planning?"))).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("verwaltet OWNER-Pläne inline mit Versionsschutz und schützt den aktiven Entwurf", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const originalConfirm = window.confirm;
  const day = "2026-12-28";
  const snapshot = { snapshotVersion: 2 as const, workloadBaseline: null, groups: [], ungroupedFunctions: [], taskProfiles: [], organizationRules: [] };
  const catalog = { ok: true, people: [], areas: [], groups: [], templates: [], library: [], taskProfiles: [],
    organizationRules: [], canDelete: true, timeZone: "Europe/Berlin" };
  let plan = { id: "managed-plan", title: "Verwaltungsplan", start_date: day, end_date: day, time_zone: "Europe/Berlin",
    note: null, source_template_id: null, source_template_title: null, snapshot, version: 1, updated_at: day, archived_at: null as string | null };
  let allowConfirmation = false;
  window.confirm = jest.fn(() => allowConfirmation);
  const fetchMock = jest.fn(async (path: string, options?: RequestInit) => ({ ok: true, json: async () => {
    if (path.includes("catalog=1")) return catalog;
    if (path === "/api/office/organization-plans/managed-plan" && options?.method === "PATCH") {
      const body = JSON.parse(options.body as string) as { action: string; title?: string; version: number };
      plan = { ...plan, title: body.action === "rename" ? body.title! : plan.title,
        archived_at: body.action === "archive" ? day : body.action === "restore" ? null : plan.archived_at,
        version: body.version + 1 };
      return { ok: true, plan };
    }
    if (path === "/api/office/organization-plans/managed-plan" && options?.method === "DELETE") {
      return { ok: true };
    }
    if (path === "/api/office/organization-plans/managed-plan") return { ok: true, plan };
    if (path.startsWith("/api/office/organization-plans?")) {
      const params = new URLSearchParams(path.split("?")[1]);
      const wantsArchived = params.get("archived") === "true";
      const visible = Boolean(plan.archived_at) === wantsArchived;
      return { ok: true, plans: visible ? [{ ...plan, kind: "wish" }] : [], page: 1, hasMore: false };
    }
    if (path === "/api/office/organization-plans") return { ok: true, plans: [plan] };
    return { ok: true, data: { status: "demo", provider: null, people: [], shifts: [] } };
  } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    await clickButton(container, "Operative Pläne");
    const periodInputs = container.querySelectorAll<HTMLInputElement>(".organization-plan-picker-period input");
    await enter(periodInputs[0], "2026-12-27");
    await enter(periodInputs[1], "2026-12-29");
    const operationalRequestsBeforeApply = fetchMock.mock.calls.filter(([path]) => path.includes("kind=operational")).length;
    await clickButton(container, "Zeitraum anwenden");
    expect(fetchMock.mock.calls.filter(([path]) => path.includes("kind=operational")).length).toBe(operationalRequestsBeforeApply + 1);
    expect(fetchMock.mock.calls.some(([path]) => path.includes("kind=operational") && path.includes("from=2026-12-27") && path.includes("until=2026-12-29"))).toBe(true);
    await clickButton(container, "Wunschorganisation");
    await openSavedPlan(container, plan.title);
    await enter(inputByLabel(container, "Titel")!, "Entwurfstitel");
    await clickButton(container, "Archivieren");
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("ungespeicherten Änderungen"));
    expect(fetchMock.mock.calls.some(([path, options]) => path.endsWith("managed-plan") && options?.method === "PATCH")).toBe(false);

    await clickButton(container, "Umbenennen");
    const renameForm = container.querySelector<HTMLFormElement>(".organization-plan-picker-actions form")!;
    await enter(renameForm.querySelector("input")!, "Umbenannt");
    await act(async () => renameForm.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    expect(plan).toMatchObject({ title: "Umbenannt", version: 2 });
    expect(container.querySelector(".organization-plan-picker-open strong")?.textContent).toBe("Umbenannt");

    allowConfirmation = true;
    await clickButton(container, "Archivieren");
    expect(plan).toMatchObject({ archived_at: day, version: 3 });
    expect(inputByLabel(container, "Titel")?.value).toBe("Direkter Organisationsabgleich");
    const archivedToggle = container.querySelector<HTMLInputElement>(".organization-plan-picker-archived input")!;
    await act(async () => archivedToggle.click());
    await clickButton(container, "Wiederherstellen");
    expect(plan).toMatchObject({ archived_at: null, version: 4 });
    await openSavedPlan(container, "Umbenannt");
    await clickButton(container, "Löschen");
    expect(fetchMock.mock.calls.find(([path, options]) => path.endsWith("managed-plan") && options?.method === "DELETE")?.[1]?.body)
      .toBe(JSON.stringify({ version: 4 }));
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    window.confirm = originalConfirm;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("öffnet gespeicherte strategische Varianten ohne doppelte hypothetische Personen", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const hypothetical = { id: "variant:extra", name: "Zusätzliche MFA", initials: "ZM", color: "#64748b", hypothetical: true as const,
    areaIds: [], profile: { personId: "variant:extra", included: [], excluded: [] } };
  const catalog = { ok: true, people: [{ id: "zoe", name: "Zoe", initials: "Z", color: "#225588" }], areas: [], groups: [],
    templates: [], library: [], taskProfiles: [], organizationRules: [], canDelete: true, timeZone: "Europe/Berlin" };
  const metadata = { id: "saved-variant", title: "Variante · Verstärkung", start_date: day, end_date: day, source_template_title: null };
  const plan = { ...metadata, time_zone: "Europe/Berlin", note: null, source_template_id: null, version: 1, updated_at: "",
    snapshot: { snapshotVersion: 2 as const, workloadBaseline: null, groups: [], ungroupedFunctions: [],
      strategicVariant: { source: "Keine externen Daten", sourceIntervals: [], intervals: [], people: [hypothetical] } } };
  const fetchMock = jest.fn(async (path: string) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog
    : path === `/api/office/organization-plans/${plan.id}` ? { ok: true, plan }
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [metadata] }
    : { ok: true, data: { status: "empty", provider: null, people: [], shifts: [] } } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    await openSavedPlan(container, plan.title, "Varianten");
    expect(container.textContent).toContain("Gespeicherte strategische Variante geöffnet.");
    await clickButton(container, "Arbeitsintervall hinzufügen");
    const personOptions = [...container.querySelectorAll<HTMLSelectElement>(".organization-plan-baseline select")]
      .flatMap((select) => [...select.options].map(({ value }) => value)).filter((id) => id === hypothetical.id);
    expect(personOptions).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it.each([false, true])("führt USER vom geöffneten Plan über Personalausfall zum separaten operativen Plan (Grundbesetzung: %s)", async (staffing) => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const first = { id: "person-1", name: "Alex", initials: "A", color: "#246b8e" };
  const second = { id: "person-2", name: "Sam", initials: "S", color: "#76543a" };
  const content = { kind: "process" as const, id: "process-1" };
  const taskContent = { ...content, title: "Telefonische Rückmeldung", description: "Rückrufe abstimmen", version: 3, notices: [] };
  const replacementContent = { kind: "block" as const, id: "replacement-1", title: "Rückruf delegieren", description: null, version: 1, notices: [] };
  const replacement = { id: "rule-1", action: replacementContent, task: content, groupId: null, areaId: null,
    groupName: null, areaName: null, content: replacementContent,
    closure: { areaId: "area-1", startMinuteOfDay: 720, endMinuteOfDay: 840 }, closureAreaName: "Sprechzimmer" };
  const metadata = { id: "source-plan", title: "Vorgesehene Organisation", start_date: day, end_date: day, source_template_title: null };
  const confirmedShift = { personId: first.id, personName: first.name, startAt: `${day}T07:00:00.000Z`, endAt: `${day}T09:00:00.000Z`, timeZone: "Europe/Berlin" };
  const afternoon = { ...confirmedShift, startAt: `${day}T13:00:00.000Z`, endAt: `${day}T16:00:00.000Z` };
  const retained = { ...afternoon, personId: second.id, startAt: `${day}T16:00:00.000Z`, endAt: `${day}T17:00:00.000Z` };
  const inherited = { ...taskContent, id: "sample-intake", title: "Probenannahme" };
  const snapshot = { snapshotVersion: 2 as const, ...(staffing ? { regularStaffing: {
    version: 1 as const, sourceWishPlanId: "wish", sourceWishPlanVersion: 1, confirmedAt: confirmedShift.startAt, confirmedBy: "owner",
    source: { provider: "TIMEMONKEY" as const, id: "source", capturedAt: confirmedShift.startAt, coverageUnproven: true,
      period: { startDate: day, endDate: day, timeZone: confirmedShift.timeZone } }, people: [first, second],
    shifts: [{ ...confirmedShift, id: "shift" }, { ...afternoon, id: "late" }, { ...retained, id: "retained" }], assignments: [
      { ...confirmedShift, id: "confirmed-assignment", functionId: "function-1", sourceShiftId: "shift", startMinuteOfWeek: 480, endMinuteOfWeek: 600 },
      { ...afternoon, id: "late-assignment", functionId: "intake", sourceShiftId: "late", startMinuteOfWeek: 840, endMinuteOfWeek: 1020 },
      { ...retained, id: "other-assignment", functionId: "other", sourceShiftId: "retained", startMinuteOfWeek: 1020, endMinuteOfWeek: 1080 },
    ],
  } } : {}), workloadBaseline: {
    baselineVersion: 1 as const, completeness: "complete" as const, capturedAt: `${day}T06:00:00.000Z`,
    source: { provider: "GOOGLE_CALENDAR" as const, id: "calendar" },
    period: { startDate: day, endDate: day, timeZone: "Europe/Berlin" },
    intervals: [{ personId: first.id, personName: first.name, startAt: `${day}T07:00:00.000Z`, endAt: `${day}T11:00:00.000Z`, timeZone: "Europe/Berlin" }],
  }, groups: [{ id: "group-1", sourceGroupId: null, date: day, name: "Empfang", sortOrder: 0,
    startMinuteOfDay: 480, endMinuteOfDay: 600, areaIds: ["area-1"], areaNames: ["Sprechzimmer"], people: [first], note: "", content: [],
    functions: [{ id: "function-1", title: "Telefon", sortOrder: 0, assignedPerson: staffing ? null : first, suggestedPerson: null, note: "",
      ...(staffing ? { staffingRequirement: { count: 1, startMinuteOfDay: 480, endMinuteOfDay: 600 } } : {}),
      content: [taskContent], tasks: [{ id: "task-1", content: taskContent, context: "", startMinuteOfDay: null, endMinuteOfDay: null,
        assignedPerson: staffing ? null : first, flexible: false, fromPackage: true as const }], replacements: [replacement] }] }, ...(staffing ? [{
      id: "reception", sourceGroupId: null, date: day, name: "Rezeption", sortOrder: 1, startMinuteOfDay: 840, endMinuteOfDay: 1080,
      areaIds: [], areaNames: [], people: [], note: "", content: [inherited], functions: [
        { id: "intake", title: "Probenannahme", sortOrder: 0, assignedPerson: null, suggestedPerson: null, note: "", content: [],
          staffingRequirement: { count: 1, startMinuteOfDay: 840, endMinuteOfDay: 1020 } },
        { id: "other", title: "Rezeption danach", sortOrder: 1, assignedPerson: null, suggestedPerson: null, note: "", content: [],
          staffingRequirement: { count: 1, startMinuteOfDay: 1020, endMinuteOfDay: 1080 } },
      ],
    }] : [])], ungroupedFunctions: [],
    taskProfiles: [{ personId: first.id, included: [content, inherited], excluded: [] }, { personId: second.id, included: [content, inherited], excluded: [] }], organizationRules: [] };
  const plan = { ...metadata, time_zone: "Europe/Berlin", note: "", source_template_id: null, snapshot, version: 1, updated_at: day };
  const catalog = { ok: true, people: [first, second], areas: [{ id: "area-1", name: "Sprechzimmer" }], groups: [], templates: [], library: [{ ...taskContent,
    selectable: true, availableForPlan: true }, { ...replacementContent, selectable: true, availableForPlan: true }], taskProfiles: snapshot.taskProfiles, organizationRules: [], canDelete: false, timeZone: "Europe/Berlin" };
  let operationalPlan: typeof plan | null = null;
  const storedSnapshot = (serializedBody: string) => {
    const body = JSON.parse(serializedBody);
    const savedTasks = body.snapshot.groups[0].functions[0].tasks.map(({ ref, assignedPersonId, ...task }: {
      ref: typeof content; assignedPersonId: string | null; [key: string]: unknown;
    }) => ({ ...task, content: ref.id === replacementContent.id ? replacementContent : taskContent,
      assignedPerson: [first, second].find((person) => person.id === assignedPersonId) ?? null }));
    return { ...snapshot, regularStaffing: undefined, operationalPlan: { sourcePlanId: plan.id }, groups: [{ ...snapshot.groups[0], functions: [{
      ...snapshot.groups[0].functions[0], tasks: savedTasks,
    }] }] };
  };
  const fetchMock = jest.fn(async (path: string, options?: RequestInit) => ({ ok: true, json: async () => {
    if (path.includes("catalog=1")) return catalog;
    if (path === `/api/office/organization-plans/${plan.id}`) return { ok: true, plan };
    if (path === "/api/office/organization-plans" && options?.method === "POST") {
      operationalPlan = {
      ...plan, id: "operational-plan", title: "Operativ · Vorgesehene Organisation", version: 1,
      snapshot: storedSnapshot(options.body as string) as typeof snapshot,
      };
      return { ok: true, plan: operationalPlan };
    }
    if (path === "/api/office/organization-plans/operational-plan" && options?.method === "PATCH") {
      operationalPlan = { ...plan, id: "operational-plan", title: "Operativ · Vorgesehene Organisation", version: 2,
        snapshot: storedSnapshot(options.body as string) as typeof snapshot };
      return { ok: true, plan: operationalPlan };
    }
    if (path === "/api/office/organization-plans/operational-plan") return { ok: true, plan: operationalPlan ?? plan };
    if (path.startsWith("/api/office/organization-plans?")) return { ok: true, plans: [
      { ...metadata, start_date: `${day}T00:00:00.000Z`, end_date: `${day}T00:00:00.000Z`, version: 1, updated_at: `${day}T08:00:00Z`, archived_at: null, kind: "wish" },
      { ...metadata, id: "same-title", start_date: `${day}T00:00:00.000Z`, end_date: `${day}T00:00:00.000Z`, version: 2, updated_at: `${day}T09:00:00Z`, archived_at: null, kind: "wish" },
      ...(operationalPlan ? [{ ...operationalPlan, archived_at: null, kind: "operational" }] : []),
    ], page: 1, hasMore: false };
    if (path === "/api/office/organization-plans") return { ok: true, plans: [
      { ...metadata, version: 1, updated_at: `${day}T08:00:00Z` },
      { ...metadata, id: "same-title", version: 2, updated_at: `${day}T09:00:00Z` },
      ...(operationalPlan ? [operationalPlan] : []),
    ] };
    if (path.startsWith("/api/office/planning?")) return { ok: true, data: { status: "empty", provider: null, people: [], shifts: [] } };
    return { ok: false, error: "Unbekannter Testaufruf" };
  } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate="2026-01-01" initialEndDate="2026-01-01" />));
    expect(container.textContent).toContain("Auf Änderungen reagieren");
    expect(container.textContent).not.toContain("Arbeitszeit-Baseline");
    const planRows = [...container.querySelectorAll<HTMLLIElement>(".organization-plan-picker-list li")];
    expect(planRows).toHaveLength(2);
    expect(planRows.map((row) => row.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining("Version 1"), expect.stringContaining("Version 2"),
    ]));
    const savedPlanButton = planRows.find((row) => row.textContent?.includes("Version 1"))!.querySelector<HTMLButtonElement>(".organization-plan-picker-open")!;
    await act(async () => savedPlanButton.click());
    expect([...container.querySelectorAll<HTMLInputElement>('.organization-user-absence input[type="date"]')].map((input) => [input.value, input.min, input.max])).toEqual([[day, day, day], [day, day, day]]);
    expect(container.textContent).toContain("Telefonische Rückmeldung");
    expect(container.querySelector<HTMLAnchorElement>('a[href="/practice/catalog/process-1"]')?.textContent).toBe("Telefonische Rückmeldung");
    const planningCalls = fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length;
    await clickButton(container, "Dienstplan abgleichen");
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length).toBe(planningCalls + 1);
    await clickButton(container, "Person");
    expect(container.textContent).toContain("Alex");
    await clickButton(container, "Bereich");
    expect(container.textContent).toContain("Sprechzimmer");
    await clickButton(container, "Tag");
    await clickButton(container, "Ausfall prüfen");
    expect(container.textContent).toContain("fällt vom");
    const impact = detailsByTitle(container, "Ersatzpersonen und verbleibende Probleme");
    expect(container.querySelector('[aria-label="Betroffene Aufgaben"]')?.textContent).toContain("Telefonische Rückmeldung");
    if (staffing) expect(container.querySelector('[aria-label="Betroffene Aufgaben"]')?.textContent).toContain("Probenannahme");
    expect(detailsByTitle(container, "Vollständige Aufgabenliste").open).toBe(false);
    await openDetails(impact);
    if (staffing) expect(impact.textContent).toContain("Sollbesetzung · Rezeption · Probenannahme");
    expect(impact.textContent).toContain("Telefonische Rückmeldung");
    expect(impact.textContent).toContain("Mögliche Ersatzpersonen (nicht zugeteilt)");
    expect(impact.textContent).toContain("Vorbereitete Ersatzvorgaben");
    expect(impact.textContent).toContain("Sprechzimmer geschlossen 12:00–14:00");
    expect(container.textContent).toContain("Vorbereitete Ersatzlösung: Rückruf delegieren");
    expect(container.querySelector('[aria-label="Betroffene Aufgaben"]')?.textContent).toContain("08:00–10:00");
    expect(container.querySelector('[aria-label="Betroffene Aufgaben"]')?.textContent).toContain("Offen · neu zu verteilen");
    await clickButton(container, "Ersatzhandlung übernehmen");
    expect(container.textContent).toContain("Rückruf delegieren");
    expect(container.textContent).toContain("Operative Änderungen noch nicht gespeichert");
    await clickButton(container, "Operativen Plan separat speichern");
    const createCall = fetchMock.mock.calls.find(([path, options]) => path === "/api/office/organization-plans" && options?.method === "POST");
    expect(createCall).toBeDefined();
    const body = JSON.parse(createCall![1]!.body as string);
    expect(body.operationalFromId).toBe(plan.id);
    expect(body.snapshot.groups[0].functions[0].tasks[0]).toMatchObject({ assignedPersonId: null, needsReassignment: true, excludedAssigneeIds: [first.id] });
    expect(body.snapshot.groups[0].functions[0].tasks[1]).toMatchObject({ replacementId: "rule-1", assignedPersonId: null });
    if (staffing) {
      expect(body.snapshot.groups[1].functions[0]).toMatchObject({ assignments: [], tasks: [{ needsReassignment: true }] });
      expect(body.snapshot.groups[1].functions[1].assignments).toEqual([{ id: "other-assignment", personId: second.id, startMinuteOfDay: 1020, endMinuteOfDay: 1080 }]);
      expect(snapshot.regularStaffing?.assignments).toHaveLength(3);
    }
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "PATCH")).toBe(false);
    expect(container.textContent).toContain("Die vorgesehene Organisation blieb unverändert.");
    expect(container.textContent).toContain("Gespeicherter Teamstand · Version 1");
    expect(container.querySelector<HTMLAnchorElement>('a[href="/office/organization-plans/operational-plan/team"]')).not.toBeNull();
    const stored = JSON.parse(JSON.stringify(operationalPlan)) as typeof plan;
    expect(isOrganizationPlanSnapshot(stored.snapshot)).toBe(true);
    const view = buildOrganizationPlanTeamView({ plan: stored, snapshot: stored.snapshot, sourceSnapshot: snapshot, sourceAvailable: true });
    expect(view.members).toHaveLength(0);
    expect(view.unassigned).toEqual(expect.arrayContaining([expect.objectContaining({ title: taskContent.title, time: "08:00–10:00", assignedTo: [], change: "changed" })]));
    const teamContainer = document.body.appendChild(document.createElement("div"));
    const teamRoot = createRoot(teamContainer);
    try {
      await act(async () => teamRoot.render(<OrganizationPlanTeamShare view={view} />));
      expect(teamContainer.querySelector(".organization-team-unassigned thead")?.textContent).toContain("Noch ohne Zuständigkeit");
      const printedRow = [...teamContainer.querySelectorAll(".organization-team-unassigned tbody tr")].find((row) => row.textContent?.includes(taskContent.title));
      expect(printedRow?.textContent).toContain("08:00–10:00");
      expect(printedRow?.textContent).toContain("Offen");
    } finally {
      await act(async () => teamRoot.unmount());
      teamContainer.remove();
    }
    await clickButton(container, "Operative Pläne");
    const operationalRow = [...container.querySelectorAll<HTMLLIElement>(".organization-plan-picker-list li")]
      .find((row) => row.textContent?.includes("Operativ · Vorgesehene Organisation"));
    await act(async () => operationalRow?.querySelector<HTMLButtonElement>(".organization-plan-picker-open")?.click());
    expect(container.textContent).toContain("Telefonische Rückmeldung");
    expect(container.textContent).toContain("Offen · neu zu verteilen");
    expect(container.textContent).toContain("08:00–10:00");
    await choose(container.querySelector<HTMLSelectElement>('select[aria-label="Zuständigkeit für Telefonische Rückmeldung"]')!, second.id);
    await clickButton(container, "Operativen Plan separat speichern");
    const patch = fetchMock.mock.calls.find(([path, options]) => path === "/api/office/organization-plans/operational-plan" && options?.method === "PATCH");
    const assigned = JSON.parse(patch![1]!.body as string).snapshot.groups[0].functions[0].tasks[0];
    expect(assigned.assignedPersonId).toBe(second.id);
    expect(assigned.needsReassignment).toBeUndefined();
    expect(container.textContent).toContain("Gespeicherter Teamstand · Version 2");
    expect(fetchMock.mock.calls.some(([path, options]) => path === "/api/office/organization-plans" && options?.method === "POST")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("unterscheidet Sommerzeitvorkommen, Mitternacht und fehlende reale Quellendaten", () => {
  const zone = "Europe/Berlin";
  expect(variantLocalChoices("2026-03-29T02:30", zone)).toEqual([]);
  expect(variantLocalChoices("2026-10-25T02:30", zone)).toEqual(["2026-10-25T00:30:00.000Z", "2026-10-25T01:30:00.000Z"]);
  const [start] = variantLocalChoices("2026-10-24T23:00", zone);
  const [end] = variantLocalChoices("2026-10-25T04:00", zone);
  expect((Date.parse(end) - Date.parse(start)) / 3_600_000).toBe(6);
  expect(variantWorkFromSchedule({ status: "demo", provider: null, people: [], shifts: [] }, { startDate: "2026-10-25", endDate: "2026-10-25", timeZone: zone })).toBeUndefined();
});

it("übernimmt nur einen passenden realen Abruf und nur ausdrücklich belegte Personenabdeckung", () => {
  const period = { startDate: "2026-12-26", endDate: "2026-12-26", timeZone: "Europe/Berlin" };
  const shift = { personId: "belegt", startAt: "2026-12-26T07:00:00Z", endAt: "2026-12-26T09:00:00Z" };
  const proof = { ...shift, startAt: "2026-12-25T23:00:00Z", endAt: "2026-12-26T23:00:00Z" };
  const schedule: PlanningDataResult = { status: "incomplete", provider: "GOOGLE_CALENDAR", sourceId: "real", period, people: [],
    coverage: { sourceKey: "real", people: [{ status: "complete", assignmentKey: "assignment", ...proof }, { personId: "offen", status: "incomplete" }] },
    shifts: [{ ...shift, id: "shift", sourceId: "real", timeZone: period.timeZone, label: null, startDate: period.startDate, endDate: period.endDate, startTime: "08:00", endTime: "10:00" }],
  };
  expect(variantWorkFromSchedule(schedule, period)).toEqual({ intervals: [shift], personCoverage: [proof] });
  expect(variantWorkFromSchedule(schedule, { ...period, startDate: "2026-12-25" })).toBeUndefined();
  expect(variantWorkFromSchedule({ ...schedule, sourceId: "other" }, period)).toBeUndefined();
});

it("entfernt eine Zeitraumabwesenheit lokal und erhält Intervalle außerhalb des Zeitraums", () => {
  const intervals = [
    { personId: "person-1", startAt: "2026-12-25T12:00:00.000Z", endAt: "2026-12-27T12:00:00.000Z" },
    { personId: "person-2", startAt: "2026-12-26T08:00:00.000Z", endAt: "2026-12-26T12:00:00.000Z" },
  ];
  expect(removePersonFromPeriod(intervals, "person-1", "2026-12-26", "2026-12-26", "Europe/Berlin")).toEqual([
    { personId: "person-1", startAt: "2026-12-25T12:00:00.000Z", endAt: "2026-12-25T23:00:00.000Z" },
    { personId: "person-1", startAt: "2026-12-26T23:00:00.000Z", endAt: "2026-12-27T12:00:00.000Z" },
    intervals[1],
  ]);
});

it("öffnet freie Funktionen aus Befund und Personenansicht und wertet die manuelle Zuteilung ohne neuen Abruf aus", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const frame = jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => { callback(0); return 0; });
  const day = "2026-12-28";
  const period = { startDate: day, endDate: day, timeZone: "Europe/Berlin" };
  const dana = { id: "dana", name: "Dana", initials: "D", color: "#225588" };
  const robin = { id: "robin", name: "Robin", initials: "R", color: "#225588" };
  const people = [dana, robin];
  const library = [
    { id: "prepare", title: "Material vorbereiten" }, { id: "check", title: "Bestand prüfen" },
  ].map((item) => ({ ...item, kind: "block", description: null, selectable: true, availableForPlan: true, notices: [] }));
  const catalog = { ok: true, people, library, areas: [], groups: [], canDelete: true, timeZone: period.timeZone,
    templates: [{ id: "free-template", title: "Freie Vorlage", selectable: true, notices: [], structure: { version: 3, groups: [],
      ungroupedFunctions: [{ id: "free-slot", title: "Freie Funktion", sortOrder: 0, assignedPersonId: dana.id,
        suggestedPersonId: null, blockIds: library.map(({ id }) => id) }] } }] };
  const schedule = { status: "complete", provider: "GOOGLE_CALENDAR", sourceId: "fixture", period, people,
    shifts: [{ personId: robin.id, sourceId: "fixture", startAt: `${day}T07:00:00Z`, endAt: `${day}T10:00:00Z` }],
    coverage: { sourceKey: "a".repeat(64), people: people.map(({ id }) => ({ personId: id, status: "complete",
      assignmentKey: "b".repeat(64), startAt: "2026-12-27T23:00:00Z", endAt: `${day}T23:00:00Z` })) } };
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [] } : { ok: true, data: schedule } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    await clickButton(container, "Freie Vorlage");
    const index = container.querySelector(".organization-plan-assignment-index")!;
    const danaTasks = detailsByTitle(index, "Dana (2)");
    expect(danaTasks.textContent).toContain("Bestand prüfen");
    expect(index.textContent).not.toContain("keine Aufgaben hinterlegt");
    const editor = container.querySelector<HTMLDetailsElement>(".organization-plan-ungrouped .organization-plan-tasks")!;
    await clickButton(danaTasks, "Im Editor öffnen");
    expect(editor.open).toBe(true);
    const task = [...editor.querySelectorAll("fieldset")].find((field) => field.querySelector("legend")?.textContent === "Material vorbereiten")!;
    const frameToggle = task.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => frameToggle.click());
    await act(async () => { editor.open = false; editor.dispatchEvent(new Event("toggle")); });

    await clickButton(container, "3 · Soll–Ist-Abgleich");
    const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await openDetails(analysis);
    const finding = [...analysis.querySelectorAll("details")].find((entry) => entry.querySelector("summary")?.textContent?.startsWith("Material vorbereiten"))!;
    expect(finding.textContent).toContain("Profilinformation zur Fähigkeit fehlt");
    await clickButton(finding, "Zuständigkeit manuell bearbeiten");
    expect(editor.open).toBe(true);
    await choose(editor.querySelector("fieldset select")!, robin.id);

    expect(detailsByTitle(index, "Dana (1)").textContent).toContain("Bestand prüfen");
    expect(detailsByTitle(index, "Robin (1)").textContent).toContain("Material vorbereiten");
    expect(analysis.textContent).not.toContain("Keine zugeordnete Person ist in diesem Zeitraum eingeplant.");
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?"))).toHaveLength(1);
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    frame.mockRestore();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("analysiert einen neuen Entwurf mit aktuellen Regeln und Aufgabenprofilen vor dem Speichern", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const doctor = { id: "doctor", name: "Dana", initials: "D", color: "#225588" };
  const task = { kind: "block" as const, id: "task" };
  const secondTask = { kind: "block" as const, id: "second-task" };
  const planGroup = { id: "doctor-team", name: "Ärzteteam", start_minute_of_day: 480, end_minute_of_day: 600,
    sort_order: 0, archived_at: null,
    replacement_rules: [{ id: "replace-task", task, action: secondTask, groupId: null, areaId: null }],
    content_refs: [task, secondTask], areaIds: [], personIds: [doctor.id] };
  const rule = { id: "desk-count", referenceLabels: { trigger: "Ärzteteam", target: "Anmeldung" }, definition: {
    type: "minimum_count" as const, trigger: { kind: "group" as const, id: planGroup.id }, triggerCount: 1,
    target: { kind: "area" as const, id: "desk-area" }, requiredCount: 1, startMinuteOfDay: 480, endMinuteOfDay: 600,
  } };
  const catalog = {
    ok: true, people: [doctor], areas: [{ id: "desk-area", name: "Anmeldung" }], groups: [planGroup], templates: [],
    library: [{ ...task, title: "Material vorbereiten", description: null, selectable: true, availableForPlan: true, notices: [] },
      { ...secondTask, title: "Bestand prüfen", description: null, selectable: true, availableForPlan: true, notices: [] }],
    taskProfiles: [{ personId: doctor.id, included: [task], excluded: [] }], organizationRules: [rule],
    canDelete: true, timeZone: "Europe/Berlin",
  };
  const catalogJson = JSON.stringify(catalog);
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [] } : { ok: true, data: { status: "demo", provider: null, people: [], shifts: [{ personId: doctor.id, startAt: `${day}T08:00:00Z`, endAt: `${day}T12:00:00Z` }] } } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    const addGroup = container.querySelector<HTMLSelectElement>('select[aria-label="Bestehende Gruppe hinzufügen"]')!;
    await act(async () => {
      addGroup.value = planGroup.id;
      addGroup.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const tasks = container.querySelector<HTMLDetailsElement>(".organization-plan-tasks")!;
    await act(async () => { tasks.open = true; tasks.dispatchEvent(new Event("toggle")); });
    expect(tasks.textContent).toContain("Dana: Fähigkeit bestätigt");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    await clickButton(container, "3 · Soll–Ist-Abgleich");
    const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).toContain("Vorläufige Analyse mit aktuell verfügbaren Organisationsregeln und Aufgabenprofilen");
    expect(analysis.textContent).toContain("Anmeldung");
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    const controls = container.querySelector('[aria-label="Temporäre Planungsvariante"]')!;
    expect(controls.textContent).toContain("Ungespeicherter Planentwurf");
    expect(controls.textContent).toContain("Arbeitsintervalle der Ausgangsplanung (0)");
    expect(buttonByName(container, "Plan speichern")).toBeUndefined();
    await enter(inputByLabel(controls, "Bezeichnung")!, "Zusätzliche MFA");
    await clickButton(controls, "Person zur Variante hinzufügen");
    const personInput = [...container.querySelectorAll(".organization-plan-checks label")].find((label) => label.textContent === "Zusätzliche MFA")!.querySelector("input")!;
    expect(personInput.checked).toBe(false);
    const profile = [...controls.querySelectorAll("label")].find((label) => label.firstChild?.textContent?.trim() === "Material vorbereiten")!.querySelector("select")!;
    await choose(profile, "included");
    expect(profile.value).toBe("included");
    const variantTasks = container.querySelector<HTMLDetailsElement>(".organization-plan-tasks")!;
    await openDetails(variantTasks);
    const taskAssignments = [...variantTasks.querySelectorAll("label")].filter((label) => label.firstChild?.textContent === "Aufgabenzuständigkeit").map((label) => label.querySelector("select")!);
    const temporaryId = [...taskAssignments[0].options].find((option) => option.textContent?.startsWith("Zusätzliche MFA"))!.value;
    expect(temporaryId).toMatch(/^variant:/);
    expect(taskAssignments.map((field) => field.value)).toEqual(["", ""]);
    await choose(taskAssignments[0], temporaryId);
    await choose(taskAssignments[1], doctor.id);
    expect(variantTasks.textContent).toContain("2 einzeln zugeordnet");
    expect(variantTasks.textContent).toContain("Zusätzliche MFA: Fähigkeit bestätigt");
    await clickButton(variantTasks, "Ersatzhandlung übernehmen");
    expect(variantTasks.textContent).toContain("Bestand prüfen (Ersatzhandlung)");
    await clickButton(controls, "Arbeitsintervall hinzufügen");
    await clickButton(controls, "Intervall übernehmen");
    await clickButton(controls, "Arbeitsintervall hinzufügen");
    await choose(controls.querySelector<HTMLSelectElement>("fieldset.organization-plan-group select")!, temporaryId);
    await enter(inputByLabel(controls, "Arbeitsbeginn")!, `${day}T15:00`);
    await enter(inputByLabel(controls, "Arbeitsende")!, `${day}T17:00`);
    await clickButton(controls, "Intervall übernehmen");
    expect(controls.querySelectorAll('button[aria-label^="Intervall bearbeiten"]').length).toBe(2);
    const editFirst = () => act(async () => controls.querySelector<HTMLButtonElement>('button[aria-label^="Intervall bearbeiten"]')!.click());
    await editFirst();
    await enter(inputByLabel(controls, "Arbeitsende")!, `${day}T11:00`);
    await clickButton(controls, "Intervall übernehmen");
    expect(controls.querySelector('button[aria-label^="Intervall bearbeiten"]')?.getAttribute("aria-label")).toContain("11:00");
    await editFirst();
    await enter(inputByLabel(controls, "Arbeitsende")!, `${day}T13:00`);
    await clickButton(controls, "Intervall übernehmen");
    expect(controls.querySelector('button[aria-label^="Intervall bearbeiten"]')?.getAttribute("aria-label")).toContain("13:00");
    await editFirst();
    await enter(inputByLabel(controls, "Arbeitsbeginn")!, `${day}T09:00`);
    await enter(inputByLabel(controls, "Arbeitsende")!, `${day}T14:00`);
    await clickButton(controls, "Intervall übernehmen");
    expect(controls.querySelector('button[aria-label^="Intervall bearbeiten"]')?.getAttribute("aria-label")).toMatch(/09:00.*14:00/);
    const variantAnalysis = detailsByTitle(container, "Auswirkungen der strategischen Variante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("Anmeldung");
    expect(variantAnalysis.textContent).toContain("Nicht ausreichend beurteilbar");
    await clickButton(controls, "Variante zurücksetzen");
    expect(container.textContent).not.toContain("Zusätzliche MFA");
    expect(container.querySelectorAll('button[aria-label^="Intervall bearbeiten"]').length).toBe(0);
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirm.mockRestore(); }
    await clickButton(container, "1 · Wunschorganisation");
    expect(buttonByName(container, "Wunschorganisation separat speichern")).toBeDefined();
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect(container.textContent).toContain("Ärzteteam");
    expect(container.textContent).not.toContain("2 einzeln zugeordnet");
    expect(container.textContent).not.toContain("Zusätzliche MFA");
    expect(container.textContent).not.toContain("Bestand prüfen (Ersatzhandlung)");
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(JSON.stringify(catalog)).toBe(catalogJson);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("bündelt gleichartige Befunde mehrerer Tage mit eigener Navigation je Termin", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const startDate = "2026-12-28";
  const endDate = "2026-12-29";
  const groups = [startDate, endDate].map((date) => ({ id: date, sourceGroupId: null, date, name: "Rezeption", sortOrder: 0,
    startMinuteOfDay: 480, endMinuteOfDay: 540, areaIds: [], personIds: [], content: [], functions: [], note: "" }));
  const navigate = jest.fn();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlanImpact onNavigate={navigate} input={{ startDate, endDate, timeZone: "Europe/Berlin",
      after: { plan: { snapshotVersion: 2, groups, ungroupedFunctions: [] }, people: [], rules: [], taskProfiles: [] },
    }} />));
    await openDetails(detailsByTitle(container, "Organisatorische Auswirkungsanalyse"));
    const section = detailsByTitle(container, "Bestehende organisatorische Lücken (1)");
    expect(section.textContent).toContain("Rezeption · 2 Einträge");
    const buttons = [...section.querySelectorAll("button")];
    expect(buttons).toHaveLength(2);
    await act(async () => buttons[1].click());
    expect(navigate).toHaveBeenCalledWith(endDate, endDate);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("berechnet ein unverändertes Analysemodell beim Rendern und erneuten Öffnen nur einmal", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const analyze = jest.spyOn(impactAnalysis, "analyzeOrganizationImpact");
  const input = { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin",
    after: { plan: { snapshotVersion: 2 as const, groups: [], ungroupedFunctions: [] }, people: [], rules: [], taskProfiles: [] } };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlanImpact input={input} />));
    const analysis = detailsByTitle(container, "Organisatorische Auswirkungsanalyse");
    await openDetails(analysis);
    expect(analyze).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<OrganizationPlanImpact input={input} />));
    expect(analyze).toHaveBeenCalledTimes(1);
    await act(async () => { analysis.open = false; analysis.dispatchEvent(new Event("toggle")); });
    await openDetails(analysis);
    expect(analyze).toHaveBeenCalledTimes(1);
    const changed = { ...input, after: { ...input.after, people: [{ id: "mfa", name: "MFA" }] } };
    await act(async () => root.render(<OrganizationPlanImpact input={changed} />));
    expect(analyze).toHaveBeenCalledTimes(2);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    analyze.mockRestore();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("zeigt eine bestätigte aktuelle Lücke trotz unklarem Altstand zuerst an", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const day = "2026-12-28";
  const group = { id: "desk", date: day, sourceGroupId: null, name: "Rezeption", sortOrder: 0,
    startMinuteOfDay: 480, endMinuteOfDay: 540, areaIds: [], personIds: [], content: [], functions: [], note: "" };
  const after = { plan: { snapshotVersion: 2 as const, groups: [group], ungroupedFunctions: [] },
    people: [{ id: "mfa", name: "MFA" }], rules: [], taskProfiles: [] };
  const before = { ...after, plan: { ...after.plan, groups: [{ ...group, personIds: ["mfa"] }] } };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlanImpact input={{ startDate: day, endDate: day, timeZone: "Europe/Berlin", before, after }} />));
    const analysis = detailsByTitle(container, "Organisatorische Auswirkungsanalyse");
    await openDetails(analysis);
    const gaps = detailsByTitle(analysis, "Bestätigte Lücken mit unklarem Verlauf (1)");
    expect(analysis.querySelector("details")).toBe(gaps);
    expect(gaps.open).toBe(true);
    expect(gaps.textContent).toContain("Keine konkrete Zuständigkeit zugeordnet.");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("schützt Datumsänderungen beim Planöffnen, bewahrt den Entwurf bei Ladefehlern und ignoriert verspätete Abrufe", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const snapshot = { snapshotVersion: 2, workloadBaseline: null, groups: [], ungroupedFunctions: [] };
  const metadata = (id: string, title: string) => ({ id, title, start_date: day, end_date: day, source_template_title: null });
  const saved = metadata("saved", "Gespeichert");
  const slow = metadata("slow", "Verspätet");
  const broken = metadata("retry", "Nach Wiederholung");
  const record = (item: typeof saved) => ({ ...item, snapshot, version: 1, time_zone: "Europe/Berlin" });
  const response = (data: unknown, ok = true) => ({ ok, json: async () => data });
  let releaseSlow: (result: ReturnType<typeof response>) => void = () => undefined;
  let attempts = 0;
  const fetchMock = jest.fn(async (path: string) => {
    if (path.includes("catalog=1")) return response({ ok: true, people: [], areas: [], groups: [], templates: [], library: [], canDelete: true, timeZone: "Europe/Berlin" });
    if (path.endsWith("/saved")) return response({ ok: true, plan: record(saved) });
    if (path.endsWith("/slow")) return new Promise<ReturnType<typeof response>>((resolve) => { releaseSlow = resolve; });
    if (path.endsWith("/retry")) return ++attempts === 1 ? response({ error: "Snapshot nicht lesbar." }, false) : response({ ok: true, plan: record(broken) });
    if (path === "/api/office/organization-plans" || path.startsWith("/api/office/organization-plans?")) return response({ ok: true, plans: [saved, slow, broken], page: 1, hasMore: false });
    return response({ ok: true, data: { status: "demo", provider: null, people: [], shifts: [] } });
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    const title = () => inputByLabel(container, "Titel")?.value;
    const changedDay = addDays(day, -1);
    await enter(inputByLabel(container, "Von")!, changedDay);
    const dialog = () => container.querySelector('[role="dialog"]')!;
    const savedFetches = () => fetchMock.mock.calls.filter(([path]) => path.endsWith("/saved")).length;
    await openSavedPlan(container, saved.title);
    expect(dialog().textContent).toContain("Ungespeicherte Änderungen verwerfen?");
    expect(document.activeElement).toBe(buttonByName(dialog(), "Abbrechen"));
    expect(savedFetches()).toBe(0);
    await clickButton(dialog(), "Abbrechen");
    expect(dialog()).toBeNull();
    expect([...container.querySelectorAll<HTMLLIElement>(".organization-plan-picker-list li")]
      .every((row) => row.getAttribute("aria-current") !== "true")).toBe(true);
    expect(inputByLabel(container, "Von")!.value).toBe(changedDay);
    expect(savedFetches()).toBe(0);
    await openSavedPlan(container, saved.title);
    await clickButton(dialog(), "Änderungen verwerfen");
    expect(dialog()).toBeNull();
    expect(title()).toBe(saved.title);
    expect(inputByLabel(container, "Von")!.value).toBe(day);
    expect(savedFetches()).toBe(1);
    await clickButton(container, "Gespeicherten Stand neu laden");
    expect(dialog()).toBeNull();
    expect(savedFetches()).toBe(2);
    expect(title()).toBe(saved.title);
    await openSavedPlan(container, slow.title);
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Plan wird geöffnet");
    await openSavedPlan(container, broken.title);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Snapshot nicht lesbar");
    expect(title()).toBe(saved.title);
    await clickButton(container, "Erneut versuchen");
    expect(title()).toBe(broken.title);
    await act(async () => releaseSlow(response({ ok: true, plan: record(slow) })));
    expect(title()).toBe(broken.title);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("öffnet einen umfangreichen gespeicherten Plan wiederholt und bündelt 66 Unsicherheiten nach Ursache", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const analyze = jest.spyOn(impactAnalysis, "analyzeOrganizationImpact");
  const day = getTodayDateInTimeZone();
  const person = { id: "mfa", name: "MFA", initials: "M", color: "#225588" };
  const makeFunction = (index: number) => {
    const content = { kind: "block" as const, id: `task-${index}`, title: `Aufgabe ${index + 1}`, description: null, version: 1, notices: [] };
    return { id: `function-${index}`, title: `Funktion ${index + 1}`, sortOrder: index, assignedPerson: person, suggestedPerson: null,
      note: "", content: [content], tasks: [{ id: `task-entry-${index}`, content, context: "", startMinuteOfDay: null, endMinuteOfDay: null,
        timing: { mode: "period" as const, start: 480, end: 600, minimum: 1 }, assignedPerson: person, fromPackage: true as const }] };
  };
  const snapshot: OrganizationPlanSnapshot = {
    snapshotVersion: 2, taskProfiles: [], organizationRules: [], ungroupedFunctions: [],
    workloadBaseline: { baselineVersion: 1, completeness: "complete", capturedAt: `${day}T07:00:00.000Z`,
      period: { startDate: day, endDate: day, timeZone: "Europe/Berlin" }, source: { id: "fixture", provider: "GOOGLE_CALENDAR" },
      intervals: [{ personId: person.id, personName: person.name, startAt: `${day}T07:00:00.000Z`, endAt: `${day}T09:00:00.000Z`, timeZone: "Europe/Berlin" }] },
    groups: Array.from({ length: 11 }, (_, groupIndex) => ({ id: `group-${groupIndex}`, sourceGroupId: null, date: day,
      name: `Team ${groupIndex + 1}`, sortOrder: groupIndex, startMinuteOfDay: 480, endMinuteOfDay: 600,
      areaIds: [], areaNames: [], people: [person], note: "", content: [],
      functions: Array.from({ length: 6 }, (_, functionIndex) => makeFunction(groupIndex * 6 + functionIndex)) })),
  };
  const metadata = { id: "large", title: "Großer Pilotplan", start_date: day, end_date: day, source_template_title: null };
  const plan = { ...metadata, time_zone: "Europe/Berlin", note: null, source_template_id: null, snapshot, version: 1, updated_at: "" };
  globalThis.fetch = jest.fn(async (path: string) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? { ok: true, people: [], areas: [], groups: [], templates: [], library: [], canDelete: true, timeZone: "Europe/Berlin" }
    : path.endsWith("/large") ? { ok: true, plan }
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [metadata] }
    : { ok: true, data: { status: "demo", provider: null, people: [], shifts: [] } } })) as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await clickButton(container, "1 · Wunschorganisation");
      await openSavedPlan(container, plan.title);
      expect(inputByLabel(container, "Titel")?.value).toBe(plan.title);
      await clickButton(container, "3 · Soll–Ist-Abgleich");
      const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
      await openDetails(analysis);
      expect(analyze).toHaveBeenCalledTimes(attempt + 1);
      const uncertainty = [...analysis.querySelectorAll("details")].find((item) =>
        item.querySelector("summary")?.textContent?.startsWith("Nicht ausreichend beurteilbar"));
      expect(uncertainty?.querySelector("summary")?.textContent).toContain("66 Punkte · 1 Ursache");
      const sharedCause = [...(uncertainty?.querySelectorAll("details") ?? [])].find((item) =>
        item.querySelector("summary")?.textContent?.startsWith("Aufgabenprofile fehlen"));
      expect(sharedCause?.textContent).toContain("66 Einträge");
      const individual = [...(sharedCause?.querySelectorAll("details") ?? [])].find((item) =>
        item.querySelector("summary")?.textContent?.startsWith("Aufgabe 1"));
      expect(individual?.open).toBe(false);
      await openDetails(individual!);
      expect(individual?.textContent).toContain("Profilinformation zur Fähigkeit fehlt");
      if (attempt === 0) {
        const groupToggle = container.querySelector<HTMLFieldSetElement>(".organization-plan-group legend button")!;
        await act(async () => groupToggle.click());
        expect(analyze).toHaveBeenCalledTimes(1);
        const closeGroup = container.querySelector<HTMLFieldSetElement>(".organization-plan-group legend button")!;
        await act(async () => closeGroup.click());
        expect(analyze).toHaveBeenCalledTimes(1);
      }
      if (attempt < 2) {
        await clickButton(container, "1 · Wunschorganisation");
        await clickButton(container, "Neuen Plan beginnen");
      }
    }
    expect((globalThis.fetch as jest.Mock).mock.calls.filter(([path]) => path.endsWith("/large"))).toHaveLength(3);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    analyze.mockRestore();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("füllt fehlende Wissensstände eines historischen Plans nicht aus dem aktuellen Katalog auf", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const currentRule = { id: "current", referenceLabels: { scope: null }, definition: {
    type: "prerequisite_check" as const, instruction: "Nur heute bekannte Voraussetzung", scope: null,
  } };
  const snapshot = { snapshotVersion: 2 as const, workloadBaseline: null, groups: [], ungroupedFunctions: [] };
  const plan = { id: "historical", title: "Historisch", start_date: day, end_date: day, time_zone: "Europe/Berlin", note: null,
    source_template_id: null, source_template_title: null, snapshot, version: 1, updated_at: "" };
  const catalog = { ok: true, people: [], areas: [], groups: [], templates: [], library: [], taskProfiles: [{ personId: "today", included: [], excluded: [] }],
    organizationRules: [currentRule], canDelete: true, timeZone: "Europe/Berlin" };
  const saved = JSON.stringify({ plan, catalog });
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? catalog
    : path === `/api/office/organization-plans/${plan.id}` ? { ok: true, plan }
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [plan] }
    : { ok: true, data: { status: "demo", provider: null, people: [], shifts: [] } } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    await openSavedPlan(container, plan.title);
    await clickButton(container, "3 · Soll–Ist-Abgleich");
    const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).toContain("keine Organisationsregeln gespeichert");
    expect(analysis.textContent).toContain("keine Aufgabenprofile gespeichert");
    expect(analysis.querySelector('a[href="/practice/organization#organization-rules-heading"]')).not.toBeNull();
    expect(analysis.textContent).not.toContain("Nur heute bekannte Voraussetzung");
    expect(analysis.textContent).not.toContain("Vorläufige Analyse");
    const external = detailsByTitle(container, "Externe Dienstplanabweichungen");
    await openDetails(external);
    expect(external.textContent).toContain("Keine externe Dienstplanquelle verbunden");
    expect(external.textContent).not.toContain("Organisatorische Auswirkungen des Dienstplans");
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    const variantAnalysis = detailsByTitle(container, "Auswirkungen der strategischen Variante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("keine Organisationsregeln gespeichert");
    expect(variantAnalysis.textContent).toContain("keine Aufgabenprofile gespeichert");
    expect(variantAnalysis.textContent).not.toContain("Nur heute bekannte Voraussetzung");
    expect(JSON.stringify({ plan, catalog })).toBe(saved);
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("trennt Dienstplanabweichungen von einer ungespeicherten Teamänderung ohne Schreibzugriff", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const doctor = { id: "doctor", name: "Dana", initials: "D", color: "#225588" };
  const assistant = { id: "assistant", name: "Alex", initials: "A", color: "#225588" };
  const group = (id: string, name: string, person: typeof doctor) => ({ id, name, sourceGroupId: id, date: day,
    sortOrder: 0, startMinuteOfDay: 480, endMinuteOfDay: 600, areaIds: [], areaNames: [], people: [person], note: "", content: [], functions: [] });
  const period = { startDate: day, endDate: day, timeZone: "Europe/Berlin" };
  const coverage = { sourceKey: "a".repeat(64), people: [doctor, assistant].map(({ id }) => ({ personId: id, status: "complete" as const,
    assignmentKey: "b".repeat(64), startAt: localDateTimeToInstant(day, "00:00", period.timeZone),
    endAt: localDateTimeToInstant(addDays(day, 1), "00:00", period.timeZone) })) };
  const snapshot: OrganizationPlanSnapshot = {
    snapshotVersion: 2, groups: [group("doctor-team", "Ärzteteam", doctor), group("desk", "Anmeldung", assistant),
      { ...group("lab", "Labor", assistant), people: [] }], ungroupedFunctions: [], taskProfiles: [],
    organizationRules: [
      { id: "desk-count", referenceLabels: { trigger: "Ärzteteam", target: "Anmeldung" }, definition: { type: "minimum_count",
        trigger: { kind: "group", id: "doctor-team" }, triggerCount: 1, target: { kind: "group", id: "desk" }, requiredCount: 1,
        startMinuteOfDay: 480, endMinuteOfDay: 600 } },
      { id: "lab-count", referenceLabels: { trigger: "Ärzteteam", target: "Labor" }, definition: { type: "minimum_count",
        trigger: { kind: "group", id: "doctor-team" }, triggerCount: 1, target: { kind: "group", id: "lab" }, requiredCount: 1,
        startMinuteOfDay: 480, endMinuteOfDay: 600 } },
      { id: "manual", referenceLabels: { scope: null }, definition: { type: "prerequisite_check", instruction: "Schlüssel prüfen", scope: null } },
    ],
    workloadBaseline: { baselineVersion: 2, completeness: "complete", capturedAt: `${day}T00:00:00Z`, source: { provider: "GOOGLE_CALENDAR", id: "fixture" },
      period, coverage, intervals: [doctor, assistant].map(({ id, name }) => ({
        personId: id, personName: name, startAt: `${day}T00:00:00Z`, endAt: `${addDays(day, 1)}T00:00:00Z`, timeZone: "Europe/Berlin",
      })) },
  };
  const saved = JSON.stringify(snapshot);
  const plan = { id: "plan", title: "Wochenplan", start_date: day, end_date: day, time_zone: "Europe/Berlin", note: null,
    source_template_id: null, source_template_title: null, snapshot, version: 1, updated_at: "" };
  const current = { status: "complete", sourceId: "fixture", provider: "GOOGLE_CALENDAR", people: [doctor, assistant], period, coverage,
    retrievedAt: `${day}T15:00:00Z`, shifts: [{ ...snapshot.workloadBaseline!.intervals[1], sourceId: "fixture" }] };
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? { ok: true, people: [doctor, assistant], areas: [], groups: [], templates: [], library: [], canDelete: true, timeZone: "Europe/Berlin" }
    : path === `/api/office/organization-plans/${plan.id}` ? { ok: true, plan }
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [plan] } : { ok: true, data: current } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    await openSavedPlan(container, plan.title);
    await clickButton(container, "3 · Soll–Ist-Abgleich");
    const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).not.toContain("Neu entstandene Lücken");
    const external = detailsByTitle(container, "Externe Dienstplanabweichungen");
    await openDetails(external);
    const externalImpact = detailsByTitle(external, "Organisatorische Auswirkungen des Dienstplans");
    await openDetails(externalImpact);
    expect(external.textContent).toContain("Weggefallene geplante Arbeitszeit (1)");
    expect(external.textContent).toContain("Dana:");
    expect(externalImpact.textContent).toContain("Neu entstandene Lücken (1)");
    expect(externalImpact.textContent).toContain("Ärzteteam");
    const externalBeforeEdit = external.textContent;
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    expect(container.querySelector('[aria-label="Temporäre Planungsvariante"]')?.textContent).toContain("Gespeicherter Plan");
    const memberInput = async (name: string) => {
      const field = [...container.querySelectorAll<HTMLFieldSetElement>(".organization-plan-group")]
        .find((item) => item.firstElementChild?.textContent?.trim().endsWith(name))!;
      const toggle = field.querySelector<HTMLButtonElement>("legend button")!;
      if (toggle.getAttribute("aria-expanded") === "false") await act(async () => toggle.click());
      return [...field.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")]
        .find((label) => label.textContent === assistant.name)!.querySelector("input")!;
    };
    const labor = await memberInput("Labor");
    await act(async () => labor.click());
    const redeployment = detailsByTitle(container, "Auswirkungen der strategischen Variante");
    await openDetails(redeployment);
    expect(redeployment.textContent).toContain("Neu entstandene Lücken (1)");
    expect(redeployment.textContent).toContain("mindestens 1 erforderlich; 0 bestätigt besetzt");
    expect([...redeployment.querySelectorAll("details")].find((entry) =>
      entry.querySelector("summary")?.textContent?.startsWith("Neu entstandene Lücken"))?.open).toBe(true);
    expect(redeployment.textContent).not.toContain("Geschlossene Lücken");
    const registration = await memberInput("Anmeldung");
    await act(async () => registration.click());
    const findings = (title: string) => [...redeployment.querySelectorAll("details")]
      .find((item) => item.firstChild?.textContent?.startsWith(title));
    expect(findings("Geschlossene Lücken")?.textContent).toContain("Labor");
    expect(findings("Neu entstandene Lücken")?.textContent).toContain("Anmeldung");
    const confirmRedeployment = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirmRedeployment.mockRestore(); }
    await clickButton(container, "3 · Soll–Ist-Abgleich");
    expect((await memberInput("Anmeldung")).checked).toBe(true);
    expect((await memberInput("Labor")).checked).toBe(false);
    const returnedAnalysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await openDetails(returnedAnalysis);
    const returnedExternal = detailsByTitle(container, "Externe Dienstplanabweichungen");
    await openDetails(returnedExternal);
    await openDetails(detailsByTitle(returnedExternal, "Organisatorische Auswirkungen des Dienstplans"));
    const assigned = [...container.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")].filter((label) => label.textContent === assistant.name)
      .map((label) => label.querySelector<HTMLInputElement>("input")!).find((input) => input.checked)!;
    const planningCallCount = fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length;
    await act(async () => assigned.click());
    expect(returnedAnalysis.textContent).toContain("Neu entstandene Lücken");
    expect(returnedAnalysis.textContent).toContain("mindestens 1 erforderlich; 0 bestätigt besetzt");
    expect(returnedAnalysis.textContent).toContain("Schlüssel prüfen");
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length).toBe(planningCallCount);
    expect(returnedExternal.textContent).toBe(externalBeforeEdit);
    await clickButton(container, "1 · Wunschorganisation");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect(planningCallCount).toBeGreaterThan(0);
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    const controls = container.querySelector('[aria-label="Temporäre Planungsvariante"]')!;
    expect(controls.textContent).toContain("Bestätigte externe Arbeitszeit");
    expect(controls.textContent).toContain("Arbeitsintervalle der Ausgangsplanung (2)");
    expect(detailsByTitle(container, "Externe Dienstplanabweichungen")).toBeUndefined();
    const remove = controls.querySelector<HTMLButtonElement>('button[aria-label^="Intervall entfernen: Dana"]')!;
    await act(async () => remove.click());
    const variantAnalysis = detailsByTitle(container, "Auswirkungen der strategischen Variante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("Neu entstandene Lücken");
    expect(variantAnalysis.textContent).toContain("Ärzteteam");
    expect(variantAnalysis.textContent).toContain("Schlüssel prüfen");
    expect(controls.textContent).toContain("Arbeitsintervalle der Ausgangsplanung (2)");
    expect(buttonByName(container, "Plan speichern")).toBeUndefined();
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirm.mockRestore(); }
    await clickButton(container, "1 · Wunschorganisation");
    expect(buttonByName(container, "Wunschorganisation separat speichern")).toBeDefined();
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect([...container.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")].find((label) => label.textContent === assistant.name)?.querySelector("input")?.checked).toBe(false);
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length).toBeGreaterThanOrEqual(planningCallCount);
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(JSON.stringify(snapshot)).toBe(saved);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("wendet passende Standardtage an und vergleicht sie ohne gespeicherten Plan mit dem aktuellen Abruf", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const period = { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin" };
  const doctor = { id: "doctor", name: "Dana", initials: "D", color: "#225588" };
  const task = { kind: "block" as const, id: "intake-task" };
  const group = { id: "team", name: "Ärzteteam", start_minute_of_day: 480, end_minute_of_day: 600,
    sort_order: 0, archived_at: null, replacement_rules: [], content_refs: [task], areaIds: [], personIds: [doctor.id] };
  const catalog = { ok: true, people: [doctor], areas: [], groups: [group], templates: [{ id: "weekday-template", title: "Montag",
    description: null, selectable: true, notices: [], structure: { version: 3, standardWeekdays: [1], groups: [{ groupId: group.id,
      sortOrder: 0, sharedBlockIds: [], functions: [] }], ungroupedFunctions: [] } }], library: [{ ...task, title: "Anmeldung vorbereiten", description: null, selectable: true, availableForPlan: true, notices: [] }], taskProfiles: [], organizationRules: [],
    canDelete: true, timeZone: period.timeZone };
  const schedule = { status: "complete", provider: "GOOGLE_CALENDAR", sourceId: "calendar", period, people: [doctor], shifts: [{
    id: "shift-1", sourceId: "calendar", personId: doctor.id, startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T08:00:00.000Z",
    timeZone: period.timeZone, label: null, startDate: period.startDate, endDate: period.endDate, startTime: "08:00", endTime: "09:00",
  }],
    coverage: { sourceKey: "a".repeat(64), people: [{ personId: doctor.id, status: "complete", assignmentKey: "b".repeat(64),
      startAt: "2026-12-27T23:00:00.000Z", endAt: "2026-12-28T23:00:00.000Z" }] } };
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [] } : { ok: true, data: schedule } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={period.startDate} initialEndDate={period.endDate} />));
    expect(container.textContent).toContain("Ärzteteam");
    expect(container.textContent).toContain("Aufgaben nach Person");
    expect(container.textContent).toContain("Anmeldung vorbereiten");
    expect(container.textContent).toContain("Dana (1)");
    await clickButton(container, "3 · Soll–Ist-Abgleich");
    expect(fetchMock.mock.calls.some(([path]) => path === `/api/office/planning?start=${period.startDate}&end=${period.endDate}`)).toBe(true);
    expect(container.querySelector('[aria-label="Soll–Ist-Abgleich der Funktionen"]')?.textContent).toContain("Bestätigte Arbeitszeit noch nicht zugeteilt (1)");
    const analysis = detailsByTitle(container, "Aufgaben und Risiken der Organisation");
    await openDetails(analysis);
    expect(analysis.textContent).toContain("Keine zugeordnete Person ist in diesem Zeitraum eingeplant.");
    expect(buttonByName(analysis, "Zuständigkeit manuell bearbeiten")).toBeDefined();
    await clickButton(analysis, "Zuständigkeit manuell bearbeiten");
    expect(container.querySelector('[id^="organization-plan-group-"] legend button')?.getAttribute("aria-expanded")).toBe("true");
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    await clickButton(container, "Aktualisieren");
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length).toBe(2);
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    const variant = container.querySelector('[aria-label="Temporäre Planungsvariante"]')!;
    expect(variant.textContent).toContain("Ungespeicherter Planentwurf");
    expect(variant.textContent).toContain("Vorhandener externer Abruf");
    expect(buttonByName(variant, "Person im Zeitraum nicht einplanen")).toBeDefined();
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try {
      await clickButton(container, "Variante beenden");
      await clickButton(container, "1 · Wunschorganisation");
      await clickButton(container, "Montag");
    } finally {
      confirm.mockRestore();
    }
    const groupToggles = container.querySelectorAll<HTMLButtonElement>('[id^="organization-plan-group-"] legend button');
    expect(Array.from(groupToggles, (button) => button.getAttribute("aria-expanded"))).toEqual(["false"]);
    await act(async () => groupToggles[0].click());
    expect(groupToggles[0].getAttribute("aria-expanded")).toBe("true");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("zeigt manuelle Funktionsabschnitte in der Personenübersicht ohne Aufgabenpakete zu duplizieren", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = "2026-12-28";
  const people = [
    { id: "diogo", name: "Diogo", initials: "D", color: "#225588" },
    { id: "narin", name: "Narin", initials: "N", color: "#885522" },
    { id: "unknown", name: "Ungeklärt", initials: "U", color: "#557722" },
    { id: "excluded", name: "Ausgeschlossen", initials: "A", color: "#775522" },
  ];
  const reception = { kind: "block" as const, id: "reception" };
  const sourceGroup = { id: "front-desk", name: "Empfang", start_minute_of_day: 480, end_minute_of_day: 960,
    sort_order: 0, archived_at: null, replacement_rules: [], content_refs: [], areaIds: [], personIds: people.map(({ id }) => id) };
  const catalog = { ok: true, people, areas: [], groups: [sourceGroup], templates: [],
    library: [{ ...reception, title: "Rezeption", description: null, selectable: true, availableForPlan: true, notices: [] }],
    taskProfiles: [
      ...["diogo", "narin"].map((personId) => ({ personId, included: [reception], excluded: [] })),
      { personId: "excluded", included: [], excluded: [reception] },
    ], organizationRules: [], canDelete: true, timeZone: "Europe/Berlin" };
  const timeZone = "Europe/Berlin";
  const schedule = { status: "incomplete", provider: "TIMEMONKEY", sourceId: "tm", coverageUnproven: true,
    period: { startDate: day, endDate: day, timeZone }, people,
    shifts: [["diogo", "08:00", "12:00"], ["narin", "12:00", "16:00"]].map(([personId, startTime, endTime]) => ({
      id: personId, personId, timeZone, startDate: day, endDate: day, startTime, endTime, sourceId: "tm", label: null,
      startAt: localDateTimeToInstant(day, startTime), endAt: localDateTimeToInstant(day, endTime),
    })),
  };
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [] }
      : { ok: true, data: schedule } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel initialStartDate={day} initialEndDate={day} />));
    const groupSelect = container.querySelector<HTMLSelectElement>('select[aria-label="Bestehende Gruppe hinzufügen"]')!;
    await choose(groupSelect, sourceGroup.id);
    const groupEditor = container.querySelector<HTMLElement>('[id^="organization-plan-group-"]')!;
    await clickButton(groupEditor, "Funktion hinzufügen");
    const functionEditor = groupEditor.querySelector<HTMLElement>('[id^="organization-plan-function-"]')!;
    const contentChoice = [...functionEditor.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((input) => input.parentElement?.textContent?.includes("Rezeption"))!;
    await act(async () => contentChoice.click());
    await clickButton(functionEditor, "Zeitabschnitte statt Einzelzuweisung verwenden");
    await clickButton(functionEditor, "Zeitabschnitt hinzufügen");
    const assignmentSection = [...functionEditor.querySelectorAll("fieldset")]
      .find((fieldset) => fieldset.querySelector("legend")?.textContent === "Personelle Zuständigkeit im Zeitverlauf")!;
    const assignments = () => [...assignmentSection.querySelectorAll(".organization-plan-fields")];
    const selects = () => assignments().map((row) => row.querySelector("select")!);
    expect(selects().map(({ value }) => value)).toEqual(["", ""]);
    expect([...selects()[0].options].map(({ value }) => value)).toEqual(["", "diogo", "narin"]);
    expect(assignmentSection.textContent).toContain("Ungeklärt: Eignung unbekannt");
    await choose(selects()[0], "diogo");
    await choose(selects()[1], "narin");
    const timeInput = (row: Element, labelText: string) => [...row.querySelectorAll("label")]
      .find((label) => label.firstChild?.textContent?.trim() === labelText)!.querySelector("input")!;
    await enter(timeInput(assignments()[0], "Bis"), "12:00");
    await enter(timeInput(assignments()[1], "Von"), "12:00");
    const taskEditor = functionEditor.querySelector<HTMLDetailsElement>(".organization-plan-tasks")!;
    expect(taskEditor.querySelector("summary")?.textContent).toContain("Einzelaufgaben (1)");
    const index = container.querySelector(".organization-plan-assignment-index")!;
    expect(detailsByTitle(index, "Diogo (1)").textContent).toContain("08:00–12:00");
    expect(detailsByTitle(index, "Narin (1)").textContent).toContain("12:00–16:00");
    expect(detailsByTitle(index, "Diogo (1)").textContent).toContain("Rezeption");
    expect(detailsByTitle(index, "Narin (1)").textContent).toContain("Rezeption");
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(fetchMock.mock.calls.some(([path]) => path.startsWith("/api/office/planning?"))).toBe(false);
    await clickButton(functionEditor, "Zeitabschnitt 1 entfernen");
    await clickButton(functionEditor, "Zeitabschnitt 1 entfernen");
    await clickButton(container, "4 · Strategische Varianten");
    await clickButton(container, "Variante beginnen");
    const concreteEditor = container.querySelector<HTMLElement>('[id^="organization-plan-function-"]')!;
    expect([...concreteEditor.querySelector("select")!.options].map(({ value }) => value)).toEqual([""]);
    const partial = detailsByTitle(concreteEditor, "Passende Teilabschnitte (2)");
    expect(partial.textContent).toContain("08:00–12:00");
    expect(partial.textContent).toContain("12:00–16:00");
    await openDetails(partial);
    await clickButton(partial, "Abschnitt anlegen");
    const section = concreteEditor.querySelector<HTMLSelectElement>(".organization-plan-fields select")!;
    expect(section.value).toBe("");
    expect([...section.options].map(({ value }) => value)).toEqual(["", "diogo"]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});