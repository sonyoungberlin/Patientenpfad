/**
 * @jest-environment jsdom
 */

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import InternalDocumentationLauncherForm from "@/components/InternalDocumentationLauncherForm";
import type { PracticeDocumentationBlockSummary } from "@/lib/practice/documentationBlocks";
import type { PracticeDocumentationTemplate } from "@/lib/practice/documentationTemplates";

const mockFetch = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: mockFetch });

const availableBlocks: PracticeDocumentationBlockSummary[] = [
  { id: "practice_block_anamnese", title: "Anamnese", blockType: "text", allowedTemplateCategories: ["documentation"], outputVariantStatuses: { facharztbrief: "configured", patientenbrief: "missing" } },
  { id: "practice_block_blutdruck", title: "Blutdruck", blockType: "measurement", allowedTemplateCategories: ["documentation", "profile"], outputVariantStatuses: { facharztbrief: "disabled", patientenbrief: "configured" } },
  { id: "practice_block_hinweis", title: "Hinweis", blockType: "hint", allowedTemplateCategories: ["profile"] },
  { id: "practice_block_plan", title: "Behandlungsplan", blockType: "paragraph", allowedTemplateCategories: ["documentation"], outputVariantStatuses: { facharztbrief: "missing", patientenbrief: "disabled" } },
];
const practiceTemplate: PracticeDocumentationTemplate = {
  id: "practice-template",
  name: "Praxisvorlage",
  category: "documentation",
  outputFormat: "formell",
  outputVariantIds: ["facharztbrief", "patientenbrief"],
  documentTitleOption: "stellungnahme",
  blockLayout: [
    { blockId: "practice_block_anamnese", section: 2, order: 0 },
    { blockId: "practice_block_blutdruck", section: 3, order: 0 },
  ],
};
const addOnTemplate: PracticeDocumentationTemplate = {
  id: "add-on-template",
  name: "Zusatzvorlage",
  category: "documentation",
  outputFormat: "informell",
  outputVariantIds: ["krankenblatt"],
  documentTitleOption: "arztbrief",
  blockLayout: [
    { blockId: "practice_block_blutdruck", section: 1, order: 0 },
    { blockId: "practice_block_plan", section: 2, order: 2 },
  ],
};
const profileTemplate: PracticeDocumentationTemplate = {
  id: "profile-template",
  name: "Versorgungsstelle",
  category: "profile",
  outputFormat: "informell",
  outputVariantIds: [],
  documentTitleOption: "steckbrief",
  blockLayout: [{ blockId: "practice_block_hinweis", section: 1, order: 0 }],
};

function change(element: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

async function renderLauncher() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(
    <InternalDocumentationLauncherForm
      endpoint="/api/internal-documentation"
      availableBlocks={availableBlocks}
      practiceTemplates={[practiceTemplate, addOnTemplate, profileTemplate]}
    />,
  ));
  return { container, root };
}

async function completeReference(container: HTMLElement) {
  const reference = container.querySelector<HTMLInputElement>('input[required]:not([type="checkbox"])')!;
  await act(async () => change(reference, "81426"));
}

async function submit(container: HTMLElement) {
  await act(async () => {
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("InternalDocumentationLauncherForm", () => {
  beforeEach(() => {
    mockFetch.mockReset().mockResolvedValue({
      ok: true,
      json: async () => ({ link: "https://example.test/internal/session-1" }),
    } as Response);
  });

  it("kopiert Ausgabe, Titel und Abschnittsanordnung einer Praxisvorlage in den Lauf", async () => {
    const { container, root } = await renderLauncher();
    await completeReference(container);
    const selects = container.querySelectorAll<HTMLSelectElement>("select");
    await act(async () => change(selects[2], "practice-template"));
    await submit(container);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body).toEqual({
      selectedBlockIds: ["practice_block_anamnese", "practice_block_blutdruck"],
      blockLayout: practiceTemplate.blockLayout,
      patientReference: "81426",
      documentKind: "documentation",
      outputFormat: "formell",
      outputVariantIds: ["facharztbrief", "patientenbrief"],
      documentTitleOption: "stellungnahme",
    });

    await act(async () => root.unmount());
    container.remove();
  });

  it("sucht Vorlagen ohne Beachtung der Großschreibung und sortiert alphabetisch", async () => {
    const { container, root } = await renderLauncher();
    const search = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => change(search, "ZUSATZ"));
    const templateSelect = [...container.querySelectorAll<HTMLSelectElement>("select")]
      .find((select) => [...select.options].some((option) => option.value === "add-on-template"))!;
    expect([...templateSelect.options].map(({ text }) => text)).toEqual(["Keine Vorlage ausgewählt", "Zusatzvorlage"]);

    await act(async () => change(search, ""));
    expect([...templateSelect.options].map(({ text }) => text)).toEqual([
      "Keine Vorlage ausgewählt",
      "Praxisvorlage",
      "Zusatzvorlage",
    ]);
    await act(async () => root.unmount());
    container.remove();
  });

  it("ergänzt ausdrücklich gewählte Vorlagen dedupliziert mit Herkunft und Originalabschnitt", async () => {
    const { container, root } = await renderLauncher();
    await completeReference(container);
    const templateSelect = [...container.querySelectorAll<HTMLSelectElement>("select")]
      .find((select) => [...select.options].some((option) => option.value === "practice-template"))!;
    await act(async () => change(templateSelect, "practice-template"));
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')]
        .find((button) => button.textContent === "Vorlage hinzufügen")!.click();
    });
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')]
        .find((button) => button.textContent?.includes("Zusatzvorlage"))!.click();
    });

    expect(container.textContent).toContain("Bitte prüfen Sie die Abschnittszuordnung");
    expect(container.textContent).toContain("Vorlagen: Praxisvorlage, Zusatzvorlage");
    expect(container.textContent).toContain("Facharztbrief: Ausgabekonfiguration fehlt für Behandlungsplan");
    expect(container.textContent).toContain("Facharztbrief: Ausgabe bewusst deaktiviert für Blutdruck");
    expect(container.textContent).toContain("Patientenbrief: Ausgabe bewusst deaktiviert für Behandlungsplan");

    await submit(container);
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body).toEqual({
      selectedBlockIds: ["practice_block_anamnese", "practice_block_plan", "practice_block_blutdruck"],
      blockLayout: [
        { blockId: "practice_block_anamnese", section: 2, order: 0 },
        { blockId: "practice_block_plan", section: 2, order: 1 },
        { blockId: "practice_block_blutdruck", section: 3, order: 0 },
      ],
      patientReference: "81426",
      documentKind: "documentation",
      outputFormat: "formell",
      outputVariantIds: ["facharztbrief", "patientenbrief"],
      documentTitleOption: "stellungnahme",
    });
    await act(async () => root.unmount());
    container.remove();
  });

  it("sucht Bausteine nach Teilbegriff ohne Beachtung der Großschreibung", async () => {
    const { container, root } = await renderLauncher();
    await completeReference(container);
    const titleSelect = container.querySelectorAll<HTMLSelectElement>("select")[1];
    await act(async () => change(titleSelect, "arztbrief"));
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());
    const search = [...container.querySelectorAll<HTMLInputElement>('input[type="search"]')]
      .find((input) => input !== container.querySelector('input[type="search"]'))!;
    await act(async () => change(search, "HANdL"));
    expect([...container.querySelectorAll<HTMLInputElement>("[data-available-internal-block]")]
      .map((input) => input.dataset.availableInternalBlock)).toEqual(["practice_block_plan"]);
    await act(async () => root.unmount());
    container.remove();
  });

  it("ändert die kopierte Anordnung für einen Lauf, ohne die Vorlage zu verändern", async () => {
    const originalLayout = practiceTemplate.blockLayout.map((placement) => ({ ...placement }));
    const { container, root } = await renderLauncher();
    await completeReference(container);
    const templateSelect = container.querySelectorAll<HTMLSelectElement>("select")[2];
    await act(async () => change(templateSelect, "practice-template"));
    await act(async () => {
      container.querySelector<HTMLInputElement>('[data-selected-internal-block="practice_block_anamnese"]')!.click();
    });
    await submit(container);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.selectedBlockIds).toEqual(["practice_block_blutdruck"]);
    expect(body.blockLayout).toEqual([{ blockId: "practice_block_blutdruck", section: 3, order: 0 }]);
    expect(practiceTemplate.blockLayout).toEqual(originalLayout);

    await act(async () => root.unmount());
    container.remove();
  });

  it("ermöglicht eine freie Zusammenstellung aus aktiven Bibliotheksblöcken", async () => {
    const { container, root } = await renderLauncher();
    await completeReference(container);
    const selects = container.querySelectorAll<HTMLSelectElement>("select");
    await act(async () => change(selects[1], "arztbrief"));
    const addButton = [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')]
      .find((button) => button.textContent?.includes("Baustein hinzufügen"))!;
    await act(async () => addButton.click());
    await act(async () => {
      container.querySelector<HTMLInputElement>('[data-available-internal-block="practice_block_blutdruck"]')!.click();
    });
    await submit(container);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body).toEqual(expect.objectContaining({
      selectedBlockIds: ["practice_block_blutdruck"],
      blockLayout: [{ blockId: "practice_block_blutdruck", section: 3, order: 0 }],
      outputFormat: "informell",
      documentTitleOption: "arztbrief",
    }));

    await act(async () => root.unmount());
    container.remove();
  });

  it("meldet fehlende Voraussetzungen einzeln und sendet nicht", async () => {
    const { container, root } = await renderLauncher();
    await submit(container);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Bitte Patientenreferenz angeben.");

    await completeReference(container);
    await submit(container);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Bitte Dokumenttitel angeben.");

    const titleSelect = container.querySelectorAll<HTMLSelectElement>("select")[1];
    await act(async () => change(titleSelect, "arztbrief"));
    await submit(container);
    expect(container.querySelector('[role="alert"]')?.textContent)
      .toBe("Bitte mindestens einen Dokumentationsbaustein auswählen.");
    expect(mockFetch).not.toHaveBeenCalled();

    await act(async () => root.unmount());
    container.remove();
  });

  it("startet einen Steckbrief ohne Patientenreferenz mit einer Profilvorlage", async () => {
    const { container, root } = await renderLauncher();
    const profileButton = [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')]
      .find((button) => button.textContent === "Steckbriefe")!;
    await act(async () => profileButton.click());
    const templateSelect = [...container.querySelectorAll<HTMLSelectElement>("select")]
      .find((select) => [...select.options].some((option) => option.value === "profile-template"))!;
    await act(async () => change(templateSelect, "profile-template"));
    await submit(container);

    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual(expect.objectContaining({
      patientReference: "",
      documentKind: "profile",
      documentTitleOption: "steckbrief",
      selectedBlockIds: ["practice_block_hinweis"],
    }));

    await act(async () => root.unmount());
    container.remove();
  });

  it("zeigt ohne Vorlage nur den passenden Bausteinpool je Bereich", async () => {
    const { container, root } = await renderLauncher();
    const available = () => [...container.querySelectorAll<HTMLInputElement>("[data-available-internal-block]")]
      .map((input) => input.dataset.availableInternalBlock);

    await completeReference(container);
    const titleSelect = container.querySelectorAll<HTMLSelectElement>("select")[1];
    await act(async () => change(titleSelect, "arztbrief"));
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());
    expect(available()).toEqual(["practice_block_anamnese", "practice_block_plan", "practice_block_blutdruck"]);

    const profileButton = [...container.querySelectorAll<HTMLButtonElement>('button[type="button"]')]
      .find((button) => button.textContent === "Steckbriefe")!;
    await act(async () => profileButton.click());
    const profileAddButton = container.querySelector<HTMLButtonElement>('button[aria-expanded="false"]');
    if (profileAddButton) await act(async () => profileAddButton.click());
    expect(available()).toEqual(["practice_block_blutdruck", "practice_block_hinweis"]);

    await act(async () => root.unmount());
    container.remove();
  });
});