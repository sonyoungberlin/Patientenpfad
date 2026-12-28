/** @jest-environment jsdom */

import { armPlanDiagnostic, diagnosticKey, maxDiagnosticEntries, readPlanDiagnostic } from "@/lib/office/planning/organizationPlanDiagnostic";

afterEach(() => localStorage.clear());

it("recovers an unfinished phase from storage without the editor instance", () => {
  const armed = armPlanDiagnostic(localStorage);
  armed.markSelection(true);
  const run = armed.begin()!;
  run.start("snapshot_draft")?.();
  run.start("editor_render");
  expect(readPlanDiagnostic(localStorage)?.entries.map(([phase, event]) => [phase, event])).toEqual([
    ["activation", "start"], ["selection_handler", "value"],
    ["snapshot_draft", "start"], ["snapshot_draft", "end"], ["editor_render", "start"],
  ]);
});

it("bounds repeated render writes and retains room for later phases", () => {
  const run = armPlanDiagnostic(localStorage).begin()!;
  for (let index = 0; index < 10_000; index++) run.start("editor_render")?.();
  run.value("editor_commit", 1);
  const entries = readPlanDiagnostic(localStorage)!.entries;
  expect(entries).toHaveLength(15);
  expect(entries.filter(([, event]) => event === "limit")).toHaveLength(1);
  expect(entries.at(-1)?.[0]).toBe("editor_commit");
  expect(entries.length).toBeLessThan(maxDiagnosticEntries);
});

it("does not confirm activation if the stored marker cannot be read back", () => {
  const read = jest.spyOn(Storage.prototype, "getItem").mockReturnValue(null);
  try { expect(() => armPlanDiagnostic(localStorage)).toThrow("Diagnostic activation could not be verified"); }
  finally { read.mockRestore(); }
});

it("discards expired reports", () => {
  localStorage.setItem(diagnosticKey, JSON.stringify({ startedAt: Date.now() - 86_400_000, entries: [] }));
  expect(readPlanDiagnostic(localStorage)).toBeNull();
  expect(localStorage.getItem(diagnosticKey)).toBeNull();
});