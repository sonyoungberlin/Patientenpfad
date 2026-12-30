/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlanUserResponse, { type OperationalTask } from "@/components/office/OrganizationPlanUserResponse";

const originalFetch = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ ok: true, plans: [], page: 1, hasMore: false }) } as Response));
});
afterEach(() => { globalThis.fetch = originalFetch; });

it("lässt eine vorbereitete Antwort erst nach expliziter Ausfallannahme aktivieren, auch nach Umbuchung", async () => {
  const ref = { kind: "block" as const, id: "opening" };
  const task: OperationalTask = {
    key: "function:package:block:opening", packageId: "function", taskId: "task-1", ref, title: "Praxis öffnen", context: "",
    date: "2026-12-28", time: "08:00–09:00", groupName: "Empfang", areaNames: [], personIds: ["sam"], assignedPersonId: "sam",
    originalPersonIds: ["alex"], replacements: [{ id: "omit-opening", task: ref, action: null, actionTitle: null,
      absenceResponse: { outcome: "omit" }, groupName: null, areaName: null, closureAreaName: null }],
  };
  const activate = jest.fn();
  const props = {
    startDate: "2026-12-28", endDate: "2026-12-28", operationalPlanTitle: "Operativ · Tagesplan", plans: [], selectedId: "plan-1", tasks: [task],
    people: [{ id: "alex", name: "Alex" }, { id: "sam", name: "Sam" }], schedule: null, scheduleLoading: false, absence: null,
    impact: null, dirty: false, saving: false, opening: false, error: "", savedMessage: "", onPlanSelect: jest.fn(),
    onAssign: jest.fn(), onAdoptReplacement: jest.fn(), onActivateAbsenceResponse: activate, onAbsence: jest.fn(),
    onClearAbsence: jest.fn(), onRefresh: jest.fn(), onSave: jest.fn(), shareHref: null, savedVersion: null,
  };
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label);
  try {
    await act(async () => root.render(createElement(OrganizationPlanUserResponse, props)));
    expect(button("Aufgabenentfall ausdrücklich aktivieren")).toBeUndefined();
    await act(async () => root.render(createElement(OrganizationPlanUserResponse, {
      ...props, absence: { personId: "alex", startDate: "2026-12-28", endDate: "2026-12-28" },
    })));
    const activateButton = button("Aufgabenentfall ausdrücklich aktivieren");
    expect(activateButton).toBeDefined();
    await act(async () => button("Person")!.click());
    expect(container.textContent).toContain("Reguläre Aufgaben");
    expect(container.textContent).toContain("Zusätzliche Aufgaben – Operativ · Tagesplan");
    await act(async () => activateButton!.click());
    expect(activate).toHaveBeenCalledWith(task, "omit-opening");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("zeigt im Tagesüberblick nur Titel, gebundene Zeit und kompakte Warnungen mit einem Datum pro Tag", async () => {
  const task: OperationalTask = {
    key: "process-task", packageId: "function", taskId: "process-task", ref: { kind: "process", id: "process-1" },
    title: "Telefonate erledigen", context: "Kontext nicht anzeigen", date: "2026-12-28", time: "08:00–08:30",
    groupName: "Gruppe nicht anzeigen", areaNames: ["Bereich nicht anzeigen"], personIds: [], assignedPersonId: null,
    needsReassignment: true, replacements: [],
  };
  const flexible: OperationalTask = { ...task, key: "flexible-task", taskId: "flexible-task",
    ref: { kind: "block", id: "flexible" }, title: "Material prüfen", context: "Auch nicht anzeigen", time: "" };
  const props = {
    startDate: task.date, endDate: task.date, operationalPlanTitle: "Operativ", plans: [], selectedId: "plan-1", tasks: [task, flexible],
    people: [], schedule: null, scheduleLoading: false, absence: null, impact: null,
    dirty: false, saving: false, opening: false, error: "", savedMessage: "", onPlanSelect: jest.fn(),
    onAssign: jest.fn(), onAdoptReplacement: jest.fn(), onActivateAbsenceResponse: jest.fn(), onAbsence: jest.fn(),
    onClearAbsence: jest.fn(), onRefresh: jest.fn(), onSave: jest.fn(), shareHref: null, savedVersion: null,
  };
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(OrganizationPlanUserResponse, props)));
    const list = container.querySelector('[aria-labelledby="organization-user-tasks-heading"]')!;
    expect(list.querySelectorAll(".organization-user-task-groups > section > h4")).toHaveLength(1);
    expect(list.textContent).toContain("Telefonate erledigen");
    expect(list.textContent).toContain("Material prüfen");
    expect(list.textContent).toContain("08:00–08:30");
    expect(list.textContent).toContain("Offen · neu zu verteilen");
    expect(list.textContent).not.toContain("Kontext nicht anzeigen");
    expect(list.textContent).not.toContain("Gruppe nicht anzeigen");
    expect(list.textContent).not.toContain("Bereich nicht anzeigen");
    expect(list.querySelector('a[href="/practice/catalog/process-1"]')?.textContent).toBe("Telefonate erledigen");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});