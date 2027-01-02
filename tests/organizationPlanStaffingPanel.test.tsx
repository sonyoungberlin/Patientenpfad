/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlanStaffingPanel from "@/components/office/OrganizationPlanStaffingPanel";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import { createRegularStaffingSnapshot } from "@/lib/office/planning/regularStaffing";

const schedule = {
  status: "incomplete", provider: "TIMEMONKEY", sourceId: "source-1", retrievedAt: "2026-12-29T09:00:00.000Z",
  period: { startDate: "2026-12-28", endDate: "2027-01-03", timeZone: "Europe/Berlin" }, coverageUnproven: true,
  people: [{ id: "person-1", name: "Alex", initials: "A", color: "#246b8e", position: 0, accountId: null }],
  shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z",
    timeZone: "Europe/Berlin", label: null, startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "12:00" }],
} satisfies Parameters<typeof createRegularStaffingSnapshot>[0]["schedule"];

const reception = { kind: "process" as const, id: "reception" };
const vaccination = { kind: "process" as const, id: "vaccination" };
const wishSnapshot: OrganizationPlanSnapshot = {
  snapshotVersion: 2, workloadBaseline: null, groups: [],
  taskProfiles: [{ personId: "person-1", included: [reception], excluded: [vaccination, { kind: "process", id: "labor" }] }],
  ungroupedFunctions: [
    { id: "function-1", title: "Empfang", sortOrder: 0, assignedPerson: null, suggestedPerson: null, note: "",
      content: [{ ...reception, title: "Empfang", description: null, version: null, notices: [] },
        { ...vaccination, title: "Impfung", description: null, version: null, notices: [] }] },
    { id: "function-2", title: "Labor", sortOrder: 1, assignedPerson: null, suggestedPerson: null, note: "",
      content: [{ kind: "process", id: "labor", title: "Labor", description: null, version: null, notices: [] }] },
    { id: "function-3", title: "Unklar", sortOrder: 2, assignedPerson: null, suggestedPerson: null, note: "", content: [] },
  ],
};

it("weist TimeMonkey-Zeiten manuell zu, teilt eine Schicht und speichert erst nach Bestätigung", async () => {
  const originalFetch = global.fetch;
  const saved = jest.fn();
  global.fetch = jest.fn(async (_input: string | URL | Request, init?: RequestInit) => init?.method === "POST"
    ? ({ ok: true, json: async () => ({ ok: true, plan: { id: "staffing-1", version: 1 } }) } as Response)
    : ({ ok: true, json: async () => ({ ok: true, data: schedule }) } as Response));
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === label)!;
  const choose = async (select: HTMLSelectElement, value: string) => act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  try {
    await act(async () => root.render(createElement(OrganizationPlanStaffingPanel, {
      sourceWish: { id: "wish-1", version: 3, title: "Wunschorganisation", startDate: "2026-12-28", snapshot: wishSnapshot },
      people: schedule.people, canEdit: true, onClose: jest.fn(), onSaved: saved,
    })));
    await act(async () => button("TimeMonkey-Woche abrufen").click());
    expect(container.querySelector("select")?.value).toBe("");

    const initialSelect = container.querySelector("select")!;
    expect([...initialSelect.options].map(({ value }) => value)).toEqual(["", "function-1"]);
    expect(initialSelect.options[1].textContent).toContain("nicht für Impfung");
    expect(container.textContent).toContain("Unklar: Eignung unbekannt");
    await choose(initialSelect, "function-1");
    expect(container.textContent).toContain("Persönlich ausgeschlossen: Impfung");
    await act(async () => button("Aufteilen").click());
    const selects = [...container.querySelectorAll("select")];
    expect(selects).toHaveLength(2);
    expect(selects.map(({ value }) => value)).toEqual(["function-1", ""]);
    await choose(selects[1], "function-1");

    const confirmation = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => confirmation.click());
    await act(async () => button("Reguläre Besetzung separat speichern").click());

    const post = (global.fetch as jest.Mock).mock.calls.find(([, init]) => init?.method === "POST");
    expect(post).toBeDefined();
    const body = JSON.parse(post![1].body as string);
    expect(body).toMatchObject({ regularStaffingFromId: "wish-1", weekStart: "2026-12-28", confirmed: true });
    expect(body.assignments).toHaveLength(2);
    expect(body.assignments.map(({ functionId }: { functionId: string }) => functionId)).toEqual(["function-1", "function-1"]);
    expect(body.assignments[0].endAt).toBe(body.assignments[1].startAt);
    expect(createRegularStaffingSnapshot({ wishPlanId: "wish-1", wishPlanVersion: 3, confirmedBy: "owner-1", schedule,
      assignments: body.assignments, functionIds: new Set(["function-1"]), plan: wishSnapshot })?.assignments).toHaveLength(2);
    expect(saved).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    global.fetch = originalFetch;
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("bietet USERn gespeicherte Besetzungen nur lesend an", async () => {
  const regularStaffing = createRegularStaffingSnapshot({ wishPlanId: "wish-1", wishPlanVersion: 3, confirmedBy: "owner-1",
    schedule, assignments: [], functionIds: new Set() })!;
  const snapshot = { ...wishSnapshot, regularStaffing };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => root.render(createElement(OrganizationPlanStaffingPanel, {
      savedPlan: { id: "staffing-1", version: 1, title: "Grundbesetzung", start_date: "2026-12-28", end_date: "2027-01-03", snapshot },
      people: schedule.people, canEdit: false, onClose: jest.fn(), onSaved: jest.fn(),
    })));
    expect(container.textContent).toContain("Aktuellen Dienstplan abgleichen");
    expect([...container.querySelectorAll("button")].map(({ textContent }) => textContent)).not.toContain("Besetzung bearbeiten");
    expect([...container.querySelectorAll("button")].map(({ textContent }) => textContent)).not.toContain("Grundbesetzung auf diese Woche kopieren");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});