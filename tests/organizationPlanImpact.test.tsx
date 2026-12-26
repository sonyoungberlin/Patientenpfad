/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlansPanel from "@/components/office/OrganizationPlansPanel";
import { getTodayDateInTimeZone, addDays, localDateTimeToInstant } from "@/lib/office/planning/dates";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";

const detailsByTitle = (container: ParentNode, title: string) => [...container.querySelectorAll("details")]
  .find((element) => element.firstChild?.textContent === title)!;
const openDetails = (details: HTMLDetailsElement) => act(async () => {
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
});

it("analysiert einen neuen Entwurf mit aktuellen Regeln und Aufgabenprofilen vor dem Speichern", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const day = getTodayDateInTimeZone();
  const doctor = { id: "doctor", name: "Dana", initials: "D", color: "#225588" };
  const task = { kind: "block" as const, id: "task" };
  const planGroup = { id: "doctor-team", name: "Ärzteteam", start_minute_of_day: 480, end_minute_of_day: 600,
    sort_order: 0, archived_at: null, replacement_rules: null, content_refs: [task], areaIds: [], personIds: [doctor.id] };
  const rule = { id: "desk-count", referenceLabels: { trigger: "Ärzteteam", target: "Anmeldung" }, definition: {
    type: "minimum_count" as const, trigger: { kind: "group" as const, id: planGroup.id }, triggerCount: 1,
    target: { kind: "area" as const, id: "desk-area" }, requiredCount: 1, startMinuteOfDay: 480, endMinuteOfDay: 600,
  } };
  const catalog = {
    ok: true, people: [doctor], areas: [{ id: "desk-area", name: "Anmeldung" }], groups: [planGroup], templates: [],
    library: [{ ...task, title: "Material vorbereiten", description: null, selectable: true, availableForPlan: true, notices: [] }],
    taskProfiles: [{ personId: doctor.id, included: [task], excluded: [] }], organizationRules: [rule],
    canDelete: false, timeZone: "Europe/Berlin",
  };
  const catalogJson = JSON.stringify(catalog);
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [] } : { ok: false } }));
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
    expect(tasks.textContent).toContain("Dana: Im Profil enthalten");
    const analysis = [...container.querySelectorAll("details")].find((element) => element.firstChild?.textContent === "Organisatorische Auswirkungsanalyse")!;
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).toContain("Vorläufige Analyse mit aktuell verfügbaren Organisationsregeln und Aufgabenprofilen");
    expect(analysis.textContent).toContain("Anmeldung");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(JSON.stringify(catalog)).toBe(catalogJson);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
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
    organizationRules: [currentRule], canDelete: false, timeZone: "Europe/Berlin" };
  const saved = JSON.stringify({ plan, catalog });
  const fetchMock = jest.fn(async (path: string, _options?: RequestInit) => ({ ok: true, json: async () => path.includes("catalog=1")
    ? catalog
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [plan] }
    : { ok: true, data: { status: "demo", provider: null, people: [], shifts: [] } } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    const selector = container.querySelector<HTMLSelectElement>("#organization-plan-select")!;
    await act(async () => {
      selector.value = plan.id;
      selector.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const analysis = [...container.querySelectorAll("details")].find((element) => element.firstChild?.textContent === "Organisatorische Auswirkungsanalyse")!;
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).toContain("Kein eingefrorener Regelstand");
    expect(analysis.textContent).toContain("Kein eingefrorener Aufgabenprofilstand");
    expect(analysis.textContent).not.toContain("Nur heute bekannte Voraussetzung");
    expect(analysis.textContent).not.toContain("Vorläufige Analyse");
    const external = detailsByTitle(container, "Externe Dienstplanabweichungen");
    await openDetails(external);
    expect(external.textContent).toContain("Keine externe Dienstplanquelle verbunden");
    expect(external.textContent).not.toContain("Organisatorische Auswirkungen des Dienstplans");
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
    snapshotVersion: 2, groups: [group("doctor-team", "Ärzteteam", doctor), group("desk", "Anmeldung", assistant)], ungroupedFunctions: [], taskProfiles: [],
    organizationRules: [
      { id: "desk-count", referenceLabels: { trigger: "Ärzteteam", target: "Anmeldung" }, definition: { type: "minimum_count",
        trigger: { kind: "group", id: "doctor-team" }, triggerCount: 1, target: { kind: "group", id: "desk" }, requiredCount: 1,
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
    ? { ok: true, people: [doctor, assistant], areas: [], groups: [], templates: [], library: [], canDelete: false, timeZone: "Europe/Berlin" }
    : path.startsWith("/api/office/organization-plans") ? { ok: true, plans: [plan] } : { ok: true, data: current } }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<OrganizationPlansPanel />));
    const selector = container.querySelector<HTMLSelectElement>("#organization-plan-select")!;
    await act(async () => {
      selector.value = plan.id;
      selector.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const analysis = [...container.querySelectorAll("details")].find((element) => element.firstChild?.textContent === "Organisatorische Auswirkungsanalyse")!;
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
    const assigned = [...container.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")].filter((label) => label.textContent === assistant.name)
      .map((label) => label.querySelector<HTMLInputElement>("input")!).find((input) => input.checked)!;
    await act(async () => assigned.click());
    expect(analysis.textContent).toContain("Neu entstandene Lücken");
    expect(analysis.textContent).toContain("mindestens 1 erforderlich; 0 zeitlich belegt");
    expect(analysis.textContent).toContain("Schlüssel prüfen");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect(external.textContent).toBe(externalBeforeEdit);
    expect(fetchMock.mock.calls.filter(([path]) => path.startsWith("/api/office/planning?")).length).toBe(1);
    expect(fetchMock.mock.calls.every(([, options]) => !options?.method || options.method === "GET")).toBe(true);
    expect(JSON.stringify(snapshot)).toBe(saved);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});