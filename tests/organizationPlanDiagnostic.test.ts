/** @jest-environment jsdom */

import { beginPlanDiagnostic, diagnosticKey, maxDiagnosticEntries, readPlanDiagnostic } from "@/lib/office/planning/organizationPlanDiagnostic";

afterEach(() => localStorage.clear());

it("recovers an unfinished phase from storage without the editor instance", () => {
  const run = beginPlanDiagnostic(localStorage);
  run.start("snapshot_draft")?.();
  run.start("editor_render");
  expect(readPlanDiagnostic(localStorage)?.entries.map(([phase, event]) => [phase, event])).toEqual([
    ["snapshot_draft", "start"], ["snapshot_draft", "end"], ["editor_render", "start"],
  ]);
});

it("bounds repeated render writes and retains room for later phases", () => {
  const run = beginPlanDiagnostic(localStorage);
  for (let index = 0; index < 10_000; index++) run.start("editor_render")?.();
  run.value("editor_commit", 1);
  const entries = readPlanDiagnostic(localStorage)!.entries;
  expect(entries).toHaveLength(14);
  expect(entries.filter(([, event]) => event === "limit")).toHaveLength(1);
  expect(entries.at(-1)?.[0]).toBe("editor_commit");
  expect(entries.length).toBeLessThan(maxDiagnosticEntries);
});

it("discards expired reports", () => {
  localStorage.setItem(diagnosticKey, JSON.stringify({ startedAt: Date.now() - 86_400_000, entries: [] }));
  expect(readPlanDiagnostic(localStorage)).toBeNull();
  expect(localStorage.getItem(diagnosticKey)).toBeNull();
});