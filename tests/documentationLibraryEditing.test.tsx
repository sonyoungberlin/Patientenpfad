/**
 * @jest-environment jsdom
 */

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import DocumentationTemplatesClient from "@/app/practice/documentation-templates/DocumentationTemplatesClient";
import DocumentationLibraryClient from "@/app/practice/documentation-library/DocumentationLibraryClient";
import { QuestionnaireFormClient } from "@/app/q/[token]/QuestionnaireFormClient";
import { FINDING_REVIEW_STANDARD_BLOCKS } from "@/lib/practice/findingReviewStandard";
import {
  buildPracticeDocumentationBlockDefinition,
  parsePracticeDocumentationBlockDefinition,
  resolvePracticeDocumentationBlocks,
  type PracticeDocumentationBlockDefinition,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: jest.fn() }),
}));

jest.mock("@/components/InternalDocumentationBlockOrganizer", () => () => null);

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

function createContainer() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  return container;
}

async function clickEdit(container: HTMLElement, label: string) {
  await act(async () => {
    const button = Array.from(container.querySelectorAll("button"))
      .find((candidate) => candidate.textContent === label) as HTMLButtonElement;
    button.click();
    await Promise.resolve();
  });
}

describe("Dokumentationsbibliothek Inline-Bearbeitung", () => {
  let scrollIntoView: jest.Mock;
  let originalConfirm: typeof window.confirm;
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalConfirm = window.confirm;
    originalFetch = global.fetch;
    scrollIntoView = jest.fn();
    Object.defineProperty(globalThis, "structuredClone", {
      configurable: true,
      value: <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T,
    });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });
  });

  afterEach(() => {
    window.confirm = originalConfirm;
    global.fetch = originalFetch;
    document.body.replaceChildren();
  });

  it("löscht deaktivierte Vorlagen erst nach Bestätigung", async () => {
    window.confirm = jest.fn().mockReturnValue(true);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }) as jest.Mock;
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <DocumentationTemplatesClient
          initialTemplates={[{
            id: "template-1",
            name: "Archivierte Vorlage",
            isActive: false,
            blockLayout: [{ blockId: "block-1", section: 1, order: 0 }],
          }]}
          availableBlocks={[{ id: "block-1", title: "Kontakt" }]}
        />,
      );
    });

    await clickEdit(container, "Löschen");

    expect(window.confirm).toHaveBeenCalledWith("Vorlage „Archivierte Vorlage“ wirklich dauerhaft löschen?");
    expect(global.fetch).toHaveBeenCalledWith("/api/practice/documentation-templates/template-1", { method: "DELETE" });
    await act(async () => root.unmount());
  });

  it("zeigt Löschen bei aktiven Vorlagen erst nach dem Deaktivieren", async () => {
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <DocumentationTemplatesClient
          initialTemplates={[{
            id: "template-1",
            name: "Aktive Vorlage",
            isActive: true,
            blockLayout: [{ blockId: "block-1", section: 1, order: 0 }],
          }]}
          availableBlocks={[{ id: "block-1", title: "Kontakt" }]}
        />,
      );
    });
    expect(Array.from(container.querySelectorAll("button")).some((button) => button.textContent === "Löschen")).toBe(false);
    expect(container.textContent).toContain("Deaktivieren");
    await act(async () => root.unmount());
  });

  it("öffnet Vorlagen inline, scrollt zum Editor und fokussiert den Namen", async () => {
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <DocumentationTemplatesClient
          initialTemplates={[{
            id: "template-1",
            name: "Aufnahme",
            isActive: true,
            blockLayout: [{ blockId: "block-1", section: 1, order: 0 }],
            outputFormat: "formell",
            documentTitleOption: "bericht",
            patientSignatureRequired: true,
          }]}
          availableBlocks={[{ id: "block-1", title: "Kontakt" }]}
        />,
      );
    });

    await clickEdit(container, "Bearbeiten");

    expect(Array.from(container.querySelectorAll("h2")).some((heading) => heading.textContent === "Vorlage bearbeiten")).toBe(true);
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("Aufnahme");
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(document.activeElement).toBe(container.querySelector("input"));

    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Abbrechen")?.click();
    });
    expect(Array.from(container.querySelectorAll("h2")).some((heading) => heading.textContent === "Vorlage anlegen")).toBe(true);

    await act(async () => root.unmount());
  });

  it("zeigt vor der Sammelentkopplung alle Bausteinnamen und verlangt Bestätigung", async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({
        ok: true,
        templateName: "Gesundheitsuntersuchung",
        blocks: [{ id: "shared-1", title: "Sorgen" }, { id: "shared-2", title: "Therapieziele" }],
      }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, status: "detached", blocks: [{}, {}] }) });
    global.fetch = fetchMock as jest.Mock;
    window.confirm = jest.fn().mockReturnValue(true);
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => root.render(<DocumentationTemplatesClient
      initialTemplates={[{
        id: "health-template",
        name: "Gesundheitsuntersuchung",
        isActive: true,
        blockLayout: [{ blockId: "shared-1", section: 1, order: 0 }],
      }]}
      availableBlocks={[{ id: "shared-1", title: "Sorgen" }]}
    />));

    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Geteilte Bausteine entkoppeln")?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("- Sorgen\n- Therapieziele"));
    expect(fetchMock).toHaveBeenNthCalledWith(1,
      "/api/practice/documentation-templates/health-template/detach-shared-blocks",
    );
    expect(fetchMock).toHaveBeenNthCalledWith(2,
      "/api/practice/documentation-templates/health-template/detach-shared-blocks",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ expectedBlockIds: ["shared-1", "shared-2"] }),
      }),
    );
    await act(async () => root.unmount());
  });

  it("dupliziert einen Baustein aus der Bibliothek", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const container = createContainer();
    const root = createRoot(container);
    const definition = {
      schemaVersion: 1,
      visibleType: "text",
      block: { id: "block-1", label: "Kontakt", displayOrder: 0, questionIds: ["question-1"] },
      questions: [{ id: "question-1", text: "Telefonnummer", type: "text", required: true }],
    } as unknown as PracticeDocumentationBlockDefinition;

    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
      id: "block-1",
      title: "Kontakt",
      definition,
      isActive: true,
    }]} />));
    await clickEdit(container, "Duplizieren");

    expect(fetchMock).toHaveBeenCalledWith("/api/practice/documentation-library/block-1", { method: "POST" });
    await act(async () => root.unmount());
  });

  it("kennzeichnet Systembausteine und lässt nur Duplizieren zu", async () => {
    const container = createContainer();
    const root = createRoot(container);
    const definition = {
      schemaVersion: 1,
      visibleType: "text",
      block: { id: "standard_finding-review_practice-1_findings", label: "Befund", displayOrder: 0, questionIds: ["question-1"] },
      questions: [{ id: "question-1", text: "Befund", type: "textarea", required: false }],
    } as unknown as PracticeDocumentationBlockDefinition;

    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
      id: "standard_finding-review_practice-1_findings",
      title: "Befund",
      definition,
      isActive: true,
      isSystem: true,
    }]} />));

    expect(container.textContent).toContain("Zentraler Systembaustein · schreibgeschützt");
    expect(Array.from(container.querySelectorAll("button")).some((button) => button.textContent === "Bearbeiten")).toBe(false);
    expect(Array.from(container.querySelectorAll("button")).some((button) => button.textContent === "Duplizieren")).toBe(true);

    await act(async () => root.unmount());
  });

  it.each([false, true])("zeigt weitere Vorlagen vor der Paketbestätigung (bestätigt: %s)", async (confirmed) => {
    const url = "/api/practice/documentation-library/functional-support";
    const preview = { ok: true, status: "ready", affectedTemplates: [{ name: "Eigene Verlaufsvorlage" }], confirmation: "preview-token" };
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => preview })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true, status: "updated" }) });
    global.fetch = fetchMock as jest.Mock;
    window.confirm = jest.fn(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      return confirmed;
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[]} functionalSupportStandardInstalled />));

    await clickEdit(container, "Paketaktualisierung prüfen");

    expect(fetchMock).toHaveBeenNthCalledWith(1, url, { cache: "no-store" });
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("- Eigene Verlaufsvorlage"));
    expect(fetchMock).toHaveBeenCalledTimes(confirmed ? 2 : 1);
    if (confirmed) expect(fetchMock).toHaveBeenNthCalledWith(2, url, expect.objectContaining({
      method: "PUT", body: JSON.stringify({ confirmation: preview.confirmation }),
    }));
    await act(async () => root.unmount());
  });

  it("lädt, bearbeitet und speichert Ausgabearten samt Hinweis auf fehlende Bausteinformulierungen", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationTemplatesClient
        initialTemplates={[{
          id: "template-1",
          name: "Kontrolltermin",
          isActive: true,
          blockLayout: [{ blockId: "block-1", section: 1, order: 0 }],
          outputVariantIds: ["patientenbrief", "krankenblatt"],
        }]}
        availableBlocks={[{
          id: "block-1",
          title: "Kontrolltermin",
          outputVariantIds: ["patientenbrief"],
        }]}
      />);
    });

    await clickEdit(container, "Bearbeiten");
    const outputCheckbox = (labelText: string) => Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes(labelText))?.querySelector<HTMLInputElement>("input[type=checkbox]");
    expect(outputCheckbox("Patientenbrief")?.checked).toBe(true);
    expect(outputCheckbox("Krankenblatt")?.checked).toBe(true);
    expect(container.textContent).toContain("Krankenblatt: Kontrolltermin");
    expect(container.textContent).toContain("„Nicht relevant“ gilt als bewusste Festlegung");

    await act(async () => outputCheckbox("Facharztbrief")?.click());
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/practice/documentation-templates/template-1", expect.objectContaining({
      method: "PATCH",
      body: expect.stringContaining('"outputVariantIds":["patientenbrief","krankenblatt","facharztbrief"]'),
    }));
    await act(async () => root.unmount());
  });

  it("öffnet Bausteine inline, scrollt zum Editor und fokussiert den Titel", async () => {
    const container = createContainer();
    const root = createRoot(container);
    const definition = {
      schemaVersion: 1,
      visibleType: "text",
      block: {
        id: "block-1",
        label: "Kontakt",
        displayOrder: 0,
        questionIds: ["question-1"],
      },
      questions: [{
        id: "question-1",
        text: "Telefonnummer",
        type: "text",
        required: true,
      }],
    } as unknown as PracticeDocumentationBlockDefinition;

    await act(async () => {
      root.render(
        <DocumentationLibraryClient
          initialBlocks={[{
            id: "block-1",
            title: "Kontakt",
            definition,
            isActive: true,
          }]}
        />,
      );
    });

    expect(container.textContent).toContain("Übersicht als PDF");
    await clickEdit(container, "Bearbeiten");

    expect(Array.from(container.querySelectorAll("h2")).some((heading) => heading.textContent === "Baustein bearbeiten")).toBe(true);
    expect(container.querySelector<HTMLInputElement>("input")?.value).toBe("Kontakt");
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(document.activeElement).toBe(container.querySelector("input"));

    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Abbrechen")?.click();
    });
    expect(Array.from(container.querySelectorAll("h2")).some((heading) => heading.textContent === "Baustein anlegen")).toBe(true);

    await act(async () => root.unmount());
  });

  it("speichert Ausgabevarianten im Bausteineditor und lädt sie beim erneuten Öffnen", async () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Vorstellungszweck",
      blockType: "selection",
      options: [{ value: "followup", label: "Verlaufskontrolle", documentationText: "Standardausgabe" }],
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: definition.block.id,
        title: definition.block.label,
        definition,
        isActive: true,
      }]} />);
    });

    await clickEdit(container, "Bearbeiten");
    const variantCheckbox = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Facharztbrief"))?.querySelector<HTMLInputElement>("input");
    expect(variantCheckbox).not.toBeNull();
    await act(async () => variantCheckbox!.click());
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });

    const chooseTextMode = (label: string) => {
      const select = container.querySelector<HTMLSelectElement>(`select[aria-label="${label} Ausgabestatus"]`);
      expect(select).not.toBeNull();
      expect(select!.value).toBe("unconfigured");
      const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      setValue?.call(select, "text");
      select!.dispatchEvent(new Event("change", { bubbles: true }));
    };
    await act(async () => {
      chooseTextMode("Ausgabetext des Bausteins");
      chooseTextMode("Ausgabe für Option: Verlaufskontrolle");
    });
    expect(Array.from(container.querySelectorAll<HTMLSelectElement>('select[aria-label$="Ausgabestatus"]'))
      .map((select) => select.value)).toEqual(["text", "text"]);

    const findTextarea = (text: string) => Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes(text) && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    const blockOutput = findTextarea("Ausgabetext des Bausteins");
    const optionOutput = findTextarea("Ausgabe für Option: Verlaufskontrolle");
    expect(blockOutput).not.toBeNull();
    expect(optionOutput).not.toBeNull();
    await act(async () => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setValue?.call(blockOutput, "Allgemeiner Facharzttext");
      blockOutput!.dispatchEvent(new Event("input", { bubbles: true }));
      setValue?.call(optionOutput, "Fachtext für Verlaufskontrolle");
      optionOutput!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.facharztbrief).toMatchObject({
      outputMode: "text",
      documentationText: "Allgemeiner Facharzttext",
      optionTexts: { __primary: { followup: { outputMode: "text", documentationText: "Fachtext für Verlaufskontrolle" } } },
    });
    const reopenedDefinition = parsePracticeDocumentationBlockDefinition({
      ...definition,
      outputVariants: savedInput.outputVariants,
    });
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: reopenedDefinition.block.id,
        title: reopenedDefinition.block.label,
        definition: reopenedDefinition,
        isActive: true,
      }]} />);
    });
    await clickEdit(container, "Bearbeiten");
    expect(findTextarea("Ausgabetext des Bausteins")?.value).toBe("Allgemeiner Facharzttext");
    expect(findTextarea("Ausgabe für Option: Verlaufskontrolle")?.value).toBe("Fachtext für Verlaufskontrolle");

    global.fetch = originalFetch;
    await act(async () => root.unmount());
  });

  it("bearbeitet Ausgabeformat, Einleitung und Freitext-Eingabehinweise", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Maßnahmen",
      blockType: "repeatable",
      additionalFields: [{
        id: "details",
        label: "Maßnahmendetails",
        type: "textarea",
        helperText: "Stichpunkte genügen.",
      }],
      outputVariants: {
        patientenbrief: {
          outputFormat: "prose",
          introductionText: "Folgende Maßnahmen haben wir besprochen:",
          repeatableGroups: { __primary: { inheritInstanceTexts: true } },
        },
      },
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: definition.block.id,
        title: definition.block.label,
        definition,
        isActive: true,
      }]} />);
    });

    await clickEdit(container, "Bearbeiten");
    const inputHint = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Eingabehinweis") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    expect(inputHint?.value).toBe("Stichpunkte genügen.");

    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    expect(container.querySelector<HTMLSelectElement>('select[aria-label="Ausgabeformat Patientenbrief"]')?.value).toBe("prose");
    const introduction = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Einleitungstext (optional)") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    expect(introduction?.value).toBe("Folgende Maßnahmen haben wir besprochen:");

    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });
    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.patientenbrief).toMatchObject({
      outputFormat: "prose",
      introductionText: "Folgende Maßnahmen haben wir besprochen:",
    });
    expect(savedInput.additionalFields[0].helperText).toBe("Stichpunkte genügen.");
    expect(validatePracticeDocumentationBlock(savedInput).ok).toBe(true);

    await act(async () => root.unmount());
  });

  it("lädt den Eingabehinweis am primären Freitextfeld in den Editor", async () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Ärztlicher Freitext",
      blockType: "text",
      text: "Was wurde besprochen?",
      helperText: "Stichpunkte sind ausreichend.",
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: definition.block.id,
        title: definition.block.label,
        definition,
        isActive: true,
      }]} />);
    });

    await clickEdit(container, "Bearbeiten");
    const inputHint = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Eingabehinweis") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    expect(inputHint?.value).toBe("Stichpunkte sind ausreichend.");

    await act(async () => root.unmount());
  });

  it("ersetzt das zentrale Standardpaket nur nach ausdrücklicher Bestätigung", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, status: "replaced" }) });
    const confirmMock = jest.fn().mockReturnValue(false);
    global.fetch = fetchMock as jest.Mock;
    window.confirm = confirmMock;
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[]} standardPackageInstalled />);
    });

    await clickEdit(container, "Standardpaket ausdrücklich ersetzen");
    expect(fetchMock).not.toHaveBeenCalled();
    confirmMock.mockReturnValue(true);
    await clickEdit(container, "Standardpaket ausdrücklich ersetzen");

    expect(confirmMock).toHaveBeenCalledWith(expect.stringContaining("Bestehende Änderungen"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/practice/documentation-library/finding-review",
      { method: "PUT" },
    );
    expect(container.textContent).toContain("Bereits gestartete Sitzungen bleiben unverändert.");

    await act(async () => root.unmount());
  });

  it("speichert und bearbeitet Freitext-Ausgaben mit einer Antwortreferenz auf das Primärfeld erneut", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Freitext",
      blockType: "text",
      text: "Angabe",
    });
    const container = createContainer();
    const root = createRoot(container);
    const renderLibrary = (currentDefinition: PracticeDocumentationBlockDefinition) => (
      <DocumentationLibraryClient initialBlocks={[{
        id: currentDefinition.block.id,
        title: currentDefinition.block.label,
        definition: currentDefinition,
        isActive: true,
      }]} />
    );
    await act(async () => root.render(renderLibrary(definition)));
    await clickEdit(container, "Bearbeiten");

    const composedOutput = Array.from(container.querySelectorAll("fieldset"))
      .find((fieldset) => fieldset.querySelector("legend")?.textContent === "Zusammengesetzter Ausgabetext (optional)")!;
    const segmentKind = composedOutput.querySelector<HTMLSelectElement>("select")!;
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await act(async () => {
      setSelectValue?.call(segmentKind, "answerRef");
      segmentKind.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const patientVariant = container.querySelector<HTMLElement>('[data-output-variant="patientenbrief"]')!;
    const variantCheckbox = patientVariant.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => variantCheckbox.click());
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    const variantStatus = patientVariant.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabetext des Bausteins Ausgabestatus"]',
    )!;
    await act(async () => {
      setSelectValue?.call(variantStatus, "text");
      variantStatus.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const variantText = Array.from(patientVariant.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Ausgabetext des Bausteins") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setTextareaValue?.call(variantText, "Patientenbrieftext");
      variantText.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = async () => act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    await save();
    const firstSave = JSON.parse(fetchMock.mock.calls[0][1].body);
    const firstValidation = validatePracticeDocumentationBlock(firstSave);
    if (!firstValidation.ok) throw new Error(firstValidation.error);
    expect(firstSave.documentationSegments).toEqual([{ kind: "answerRef", fieldId: "__primary" }]);
    expect(firstSave.outputVariants.patientenbrief.documentationText).toBe("Patientenbrieftext");

    const reopened = buildPracticeDocumentationBlockDefinition(firstValidation.value);
    await act(async () => root.render(renderLibrary(reopened)));
    await clickEdit(container, "Bearbeiten");
    const reopenedComposedOutput = Array.from(container.querySelectorAll("fieldset"))
      .find((fieldset) => fieldset.querySelector("legend")?.textContent === "Zusammengesetzter Ausgabetext (optional)")!;
    expect(reopenedComposedOutput.querySelector<HTMLSelectElement>("select")?.value).toBe("answerRef");
    const reopenedVariantText = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Ausgabetext des Bausteins") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea")!;
    await act(async () => {
      const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setTextareaValue?.call(reopenedVariantText, "Aktualisierter Patientenbrieftext");
      reopenedVariantText.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await save();

    const secondSave = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(validatePracticeDocumentationBlock(secondSave).ok).toBe(true);
    expect(secondSave.documentationSegments).toEqual([{ kind: "answerRef", fieldId: "__primary" }]);
    expect(secondSave.outputVariants.patientenbrief.documentationText).toBe("Aktualisierter Patientenbrieftext");

    await act(async () => root.unmount());
  });

  it("speichert und lädt Aufzählungen im Fließtext samt Quellenwahl und Vorschau", async () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Beratungsthemen",
      blockType: "list",
      options: [
        { value: "sleep", label: "Schlaf", documentationText: "Standard Schlaf" },
        { value: "activity", label: "Aktivität", documentationText: "Standard Aktivität" },
      ],
    });
    const container = createContainer();
    const root = createRoot(container);
    const renderLibrary = (currentDefinition: PracticeDocumentationBlockDefinition) => (
      <DocumentationLibraryClient initialBlocks={[{
        id: currentDefinition.block.id,
        title: currentDefinition.block.label,
        definition: currentDefinition,
        isActive: true,
      }]} />
    );
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    const setInputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => root.render(renderLibrary(definition)));
    await clickEdit(container, "Bearbeiten");

    const patientVariant = container.querySelector<HTMLElement>('[data-output-variant="patientenbrief"]')!;
    await act(async () => patientVariant.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    const chooseTextMode = async (label: string) => {
      const status = container.querySelector<HTMLSelectElement>(`select[aria-label="${label} Ausgabestatus"]`)!;
      await act(async () => {
        setSelectValue?.call(status, "text");
        status.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };
    await chooseTextMode("Ausgabetext des Bausteins");
    const composeDetails = Array.from(patientVariant.querySelectorAll("details"))
      .find((details) => details.querySelector("summary")?.textContent === "Zusammengesetzten Ausgabetext bearbeiten")!;
    await act(async () => composeDetails.querySelector("summary")?.click());
    await act(async () => {
      Array.from(composeDetails.querySelectorAll("button"))
        .find((button) => button.textContent === "Segment hinzufügen")?.click();
    });
    const listKind = patientVariant.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabetext des Bausteins Segmentart 1"]',
    )!;
    await act(async () => {
      setSelectValue?.call(listKind, "selectedOptionList");
      listKind.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const setListText = async (label: string, value: string) => {
      const input = Array.from(patientVariant.querySelectorAll<HTMLLabelElement>("label"))
        .find((candidate) => candidate.textContent?.startsWith(label))?.querySelector<HTMLInputElement>("input")!;
      await act(async () => {
        setInputValue?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };
    await setListText("Text vor der Aufzählung", "Themen: ");
    await setListText("Text nach der Aufzählung", ".");
    await setListText("Ersatztext, wenn keine gültigen Fragmente vorliegen", "Keine Themen erfasst.");
    expect(patientVariant.textContent).toContain("Für 2 ausgewählte Optionen fehlen noch Varianten-Ausgabetexte");

    for (const [label, text] of [["Schlaf", "Schlafberatung"], ["Aktivität", "Bewegungsaufbau"]]) {
      await chooseTextMode(`Ausgabe für Option: ${label}`);
      const textarea = Array.from(patientVariant.querySelectorAll<HTMLLabelElement>("label"))
        .find((candidate) => candidate.textContent?.includes(`Ausgabe für Option: ${label}`) && candidate.querySelector("textarea"))
        ?.querySelector<HTMLTextAreaElement>("textarea")!;
      await act(async () => {
        setTextareaValue?.call(textarea, text);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    expect(patientVariant.textContent).toContain("Vorschau: Schlafberatung und Bewegungsaufbau");
    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.patientenbrief).toMatchObject({
      documentationSegments: [{ kind: "selectedOptionList", fieldId: "__primary", prefix: "Themen: ", suffix: ".", emptyFallback: "Keine Themen erfasst." }],
      optionTexts: { __primary: {
        sleep: { outputMode: "text", documentationText: "Schlafberatung" },
        activity: { outputMode: "text", documentationText: "Bewegungsaufbau" },
      } },
    });
    const reopened = parsePracticeDocumentationBlockDefinition({
      ...definition,
      outputVariants: savedInput.outputVariants,
    });
    await act(async () => root.render(renderLibrary(reopened)));
    await clickEdit(container, "Bearbeiten");
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    const reopenedSection = container.querySelector<HTMLElement>('[data-output-variant="patientenbrief"]')!;
    expect(reopenedSection.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabetext des Bausteins Segmentart 1"]',
    )?.value).toBe("selectedOptionList");
    const reopenedListText = (label: string) => Array.from(reopenedSection.querySelectorAll<HTMLLabelElement>("label"))
      .find((candidate) => candidate.textContent?.startsWith(label))?.querySelector<HTMLInputElement>("input")?.value;
    expect(reopenedListText("Text vor der Aufzählung")).toBe("Themen: ");
    expect(reopenedListText("Text nach der Aufzählung")).toBe(".");
    expect(reopenedListText("Ersatztext, wenn keine gültigen Fragmente vorliegen")).toBe("Keine Themen erfasst.");
    expect(reopenedSection.textContent).toContain("Vorschau: Schlafberatung und Bewegungsaufbau");
    expect(reopenedSection.textContent).not.toContain("ausgewählte Optionen fehlen");

    global.fetch = originalFetch;
    await act(async () => root.unmount());
  });

  it("bearbeitet und speichert bedingte Aufzählungen mit optionalem Zusatz erneut", async () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const container = createContainer();
    const root = createRoot(container);
    const input = {
      title: "Beobachtung", blockType: "selection" as const,
      options: [{ value: "yes", label: "Ja", documentationText: "Ja" }],
      additionalFields: [{ id: "note", type: "text" as const, label: "Ergänzung", showForOptionValues: ["yes"] }],
      outputVariants: { patientenbrief: { documentationSegments: [{
        kind: "conditionalFieldList" as const, asParagraph: true, emptyFallback: "Keine Beobachtung.", entries: [
        { fieldId: "__primary", optionValue: "yes", text: "Beobachtung", detailsMode: "replace" as const, details: [{ fieldId: "note", prefix: " (", suffix: ")" }] },
      ] }] } },
    };
    const renderLibrary = async (definition: PracticeDocumentationBlockDefinition) => {
      await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
        id: definition.block.id, title: definition.block.label, definition, isActive: true,
      }]} />));
      await clickEdit(container, "Bearbeiten");
    };
    try {
      await renderLibrary(buildPracticeDocumentationBlockDefinition(input));
      const variant = () => container.querySelector<HTMLElement>('[data-output-variant="patientenbrief"]')!;
      const field = (label: string) => Array.from(variant().querySelectorAll<HTMLLabelElement>("label"))
        .find((candidate) => candidate.firstChild?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
      expect(field("Quellfeld")?.value).toBe("__primary");
      expect(field("Zusatzfeld")?.value).toBe("note");
      expect(field("Umgang mit Zusätzen")?.value).toBe("replace");
      expect(field("Ersatztext, wenn kein Listeneintrag passt")?.value).toBe("Keine Beobachtung.");
      expect(Array.from(variant().querySelectorAll<HTMLLabelElement>("label"))
        .find((candidate) => candidate.textContent?.includes("Als eigenen Absatz ausgeben"))
        ?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      await act(async () => {
        setValue?.call(field("Textfragment"), "Überarbeitete Beobachtung");
        field("Textfragment")?.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(variant().textContent).toContain("Vorschau der Grundtexte: Überarbeitete Beobachtung");
      await clickEdit(container, "Speichern");
      const saved = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(saved.outputVariants.patientenbrief.documentationSegments).toEqual([{ kind: "conditionalFieldList", asParagraph: true,
        emptyFallback: "Keine Beobachtung.", entries: [
        { fieldId: "__primary", optionValue: "yes", text: "Überarbeitete Beobachtung", detailsMode: "replace", details: [{ fieldId: "note", prefix: " (", suffix: ")" }] },
      ] }]);
      await renderLibrary(buildPracticeDocumentationBlockDefinition(saved));
      expect(field("Textfragment")?.value).toBe("Überarbeitete Beobachtung");
      expect(field("Zusatzfeld")?.value).toBe("note");
      expect(field("Umgang mit Zusätzen")?.value).toBe("replace");
      expect(field("Ersatztext, wenn kein Listeneintrag passt")?.value).toBe("Keine Beobachtung.");
    } finally {
      global.fetch = originalFetch;
      await act(async () => root.unmount());
    }
  });

  it("speichert und lädt Aufklappbereiche und unabhängige Ausgabegruppierung", async () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Aufgaben", blockType: "repeatable",
      additionalFields: [
        { id: "task", label: "Aufgabe", type: "text" },
        { id: "team", label: "Team", type: "select", options: [{ value: "red", label: "Rot" }] },
      ],
      outputVariants: { patientenbrief: { repeatableGroups: { __primary: { inheritInstanceTexts: true } } } },
    });
    const container = createContainer();
    const root = createRoot(container);
    const openEditor = async (value: typeof definition) => {
      await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
        id: value.block.id, title: value.block.label, definition: value, isActive: true,
      }]} />));
      await clickEdit(container, "Bearbeiten");
      return Array.from(container.querySelectorAll<HTMLFieldSetElement>('[data-output-variant="patientenbrief"] fieldset'))
        .find((element) => element.firstElementChild?.textContent === "Gruppieren nach Auswahlfeldern")!;
    };
    try {
      const grouping = await openEditor(definition);
      const disclosureInputs = () => Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
        .filter((label) => label.textContent?.startsWith("Aufklappbarer Bereich"))
        .map((label) => label.querySelector("input")!);
      await act(async () => {
        const control = disclosureInputs()[1];
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(control, "Weitere Angaben");
        control.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(grouping.textContent).not.toContain("Aufgabe");
      expect(grouping.textContent).toContain("Team");
      await act(async () => grouping.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
      await act(async () => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click());
      const saved = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(saved.outputVariants.patientenbrief.repeatableGroups.__primary.groupByFieldKeys).toEqual(["team"]);
      expect(saved.additionalFields[1].disclosureLabel).toBe("Weitere Angaben");
      const reopened = await openEditor(parsePracticeDocumentationBlockDefinition(buildPracticeDocumentationBlockDefinition(saved)));
      expect(disclosureInputs()[1].value).toBe("Weitere Angaben");
      expect(reopened.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
      await act(async () => reopened.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
      await act(async () => Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click());
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).outputVariants.patientenbrief.repeatableGroups.__primary.groupByFieldKeys).toBeUndefined();
    } finally {
      global.fetch = originalFetch;
      await act(async () => root.unmount());
    }
  });

  it("speichert funktionelle Einschränkungen mit none, Fließtextliste und leerem Feldtext über den Editor-PATCH", async () => {
    const originalFetch = global.fetch;
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const standardInput = FINDING_REVIEW_STANDARD_BLOCKS.find((block) => block.key === "functional-limitations")!.input;
    const outputVariants = { ...standardInput.outputVariants! };
    for (const variantId of ["patientenbrief", "krankenblatt"] as const) {
      const variant = outputVariants[variantId]!;
      const primaryOptions = { ...variant.optionTexts?.__primary };
      primaryOptions.sonstige = { outputMode: "none" };
      outputVariants[variantId] = {
        ...variant,
        outputMode: "text",
        documentationText: "",
        documentationSegments: [
          { kind: "text", text: variantId === "patientenbrief" ? "Funktionelle Einschränkungen: " : "Funktionelle Einschränkungen dokumentiert: " },
          { kind: "selectedOptionList", fieldId: "__primary" },
          { kind: "text", text: "." },
        ],
        optionTexts: { ...variant.optionTexts, __primary: primaryOptions },
        fieldTexts: {
          ...variant.fieldTexts,
          functional_limitation_other: {
            outputMode: "text",
            documentationText: "",
            documentationSegments: [
              { kind: "text", text: variantId === "patientenbrief" ? "Als weitere funktionelle Einschränkung wurde festgehalten: " : "Weitere funktionelle Einschränkung: " },
              { kind: "answerRef", fieldId: "functional_limitation_other" },
            ],
          },
        },
      };
    }
    const definition = buildPracticeDocumentationBlockDefinition({ ...standardInput, outputVariants });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
      id: definition.block.id,
      title: definition.block.label,
      definition,
      isActive: true,
    }]} />));
    await clickEdit(container, "Bearbeiten");
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`/api/practice/documentation-library/${definition.block.id}`, expect.objectContaining({ method: "PATCH" }));
    expect(container.querySelector('[role="alert"]')?.textContent).toBeUndefined();
    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.patientenbrief.optionTexts.__primary.sonstige).toEqual({ outputMode: "none" });
    expect(savedInput.outputVariants.patientenbrief.fieldTexts.functional_limitation_other).toEqual({
      outputMode: "text",
      documentationText: "",
      documentationSegments: [
        { kind: "text", text: "Als weitere funktionelle Einschränkung wurde festgehalten: " },
        { kind: "answerRef", fieldId: "functional_limitation_other" },
      ],
    });
    expect(validatePracticeDocumentationBlock(savedInput).ok).toBe(true);

    global.fetch = originalFetch;
    await act(async () => root.unmount());
  });

  it("zeigt beim Speichern den vollständigen Kontext eines ungültigen Funktionseinschränkungssegments", async () => {
    const originalFetch = global.fetch;
    const standardInput = FINDING_REVIEW_STANDARD_BLOCKS.find((block) => block.key === "functional-limitations")!.input;
    const patientVariant = standardInput.outputVariants!.patientenbrief!;
    const fieldOutput = patientVariant.fieldTexts!.functional_limitation_other!;
    const outputVariants = {
      ...standardInput.outputVariants,
      patientenbrief: {
        ...patientVariant,
        fieldTexts: {
          ...patientVariant.fieldTexts,
          functional_limitation_other: {
            ...fieldOutput,
            documentationSegments: fieldOutput.documentationSegments!.map((segment, index) =>
              segment.kind === "text" && index === 0 ? { ...segment, text: "   " } : segment),
          },
        },
      },
    };
    const definition = buildPracticeDocumentationBlockDefinition({ ...standardInput, outputVariants });
    const fetchMock = jest.fn().mockImplementation(async (_url: string, options: { body: string }) => {
      const validation = validatePracticeDocumentationBlock(JSON.parse(options.body));
      return {
        ok: validation.ok,
        json: async () => validation.ok ? { ok: true } : { ok: false, error: validation.error },
      };
    });
    global.fetch = fetchMock as jest.Mock;
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
      id: definition.block.id,
      title: definition.block.label,
      definition,
      isActive: true,
    }]} />));
    await clickEdit(container, "Bearbeiten");
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Baustein „Funktionelle Einschränkungen (falls vorhanden)“, Ausgabevariante „Patientenbrief“, Ausgabe für Zusatzangabe „Weitere funktionelle Einschränkung“, Segment 1: Festtext darf nicht leer sein.",
    );

    global.fetch = originalFetch;
    await act(async () => root.unmount());
  });

  it("speichert und lädt den Status Nicht relevant getrennt von fehlender Konfiguration", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Kontrolltermin",
      blockType: "selection",
      options: [{ value: "followup", label: "Verlaufskontrolle", documentationText: "Standard" }],
    });
    const container = createContainer();
    const root = createRoot(container);
    const renderLibrary = (currentDefinition: PracticeDocumentationBlockDefinition) => (
      <DocumentationLibraryClient initialBlocks={[{
        id: currentDefinition.block.id,
        title: currentDefinition.block.label,
        definition: currentDefinition,
        isActive: true,
      }]} />
    );
    await act(async () => root.render(renderLibrary(definition)));
    await clickEdit(container, "Bearbeiten");
    const variantCheckbox = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Facharztbrief"))?.querySelector<HTMLInputElement>("input");
    await act(async () => variantCheckbox!.click());
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    const status = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabe für Option: Verlaufskontrolle Ausgabestatus"]',
    )!;
    const blockStatus = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabetext des Bausteins Ausgabestatus"]',
    )!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await act(async () => {
      setValue?.call(blockStatus, "none");
      blockStatus.dispatchEvent(new Event("change", { bubbles: true }));
      setValue?.call(status, "none");
      status.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.facharztbrief).toMatchObject({ outputMode: "none" });
    expect(savedInput.outputVariants.facharztbrief.optionTexts.__primary.followup).toEqual({ outputMode: "none" });
    const reopened = parsePracticeDocumentationBlockDefinition({ ...definition, outputVariants: savedInput.outputVariants });
    await act(async () => root.render(renderLibrary(reopened)));
    await clickEdit(container, "Bearbeiten");
    await act(async () => {
      Array.from(container.querySelectorAll("summary"))
        .find((summary) => summary.textContent === "Ausgabevarianten (optional)")?.click();
    });
    const reopenedStatus = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabe für Option: Verlaufskontrolle Ausgabestatus"]',
    );
    expect(reopenedStatus?.value).toBe("none");
    expect(container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabetext des Bausteins Ausgabestatus"]',
    )?.value).toBe("none");
    expect(Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Ausgabe für Option: Verlaufskontrolle") && label.querySelector("textarea")))
      .toBeUndefined();

    await act(async () => root.unmount());
  });

  it("bearbeitet und lädt variantenspezifische Ausgaben für wiederholbare Felder", async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    global.fetch = fetchMock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Arbeitsschritte",
      blockType: "repeatable",
      additionalFields: [{ id: "step", label: "Schritt", type: "text" }],
    });
    const container = createContainer();
    const root = createRoot(container);
    const renderLibrary = (currentDefinition: PracticeDocumentationBlockDefinition) => (
      <DocumentationLibraryClient initialBlocks={[{
        id: currentDefinition.block.id,
        title: currentDefinition.block.label,
        definition: currentDefinition,
        isActive: true,
      }]} />
    );
    await act(async () => root.render(renderLibrary(definition)));
    await clickEdit(container, "Bearbeiten");
    const outputVariants = Array.from(container.querySelectorAll("summary"))
      .find((summary) => summary.textContent === "Ausgabevarianten (optional)");
    await act(async () => outputVariants?.click());
    const facharztSection = container.querySelector<HTMLElement>('[data-output-variant="facharztbrief"]')!;
    const variantCheckbox = facharztSection.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => variantCheckbox.click());

    const status = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabe für Detailfeld: Schritt Ausgabestatus"]',
    )!;
    expect(status.value).toBe("inherit");
    expect(Array.from(status.options).map((option) => option.textContent)).toEqual([
      "Standard übernehmen",
      "Individueller Text",
      "Keine Ausgabe",
    ]);
    expect(facharztSection.textContent).toContain("Nicht individuell konfigurierte Felder: Standard übernehmen");
    const setSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    await act(async () => {
      setSelectValue?.call(status, "text");
      status.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const fieldOutput = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Ausgabe für Detailfeld: Schritt") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    expect(fieldOutput).not.toBeNull();
    await act(async () => {
      const setTextareaValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setTextareaValue?.call(fieldOutput, "Nächster Schritt");
      fieldOutput!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Speichern")?.click();
      await Promise.resolve();
    });

    const savedInput = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(savedInput.outputVariants.facharztbrief.repeatableGroups.__primary.inheritInstanceTexts).toBe(true);
    expect(savedInput.outputVariants.facharztbrief.repeatableGroups.__primary.fieldTexts.step)
      .toMatchObject({ outputMode: "text", documentationText: "Nächster Schritt" });
    const reopened = parsePracticeDocumentationBlockDefinition({
      ...definition,
      outputVariants: savedInput.outputVariants,
    });
    await act(async () => root.render(renderLibrary(reopened)));
    await clickEdit(container, "Bearbeiten");
    const reopenedOutputVariants = Array.from(container.querySelectorAll("summary"))
      .find((summary) => summary.textContent === "Ausgabevarianten (optional)");
    await act(async () => reopenedOutputVariants?.click());
    expect(container.querySelector<HTMLSelectElement>(
      'select[aria-label="Ausgabe für Detailfeld: Schritt Ausgabestatus"]',
    )?.value).toBe("text");
    const reopenedOutput = Array.from(container.querySelectorAll<HTMLLabelElement>("label"))
      .find((label) => label.textContent?.includes("Ausgabe für Detailfeld: Schritt") && label.querySelector("textarea"))
      ?.querySelector<HTMLTextAreaElement>("textarea");
    expect(reopenedOutput?.value).toBe("Nächster Schritt");

    await act(async () => root.unmount());
  });

  it("setzt den Speichern-Status bei einem fehlgeschlagenen Netzwerkaufruf zurück", async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error("network unavailable")) as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Arbeitsschritte",
      blockType: "repeatable",
      additionalFields: [{ id: "step", label: "Schritt", type: "text" }],
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: definition.block.id,
        title: definition.block.label,
        definition,
        isActive: true,
      }]} />);
    });
    await clickEdit(container, "Bearbeiten");

    const saveButton = Array.from(container.querySelectorAll("button"))
      .find((button) => button.textContent === "Speichern") as HTMLButtonElement;
    await act(async () => {
      saveButton.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(saveButton.disabled).toBe(false);
    expect(container.querySelector('[role="alert"]')?.textContent)
      .toContain("Bitte prüfen Sie die Verbindung");
    await act(async () => root.unmount());
  });

  it("verhindert das Löschen eines referenzierten Wiederholungsfelds im Editor", async () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Arbeitsschritte",
      blockType: "repeatable",
      additionalFields: [
        {
          id: "status",
          label: "Status",
          type: "select",
          options: [{ value: "open", label: "Offen" }],
        },
        {
          id: "detail",
          label: "Detail",
          type: "text",
          showForFieldId: "status",
          showForOptionValues: ["open"],
        },
      ],
      outputVariants: {
        patientenbrief: {
          repeatableGroups: {
            __primary: { fieldTexts: { status: { documentationText: "Status dokumentiert" } } },
          },
        },
      },
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => root.render(<DocumentationLibraryClient initialBlocks={[{
      id: definition.block.id,
      title: definition.block.label,
      definition,
      isActive: true,
    }]} />));
    await clickEdit(container, "Bearbeiten");

    const removeButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"))
      .filter((button) => button.textContent === "Zusatzangabe entfernen");
    await act(async () => removeButtons[0]?.click());

    expect(container.querySelector('[role="alert"]')?.textContent).toContain("verweist");
    expect(Array.from(container.querySelectorAll("label"))
      .filter((label) => label.textContent?.startsWith("Feldbezeichnung"))).toHaveLength(2);
    expect(container.textContent).toContain("Status");
    expect(container.textContent).toContain("Detail");
    await act(async () => root.unmount());
  });

  it("löscht einen Baustein erst nach Bestätigung", async () => {
    window.confirm = jest.fn().mockReturnValue(true);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) }) as jest.Mock;
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Kontakt",
      blockType: "text",
      text: "Telefonnummer",
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[{
        id: "block-1",
        title: "Kontakt",
        definition,
        isActive: true,
      }]} />);
    });

    await clickEdit(container, "Löschen");

    expect(window.confirm).toHaveBeenCalledWith("Baustein „Kontakt“ wirklich dauerhaft löschen?");
    expect(global.fetch).toHaveBeenCalledWith("/api/practice/documentation-library/block-1", { method: "DELETE" });
    await act(async () => root.unmount());
  });

  it("erklärt die fünf fachlichen Bausteintypen sichtbar und ohne Backend-Sprache", async () => {
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(<DocumentationLibraryClient initialBlocks={[]} />);
    });

    const typeSelect = container.querySelector<HTMLSelectElement>("select");
    const help = container.querySelector<HTMLElement>("[data-documentation-block-type-help]");
    expect(typeSelect).not.toBeNull();
    expect(help?.textContent).toContain("Nur Ihre Eingabe erscheint im Dokument, ohne Überschrift.");

    const expectedHelp = [
      ["paragraph", "Wird ohne Eingabefeld als normaler Text ausgegeben."],
      ["hint", "Ihre Eingabe erscheint mit ‚Hinweis:‘ hervorgehoben."],
      ["repeatable", "Für wiederholende Angaben wie Fachrichtung, Praxis und Adresse; kompakt und eingerückt."],
      ["list", "Fester Einleitungssatz mit ausgewählten Punkten darunter."],
    ] as const;
    for (const [value, text] of expectedHelp) {
      await act(async () => {
        typeSelect!.value = value;
        typeSelect!.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(help?.textContent).toContain(text);
    }

    expect(container.textContent).not.toContain("SemanticDocument");
    expect(container.textContent).not.toContain("documentationItemType");
    await act(async () => root.unmount());
  });

  it("gruppiert Bausteine nach Vorlagen und zeigt Mehrfachverwendung", async () => {
    const fixedText = buildPracticeDocumentationBlockDefinition({
      title: "Datenschutz- und Sorgfaltshinweis Attest",
      blockType: "paragraph",
      text: "Bitte behandeln Sie diese Bescheinigung sorgfältig.",
    });
    const realHint = buildPracticeDocumentationBlockDefinition({
      title: "Individueller Hinweis",
      blockType: "hint",
      text: "Zusätzliche Information",
    });
    const consent = buildPracticeDocumentationBlockDefinition({
      title: "Einwilligung Befundanforderung – Einleitung",
      blockType: "paragraph",
      text: "Ich willige in die Anforderung ein.",
    });
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <DocumentationLibraryClient
          initialBlocks={[
            { id: "fixed", title: fixedText.block.label, definition: fixedText, isActive: true, usedInTemplates: [{ id: "template-1", name: "Rückfrage an Facharzt" }, { id: "template-2", name: "Einwilligung zur Anforderung von Facharztunterlagen" }] },
            { id: "hint", title: realHint.block.label, definition: realHint, isActive: true, usedInTemplates: [{ id: "template-1", name: "Rückfrage an Facharzt" }] },
            { id: "consent", title: consent.block.label, definition: consent, isActive: true, usedInTemplates: [] },
          ]}
          initialTemplates={[
            { id: "template-1", name: "Rückfrage an Facharzt", placements: [{ blockId: "fixed", section: 1, order: 0 }, { blockId: "hint", section: 2, order: 0 }] },
            { id: "template-2", name: "Einwilligung zur Anforderung von Facharztunterlagen", placements: [{ blockId: "fixed", section: 1, order: 0 }] },
          ]}
        />,
      );
    });

    expect(container.querySelectorAll("details").length).toBeGreaterThanOrEqual(6);
    expect(container.textContent).toContain("Rückfrage an Facharzt");
    expect(container.textContent).toContain("Einwilligung zur Anforderung von Facharztunterlagen");
    expect(container.textContent).toContain("Weitere Bausteine");
    expect(Array.from(container.querySelectorAll("strong")).filter((node) => node.textContent === "Datenschutz- und Sorgfaltshinweis Attest")).toHaveLength(2);
    expect(container.textContent).toContain("Einwilligung Befundanforderung – Einleitung");
    expect(container.textContent).not.toContain("Facharztkommunikation");
    expect(container.textContent).toContain("Festtext");
    expect(container.textContent).toContain("Hinweis");
    expect(container.textContent).toContain("Eingabe erforderlich: nein");
    expect(container.textContent).toContain("Verwendet in 1 Vorlage");
    expect(container.textContent).toContain("Verwendet in 2 Vorlagen");
    expect(container.textContent).toContain("Wird ohne Eingabe als normaler Text ausgegeben.");
    expect(container.textContent).toContain("Ihre Eingabe erscheint hervorgehoben als ‚Hinweis: …‘.");
    expect(container.textContent).toContain("Noch nicht verwendet");

    const usedBlockRow = Array.from(container.querySelectorAll("details"))
      .find((details) => details.querySelector("summary")?.textContent?.includes("Datenschutz- und Sorgfaltshinweis Attest"));
    await act(async () => {
      usedBlockRow?.querySelector<HTMLButtonElement>("button")?.click();
      await Promise.resolve();
    });
    expect(container.textContent).toContain("Änderungen betreffen: Rückfrage an Facharzt, Einwilligung zur Anforderung von Facharztunterlagen.");
    await act(async () => root.unmount());
  });

  it("zeigt Festtext im Formular ohne Eingabefeld", async () => {
    const definition = buildPracticeDocumentationBlockDefinition({
      title: "Ambulante Behandlung",
      blockType: "paragraph",
      text: "Die weitere Behandlung erfolgt ambulant hausärztlich.",
    });
    const frozenBlocks = resolvePracticeDocumentationBlocks([{ definition }]);
    const container = createContainer();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <QuestionnaireFormClient
          token="festtext-test"
          questions={definition.questions}
          frozenBlocks={frozenBlocks}
          source="practice_direct"
          context="office"
          internalWorkflowId={null}
        />,
      );
    });

    expect(container.textContent).toContain("Die weitere Behandlung erfolgt ambulant hausärztlich.");
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("input")).toBeNull();
    await act(async () => root.unmount());
  });
});
