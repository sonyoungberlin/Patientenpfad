/** @jest-environment jsdom */

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import OrganizationPlanTeamShare from "@/components/office/OrganizationPlanTeamShare";
import { buildOrganizationPlanTeamView, formatOrganizationTaskTime, type OrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import type { OrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";

it("zeigt eine eindeutig gebundene Gruppenaufgabe nur im passenden Funktionsabschnitt", () => {
  const early = { id: "early", name: "Alex", initials: "A", color: "#456" };
  const late = { id: "late", name: "Sam", initials: "S", color: "#654" };
  const blood = { kind: "process" as const, id: "blood", title: "Blutentnahme", description: null, version: 1, notices: [] };
  const vaccine = { ...blood, id: "vaccine", title: "Impfung" };
  const day = "2026-12-28";
  const snapshot: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: null, ungroupedFunctions: [], groups: [{
    id: "mfa", date: day, name: "MFA", sortOrder: 0, sourceGroupId: null, startMinuteOfDay: 480, endMinuteOfDay: 720,
    areaIds: [], areaNames: [], people: [early, late], note: "", content: [blood, vaccine],
    tasks: [{ id: "blood-task", content: blood, context: "", startMinuteOfDay: 540, endMinuteOfDay: 600, assignedPerson: null, fromPackage: true }],
    functions: [{ id: "lab", title: "Labor", note: "", sortOrder: 0, assignedPerson: null, suggestedPerson: null, content: [blood], assignments: [
      { id: "early-segment", person: early, startMinuteOfDay: 480, endMinuteOfDay: 600 },
      { id: "late-segment", person: late, startMinuteOfDay: 600, endMinuteOfDay: 720 },
    ] }],
  }] };
  const view = buildOrganizationPlanTeamView({ snapshot, sourceSnapshot: null, sourceAvailable: false,
    plan: { id: "plan", title: "MFA", version: 1, start_date: day, end_date: day, updated_at: day } });
  expect(view.members.flatMap(({ tasks }) => tasks).filter(({ title }) => title === blood.title)).toEqual([
    expect.objectContaining({ assignedTo: [early.name], time: "09:00–10:00" }),
  ]);
  expect(view.unassigned).toEqual([expect.objectContaining({ title: vaccine.title })]);
});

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
    expect.objectContaining({ title: "Rückruf", change: "changed", sourceAssignees: [originalPerson.name], processHref: "/practice/catalog/process-1" }),
  ]));
  expect(view.members[0].tasks[0]).not.toHaveProperty("ref");
  expect(view.unassigned).toEqual(expect.arrayContaining([
    expect.objectContaining({ title: "Rückruf delegieren", change: "additional", replacement: true }),
  ]));
  expect(view.alternatives).toEqual([expect.objectContaining({ status: "Übernommen", closure: "Sprechzimmer · 12:00–14:00" })]);
  expect(view.openQuestions).toContain("Schlüsselübergabe klären");
  expect(view.openQuestions).toContain("Eignung noch zu prüfen: Sam · Rückruf.");
  expect(view.openQuestions.join(" ")).not.toContain("Alex");
  const serialized = JSON.stringify(view);
  expect(serialized).not.toContain("VERTRAULICHE");

  const unavailableSource = buildOrganizationPlanTeamView({
    plan: { id: "operational-1", title: "Operativer Montag", version: 4, start_date: "2026-12-28", end_date: "2026-12-28", updated_at: "2026-12-27T18:00:00.000Z" },
    snapshot: snapshot(assignedPerson, true), sourceSnapshot: null, sourceAvailable: false,
  });
  expect(unavailableSource.members[0].tasks[0].change).toBe("unknown");
  expect(unavailableSource.openQuestions).toContain("Der vorgesehene Ausgangsplan ist nicht verfügbar; Änderungen lassen sich nicht mit ihm vergleichen.");
});

it("zeigt bei flexiblen Aufgaben keine geerbten Gruppenzeiten", () => {
  expect(formatOrganizationTaskTime({ flexible: true, startMinuteOfDay: null, endMinuteOfDay: null }, 480, 600)).toBe("");
  expect(formatOrganizationTaskTime({ flexible: true, startMinuteOfDay: 500, endMinuteOfDay: 540 }, 480, 600)).toBe("08:20–09:00");
  expect(formatOrganizationTaskTime({ flexible: false, startMinuteOfDay: null, endMinuteOfDay: null }, 480, 600)).toBe("08:00–10:00");
});

it("prüft Funktionslücken unabhängig von Aufgaben gegen die gespeicherte reguläre Bestätigung", () => {
  const date = "2027-01-04";
  const timeZone = "Europe/Berlin";
  const person = { id: "sam", name: "Sam", initials: "S", color: "#246b8e" };
  const content = { kind: "process" as const, id: "intake", title: "Probenannahme", description: null, version: null, notices: [] };
  const preparation = { ...content, id: "preparation", title: "Laborvorbereitung" };
  const plan = { id: "operational", title: "Woche", version: 1, start_date: date, end_date: "2027-01-10", updated_at: date };
  const shift = { id: "shift", personId: person.id, timeZone, startAt: `${date}T08:00:00Z`, endAt: `${date}T12:00:00Z` };
  const snapshot: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: null, ungroupedFunctions: [],
    taskProfiles: [{ personId: person.id, included: [content, preparation], excluded: [] }], groups: [{ id: "group", name: "MFA", date, sortOrder: 0,
      sourceGroupId: null, startMinuteOfDay: 540, endMinuteOfDay: 780, areaIds: [], areaNames: [], people: [], note: "", content: [], functions: [{
        id: "lab", title: "Labor", sortOrder: 0, note: "", assignedPerson: null, suggestedPerson: null, content: [content, preparation],
        staffingRequirement: { count: 1, startMinuteOfDay: 540, endMinuteOfDay: 780 },
        assignments: [{ id: "assigned", person, startMinuteOfDay: 600, endMinuteOfDay: 780 }],
        tasks: [{ id: "task", content, context: "", startMinuteOfDay: 540, endMinuteOfDay: 600, assignedPerson: person, fromPackage: true }],
      }] }],
  };
  const people = [person, ...Array.from({ length: 12 }, (_, index) => ({ ...person, id: `person-${index}`, name: `Person ${index}` }))];
  const sourceSnapshot: OrganizationPlanSnapshot = { ...snapshot, regularStaffing: { version: 1, sourceWishPlanId: "wish", sourceWishPlanVersion: 1,
    confirmedBy: "owner", confirmedAt: shift.startAt, people, shifts: [shift, ...people.slice(0, 12).map(({ id }) => ({ ...shift, id: `shift-${id}`, personId: id }))], assignments: [],
    source: { id: "source", provider: "TIMEMONKEY", capturedAt: shift.startAt, period: { startDate: date, endDate: plan.end_date, timeZone }, coverageUnproven: true,
      coverage: { sourceKey: "source", people: people.map(({ id }) => ({ personId: id, status: "incomplete" })) } } } };
  const view = buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot, sourceAvailable: true, timeZone });
  expect(view.dutyStatus).toBe("TimeMonkey: Bestätigte Schichtintervalle für 12 von 13 Personen gespeichert. Vollständigkeit des Wochenplans nicht nachgewiesen.");
  expect(view.unprovenWork).toEqual([]);
  expect(view.staffing).toEqual([{ date, functionName: "MFA · Labor", person: "Sam", time: "10:00–13:00" }]);
  expect(view.gaps).toEqual([{ date, functionName: "MFA · Labor", time: "09:00–10:00", missing: 1, unconfirmed: 0 }]);
  expect(view.members[0].tasks[0]).toMatchObject({ title: "Probenannahme", time: "09:00–10:00" });
  const withoutSource = buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot: null, sourceAvailable: false, timeZone });
  expect(withoutSource.dutyStatus).toContain("Kein bestätigter Dienstplanstand gespeichert");
  expect(withoutSource.gaps).toContainEqual({ date, functionName: "MFA · Labor", time: "10:00–13:00", missing: 0, unconfirmed: 1 });
  const withDirectBaseline = buildOrganizationPlanTeamView({ plan: { ...plan, end_date: "2027-01-05" }, snapshot: { ...snapshot,
    workloadBaseline: { baselineVersion: 1, completeness: "complete", capturedAt: shift.startAt,
      source: { id: "calendar", provider: "GOOGLE_CALENDAR" }, period: { startDate: date, endDate: date, timeZone }, intervals: [] } },
    sourceSnapshot, sourceAvailable: true, timeZone });
  expect(withDirectBaseline.dutyStatus).toMatch(/Google Kalender.*nicht vollständig mit diesem Plan/);
});

it("zeigt montags Nour in der Rezeption 17–18 Uhr und lässt 14–17 Uhr offen", () => {
  const date = "2027-01-04";
  const timeZone = "Europe/Berlin";
  const absent = { id: "alex", name: "Alex", initials: "A", color: "#456" };
  const remaining = { id: "nour", name: "Nour", initials: "N", color: "#654" };
  const content = { kind: "block" as const, id: "task-block", title: "Rückruf", description: null, version: 1, notices: [] };
  const plan = { id: "operational", title: "Plan", version: 2, start_date: date, end_date: date, updated_at: date };
  const interval = { personId: remaining.id, personName: remaining.name, startAt: `${date}T16:00:00Z`, endAt: `${date}T17:00:00Z`, timeZone };
  const original: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: { completeness: "complete", baselineVersion: 1,
    capturedAt: interval.startAt, source: { id: "schedule", provider: "TIMEMONKEY" }, period: { startDate: date, endDate: date, timeZone }, intervals: [interval] },
    taskProfiles: [{ personId: remaining.id, included: [content], excluded: [] }], groups: [], ungroupedFunctions: [{
    id: "function", title: "Rezeption", sortOrder: 0, assignedPerson: null, suggestedPerson: null, note: "", content: [content],
    staffingRequirement: { count: 1, startMinuteOfDay: 840, endMinuteOfDay: 1080 },
    assignments: [{ id: "absent-slot", person: absent, startMinuteOfDay: 840, endMinuteOfDay: 1020 },
      { id: "late-slot", person: remaining, startMinuteOfDay: 1020, endMinuteOfDay: 1080 }],
  }] };
  const snapshot = { ...original, ungroupedFunctions: [{ ...original.ungroupedFunctions[0], assignments: original.ungroupedFunctions[0].assignments?.slice(1), tasks: [{ id: "task", content, context: "",
    startMinuteOfDay: null, endMinuteOfDay: null, assignedPerson: null, fromPackage: true as const, excludedAssigneeIds: [absent.id],
  }] }] };
  const view = buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot: original, sourceAvailable: true });
  expect(view.members.map(({ id }) => id)).toEqual([remaining.id]);
  expect(view.unassigned).toEqual([]);
  expect(view.members[0].tasks[0]).toMatchObject({ assignedTo: [remaining.name], change: "changed", coverageNote: "Aufgabenbesetzung offen: 14:00–17:00" });
  expect(view.staffing).toEqual([{ date, functionName: "Rezeption", person: "Nour", time: "17:00–18:00" }]);
  expect(view.gaps).toEqual([{ date, functionName: "Rezeption", time: "14:00–17:00", missing: 1, unconfirmed: 0 }]);
  expect(view.unprovenWork).toEqual([]);
  const [reception] = snapshot.ungroupedFunctions;
  const lateTask = { ...reception.tasks[0], startMinuteOfDay: 1020, endMinuteOfDay: 1080 };
  const onlyLateTask = buildOrganizationPlanTeamView({ plan, snapshot: { ...snapshot, ungroupedFunctions: [{ ...reception, tasks: [lateTask] }] },
    sourceSnapshot: original, sourceAvailable: true });
  expect(onlyLateTask.members[0].tasks[0].coverageNote).toBeUndefined();
  expect(onlyLateTask.gaps).toEqual(view.gaps);
  const partial = buildOrganizationPlanTeamView({ plan, snapshot: { ...snapshot, workloadBaseline: { ...original.workloadBaseline!,
    intervals: [{ ...interval, endAt: `${date}T16:30:00Z` }] } }, sourceSnapshot: original, sourceAvailable: true });
  expect(partial.unprovenWork).toEqual([{ date, person: "Nour", time: "17:30–18:00" }]);
  expect(partial.gaps).toContainEqual({ date, functionName: "Rezeption", time: "17:30–18:00", missing: 0, unconfirmed: 1 });
  expect(view.openQuestions.join(" ")).not.toContain(absent.name);
});

it("klassifiziert Aufgaben pro Person aus der eingefrorenen Baseline, wenn der Quellplan fehlt", () => {
  const alex = { id: "alex", name: "Alex", initials: "A", color: "#456" };
  const sam = { id: "sam", name: "Sam", initials: "S", color: "#654" };
  const regular = { kind: "block" as const, id: "regular", title: "Telefonannahme", description: null, version: 1, notices: [] };
  const moved = { kind: "block" as const, id: "moved", title: "Rückruf", description: null, version: 1, notices: [] };
  const alternative = { kind: "block" as const, id: "alternative", title: "Rückrufdelegation", description: null, version: 1, notices: [] };
  const snapshot: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: null,
    operationalPlan: { sourcePlanId: "deleted-source", assignmentBaseline: { version: 1, assignments: [
      { taskKey: "phone:package:block:regular", personId: sam.id, personName: sam.name, startMinuteOfDay: 480, endMinuteOfDay: 540 },
      { taskKey: "phone:package:block:moved", personId: alex.id, personName: alex.name, startMinuteOfDay: 540, endMinuteOfDay: 600 },
    ] } }, taskProfiles: [{ personId: sam.id, included: [], additional: [moved], excluded: [] }], groups: [],
    ungroupedFunctions: [{ id: "phone", title: "Telefon", sortOrder: 0, assignedPerson: null, suggestedPerson: null, note: "",
      content: [regular, moved], replacements: [{ id: "absence-rule", action: alternative, task: moved, groupId: null, areaId: null,
        absenceResponse: { outcome: "alternative" }, content: alternative, groupName: null, areaName: null }],
      tasks: [
        { id: "regular-task", content: regular, context: "", startMinuteOfDay: 480, endMinuteOfDay: 540, assignedPerson: sam, fromPackage: true },
        { id: "moved-task", content: moved, context: "", startMinuteOfDay: 540, endMinuteOfDay: 600, assignedPerson: sam, fromPackage: true,
          appliedAbsenceResponse: { ruleId: "absence-rule", outcome: "alternative" } },
        { id: "alternative-task", content: alternative, context: "", startMinuteOfDay: null, endMinuteOfDay: null, assignedPerson: null,
          replacementId: "absence-rule", replacesTaskId: "moved-task" },
      ],
    }],
  };
  const view = buildOrganizationPlanTeamView({
    plan: { id: "operational", title: "Vertretung Montag", version: 2, start_date: "2026-12-28", end_date: "2026-12-28", updated_at: "2026-12-28" },
    snapshot, sourceSnapshot: null, sourceAvailable: false,
  });
  const member = view.members.find(({ id }) => id === sam.id)!;
  expect(member.regularTasks.map(({ title }) => title)).toEqual(["Telefonannahme"]);
  expect(member.additionalTasks.map(({ title }) => title)).toEqual(["Rückruf"]);
  expect(member.additionalTasks[0]).toMatchObject({ appliedAbsenceResponse: { outcome: "alternative" } });
  expect(view.sourceAvailable).toBe(false);
  expect(view.openQuestions).not.toContain("Der vorgesehene Ausgangsplan ist nicht verfügbar; Änderungen lassen sich nicht mit ihm vergleichen.");
  expect(view.alternatives).toEqual([expect.objectContaining({ title: "Rückrufdelegation", status: "Aktiviert" })]);
  expect(view.unassigned).toEqual([expect.objectContaining({ title: "Rückrufdelegation", replacement: true })]);
});

it("behält die ärztliche Aufsicht als Prüffrage, nennt die ausgefallene Person aber nicht als Ausführende", async () => {
  const absent = { id: "narin", name: "Narin", initials: "N", color: "#456" };
  const content = { kind: "block" as const, id: "vaccination", title: "Impfung", description: null, version: 1, notices: [] };
  const original: OrganizationPlanSnapshot = { snapshotVersion: 2, workloadBaseline: null, groups: [], taskProfiles: [],
    organizationRules: [{ id: "supervision", definition: { type: "prerequisite_check", instruction: "Impfung nur unter ärztlicher Aufsicht durchführen.",
      scope: { kind: "block", id: content.id } }, referenceLabels: { scope: content.title } }], ungroupedFunctions: [{
      id: "vaccination-function", title: "Impfberatung", sortOrder: 0, assignedPerson: absent, suggestedPerson: null, note: "", content: [content],
      tasks: [{ id: "vaccination-task", content, context: "", startMinuteOfDay: 480, endMinuteOfDay: 540, assignedPerson: absent, fromPackage: true }],
    }] };
  const snapshot: OrganizationPlanSnapshot = { ...original, ungroupedFunctions: [{ ...original.ungroupedFunctions[0], tasks: [{
    ...original.ungroupedFunctions[0].tasks![0], assignedPerson: null, needsReassignment: true, excludedAssigneeIds: [absent.id],
  }] }] };
  const view = buildOrganizationPlanTeamView({
    plan: { id: "operational-vaccination", title: "Impfberatung", version: 2, start_date: "2026-12-28", end_date: "2026-12-28", updated_at: "2026-12-28" },
    snapshot, sourceSnapshot: original, sourceAvailable: true,
  });

  expect(view.unassigned[0].assignedTo).toEqual([]);
  expect(view.openQuestions).toContain("Impfung nur unter ärztlicher Aufsicht durchführen. (Impfung)");
  expect(view.openQuestions.join(" ")).not.toContain("Eignung noch zu prüfen: Narin");

  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(OrganizationPlanTeamShare, { view })));
    const printed = container.querySelector(".organization-team-print-page")?.textContent ?? "";
    expect(printed).toContain("Impfung nur unter ärztlicher Aufsicht durchführen. (Impfung)");
    expect(printed).not.toContain("Eignung noch zu prüfen: Narin");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    delete environment.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("bündelt die Woche, filtert auf einen Tag und druckt bedingte Schritte nur auf Wunsch", async () => {
  const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  const print = jest.spyOn(window, "print").mockImplementation(() => {});
  const writeText = jest.fn().mockResolvedValue(undefined);
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const view: OrganizationPlanTeamView = { id: "operativ+1", title: "Operativer Montag", version: 4, startDate: "2026-12-28", endDate: "2026-12-29",
    savedDate: "2026-12-27", sourceAvailable: true, members: [], unassigned: [], alternatives: [], openQuestions: [],
    staffing: [], gaps: [], unprovenWork: [], dutyStatus: "Kein bestätigter Dienstplanstand gespeichert." };
  const task = { id: "first", title: "Rückruf", processHref: "/practice/catalog/process-1", displayGroup: 1, packageName: "Telefonpaket", date: view.startDate, time: "08:00", areas: [],
    assignedTo: ["Sam"], sourceAssignees: [], change: "unchanged" as const, replacement: false };
  const second = { ...task, id: "second", time: "09:00" };
  const independent = { ...task, id: "independent", displayGroup: 2, time: "10:00", change: "changed" as const };
  const sameChange = { ...independent, id: "same-change", title: "Übergabe", packageName: "Empfang" };
  const laterChange = { ...independent, id: "later-change", time: "11:00" };
  view.members.push({ id: "sam", name: "Sam", tasks: [task, second, independent, sameChange, laterChange], regularTasks: [task, second],
    additionalTasks: [independent, sameChange, laterChange] });
  view.unprovenWork.push({ date: view.startDate, person: "Sam Beispielname", time: "09:00–10:00" });
  view.unassigned.push({ ...task, id: "open", displayGroup: 3, title: "Offene Aufgabe", assignedTo: [] });
  view.unassigned.push({ ...task, id: "conditional", possible: true, title: "Nur bei Bedarf", assignedTo: [] });
  view.staffing.push({ date: view.startDate, functionName: "Telefon", person: "Sam", time: "08:00–09:00" },
    { date: view.endDate, functionName: "Telefon", person: "Sam", time: "08:00–09:00" },
    { date: view.endDate, functionName: "Telefon", person: "Sam", time: "10:00–11:00" });
  view.gaps.push({ date: view.startDate, functionName: "Telefon", time: "09:00–10:00", missing: 1, unconfirmed: 0 });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const button = (text: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === text)!;
  try {
    await act(async () => root.render(createElement(OrganizationPlanTeamShare, { view })));
    expect(container.querySelector(".organization-team-print-page")?.textContent).toContain("Version 4");
    expect(container.querySelector(".organization-team-print-page")?.textContent).toContain("Reguläre Aufgaben");
    expect(container.querySelector(".organization-team-print-page")?.textContent).toContain("Zusätzliche Aufgaben – Operativer Montag");
    expect(container.querySelector(".organization-team-print-page")?.textContent).toContain("Telefonpaket");
    expect(container.querySelector("table thead")?.textContent).toContain("Sollplätze");
    expect(container.querySelector(".organization-team-unassigned thead")?.textContent).toContain("Noch ohne Zuständigkeit");
    const roster = container.querySelector('[aria-label="Funktionsbesetzung"]')!;
    expect(roster.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(roster.querySelector("tbody tr")?.textContent).toMatch(/28\.12.*29\.12.*08:00–09:00/);
    const regular = [...container.querySelectorAll("table")].find((table) => table.tHead?.textContent?.includes("Reguläre Aufgaben"))!;
    expect(regular.querySelector('a[href="/practice/catalog/process-1"]')?.textContent).toBe("Rückruf");
    expect(regular.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(regular.querySelectorAll(".organization-team-occurrence")).toHaveLength(1);
    expect(regular.tBodies[0].textContent).toMatch(/08:00; .*09:00/);
    const changes = container.querySelectorAll(".organization-team-changes tbody tr");
    expect(changes).toHaveLength(2);
    expect(changes[0].textContent).toContain("10:00");
    expect(changes[0].textContent).toContain("Rückruf");
    expect(changes[0].textContent).toContain("Übergabe");
    expect(changes[0].textContent?.match(/Geändert/g)).toHaveLength(1);
    expect(changes[1].textContent).toMatch(/11:00.*Geändert/);
    expect(roster.querySelector("td.organization-team-person")?.textContent).toBe("Sam");
    expect(container.querySelector('[aria-label="Arbeitszeitnachweis fehlt"]')?.textContent).toContain("Sam Beispielname");
    expect(container.querySelector("details")?.open).toBe(false);
    expect(container.querySelector(".organization-team-appendix")).toBeNull();
    await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(container.querySelector(".organization-team-appendix")?.textContent).toContain("Nur bei Bedarf");
    const day = container.querySelector("select")!;
    await act(async () => { day.value = view.endDate; day.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(container.textContent).toContain("Tagesübersicht");
    expect(container.querySelector('[aria-label="Offene Besetzungslücken"]')).toBeNull();
    expect(container.querySelector('[aria-label="Arbeitszeitnachweis fehlt"]')).toBeNull();
    expect(container.querySelector(".organization-team-appendix")).toBeNull();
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