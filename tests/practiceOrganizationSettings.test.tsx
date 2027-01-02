/** @jest-environment jsdom */

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { organizationContentLabel } from "@/components/practice/OrganizationContentPicker";
import OrganizationSettingsClient from "@/components/practice/OrganizationSettingsClient";
import EmployeeTaskPackages from "@/components/practice/EmployeeTaskPackages";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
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
    { id: "process-1", kind: "process", title: "Vorbereitung", version: 2, selectable: true, availableForPlan: true, notices: [] },
    { id: "process-2", kind: "process", title: "Material prüfen", version: 1, selectable: true, notices: [] },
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

  async function openSection(label: string) {
    await act(async () => [...container.querySelectorAll<HTMLButtonElement>("nav button")].find((button) => button.textContent === label)!.click());
  }

  async function selectEmployee() {
    await act(async () => select(container.querySelector<HTMLSelectElement>("section[aria-labelledby=planning-people-heading] select")!, "person-1"));
  }

  it("stellt einen Zweig wieder her, ohne gemeinsam genutzte oder einzeln abgewählte Tätigkeiten umzuschalten", async () => {
    const chain = { kind: "chain" as const, id: "chain-v2" };
    const steps = ["start", "video", "vor-ort", "abschluss"].map((id) => ({ id, title: id, processId: `pin-${id}`, version: 1, standards: [] }));
    const item: OrganizationLibraryItem = { ...chain, title: "Sprechstunde", description: null, selectable: true, availableForPlan: true, notices: [], steps,
      chainDefinition: { startStepId: "start", steps: steps.map(({ id, processId }) => ({ id, catalogEntryId: processId })), transitions: [
        { id: "choice", fromStepId: "start", kind: "QUESTION", question: { prompt: "Termin", answers: [
          { id: "video-exit", label: "Videozweig", targetStepId: "video" }, { id: "office-exit", label: "Vor Ort", targetStepId: "vor-ort" },
        ] } }, { id: "video-join", fromStepId: "video", kind: "DIRECT", targetStepId: "abschluss" },
        { id: "office-join", fromStepId: "vor-ort", kind: "DIRECT", targetStepId: "abschluss" },
        { id: "end", fromStepId: "abschluss", kind: "DIRECT", targetStepId: null },
      ] } };
    function Profile() {
      const [profile, setProfile] = useState<TaskProfile>({ version: 2, groupIds: ["package"], templateIds: [], confirmed: [], excluded: [], added: [] });
      return <EmployeeTaskPackages profile={profile} packages={[{ id: "package", name: "Paket", archived_at: null, content_refs: [chain] }]}
        library={[item]} disabled={false} onChange={setProfile} />;
    }
    await act(async () => root.render(<Profile />));
    const checkbox = (text: string) => [...container.querySelectorAll("label")].find((label) => label.textContent?.trim().startsWith(text))!.querySelector("input")!;
    await act(async () => checkbox("video").click());
    await act(async () => checkbox("Videozweig").click());
    expect(checkbox("video").disabled).toBe(true);
    expect(checkbox("abschluss").checked).toBe(true);
    await act(async () => checkbox("Videozweig").click());
    expect(checkbox("video").disabled).toBe(false);
    expect(checkbox("video").checked).toBe(false);
    await act(async () => checkbox("video").click());
    expect(checkbox("video").checked).toBe(true);
  });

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
    await openSection("Aufgabenpakete");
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
    await selectEmployee();
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=planning-people-heading] form")!;
    const areas = form.querySelector<HTMLSelectElement>("select[name=areaIds]")!;
    await act(async () => select(areas, "area-1"));
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization/person/person-1", expect.objectContaining({
      method: "PATCH", body: expect.stringContaining('"areaIds":["area-1"]'),
    }));
  });

  it("sendet den optionalen Arbeitszeitrahmen mit Wochentag und Zeitfenster", async () => {
    await selectEmployee();
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=planning-people-heading] form")!;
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

  it("öffnet vier getrennte Bearbeitungsbereiche", async () => {
    expect([...container.querySelectorAll("nav button")].map((button) => button.textContent)).toEqual([
      "Aufgabenpakete", "Mitarbeiter", "Schichtplanung", "Ausfallregelungen",
    ]);
    expect(container.querySelector('[aria-label="Neuen Mitarbeiter einrichten"]')).not.toBeNull();
    await openSection("Schichtplanung");
    expect(container.querySelector(".practice-organization-template-editor")).not.toBeNull();
    expect(container.querySelector('[aria-label="Neuen Mitarbeiter einrichten"]')).toBeNull();
    expect(container.textContent).not.toContain("Ersatz je Schichtfunktion");
    await openSection("Ausfallregelungen");
    expect(container.textContent).toContain("Ersatz je Schichtfunktion");
    expect(container.textContent).not.toContain("Sollbesetzung hinterlegen");
  });

  it("sendet eine neue Mindestbesetzungsregel mit ihren Referenzen", async () => {
    await openSection("Schichtplanung");
    const section = container.querySelector<HTMLElement>('[aria-labelledby="organization-rules-heading"]')!;
    const form = section.querySelector("form")!;
    const selects = form.querySelectorAll("select");
    await act(async () => select(selects[1], "process:process-1"));
    await act(async () => select(selects[2], "area:area-1"));
    await act(async () => form.requestSubmit());
    const createCall = fetchMock.mock.calls.find(([path, options]) => path === "/api/practice/organization" && options.method === "POST");
    expect(JSON.parse(createCall![1].body)).toMatchObject({
      kind: "rule", isActive: true,
      definition: { type: "minimum_count", trigger: { kind: "process", id: "process-1" }, target: { kind: "area", id: "area-1" }, triggerCount: 1, requiredCount: 1 },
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

    await openSection("Schichtplanung");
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

  it("richtet einen Mitarbeiter mit zwei Paketen, Abwahl und Ergänzung in einem Schritt ein", async () => {
    const form = container.querySelector<HTMLFormElement>('[aria-label="Neuen Mitarbeiter einrichten"]')!;
    const [labor, desk] = form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    await act(async () => labor.click());
    await act(async () => desk.click());
    expect(form.textContent).toContain("Aus Paket: Laborteam, Anmeldung");
    await act(async () => form.querySelector<HTMLInputElement>('li input[type="checkbox"]')!.click());
    expect(form.textContent).toContain("Persönlich abgewählt");
    await act(async () => select(form.querySelector("select")!, "process:process-2"));
    await act(async () => [...form.querySelectorAll("button")].find((button) => button.textContent === "Inhalt hinzufügen")!.click());
    expect(form.textContent).toContain("Material prüfen");
    await act(async () => setInput(form.querySelector<HTMLInputElement>('[name="name"]')!, "Sam"));
    await act(async () => form.requestSubmit());
    const [, options] = fetchMock.mock.calls.find(([, entry]) => entry.method === "POST")!;
    expect(JSON.parse(options.body)).toMatchObject({ kind: "person", name: "Sam", taskProfile: {
      version: 2, groupIds: ["labor", "desk"], excluded: [{ kind: "process", id: "process-1" }], added: [{ kind: "process", id: "process-2" }],
    } });
  });

  it("speichert eine Vorlage nach Hinzufügen eines Funktionsplatzes trotz leerem Entwurfsfeld", async () => {
    await openSection("Schichtplanung");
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

  it("speichert konkrete Aufgaben aus dem Paket am gruppierten Funktionsplatz", async () => {
    await openSection("Schichtplanung");
    const form = container.querySelector<HTMLFormElement>(".practice-organization-template-editor")!;
    const labelByText = (text: string) => Array.from(form.querySelectorAll("label")).find((label) => label.textContent?.trim() === text)!;
    await act(async () => {
      setInput(form.querySelector<HTMLInputElement>("input[name=title]")!, "Laborwoche");
      labelByText("Laborteam").querySelector<HTMLInputElement>("input")!.click();
      setInput(labelByText("Funktionsplatz").querySelector<HTMLInputElement>("input")!, "Labor");
    });
    const target = Array.from(form.querySelectorAll("select")).find((source) => Array.from(source.options).some((option) => option.value === "labor"))!;
    await act(async () => select(target, "labor"));
    const button = (parent: Element, text: string) => Array.from(parent.querySelectorAll("button")).find((item) => item.textContent === text)!;
    await act(async () => button(form, "Funktionsplatz hinzufügen").click());
    const picker = form.querySelector(".practice-organization-slot .practice-organization-content")!;
    const source = picker.querySelector("select")!;
    expect(Array.from(source.options, (option) => option.value)).toEqual(["", "process:process-1"]);
    await act(async () => select(source, "process:process-1"));
    await act(async () => button(picker, "Inhalt hinzufügen").click());
    await act(async () => form.requestSubmit());
    const [, options] = fetchMock.mock.calls.find(([path, options]) => path === "/api/practice/organization" && options.method === "POST")!;
    expect(JSON.parse(options.body).structure.groups).toEqual([expect.objectContaining({ groupId: "labor", functions: [expect.objectContaining({
      title: "Labor", selectedContent: [{ kind: "process", id: "process-1" }],
    })] })]);
  });

  it("filtert verfügbare Quellen und sendet die geänderte Reihenfolge ohne entfernten Inhalt", async () => {
    await openSection("Aufgabenpakete");
    const form = container.querySelector<HTMLFormElement>("section[aria-labelledby=organization-groups-heading] form")!;
    const picker = form.querySelector(".practice-organization-content")!;
    const source = picker.querySelector("select")!;
    const add = () => Array.from(picker.querySelectorAll("button")).find((button) => button.textContent === "Inhalt hinzufügen")!;
    expect(Array.from(source.options).map((option) => option.value)).toEqual(["", "process:process-1", "process:process-2"]);
    await act(async () => select(source, "process:process-1"));
    await act(async () => add().click());
    await act(async () => select(source, "process:process-2"));
    await act(async () => add().click());
    await act(async () => picker.querySelector<HTMLButtonElement>('button[aria-label="Material prüfen nach oben"]')!.click());
    expect(picker.querySelector("ol > li:first-child summary")?.textContent).toContain("Material prüfen");
    await act(async () => picker.querySelector<HTMLButtonElement>('button[aria-label="Vorbereitung aus Zuordnung entfernen"]')!.click());
    await act(async () => setInput(form.querySelector<HTMLInputElement>("input[name=name]")!, "Vormittag"));
    await act(async () => form.requestSubmit());
    expect(fetchMock).toHaveBeenCalledWith("/api/practice/organization", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"content":[{"kind":"process","id":"process-2"}]'),
    }));
  });
});
