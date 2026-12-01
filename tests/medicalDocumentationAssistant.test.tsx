/**
 * @jest-environment jsdom
 */

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import MedicalDocumentationAssistant from "@/components/medicalDocumentation/MedicalDocumentationAssistant";
import centralCatalog from "@/lib/medicalDocumentation/catalogs/central-medical-documentation-v0.2.0.json";
import pilotCatalog from "@/lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const validation = validateMedicalCatalog(pilotCatalog);
if (!validation.ok) throw new Error(JSON.stringify(validation.issues));
const centralValidation = validateMedicalCatalog(centralCatalog);
if (!centralValidation.ok) throw new Error(JSON.stringify(centralValidation.issues));

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = Object.getPrototypeOf(element) as HTMLInputElement | HTMLTextAreaElement;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("synthetic medical documentation UI", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    jest.restoreAllMocks();
  });

  it("navigates categories, renders conditional inputs, preserves edits and copies the live text", async () => {
    const fetchMock = jest.fn();
    Object.defineProperty(globalThis, "fetch", {
      configurable: true,
      writable: true,
      value: fetchMock,
    });
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <MedicalDocumentationAssistant catalog={validation.value} />,
    ));

    expect(container.textContent).toContain("NUR SYNTHETISCHE TESTDATEN");
    expect(container.querySelector("[data-q-download-xml-v2]")).toBeNull();
    expect(container.querySelector("[data-q-pdf-variant]")).toBeNull();
    const preview = () => container.querySelector<HTMLTextAreaElement>(
      '[aria-label="Bearbeitbarer Krankenblatttext, Ausgabebereich 1"]',
    )!;
    expect(preview().value).toBe("");

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Synthetische Anamnese")!.click();
    });
    const moduleCheckbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => {
      moduleCheckbox.click();
    });

    const location = container.querySelector<HTMLButtonElement>(
      '[data-q-select="synthetic-pain-location:chest"]',
    );
    expect(location).not.toBeNull();
    await act(async () => location!.click());
    expect(preview().value).toContain("Synthetische Schmerzen im Thoraxbereich.");
    expect(container.querySelector('[data-q-select="synthetic-pain-side:left"]')).not.toBeNull();

    await act(async () => {
      container.querySelector<HTMLButtonElement>(
        '[data-q-multiselect="synthetic-pain-character:burning"]',
      )!.click();
    });
    const radiation = container.querySelector<HTMLInputElement>("#synthetic-pain-radiation");
    expect(radiation).not.toBeNull();
    expect(radiation?.tagName).toBe("INPUT");
    await act(async () => setValue(radiation!, "synthetische Ausstrahlung"));
    expect(preview().value).toContain("Synthetische Ausstrahlung: synthetische Ausstrahlung.");

    const editablePreview = preview();
    expect(editablePreview).not.toBeNull();
    await act(async () => setValue(editablePreview!, "Ärztlich bearbeiteter Text."));
    const intensity = container.querySelector<HTMLInputElement>("#synthetic-pain-intensity")!;
    await act(async () => setValue(intensity, "0"));
    expect(preview().value).toBe("Ärztlich bearbeiteter Text.");

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Text aus den Angaben neu erzeugen")!.click();
    });
    expect(preview().value).toContain("Synthetische Schmerzintensität: 0/10.");

    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-q-copy-note]")!.click();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Synthetische Schmerzintensität: 0/10."));
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => root.unmount());
  });
});

describe("central medical catalog development preview", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    jest.restoreAllMocks();
  });

  it("searches modules, synchronizes the abdominal diagram and preserves answers when switching modules", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <MedicalDocumentationAssistant catalog={centralValidation.value} developmentPreview />,
    ));

    expect(container.textContent).toContain("ENTWICKLUNGSVORSCHAU – NICHT FACHLICH GEPRÜFT");
    const search = container.querySelector<HTMLInputElement>("#medical-module-search")!;
    await act(async () => setValue(search, "Abdomenuntersuchung"));
    const moduleCheckbox = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((checkbox) => checkbox.parentElement?.textContent?.includes("Abdomenuntersuchung"));
    expect(moduleCheckbox).toBeDefined();
    await act(async () => moduleCheckbox!.click());
    const examRoot = [...container.querySelectorAll<HTMLButtonElement>('nav[aria-label="Hauptbereiche"] button')]
      .find((button) => button.textContent === "Körperliche Untersuchung")!;
    await act(async () => examRoot.click());
    expect(examRoot.getAttribute("aria-current")).toBe("page");
    const examDetails = container.querySelector<HTMLDetailsElement>("details")!;
    expect(examDetails.open).toBe(false);
    await act(async () => {
      examDetails.querySelector("summary")!.click();
    });
    expect(examDetails.open).toBe(true);

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Eintrag hinzufügen")!.click();
    });
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-q-select="abd-region:ruq"]')!.click();
    });
    const rightUpperAbdomen = container.querySelector<SVGGElement>(
      '[role="radio"][aria-label="rechter Oberbauch"]',
    )!;
    expect(rightUpperAbdomen.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value).toBe("");
    await act(async () => {
      container.querySelector<HTMLButtonElement>('[data-q-select="abd-tenderness:abnormal"]')!.click();
    });
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .toContain("Druckschmerz im rechten Oberbauch");
    const leftLowerAbdomen = container.querySelector<SVGGElement>(
      '[role="radio"][aria-label="linker Unterbauch"]',
    )!;
    await act(async () => {
      leftLowerAbdomen.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(leftLowerAbdomen.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .toContain("im linken Unterbauch");

    await act(async () => {
      container.querySelector<HTMLButtonElement>('[aria-label="Abdomenuntersuchung abwählen"]')!.click();
    });
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value).toBe("");
    await act(async () => moduleCheckbox!.click());
    expect(container.querySelector<HTMLButtonElement>('[data-q-select="abd-region:ruq"]')).not.toBeNull();
    expect(container.querySelector<SVGGElement>(
      '[role="radio"][aria-label="rechter Oberbauch"]',
    )?.getAttribute("aria-checked")).toBe("false");
    expect(container.querySelector<SVGGElement>(
      '[role="radio"][aria-label="linker Unterbauch"]',
    )?.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .toContain("im linken Unterbauch");

    await act(async () => root.unmount());
  });

  it("synchronizes anatomical patient-side selection with conventional fields", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <MedicalDocumentationAssistant catalog={centralValidation.value} developmentPreview />,
    ));

    await act(async () => setValue(
      container.querySelector<HTMLInputElement>("#medical-module-search")!,
      "Allgemeine Schmerzanamnese",
    ));
    const moduleCheckbox = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((checkbox) => checkbox.parentElement?.textContent?.includes("Allgemeine Schmerzanamnese"));
    expect(moduleCheckbox).toBeDefined();
    await act(async () => moduleCheckbox!.click());
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Eintrag hinzufügen")!.click();
    });

    const firstEntry = () => container.querySelector<HTMLElement>(
      'section[aria-label="Schmerzlokalisation, Eintrag 1"]',
    )!;
    const patientRightKnee = firstEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Knie, Patientenseite rechts (im Schema links)"]',
    )!;
    await act(async () => {
      patientRightKnee.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(patientRightKnee.getAttribute("aria-checked")).toBe("true");
    expect(firstEntry().querySelector<HTMLButtonElement>('[data-q-select="pain-location:knee"]')
      ?.getAttribute("aria-checked")).toBe("true");
    expect(firstEntry().querySelector<HTMLButtonElement>('[data-q-select="pain-side:right"]')
      ?.getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Eintrag hinzufügen")!.click();
    });
    const secondEntry = () => container.querySelector<HTMLElement>(
      'section[aria-label="Schmerzlokalisation, Eintrag 2"]',
    )!;
    const patientLeftShoulder = secondEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Schulter, Patientenseite links (im Schema rechts)"]',
    )!;
    await act(async () => {
      patientLeftShoulder.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(patientLeftShoulder.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      secondEntry().querySelector<HTMLButtonElement>('[data-q-select="pain-side:bilateral"]')!.click();
    });
    expect(secondEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Schulter, Patientenseite rechts (im Schema links)"]',
    )?.getAttribute("aria-checked")).toBe("true");
    expect(patientLeftShoulder.getAttribute("aria-checked")).toBe("true");

    await act(async () => {
      firstEntry().querySelector<HTMLButtonElement>('[data-q-select="pain-side:left"]')!.click();
    });
    const patientLeftKnee = firstEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Knie, Patientenseite links (im Schema rechts)"]',
    )!;
    expect(patientLeftKnee.getAttribute("aria-checked")).toBe("true");
    expect(secondEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Schulter, Patientenseite links (im Schema rechts)"]',
    )?.getAttribute("aria-checked")).toBe("true");
    const midlineHead = firstEntry().querySelector<SVGGElement>(
      '[role="radio"][aria-label="Kopf"]',
    )!;
    await act(async () => {
      midlineHead.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(firstEntry().querySelector<HTMLButtonElement>('[data-q-select="pain-side:right"]')
      ?.getAttribute("aria-checked")).toBe("false");
    await act(async () => root.unmount());
  });

  it("applies quick findings only on request without overwriting existing entries", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <MedicalDocumentationAssistant catalog={centralValidation.value} developmentPreview />,
    ));

    await act(async () => setValue(
      container.querySelector<HTMLInputElement>("#medical-module-search")!,
      "Allgemeiner Untersuchungsbefund",
    ));
    const moduleCheckbox = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((checkbox) => checkbox.parentElement?.textContent?.includes("Allgemeiner Untersuchungsbefund"));
    expect(moduleCheckbox).toBeDefined();
    await act(async () => moduleCheckbox!.click());
    const existingFinding = container.querySelector<HTMLButtonElement>(
      '[data-q-select="exam-general-condition:reduced"]',
    )!;
    await act(async () => existingFinding.click());

    const quickFinding = [...container.querySelectorAll<HTMLDetailsElement>("details")]
      .find((details) => details.textContent?.includes("Schnellbefund ansehen: Allgemeiner Untersuchungsbefund"));
    expect(quickFinding).toBeDefined();
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .not.toContain("Ernährungszustand");
    await act(async () => quickFinding!.querySelector("summary")!.click());
    expect(quickFinding!.textContent).toContain("(bereits ausgefüllt; bleibt unverändert)");
    expect(quickFinding!.textContent).toContain("(wird nur durch bewusste Auswahl gesetzt)");
    await act(async () => {
      [...quickFinding!.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent?.includes("leere Felder mit diesen Befunden ergänzen"))!.click();
    });
    expect(container.querySelector<HTMLButtonElement>('[data-q-select="exam-general-condition:reduced"]')
      ?.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLButtonElement>('[data-q-select="exam-nutrition:normal"]')
      ?.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .toContain("Ernährungszustand: regelrecht");
    await act(async () => root.unmount());
  });

  it("applies an explicit quick finding to an empty repeatable row", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(
      <MedicalDocumentationAssistant catalog={centralValidation.value} developmentPreview />,
    ));

    await act(async () => setValue(
      container.querySelector<HTMLInputElement>("#medical-module-search")!,
      "Abdomenuntersuchung",
    ));
    const moduleCheckbox = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find((checkbox) => checkbox.parentElement?.textContent?.includes("Abdomenuntersuchung"));
    expect(moduleCheckbox).toBeDefined();
    await act(async () => moduleCheckbox!.click());
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent === "Eintrag hinzufügen")!.click();
    });

    const quickFinding = [...container.querySelectorAll<HTMLDetailsElement>("details")]
      .find((details) => details.textContent?.includes("Schnellbefund ansehen: Abdomenbefund"));
    expect(quickFinding).toBeDefined();
    await act(async () => quickFinding!.querySelector("summary")!.click());
    await act(async () => {
      [...quickFinding!.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent?.includes("leere Felder mit diesen Befunden ergänzen"))!.click();
    });
    expect(container.querySelector<HTMLButtonElement>('[data-q-select="abd-region:diffuse"]')
      ?.getAttribute("aria-checked")).toBe("true");
    expect(container.querySelector<HTMLTextAreaElement>("#medical-documentation-live-preview")!.value)
      .toContain("Kein Druckschmerz");
    await act(async () => root.unmount());
  });
});
