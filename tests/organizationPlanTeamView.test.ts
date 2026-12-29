/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlanTeamShare from "@/components/office/OrganizationPlanTeamShare";
import { buildOrganizationPlanTeamView, type OrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";

it("zeigt operative Änderungen, Ersatzhandlungen, Schließungen und offene Fragen ohne interne Notizen", () => {
  const originalPerson = { id: "person-1", name: "Alex", initials: "A", color: "#456" };
  const assignedPerson = { id: "person-2", name: "Sam", initials: "S", color: "#654" };
  const taskContent = { kind: "process" as const, id: "process-1", title: "Rückruf", description: null, version: 1, notices: [] };
  const replacementContent = { kind: "block" as const, id: "block-1", title: "Rückruf delegieren", description: null, version: 1, notices: [] };
  const rule = { id: "rule-1", action: replacementContent, task: taskContent, groupId: null, areaId: null, groupName: "Telefonteam",
    areaName: "Sprechzimmer", content: replacementContent, closure: { areaId: "area-1", startMinuteOfDay: 720, endMinuteOfDay: 840 },
    closureAreaName: "Sprechzimmer" };
  const packageSnapshot = (person: typeof originalPerson, operational: boolean) => ({
    id: "function-1", title: "Telefon", sortOrder: 0, assignedPerson: person, suggestedPerson: null, note: "VERTRAULICHE FUNKTIONSNOTIZ",
    content: [taskContent], replacements: [rule], ...(operational ? { tasks: [
      { id: "task-1", content: taskContent, context: "VERTRAULICHER KONTEXT", startMinuteOfDay: 480, endMinuteOfDay: 540,
        assignedPerson, fromPackage: true as const },
      { id: "replacement-task", content: replacementContent, context: "VERTRAULICHER KONTEXT", startMinuteOfDay: null, endMinuteOfDay: null,
        assignedPerson: null, replacementId: rule.id, replacesTaskId: "task-1" },
    ] } : {}),
  });
  const snapshot = (person: typeof originalPerson, operational: boolean) => ({
    snapshotVersion: 2 as const, workloadBaseline: null, taskProfiles: [],
    organizationRules: [{ id: "manual-question", definition: { type: "prerequisite_check" as const,
      instruction: "Schlüsselübergabe klären", scope: null }, referenceLabels: { scope: null } }],
    groups: [{ id: "group-1", sourceGroupId: null, date: "2026-12-28", name: "Empfang", sortOrder: 0,
      startMinuteOfDay: 480, endMinuteOfDay: 600, areaIds: ["area-1"], areaNames: ["Sprechzimmer"], people: [person], note: "VERTRAULICHE GRUPPENNOTIZ",
      content: [], functions: [packageSnapshot(person, operational)] }],
    ungroupedFunctions: [],
  }) as unknown as OrganizationPlanSnapshot;
  const view = buildOrganizationPlanTeamView({
    plan: { id: "operational-1", title: "Operativer Montag", version: 4, start_date: "2026-12-28", end_date: "2026-12-28", updated_at: "2026-12-27T18:00:00.000Z" },
    snapshot: snapshot(assignedPerson, true), sourceSnapshot: snapshot(originalPerson, false), sourceAvailable: true,
  });

  expect(view.version).toBe(4);
  expect(view.members.find(({ id }) => id === assignedPerson.id)?.tasks).toEqual(expect.arrayContaining([
    expect.objectContaining({ title: "Rückruf", change: "changed", sourceAssignees: [originalPerson.name] }),
  ]));
  expect(view.members[0].tasks[0]).not.toHaveProperty("ref");
  expect(view.unassigned).toEqual(expect.arrayContaining([
    expect.objectContaining({ title: "Rückruf delegieren", change: "additional", replacement: true }),
  ]));
  expect(view.alternatives).toEqual([expect.objectContaining({ status: "Übernommen", closure: "Sprechzimmer · 12:00–14:00" })]);
  expect(view.openQuestions).toContain("Schlüsselübergabe klären");
  const serialized = JSON.stringify(view);
  expect(serialized).not.toContain("VERTRAULICHE");

  const unavailableSource = buildOrganizationPlanTeamView({
    plan: { id: "operational-1", title: "Operativer Montag", version: 4, start_date: "2026-12-28", end_date: "2026-12-28", updated_at: "2026-12-27T18:00:00.000Z" },
    snapshot: snapshot(assignedPerson, true), sourceSnapshot: null, sourceAvailable: false,
  });
  expect(unavailableSource.members[0].tasks[0].change).toBe("unknown");
  expect(unavailableSource.openQuestions).toContain("Der vorgesehene Ausgangsplan ist nicht verfügbar; Änderungen lassen sich nicht mit ihm vergleichen.");
});

it("druckt den gespeicherten Teamstand und kopiert nur den praxisinternen Link", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const print = jest.spyOn(window, "print").mockImplementation(() => {});
  const writeText = jest.fn().mockResolvedValue(undefined);
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const view: OrganizationPlanTeamView = { id: "operativ+1", title: "Operativer Montag", version: 4, startDate: "2026-12-28", endDate: "2026-12-28",
    savedDate: "2026-12-27", sourceAvailable: true, members: [], unassigned: [], alternatives: [], openQuestions: [] };
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const button = (text: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === text)!;
  try {
    await act(async () => root.render(createElement(OrganizationPlanTeamShare, { view })));
    expect(container.querySelector(".organization-team-print-page")?.textContent).toContain("Version 4");
    await act(async () => button("Drucken / PDF").click());
    expect(print).toHaveBeenCalledTimes(1);
    await act(async () => button("Link kopieren").click());
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/office/organization-plans/operativ%2B1/team`);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    print.mockRestore();
    if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});