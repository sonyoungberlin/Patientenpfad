/** @jest-environment jsdom */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { organizationContentLabel } from "@/components/practice/OrganizationContentPicker";
import OrganizationSettingsClient from "@/components/practice/OrganizationSettingsClient";
import type { TaskProfile } from "@/lib/practiceOrganization/taskProfile";
import type { OrganizationRuleDefinition } from "@/lib/practiceOrganization/validation";

type RuleFixture = { id: string; is_active: boolean; definition: OrganizationRuleDefinition | null };

describe("Beschriftung von Organisationsinhalten", () => {
  it("lässt Reihenherkunft im Standardlabel weg und nutzt sie nur zur Unterscheidung", () => {
    const process = { id: "process-1", kind: "process" as const, title: "Neupatient", description: null,
      version: 1, origin: "Praxiskatalog", selectable: true, availableForPlan: true, notices: [] };
    const duplicate = { ...process, id: "process-2", origin: "Zentrale Bibliothek" };

    expect(organizationContentLabel(process)).toBe("Neupatient · Arbeitsprozess · Fassung 1");
    expect(organizationContentLabel(process, [process, duplicate])).toBe("Neupatient · Arbeitsprozess · Praxiskatalog · Fassung 1");
  });
});

let ruleOverride: RuleFixture[] | null = null;
let profileOverride: Record<string, TaskProfile | null> = {};

const settings = {
  ok: true,
  people: [
    { id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, areaIds: [], groupIds: [] },
    { id: "person-2", name: "Robin", initials: "R", color: "#246b8e", position: 1, areaIds: [], groupIds: [] },
  ],
  areas: [
    { id: "area-1", name: "Labor", sort_order: 0, archived_at: null },
    { id: "area-archived", name: "Altbereich", sort_order: 1, archived_at: "2026-01-01" },
  ],
  groups: [
    { id: "labor", name: "Laborteam", sort_order: 0, archived_at: null, start_minute_of_day: null, end_minute_of_day: null, areaIds: [], personIds: [], content_refs: [{ kind: "process", id: "process-1" }] },
    { id: "desk", name: "Anmeldung", sort_order: 1, archived_at: null, start_minute_of_day: null, end_minute_of_day: null, areaIds: [], personIds: [], content_refs: [{ kind: "process", id: "process-1" }] },
    { id: "group-archived", name: "Alte Gruppe", sort_order: 2, archived_at: "2026-01-01", start_minute_of_day: null, end_minute_of_day: null, areaIds: [], personIds: [], content_refs: [] },
  ], blocks: [], templates: [{ id: "template-1", title: "MFA-Vorlage", archived_at: null, structure: {
    version: 2, groups: [{ groupId: "labor", sortOrder: 0, sharedBlockIds: [], functions: [], additionalContent: [{ kind: "block", id: "block-1" }] }],
    ungroupedFunctions: [{ id: "slot-1", title: "Material", sortOrder: 0, suggestedPersonId: null, blockIds: ["block-2"] }],
  } }],
  rules: [] as RuleFixture[],
  library: [
    { id: "process-1", kind: "process", title: "Vorbereitung", version: 2, selectable: true, notices: [] },
    { id: "old-process", kind: "process", title: "Vorbereitung alt", version: 1, selectable: false, notices: ["Ersetzt"] },
    { id: "block-1", kind: "block", title: "Material", selectable: true, notices: [] },
    { id: "block-2", kind: "block", title: "Nachbereitung", selectable: true, notices: [] },
    { id: "block-archived", kind: "block", title: "Altes Material", selectable: false, notices: ["Archiviert"] },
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
    ruleOverride = null;
    profileOverride = {};
    fetchMock = jest.fn(async (path, options) => {
      if (options.method === "PATCH" && path.startsWith("/api/practice/organization/task-profile/")) {
        profileOverride[path.split("/").at(-1)!] = JSON.parse(options.body);
      }
      return { ok: true, json: async () => options.method ? { ok: true } : {
        ...settings, rules: ruleOverride ?? settings.rules, people: settings.people.map((person) => ({ ...person, taskProfile: profileOverride[person.id] ?? null })),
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
    ruleOverride = null;
    profileOverride = {};
    delete actEnvironment.IS_REACT_ACT_ENVIRONMENT;
  });

  it("blendet archivierte Gruppen standardmäßig aus und verlangt Bestätigung zum Löschen", async () => {
    const section = container.querySelector<HTMLElement>('[aria-labelledby="organization-groups-heading"]')!;
    const groupSummaries = () => [...section.querySelectorAll("details > summary")].map((summary) => summary.textContent ?? "");
    expect(groupSummaries().some((summary) => summary.includes("Alte Gruppe"))).toBe(false);
    const showArchived = container.querySelector<HTMLInputElement>('input[name="showArchivedEntries"]')!;
    expect(showArchived.checked).toBe(false);

    await act(async () => showArchived.click());
    expect(groupSummaries().some((summary) => summary.includes("Alte Gruppe"))).toBe(true);
    const deleteButton = [...section.querySelectorAll("button")].find((button) => button.textContent === "Endgültig löschen")!;
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
    try {
      await act(async () => deleteButton.click());
      expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/group/group-archived"), expect.objectContaining({ method: "DELETE" }));
      confirm.mockReturnValue(true);
      await act(async () => deleteButton.click());
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining("endgültig löschen"));
    } finally { confirm.mockRestore(); }

    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/group/group-archived", expect.objectContaining({ method: "DELETE" }));
  });

  it("sendet eine geänderte Mehrfachauswahl aus dem Planpersonenformular", async () => {
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=planning-people-heading] details form")!;
    const areas = form.querySelector<HTMLSelectElement>("select[name=areaIds]")!;
    await act(async () => select(areas, "area-1"));
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/person/person-1", expect.objectContaining({
      method: "PATCH", body: expect.stringContaining('"areaIds":["area-1"]'),
    }));
  });

  it("sendet den optionalen Arbeitszeitrahmen mit Wochentag und Zeitfenster", async () => {
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=planning-people-heading] details form")!;
    const add = [...form.querySelectorAll("button")].find((button) => button.textContent === "Einsatzfenster hinzufügen")!;
    await act(async () => add.click());
    await act(async () => {
      setInput(form.querySelector<HTMLInputElement>("[name=weeklyHours]")!, "30");
      setInput(form.querySelector<HTMLInputElement>("[name=weeklyExtraMinutes]")!, "15");
      select(form.querySelector<HTMLSelectElement>("[name=workWeekday]")!, "1");
      setInput(form.querySelector<HTMLInputElement>("[name=workStart]")!, "08:00");
      setInput(form.querySelector<HTMLInputElement>("[name=workEnd]")!, "14:00");
      form.requestSubmit();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/person/person-1", expect.objectContaining({
      method: "PATCH", body: expect.stringContaining('"workTimeFrame":{"weeklyMinutes":1815,"windows":[{"weekday":1,"startMinuteOfDay":480,"endMinuteOfDay":840}]}'),
    }));
  });

  it("vereinheitlicht nur Gruppen und Vorlagen und erhält persönliche Profileinträge", async () => {
    profileOverride = {
      "person-1": { version: 1, groupIds: [], templateIds: [], confirmed: [{ ref: { kind: "process", id: "process-1" }, sourceIds: ["old"] }], excluded: [{ kind: "block", id: "block-1" }], added: [{ kind: "block", id: "block-2" }] },
      "person-2": { version: 1, groupIds: ["desk"], templateIds: [], confirmed: [], excluded: [], added: [] },
    };
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<OrganizationSettingsClient />));
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try {
      await act(async () => select(container.querySelector<HTMLSelectElement>('select[name="bulkProfilePeople"]')!, "person-1"));
      const people = container.querySelector<HTMLSelectElement>('select[name="bulkProfilePeople"]')!;
      await act(async () => {
        people.options[0].selected = true;
        people.options[1].selected = true;
        people.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await act(async () => select(container.querySelector<HTMLSelectElement>('select[name="bulkProfileGroups"]')!, "labor"));
      await act(async () => select(container.querySelector<HTMLSelectElement>('select[name="bulkProfileTemplates"]')!, "template-1"));
      expect(container.textContent).toContain("Standardbasis weicht ab und wird ersetzt.");
      const apply = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Gemeinsame Basis übernehmen")!;
      await act(async () => apply.click());
    } finally { confirm.mockRestore(); }
    const writes = fetchMock.mock.calls.filter(([path, options]) => path.includes("task-profile") && options.method === "PATCH");
    expect(writes).toHaveLength(2);
    for (const [, options] of writes) expect(JSON.parse(options.body)).toMatchObject({ groupIds: ["labor"], templateIds: ["template-1"] });
    expect(JSON.parse(writes[0][1].body)).toMatchObject({ confirmed: [{ ref: { kind: "process", id: "process-1" }, sourceIds: ["old"] }], excluded: [{ kind: "block", id: "block-1" }], added: [{ kind: "block", id: "block-2" }] });
    expect(container.textContent).toContain("Standardbasis für 2 Personen gespeichert.");
  });

  it("meldet einen Netzwerkfehler pro Person und fährt mit den übrigen Profilen fort", async () => {
    const originalImplementation = fetchMock.getMockImplementation()!;
    let failAlex = true;
    fetchMock.mockImplementation(async (path, options) => {
      if (failAlex && path.endsWith("/task-profile/person-1")) throw new Error("network unavailable");
      return originalImplementation(path, options);
    });
    const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
    try {
      const people = container.querySelector<HTMLSelectElement>('select[name="bulkProfilePeople"]')!;
      await act(async () => {
        people.options[0].selected = true;
        people.options[1].selected = true;
        people.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await act(async () => select(container.querySelector<HTMLSelectElement>('select[name="bulkProfileGroups"]')!, "labor"));
      const apply = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Gemeinsame Basis übernehmen")!;
      await act(async () => apply.click());
      expect(profileOverride["person-2"]).toMatchObject({ groupIds: ["labor"] });
      expect(container.textContent).toContain("Standardbasis für 1 von 2 Personen gespeichert. Nicht gespeichert: Alex.");
      expect(container.textContent).toContain("Robin: Standardbasis bereits gleich.");
      failAlex = false;
      await act(async () => apply.click());
    } finally { confirm.mockRestore(); }
    expect(profileOverride["person-1"]).toMatchObject({ groupIds: ["labor"] });
    expect(fetchMock.mock.calls.filter(([path]) => path.endsWith("/task-profile/person-2"))).toHaveLength(1);
  });

  it("sendet eine neue Mindestbesetzungsregel mit ihren Referenzen", async () => {
    const section = container.querySelector<HTMLElement>('[aria-labelledby="organization-rules-heading"]')!;
    const form = section.querySelector("form")!;
    const selects = form.querySelectorAll("select");
    await act(async () => select(selects[1], "block:block-1"));
    await act(async () => select(selects[2], "area:area-1"));
    await act(async () => form.requestSubmit());
    const createCall = fetchMock.mock.calls.find(([path, options]) => path === "/api/practice/organization" && options.method === "POST");
    expect(JSON.parse(createCall![1].body)).toMatchObject({
      kind: "rule", isActive: true,
      definition: { type: "minimum_count", trigger: { kind: "block", id: "block-1" }, target: { kind: "area", id: "area-1" }, triggerCount: 1, requiredCount: 1 },
    });
  });

  it("zeigt bestehende archivierte Referenzen markiert und lässt sie zur Deaktivierung unverändert", async () => {
    const definition: OrganizationRuleDefinition = { type: "prerequisite_check", instruction: "Alte Prozessreferenz", scope: { kind: "process", id: "old-process" } };
    ruleOverride = [
      { id: "rule-area", is_active: true, definition: { type: "minimum_count", trigger: { kind: "area", id: "area-archived" }, triggerCount: 1, target: { kind: "group", id: "group-archived" }, requiredCount: 1, startMinuteOfDay: null, endMinuteOfDay: null } },
      { id: "rule-library", is_active: true, definition: { type: "minimum_count", trigger: { kind: "block", id: "block-archived" }, triggerCount: 1, target: { kind: "area", id: "area-1" }, requiredCount: 1, startMinuteOfDay: null, endMinuteOfDay: null } },
      { id: "rule-old-process", is_active: true, definition },
    ];
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<OrganizationSettingsClient />));

    const section = container.querySelector<HTMLElement>('[aria-labelledby="organization-rules-heading"]')!;
    const options = Array.from(section.querySelectorAll("option"));
    expect(options.find((option) => option.value === "area:area-archived")).toMatchObject({ disabled: true, textContent: expect.stringContaining("archiviert") });
    expect(options.find((option) => option.value === "group:group-archived")).toMatchObject({ disabled: true, textContent: expect.stringContaining("archiviert") });
    expect(options.find((option) => option.value === "block:block-archived")).toMatchObject({ disabled: true, textContent: expect.stringContaining("Archiviert") });
    expect(options.find((option) => option.value === "process:old-process")).toMatchObject({ disabled: true, textContent: expect.stringContaining("Ersetzt") });

    const details = Array.from(section.querySelectorAll("details")).find((entry) => entry.textContent?.includes("Alte Prozessreferenz"))!;
    const form = details.querySelector("form")!;
    await act(async () => form.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    const updateCall = fetchMock.mock.calls.find(([path, options]) => path === "/api/practice/organization/rule/rule-old-process" && options.method === "PATCH");
    expect(JSON.parse(updateCall![1].body)).toMatchObject({ isActive: false, definition: { scope: { kind: "process", id: "old-process" } } });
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

  it("speichert Zusatzeignung für eine offene Standardaufgabe und zeigt sie nach erneutem Öffnen getrennt an", async () => {
    const { form } = await openTaskProfile();
    const template = [...form.querySelectorAll("label")].find((label) => label.textContent?.includes("MFA-Vorlage"))!;
    await act(async () => template.querySelector("input")!.click());
    const [, source] = form.querySelectorAll("select");
    expect(source.querySelector<HTMLOptionElement>('option[value="block:block-1"]')?.disabled).toBe(false);
    await act(async () => select(source, "block:block-1"));
    await act(async () => [...form.querySelectorAll("button")].find((button) => button.textContent === "Inhalt hinzufügen")!.click());
    await act(async () => form.requestSubmit());
    expect(profileOverride["person-1"]).toMatchObject({ added: [{ kind: "block", id: "block-1" }], confirmed: [] });

    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<OrganizationSettingsClient />));
    const reopened = (await openTaskProfile()).form;
    expect(reopened.textContent).toContain("Eignung für Zusatzaufgaben");
    expect(reopened.textContent).toContain("Eignung als Zusatzaufgabe hinterlegt");
    expect(reopened.textContent).toContain("Zu prüfen (3)");
    expect(reopened.textContent).not.toContain("Übernommene Standardaufgaben");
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
    const monday = Array.from(form.querySelectorAll("label")).find((label) => label.textContent?.trim() === "Montag")!.querySelector<HTMLInputElement>("input")!;
    const assigned = Array.from(form.querySelectorAll("label")).find((label) => label.textContent?.startsWith("Feste Wunschzuständigkeit"))!.querySelector<HTMLSelectElement>("select")!;
    await act(async () => {
      setInput(title, "Vormittag");
      setInput(draft, "Labor");
      monday.click();
      select(assigned, "person-1");
    });
    const add = Array.from(form.querySelectorAll("button")).find((button) => button.textContent === "Funktionsplatz hinzufügen")!;
    await act(async () => add.click());
    expect(draft.value).toBe("");
    const slot = form.querySelector(".practice-organization-slot")!;
    await act(async () => slot.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    const staffing = [...slot.querySelectorAll("fieldset")].find((item) => item.querySelector("legend")?.textContent === "Personenneutrale Sollbesetzung")!;
    await act(async () => {
      setInput(staffing.querySelector<HTMLInputElement>('input[type="number"]')!, "2");
      const [start, end] = staffing.querySelectorAll<HTMLInputElement>('input[type="time"]');
      setInput(start, "08:00");
      setInput(end, "12:00");
    });
    expect(form.checkValidity()).toBe(true);
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"title":"Labor"'),
    }));
    const body = JSON.parse(fetchMock.mock.calls.find(([path, options]) => path === "/api/practice/organization" && options.method === "POST")[1].body);
    expect(body.structure).toMatchObject({ version: 3, standardWeekdays: [1], ungroupedFunctions: [{ assignedPersonId: "person-1", suggestedPersonId: null,
      staffingRequirement: { count: 2, startMinuteOfDay: 480, endMinuteOfDay: 720 } }] });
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
