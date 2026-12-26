/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlansPanel from "@/components/office/OrganizationPlansPanel";
import { getTodayDateInTimeZone, addDays, localDateTimeToInstant } from "@/lib/office/planning/dates";
import { variantLocalChoices, variantWorkFromSchedule } from "@/lib/office/planning/organizationPlanVariant";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import type { PlanningDataResult } from "@/lib/office/planning/types";

const detailsByTitle = (container: ParentNode, title: string) => [...container.querySelectorAll("details")]
  .find((element) => element.firstChild?.textContent === title)!;
const openDetails = (details: HTMLDetailsElement) => act(async () => {
  details.open = true;
  details.dispatchEvent(new Event("toggle"));
});
const buttonByName = (container: ParentNode, title: string) => [...container.querySelectorAll("button")]
  .find((button) => button.textContent === title || button.getAttribute("aria-label") === title);
const clickButton = (container: ParentNode, title: string) => act(async () => { buttonByName(container, title)!.click(); });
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
    canDelete: false, timeZone: "Europe/Berlin",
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
    expect(tasks.textContent).toContain("Dana: Im Profil enthalten");
    const analysis = [...container.querySelectorAll("details")].find((element) => element.firstChild?.textContent === "Organisatorische Auswirkungsanalyse")!;
    await act(async () => { analysis.open = true; analysis.dispatchEvent(new Event("toggle")); });
    expect(analysis.textContent).toContain("Vorläufige Analyse mit aktuell verfügbaren Organisationsregeln und Aufgabenprofilen");
    expect(analysis.textContent).toContain("Anmeldung");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    await clickButton(container, "Planungsvariante ausprobieren");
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
    expect(variantTasks.textContent).toContain("Zusätzliche MFA: Im Profil enthalten");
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
    const variantAnalysis = detailsByTitle(container, "Organisatorische Auswirkungen der Planungsvariante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("Anmeldung");
    expect(variantAnalysis.textContent).toContain("Nicht ausreichend beurteilbar");
    await clickButton(controls, "Variante zurücksetzen");
    expect(container.textContent).not.toContain("Zusätzliche MFA");
    expect(container.querySelectorAll('button[aria-label^="Intervall bearbeiten"]').length).toBe(0);
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirm.mockRestore(); }
    expect(buttonByName(container, "Plan speichern")).toBeDefined();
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
    await clickButton(container, "Planungsvariante ausprobieren");
    const variantAnalysis = detailsByTitle(container, "Organisatorische Auswirkungen der Planungsvariante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("Kein eingefrorener Regelstand");
    expect(variantAnalysis.textContent).toContain("Kein eingefrorener Aufgabenprofilstand");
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
    await clickButton(container, "Planungsvariante ausprobieren");
    expect(container.querySelector('[aria-label="Temporäre Planungsvariante"]')?.textContent).toContain("Gespeicherter Plan");
    const memberInput = (name: string) => {
      const field = [...container.querySelectorAll<HTMLFieldSetElement>(".organization-plan-group")]
        .find((item) => item.firstElementChild?.textContent?.trim().endsWith(name))!;
      return [...field.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")]
        .find((label) => label.textContent === assistant.name)!.querySelector("input")!;
    };
    await act(async () => memberInput("Labor").click());
    const redeployment = detailsByTitle(container, "Organisatorische Auswirkungen der Planungsvariante");
    await openDetails(redeployment);
    expect(redeployment.textContent).toContain("Nicht ausreichend beurteilbar");
    expect(redeployment.textContent).toContain("0 zeitlich belegt, bis zu 1 möglich");
    expect(redeployment.textContent).not.toContain("Geschlossene Lücken");
    await act(async () => memberInput("Anmeldung").click());
    const findings = (title: string) => [...redeployment.querySelectorAll("details")]
      .find((item) => item.firstChild?.textContent?.startsWith(title));
    expect(findings("Geschlossene Lücken")?.textContent).toContain("Labor");
    expect(findings("Neu entstandene Lücken")?.textContent).toContain("Anmeldung");
    const confirmRedeployment = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirmRedeployment.mockRestore(); }
    expect(memberInput("Anmeldung").checked).toBe(true);
    expect(memberInput("Labor").checked).toBe(false);
    const returnedAnalysis = detailsByTitle(container, "Organisatorische Auswirkungsanalyse");
    await openDetails(returnedAnalysis);
    const returnedExternal = detailsByTitle(container, "Externe Dienstplanabweichungen");
    await openDetails(returnedExternal);
    await openDetails(detailsByTitle(returnedExternal, "Organisatorische Auswirkungen des Dienstplans"));
    const assigned = [...container.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")].filter((label) => label.textContent === assistant.name)
      .map((label) => label.querySelector<HTMLInputElement>("input")!).find((input) => input.checked)!;
    await act(async () => assigned.click());
    expect(returnedAnalysis.textContent).toContain("Neu entstandene Lücken");
    expect(returnedAnalysis.textContent).toContain("mindestens 1 erforderlich; 0 zeitlich belegt");
    expect(returnedAnalysis.textContent).toContain("Schlüssel prüfen");
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect(returnedExternal.textContent).toBe(externalBeforeEdit);
    await clickButton(container, "Planungsvariante ausprobieren");
    const controls = container.querySelector('[aria-label="Temporäre Planungsvariante"]')!;
    expect(controls.textContent).toContain("Bestätigte externe Arbeitszeit");
    expect(controls.textContent).toContain("Arbeitsintervalle der Ausgangsplanung (2)");
    expect(detailsByTitle(container, "Externe Dienstplanabweichungen")).toBeUndefined();
    const remove = controls.querySelector<HTMLButtonElement>('button[aria-label^="Intervall entfernen: Dana"]')!;
    await act(async () => remove.click());
    const variantAnalysis = detailsByTitle(container, "Organisatorische Auswirkungen der Planungsvariante");
    await openDetails(variantAnalysis);
    expect(variantAnalysis.textContent).toContain("Neu entstandene Lücken");
    expect(variantAnalysis.textContent).toContain("Ärzteteam");
    expect(variantAnalysis.textContent).toContain("Schlüssel prüfen");
    expect(controls.textContent).toContain("Arbeitsintervalle der Ausgangsplanung (2)");
    expect(buttonByName(container, "Plan speichern")).toBeUndefined();
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try { await clickButton(container, "Variante beenden"); } finally { confirm.mockRestore(); }
    expect(buttonByName(container, "Plan speichern")).toBeDefined();
    expect(container.textContent).toContain("Ungespeicherte Änderungen");
    expect([...container.querySelectorAll<HTMLLabelElement>(".organization-plan-checks label")].find((label) => label.textContent === assistant.name)?.querySelector("input")?.checked).toBe(false);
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