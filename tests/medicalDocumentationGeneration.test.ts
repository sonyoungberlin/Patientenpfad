import { readFileSync } from "node:fs";
import { join } from "node:path";
import syntheticCatalogJson from "@/lib/medicalDocumentation/catalogs/synthetic-pilot-v1.json";
import { evaluateMedicalCondition, computeVisibleMedicalFieldIds } from "@/lib/medicalDocumentation/conditions";
import {
  combineMedicalOutputSlots,
  generateMedicalDocumentation,
  semanticDocumentWithEditedSlots,
} from "@/lib/medicalDocumentation/render";
import { validateMedicalAnswers } from "@/lib/medicalDocumentation/validateAnswers";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import type { MedicalCatalog, MedicalField, MedicalModule } from "@/lib/medicalDocumentation/types";

const catalogResult = validateMedicalCatalog(syntheticCatalogJson);
if (!catalogResult.ok) throw new Error(JSON.stringify(catalogResult.issues));
const catalog = catalogResult.value;

function moduleById(id: string): MedicalModule {
  const module = catalog.modules.find((candidate) => candidate.id === id);
  if (!module) throw new Error(`Missing test module ${id}`);
  return module;
}

describe("medical documentation generation", () => {
  it("does not produce normal findings for unset fields", () => {
    const output = generateMedicalDocumentation(
      catalog,
      ["synthetic-pain-module"],
      { "synthetic-pain-location": "head" },
    );
    expect(output.noteText).not.toContain("unauffällig");
    expect(output.noteText).not.toContain("verneint");
  });

  it("excludes stale answers from hidden fields and prevents them opening descendants", () => {
    const fields: MedicalField[] = [
      {
        id: "gate",
        label: "Gate",
        type: "select",
        options: [{ id: "open", label: "Open" }],
        outputs: { krankenblatt: { kind: "options", optionTexts: { open: "open" } } },
      },
      {
        id: "hidden-controller",
        label: "Controller",
        type: "text",
        visibleWhen: { fieldId: "gate", operator: "equals", value: "open" },
        outputs: { krankenblatt: { kind: "value", template: "{{value}}" } },
      },
      {
        id: "descendant",
        label: "Descendant",
        type: "text",
        visibleWhen: {
          not: { fieldId: "hidden-controller", operator: "equals", value: "no" },
        },
        outputs: { krankenblatt: { kind: "value", template: "LEAK: {{value}}" } },
      },
    ];
    const visible = computeVisibleMedicalFieldIds(fields, {
      "hidden-controller": "yes",
      descendant: "stale-sensitive-value",
    });
    expect(visible.has("hidden-controller")).toBe(false);
    expect(visible.has("descendant")).toBe(false);
    expect(evaluateMedicalCondition(
      { fieldId: "hidden-controller", operator: "equals", value: "yes" },
      { "hidden-controller": "yes" },
      () => false,
      new Map(fields.map((field) => [field.id, field])),
    )).toBe(false);
  });

  it("treats numeric zero as a present value for conditions, validation and output", () => {
    const module = moduleById("synthetic-vitals-module");
    const zero = { "synthetic-systolic": "0" };
    expect(validateMedicalAnswers([module], zero)).toEqual([]);
    expect(evaluateMedicalCondition(
      { fieldId: "synthetic-systolic", operator: "isAnswered" },
      zero,
      () => true,
      new Map(module.fields.map((field) => [field.id, field])),
    )).toBe(true);
    expect(generateMedicalDocumentation(catalog, [module.id], zero).noteText).toContain("Messwert: 0 mmHg");
  });

  it("keeps repeated findings independent and omits hidden row answers", () => {
    const module = moduleById("synthetic-pain-module");
    const output = generateMedicalDocumentation(catalog, [module.id], {
      "synthetic-pain-sites": JSON.stringify([
        {
          "synthetic-site-location": "upper",
          "synthetic-site-intensity": "0",
          "synthetic-site-status": "normal",
        },
        {
          "synthetic-site-location": "lower",
          "synthetic-site-intensity": "4",
          "synthetic-site-status": "negative",
        },
      ]),
    });
    expect(output.noteText).toContain("Synthetische Schmerzstelle 1: oberer Bereich; Intensität 0/10");
    expect(output.noteText).toContain("Synthetische Schmerzstelle 2: unterer Bereich; Intensität 4/10; Synthetischer Oberflächenbefund: konkret verneint");
    expect(output.noteText).not.toContain("Synthetischer Oberflächenbefund: nach ausdrücklicher Auswahl unauffällig");
  });

  it("uses shared SemanticDocument slots and preserves hand-edited text in XML v2", () => {
    const projection = generateMedicalDocumentation(
      catalog,
      ["synthetic-pain-module", "synthetic-vitals-module"],
      {
        "synthetic-pain-location": "chest",
        "synthetic-systolic": "0",
      },
    );
    expect(projection.semanticDocument.sections[0].items[0].text).toBe("Synthetische Schmerzerfassung");
    expect(projection.semanticDocument.sections[1].items[0].text).toBe("Synthetische Messwerte");
    const edited = semanticDocumentWithEditedSlots(projection, {
      1: "Manuell bearbeiteter Slot 1",
      2: "Manuell bearbeiteter Slot 2",
    });
    const xml = buildStructuredAppXml(edited);
    expect(xml).toContain('<appExport version="2.0">');
    expect(xml).toContain("<documentTitle>Synthetischer Pilotkatalog – nicht klinisch validiert</documentTitle>");
    expect(xml).toContain('<section slot="1">\n    <item type="bodyText">Manuell bearbeiteter Slot 1</item>');
    expect(xml).toContain('<section slot="2">\n    <item type="bodyText">Manuell bearbeiteter Slot 2</item>');
    expect(xml).toContain('<section slot="3"></section>');
    expect(combineMedicalOutputSlots({ 1: "Slot eins", 2: "Slot zwei", 3: "" })).toBe("Slot eins\nSlot zwei");

    const macro = readFileSync(join(process.cwd(), "AppTextImport.bas"), "utf8");
    expect(macro).toContain('"APP_TEXT_" & slotValue');
    expect(macro).toContain('FindContentControlByTag("APP_TITLE")');
  });

  it("keeps output variants deterministic and distinct", () => {
    const selected = ["synthetic-pain-module"];
    const answers = { "synthetic-pain-location": "head" };
    const clinical = generateMedicalDocumentation(catalog, selected, answers, "krankenblatt");
    const referral = generateMedicalDocumentation(catalog, selected, answers, "facharztbrief");
    const patient = generateMedicalDocumentation(catalog, selected, answers, "patientenbrief");
    expect(clinical.noteText).not.toBe(referral.noteText);
    expect(referral.noteText).not.toBe(patient.noteText);
    expect(patient.noteText).toContain("Sie berichten");
  });
});

it("keeps catalog data typed independently from persisted practice documentation", () => {
  expect(catalog.isSynthetic).toBe(true);
  expect(catalog).not.toHaveProperty("practiceId");
  expect((catalog as MedicalCatalog).schemaVersion).toBe(1);
});
