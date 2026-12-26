/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import OrganizationSettingsClient from "@/components/practice/OrganizationSettingsClient";
import type { TaskProfile } from "@/lib/practiceOrganization/taskProfile";

const settings = {
  ok: true,
  people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, areaIds: [], groupIds: [] }],
  areas: [{ id: "area-1", name: "Labor", sort_order: 0, archived_at: null }],
  groups: [
    { id: "labor", name: "Laborteam", sort_order: 0, archived_at: null, start_minute_of_day: null, end_minute_of_day: null, areaIds: [], personIds: [], content_refs: [{ kind: "process", id: "process-1" }] },
    { id: "desk", name: "Anmeldung", sort_order: 1, archived_at: null, start_minute_of_day: null, end_minute_of_day: null, areaIds: [], personIds: [], content_refs: [{ kind: "process", id: "process-1" }] },
  ], blocks: [], templates: [{ id: "template-1", title: "MFA-Vorlage", archived_at: null, structure: {
    version: 2, groups: [{ groupId: "labor", sortOrder: 0, sharedBlockIds: [], functions: [], additionalContent: [{ kind: "block", id: "block-1" }] }],
    ungroupedFunctions: [{ id: "slot-1", title: "Material", sortOrder: 0, suggestedPersonId: null, blockIds: ["block-2"] }],
  } }],
  library: [
    { id: "process-1", kind: "process", title: "Vorbereitung", version: 2, selectable: true, notices: [] },
    { id: "old-process", kind: "process", title: "Vorbereitung alt", version: 1, selectable: false, notices: ["Ersetzt"] },
    { id: "block-1", kind: "block", title: "Material", selectable: true, notices: [] },
    { id: "block-2", kind: "block", title: "Nachbereitung", selectable: true, notices: [] },
  ],
};

function setInput(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function select(selectElement: HTMLSelectElement, value: string) {
  selectElement.value = value;
  selectElement.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("Organisationsverwaltung im DOM", () => {
  const actEnvironment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const originalFetch = globalThis.fetch;
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let fetchMock: jest.Mock;

  async function openTaskProfile() {
    const summary = Array.from(container.querySelectorAll("summary")).find((entry) => entry.textContent?.startsWith("Individuelles Aufgabenprofil"))!;
    const details = summary.parentElement as HTMLDetailsElement;
    await act(async () => {
      details.open = true;
      details.dispatchEvent(new Event("toggle"));
    });
    return { summary, form: details.querySelector("form")! };
  }

  beforeEach(async () => {
    actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
    let taskProfile: TaskProfile | null = null;
    fetchMock = jest.fn(async (path, options) => {
      if (options.method === "PATCH" && path === "/api/practice/organization/task-profile/person-1") {
        taskProfile = JSON.parse(options.body);
      }
      return { ok: true, json: async () => options.method ? { ok: true } : {
        ...settings, people: settings.people.map((person) => ({ ...person, taskProfile })),
      } };
    });
    globalThis.fetch = fetchMock;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<OrganizationSettingsClient />));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    globalThis.fetch = originalFetch;
    delete actEnvironment.IS_REACT_ACT_ENVIRONMENT;
  });

  it("sendet eine geänderte Mehrfachauswahl aus dem Planpersonenformular", async () => {
    const form = container.querySelector<HTMLFormElement>("details form")!;
    const areas = form.querySelector<HTMLSelectElement>("select[name=areaIds]")!;
    await act(async () => select(areas, "area-1"));
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/person/person-1", expect.objectContaining({
      method: "PATCH", body: expect.stringContaining('"areaIds":["area-1"]'),
    }));
  });

  it("speichert Abwahl und Ergänzung zu kombinierten Standards und lädt das Profil erneut", async () => {
    const { summary, form } = await openTaskProfile();
    const bases = form.querySelectorAll<HTMLInputElement>('fieldset:first-child input[type="checkbox"]');
    await act(async () => bases[0].click());
    await act(async () => bases[1].click());
    expect(form.textContent).toContain("Laborteam · Anmeldung");
    await act(async () => form.querySelector<HTMLButtonElement>('[aria-label="Vorbereitung ausschließen"]')!.click());
    const [, source] = form.querySelectorAll("select");
    await act(async () => select(source, "block:block-1"));
    await act(async () => Array.from(form.querySelectorAll("button")).find((entry) => entry.textContent === "Inhalt hinzufügen")!.click());
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/task-profile/person-1", expect.objectContaining({ method: "PATCH" }));
    expect(summary.textContent).not.toContain("nicht eingerichtet");
    expect(form.textContent).toContain("Persönlich ausgeschlossen (1)");
    expect(form.textContent).toContain("Material");
    await act(async () => bases[0].click());
    expect(form.textContent).toContain("Persönlich ausgeschlossen (1)");
    await act(async () => bases[1].click());
    expect(form.textContent).toContain("Bisherige Ausschlüsse zur Prüfung (1)");
  });

  it("übernimmt geprüfte Vorlagenaufgaben gemeinsam, ohne einen Ausschluss aufzuheben", async () => {
    const { form } = await openTaskProfile();
    const template = Array.from(form.querySelectorAll("label")).find((label) => label.textContent?.includes("MFA-Vorlage"))!;
    await act(async () => template.querySelector("input")!.click());
    expect(form.textContent).toContain("Zu prüfen (3)");
    await act(async () => form.querySelector<HTMLButtonElement>('[aria-label="Vorbereitung ausschließen"]')!.click());
    const accept = Array.from(form.querySelectorAll("button")).find((button) => button.textContent === "Alle Aufgaben dieser Liste übernehmen")!;
    await act(async () => accept.click());
    expect(form.textContent).toContain("Übernommene Standardaufgaben (2)");
    expect(form.textContent).toContain("Persönlich ausgeschlossen (1)");
  });

  it("speichert eine Vorlage nach Hinzufügen eines Funktionsplatzes trotz leerem Entwurfsfeld", async () => {
    const form = container.querySelector<HTMLFormElement>(".practice-organization-template-editor")!;
    const title = form.querySelector<HTMLInputElement>("input[name=title]")!;
    const draft = Array.from(form.querySelectorAll("label")).find((label) => label.textContent === "Funktionsplatz ")!.querySelector("input")!;
    await act(async () => {
      setInput(title, "Vormittag");
      setInput(draft, "Labor");
    });
    const add = Array.from(form.querySelectorAll("button")).find((button) => button.textContent === "Funktionsplatz hinzufügen")!;
    await act(async () => add.click());
    expect(draft.value).toBe("");
    expect(form.checkValidity()).toBe(true);
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"title":"Labor"'),
    }));
  });

  it("filtert verfügbare Quellen und sendet die geänderte Reihenfolge ohne entfernten Inhalt", async () => {
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=organization-groups-heading] form")!;
    const picker = form.querySelector(".practice-organization-content")!;
    const [kind, source] = picker.querySelectorAll("select");
    const add = () => Array.from(picker.querySelectorAll("button")).find((button) => button.textContent === "Inhalt hinzufügen")!;
    await act(async () => select(kind, "process"));
    expect(Array.from(source.options).map((option) => option.value)).toEqual(["", "process:process-1"]);
    await act(async () => select(source, "process:process-1"));
    await act(async () => add().click());
    await act(async () => select(kind, "block"));
    await act(async () => select(source, "block:block-1"));
    await act(async () => add().click());
    await act(async () => picker.querySelector<HTMLButtonElement>('button[aria-label="Material nach oben"]')!.click());
    expect(picker.querySelector("ol > li:first-child summary")?.textContent).toContain("Material");
    await act(async () => picker.querySelector<HTMLButtonElement>('button[aria-label="Vorbereitung aus Zuordnung entfernen"]')!.click());
    await act(async () => setInput(form.querySelector<HTMLInputElement>("input[name=name]")!, "Vormittag"));
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"content":[{"kind":"block","id":"block-1"}]'),
    }));
  });
});
