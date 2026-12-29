/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import PlanningClient from "@/app/office/planning/PlanningClient";
import type { PlanningDataResult } from "@/lib/office/planning/types";

it("gruppiert Planpersonen und zählt sie passend zum gemeinsamen Tages- und Wochenfilter", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const date = "2026-12-28";
  const people = [
    { id: "alex", name: "Alex", initials: "A", areaIds: ["reception", "lab"] },
    { id: "blair", name: "Blair", initials: "B", areaIds: ["lab"] },
    { id: "chris", name: "Chris", initials: "C", areaIds: [] },
  ].map((person, position) => ({ ...person, position, color: "#246b8e", accountId: null }));
  const initialData: PlanningDataResult = {
    status: "complete", provider: "GOOGLE_CALENDAR", people,
    areas: [{ id: "reception", name: "Empfang" }, { id: "lab", name: "Labor" }, { id: "empty", name: "Beratung" }],
    shifts: people.map(({ id }) => ({
      id: `shift-${id}`, personId: id, sourceId: "source", timeZone: "Europe/Berlin", label: null,
      startAt: `${date}T07:00:00.000Z`, endAt: `${date}T11:00:00.000Z`,
      startDate: date, endDate: date, startTime: "08:00", endTime: "12:00",
    })),
  };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const groupNames = () => [...container.querySelectorAll(".planning-area-heading")].map((element) => element.textContent);
  const names = (selector: string) => [...container.querySelectorAll(`${selector} small`)].map((element) => element.textContent);
  const selectArea = async (value: string) => {
    const select = container.querySelector<HTMLSelectElement>(".planning-area-filter select")!;
    await act(async () => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  try {
    await act(async () => root.render(<PlanningClient initialDate={date} initialData={initialData} initialWeekdays={[0]} />));
    expect(groupNames()).toEqual(["Empfang", "Labor", "Ohne Funktionsbereich"]);
    expect(names(".planning-person-heading")).toEqual(["Alex", "Alex", "Blair", "Chris"]);
    expect(container.textContent).toContain("Höchster Wert: 3 gleichzeitig eingeplant");

    await selectArea("reception");
    expect(names(".planning-person-heading")).toEqual(["Alex"]);
    expect(container.textContent).toContain("Höchster Wert: 1 gleichzeitig eingeplant");
    expect(container.querySelector('.planning-staffing-slot[title="08:00–08:30: 1 eingeplant"]')).not.toBeNull();

    const weekButton = [...container.querySelectorAll(".planning-view-switch button")].find((button) => button.textContent === "Woche")!;
    await act(async () => (weekButton as HTMLButtonElement).click());
    expect(names(".planning-week-person")).toEqual(["Alex"]);
    expect(container.textContent).toContain("1 gleichzeitig · 1 Schichten");
    expect(container.querySelector('.planning-week-time-grid [title$="08:00: 1 eingeplant"]')).not.toBeNull();

    await selectArea("empty");
    expect(container.textContent).toContain("Diesem Funktionsbereich sind keine Planpersonen zugeordnet.");

    await selectArea("");
    expect(groupNames()).toEqual(["Empfang", "Labor", "Ohne Funktionsbereich"]);
    expect(names(".planning-week-person")).toEqual(["Alex", "Alex", "Blair", "Chris"]);
    expect(container.textContent).toContain("3 gleichzeitig · 3 Schichten");
    expect(container.querySelector('.planning-week-time-grid [title$="08:00: 3 eingeplant"]')).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it.each([false, true])("trennt temporäre Wochentage von der OWNER-Standardansicht (OWNER: %s)", async (owner) => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const fetchMock = jest.fn(async (_url: string, _options: RequestInit) => ({ ok: true, json: async () => ({ ok: true, weekdays: [0, 6] }) }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const button = (text: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === text);
  const dayCount = () => container.querySelectorAll(".planning-week-heading:not(.planning-week-person-label)").length;
  try {
    await act(async () => root.render(<PlanningClient initialDate="2026-12-28" initialWeekdays={[0]} canSetWeekdays={owner} />));
    await act(async () => button("Woche")!.click());
    expect(dayCount()).toBe(1);
    await act(async () => button("Ausgeblendete Tage einblenden")!.click());
    expect(dayCount()).toBe(7);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => button("Standardtage anzeigen")!.click());
    expect(dayCount()).toBe(1);
    if (owner) {
      const inputs = [...container.querySelectorAll<HTMLInputElement>('.planning-week-options input[type="checkbox"]')];
      expect(inputs).toHaveLength(7);
      await act(async () => inputs[6].click());
      await act(async () => button("Standardtage speichern")!.click());
      expect(fetchMock).toHaveBeenCalledWith("/api/office/planning", expect.objectContaining({ method: "PATCH", body: '{"weekdays":[0,6]}' }));
      expect(dayCount()).toBe(2);
    } else {
      expect(button("Standardtage speichern")).toBeUndefined();
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("behält einen ungespeicherten Organisationsentwurf beim internen Tabwechsel", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const catalog = { ok: true, people: [], areas: [], groups: [], templates: [], library: [], taskProfiles: [], organizationRules: [], canDelete: true, timeZone: "Europe/Berlin" };
  globalThis.fetch = jest.fn(async (path: string) => ({ ok: true, json: async () => path.includes("catalog=1") ? catalog : { ok: true, plans: [] } })) as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PlanningClient initialDate="2026-12-28" organizationPlanningEnabled />));
    const note = container.querySelector<HTMLTextAreaElement>(".organization-plan-note textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(note, "Entwurf bleibt erhalten");
      note.dispatchEvent(new Event("input", { bubbles: true }));
      note.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const tab = (title: string) => [...container.querySelectorAll<HTMLButtonElement>(".planning-tabs button")].find((button) => button.textContent === title)!;
    await act(async () => tab("Schichtübersicht").click());
    await act(async () => tab("Direkter Organisationsabgleich").click());
    expect(container.querySelector<HTMLTextAreaElement>(".organization-plan-note textarea")?.value).toBe("Entwurf bleibt erhalten");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it.each(["day", "week"] as const)("schließt den Bereichsabruf nach einem Datumswechsel in der %s-Ansicht ab", async (view) => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const originalFetch = globalThis.fetch;
  const initialData: PlanningDataResult = {
    status: "complete",
    provider: "GOOGLE_CALENDAR",
    people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
    shifts: [],
  };
  const completeFetches: Array<(response: Response) => void> = [];
  const requestSignals: AbortSignal[] = [];
  globalThis.fetch = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
    const requestSignal = init?.signal;
    if (requestSignal) {
      requestSignals.push(requestSignal);
      requestSignal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }
    completeFetches.push(resolve);
  })) as unknown as typeof fetch;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PlanningClient initialDate="2026-12-27" initialData={initialData} />));
    if (view === "week") {
      const weekButton = [...container.querySelectorAll<HTMLButtonElement>(".planning-view-switch button")]
        .find((button) => button.textContent === "Woche")!;
      await act(async () => weekButton.click());
    }
    const nextButton = container.querySelector<HTMLButtonElement>(
      `button[aria-label="${view === "day" ? "Nächster Tag" : "Nächste Woche"}"]`,
    )!;
    await act(async () => nextButton.click());

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(requestSignals[0]?.aborted).toBe(false);
    expect(container.textContent).toContain("Planungsdaten werden geladen");
    const refreshButton = [...container.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Aktualisieren")!;
    expect(refreshButton.disabled).toBe(true);

    await act(async () => completeFetches[0]({ ok: true, json: async () => ({ ok: true, data: initialData }) } as Response));
    expect(container.textContent).not.toContain("Planungsdaten werden geladen");
    expect(refreshButton.disabled).toBe(false);

    await act(async () => refreshButton.click());
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(requestSignals[1]?.aborted).toBe(false);
    expect(refreshButton.disabled).toBe(true);
    await act(async () => completeFetches[1]({ ok: true, json: async () => ({ ok: true, data: initialData }) } as Response));
    expect(refreshButton.disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});