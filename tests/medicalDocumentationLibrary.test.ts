import centralDraft from "@/lib/medicalDocumentation/catalogs/central-medical-documentation-v0.2.0.json";
import {
  combineMedicalOutputSlots,
  generateMedicalDocumentation,
  semanticDocumentWithEditedSlots,
} from "@/lib/medicalDocumentation/render";
import { computeVisibleMedicalFieldIds } from "@/lib/medicalDocumentation/conditions";
import { validateMedicalAnswers } from "@/lib/medicalDocumentation/validateAnswers";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import type {
  MedicalAnswers,
  MedicalModule,
  MedicalScalarField,
} from "@/lib/medicalDocumentation/types";

const catalogResult = validateMedicalCatalog(centralDraft);
if (!catalogResult.ok) throw new Error(JSON.stringify(catalogResult.issues));
const catalog = catalogResult.value;

function moduleById(id: string): MedicalModule {
  const module = catalog.modules.find((candidate) => candidate.id === id);
  if (!module) throw new Error(`Missing catalog module ${id}`);
  return module;
}

function countFields(module: MedicalModule): number {
  return module.fields.reduce(
    (count, field) => count + 1 + (field.type === "repeatable_group" ? field.fields.length : 0),
    0,
  );
}

function representativeScalarValue(field: MedicalScalarField): string {
  if (field.type === "number") return "0";
  if (field.type === "date") return "2026-01-01";
  if (field.type === "time") return "12:00";
  if (field.type === "finding_state") return field.states?.[0] ?? "not_collected";
  if (field.type === "multi_select") return field.options?.[0]?.id ?? "";
  if ("options" in field) return field.options?.[0]?.id ?? "";
  return "synthetischer Testwert";
}

function representativeModuleAnswers(module: MedicalModule): MedicalAnswers {
  return Object.fromEntries(module.fields.map((field) => [
    field.id,
    field.type === "repeatable_group"
      ? JSON.stringify([Object.fromEntries(field.fields.map((child) => [
          child.id,
          representativeScalarValue(child),
        ]))])
      : representativeScalarValue(field),
  ]));
}

describe("central medical documentation draft library", () => {
  it("contains the central draft library and remains unavailable pending clinical review", () => {
    expect(catalog.modules).toHaveLength(89);
    expect(catalog.categories).toHaveLength(24);
    expect(catalog.modules.slice(0, 7).map(({ id }) => id)).toEqual([
      "current-history",
      "general-pain-history",
      "headache-history",
      "vegetative-history",
      "general-examination",
      "vital-measurements",
      "abdomen-examination",
    ]);
    expect(catalog.isSynthetic).toBe(false);
    expect(catalog.clinicalReviewStatus).toBe("not_reviewed");
    expect(catalog.sources).toHaveLength(7);
    expect(catalog.modules.slice(0, 7).every((module) => countFields(module) >= 8)).toBe(true);
  });

  it("renders a representative, explicitly synthetic output for every module", () => {
    for (const module of catalog.modules) {
      const output = generateMedicalDocumentation(
        catalog,
        [module.id],
        representativeModuleAnswers(module),
      );
      expect(output.textBySlot[module.outputSlot]).toContain(module.label);
      expect(output.textBySlot[module.outputSlot]).not.toMatch(/undefined|NaN/u);
    }
  });

  it("keeps absent, unasked, and hidden findings out of generated text", () => {
    const current = moduleById("current-history");
    const absent = generateMedicalDocumentation(catalog, [current.id], {
      "current-symptom-status": "absent",
      "current-chief-complaint": "stale hidden answer",
    });
    expect(absent.noteText).toContain("Aktuelle Beschwerden ausdrücklich verneint.");
    expect(absent.noteText).not.toContain("stale hidden answer");
    expect(absent.noteText).not.toContain("stale hidden answer");
    expect(absent.noteText).not.toContain("unauffällig");

    const empty = generateMedicalDocumentation(catalog, ["general-examination"], {});
    expect(empty.noteText).toBe("");
  });

  it("composes selected headache details into concise prose", () => {
    const headache = moduleById("headache-history");
    const output = generateMedicalDocumentation(catalog, [headache.id], {
      "headache-episodes": JSON.stringify([{
        "headache-location": "frontal",
        "headache-side": "right",
        "headache-quality": "pulsating",
        "headache-intensity": "6",
      }]),
    });
    expect(output.compactText).toBe("Rechtsfrontale, pulsierende Kopfschmerzen, NRS 6/10.");
  });

  it("reveals tenderness quality only after an abnormal pressure-pain finding", () => {
    const abdomen = moduleById("abdomen-examination");
    const regions = abdomen.fields.find(({ id }) => id === "abdomen-regions");
    if (!regions || regions.type !== "repeatable_group") throw new Error("Missing abdominal regions");
    const withoutTenderness = computeVisibleMedicalFieldIds(regions.fields, {});
    expect(withoutTenderness.has("abd-tenderness-quality")).toBe(false);
    const withTenderness = computeVisibleMedicalFieldIds(regions.fields, {
      "abd-tenderness": "abnormal",
    });
    expect(withTenderness.has("abd-tenderness-quality")).toBe(true);
  });

  it("shows weight amount only for a reported change, not for stable weight", () => {
    const vegetative = moduleById("vegetative-history");
    const noDirection = computeVisibleMedicalFieldIds(vegetative.fields, {});
    const stable = computeVisibleMedicalFieldIds(vegetative.fields, { "veg-weight-direction": "stable" });
    const changed = computeVisibleMedicalFieldIds(vegetative.fields, { "veg-weight-direction": "gain" });
    expect(noDirection.has("veg-weight-amount")).toBe(false);
    expect(stable.has("veg-weight-amount")).toBe(false);
    expect(changed.has("veg-weight-amount")).toBe(true);
  });

  it("renders differentiated examination states and selected bowel sounds", () => {
    const exam = moduleById("general-examination");
    const output = generateMedicalDocumentation(catalog, [exam.id], {
      "exam-general-condition": "slightly-reduced",
      "exam-nutrition": "cachectic",
      "exam-consciousness": "somnolent",
      "exam-orientation-time": "not-oriented",
    });
    expect(output.compactText).toContain("Allgemeinzustand: leicht reduziert; Ernährungszustand: kachektisch; Bewusstsein: somnolent.");
    expect(output.noteText).toContain("Orientierung zeitlich: nicht orientiert.");

    const abdomen = moduleById("abdomen-examination");
    const abdominalRegion = generateMedicalDocumentation(catalog, [abdomen.id], {
      "abdomen-regions": JSON.stringify([{ "abd-region": "ruq" }]),
    });

    expect(abdominalRegion.compactText).toBe("");
    expect(generateMedicalDocumentation(catalog, [abdomen.id], {
      "abdomen-bowel-sounds": "absent",
    }).noteText).toContain("Darmgeräusche fehlend.");
    expect(generateMedicalDocumentation(catalog, [abdomen.id], {}).noteText).toBe("");
  });

  it("composes selected cardiac and pulmonary findings without adding unselected laterality", () => {
    const heart = generateMedicalDocumentation(catalog, ["cardiovascular-exam"], {
      "cardiovascular-exam-finding-1": "regular",
      "cardiovascular-exam-finding-2": "clear",
      "cardiovascular-exam-finding-3": "none",
    });
    expect(heart.compactText).toBe("Herztöne rein und rhythmisch, kein Herzgeräusch auskultiert.");

    const lungs = generateMedicalDocumentation(catalog, ["thorax-lung-exam"], {
      "thorax-lung-exam-finding-2": "vesicular",
      "thorax-lung-exam-side": "bilateral",
      "thorax-lung-exam-finding-3": "none",
    });
    expect(lungs.compactText).toBe("Vesikuläres Atemgeräusch beidseits, keine Zusatzgeräusche auskultiert.");

    const oneSided = generateMedicalDocumentation(catalog, ["thorax-lung-exam"], {
      "thorax-lung-exam-finding-2": "reduced",
      "thorax-lung-exam-side": "right",
    });
    expect(oneSided.compactText).toBe("Abgeschwächtes Atemgeräusch rechts.");
    expect(oneSided.compactText).not.toContain("beidseits");
  });

  it("composes abdominal regional findings and omits blank repeatable entries", () => {
    const abdomen = moduleById("abdomen-examination");
    const output = generateMedicalDocumentation(catalog, [abdomen.id], {
      "abdomen-regions": JSON.stringify([
        {
          "abd-region": "rlq",
          "abd-tenderness": "abnormal",
          "abd-tenderness-quality": "localized",
          "abd-guarding": "negative",
        },
        { "abd-region": "epigastrium" },
      ]),
    });
    expect(output.compactText).toBe("Druckschmerz im rechten Unterbauch, umschrieben; keine Abwehrspannung.");
    expect(output.compactText).not.toContain("Eintrag");
    expect(output.compactText.startsWith(".")).toBe(false);
    expect(output.compactText).not.toContain("\n.");
  });

  it("renders multiple side-specific joint findings with grammatical anatomical wording", () => {
    const knee = moduleById("knee-exam");
    const regions = knee.fields.find(({ id }) => id === "knee-exam-anatomical-findings");
    if (!regions || regions.type !== "repeatable_group") throw new Error("Missing knee regions");
    const output = generateMedicalDocumentation(catalog, [knee.id], {
      [regions.id]: JSON.stringify([
        {
          "knee-site": "medial-joint-line",
          "knee-site-side": "right",
          "knee-site-finding": "tenderness",
        },
        {
          "knee-site": "lateral-joint-line",
          "knee-site-side": "left",
          "knee-site-finding": "swelling",
        },
      ]),
    });
    expect(output.compactText).toContain("Druckschmerz am medialen Gelenkspalt rechts.");
    expect(output.compactText).toContain("Schwellung am lateralen Gelenkspalt links.");
    expect(output.compactText).not.toContain("am medialer");
  });

  it("reveals oxygen delivery details only when supplemental oxygen is recorded", () => {
    const vitals = moduleById("vital-measurements");
    const group = vitals.fields.find(({ id }) => id === "vital-readings");
    if (!group || group.type !== "repeatable_group") throw new Error("Missing vital readings");
    const roomAir = computeVisibleMedicalFieldIds(group.fields, {
      "vital-oxygen-status": "room-air",
    });
    const supplemental = computeVisibleMedicalFieldIds(group.fields, {
      "vital-oxygen-status": "supplemental",
    });
    expect(roomAir.has("vital-oxygen-device")).toBe(false);
    expect(supplemental.has("vital-oxygen-device")).toBe(true);
  });

  it("renders repeated medication records without technical row numbering", () => {
    const medications = moduleById("medication-history");
    const output = generateMedicalDocumentation(catalog, [medications.id], {
      "medication-history-status": "known",
      "medication-history-items": JSON.stringify([
        {
          "medication-item-name": "Präparat A",
          "medication-item-dose": "1 Tablette",
        },
        {
          "medication-item-name": "Präparat B",
          "medication-item-dose": "bei Bedarf",
        },
      ]),
    });
    expect(output.noteText).toContain("Arzneimittelname: Präparat A; Dosis: 1 Tablette.");
    expect(output.noteText).toContain("Arzneimittelname: Präparat B; Dosis: bei Bedarf.");
    expect(output.noteText).not.toContain("Eintrag 1");
  });

  it("does not allow contradictory values in single-choice status fields", () => {
    const current = moduleById("current-history");
    const issues = validateMedicalAnswers([current], {
      "current-symptom-status": "present|absent",
    });

    expect(issues.some(({ path }) => path === "current-symptom-status")).toBe(true);
  });

  it("warns about an unexamined overall status with recorded cardiac findings", () => {
    const issues = validateMedicalAnswers([moduleById("cardiovascular-exam")], {
      "cardiovascular-exam-status": "not-examined",
      "cardiovascular-exam-finding-1": "regular",
    });
    expect(issues).toContainEqual(expect.objectContaining({
      severity: "warning",
      path: "cardiovascular-exam.cardiovascular-exam-status-vs-findings",
    }));

    expect(validateMedicalAnswers([moduleById("cardiovascular-exam")], {
      "cardiovascular-exam-status": "not-examined",
    })).toHaveLength(0);
  });

  it("rejects mutually exclusive no-symptom and symptom selections", () => {
    const headache = moduleById("headache-history");
    const issues = validateMedicalAnswers([headache], {
      "headache-episodes": JSON.stringify([{
        "headache-associated": "none, nausea",
      }]),
    });
    expect(issues.some(({ message }) => message.includes("schließt weitere Optionen aus"))).toBe(true);
  });

  it("does not render a hidden relief answer when no relief was reported", () => {
    const pain = moduleById("general-pain-history");
    const output = generateMedicalDocumentation(catalog, [pain.id], {
      "pain-sites": JSON.stringify([{
        "pain-relief-status": "none",
        "pain-relief": "Ruhe",
      }]),
    });
    expect(output.noteText).toContain("Keine lindernden Faktoren angegeben.");
    expect(output.noteText).not.toContain("Ruhe");
  });

  it("renders independent pain sites, laterality, selected qualities, and zero pain scores", () => {
    const pain = moduleById("general-pain-history");
    const output = generateMedicalDocumentation(catalog, [pain.id], {
      "pain-sites": JSON.stringify([
        {
          "pain-location": "head",
          "pain-side": "right",
          "pain-quality": "throbbing",
          "pain-intensity": "6",
          "pain-frequency": "intermittent",
        },
        {
          "pain-location": "abdomen",
          "pain-side": "midline",
          "pain-quality": "cramping",
          "pain-intensity": "0",
          "pain-frequency": "episodic",
        },
      ]),
    });
    expect(output.noteText).toContain("Lokalisation: Kopf; Seite: rechts; Schmerzqualität: pulsierend; Schmerzintensität (NRS): 6/10");
    expect(output.noteText).toContain("Lokalisation: Abdomen; Seite: mittig; Schmerzqualität: krampfartig; Schmerzintensität (NRS): 0/10");
    expect(output.noteText.split("\n")[1]).toBe(
      "Lokalisation: Kopf; Seite: rechts; Schmerzqualität: pulsierend; Schmerzintensität (NRS): 6/10; Auftreten: intermittierend.",
    );
  });

  it("shows conditional headache details only for an explicitly reported aura", () => {
    const headache = moduleById("headache-history");
    const output = generateMedicalDocumentation(catalog, [headache.id], {
      "headache-episodes": JSON.stringify([
        {
          "headache-location": "frontal",
          "headache-side": "right",
          "headache-quality": "pulsating",
          "headache-intensity": "6",
          "headache-aura": "absent",
          "headache-aura-detail": "must not appear",
        },
      ]),
    });

    {
      const composedCatalog = structuredClone(catalog);
      const headache = composedCatalog.modules.find(({ id }) => id === "headache-history")!;
      const episodes = headache.fields.find(({ id }) => id === "headache-episodes");
      if (!episodes || episodes.type !== "repeatable_group") throw new Error("Missing headache episodes");
      episodes.outputs.krankenblatt = {
        kind: "repeatable",
        template: "{{locationphrase}}[[?qualityphrase]], {{qualityphrase}}[[/qualityphrase]] Kopfschmerzen[[?intensity]], NRS {{intensity}}/10[[/intensity]].",
        bindings: {
          locationphrase: {
            fieldIds: ["headache-side", "headache-location"],
            optionTexts: {
              right: "rechts",
              left: "links",
              bilateral: "beidseits ",
              alternating: "seitenwechselnde ",
              midline: "mittige ",
              frontal: "frontale",
              temporal: "temporale",
              occipital: "okzipitale",
              parietal: "parietale",
              orbital: "periorbitale",
              facial: "faziale",
              diffuse: "diffuse",
              neck: "zervikogene",
              other: "lokalisierte",
            },
            capitalize: true,
          },
          qualityphrase: {
            fieldIds: ["headache-quality"],
            optionTexts: {
              pulsating: "pulsierende",
              throbbing: "pochende",
              pressing: "drückende",
              tightening: "beengende",
              stabbing: "stechende",
              boring: "bohrende",
              burning: "brennende",
              dull: "dumpfe",
              other: "andersartige",
            },
            separator: " und ",
          },
          intensity: { fieldIds: ["headache-intensity"] },
        },
      };
      const validation = validateMedicalCatalog(composedCatalog);
      if (!validation.ok) throw new Error(JSON.stringify(validation.issues));
      const output = generateMedicalDocumentation(validation.value, [headache.id], {
        "headache-episodes": JSON.stringify([{
          "headache-location": "frontal",
          "headache-side": "right",
          "headache-quality": "pulsating",
          "headache-intensity": "6",
        }]),
      });
      expect(output.compactText).toBe("Rechtsfrontale, pulsierende Kopfschmerzen, NRS 6/10.");
      expect(output.compactText).not.toContain("Kopfschmerzepisode");
      expect(output.compactText).not.toContain("Lokalisation:");
    }
    expect(output.noteText).toContain("Rechtsfrontale, pulsierende Kopfschmerzen, NRS 6/10, Aura ausdrücklich verneint.");
    expect(output.noteText).toContain("Aura ausdrücklich verneint");
    expect(output.noteText).not.toContain("must not appear");
    expect(output.noteText).not.toContain("Kopfschmerzepisode");
  });

  it("records explicit normal findings and differentiates them from omitted findings", () => {
    const exam = moduleById("general-examination");
    const empty = generateMedicalDocumentation(catalog, [exam.id], {});
    const confirmed = generateMedicalDocumentation(catalog, [exam.id], {
      "exam-general-condition": "normal",
      "exam-thyroid": "not_examined",
    });
    expect(empty.noteText).toBe("");
    expect(confirmed.noteText).toContain("Allgemeinzustand: unauffällig.");
    expect(confirmed.noteText).toContain("Schilddrüse: nicht untersucht.");
    expect(generateMedicalDocumentation(catalog, [exam.id], {
      "exam-skin": "negative",
    }).noteText).not.toContain("Haut:");
    expect(validateMedicalAnswers([exam], {
      "exam-skin": "negative",
    }).some(({ path }) => path === "exam-skin")).toBe(true);
  });

  it("combines modules into the existing XML-v2 slots and uses edited text", () => {
    const projection = generateMedicalDocumentation(
      catalog,
      ["current-history", "vital-measurements", "abdomen-examination"],
      {
        "current-symptom-status": "present",
        "current-chief-complaint": "Bauchschmerzen",
        "body-weight": "0",
        "abdomen-skin": "normal",
      },
    );
    expect(projection.semanticDocument.sections.map(({ slot, items }) => [slot, items.length])).toEqual([
      [1, 3],
      [2, 2],
      [3, 2],
    ]);
    expect(projection.textBySlot[2]).toContain("Körpergewicht: 0 kg.");

    const edited = semanticDocumentWithEditedSlots(projection, {
      1: "Manuell angepasste Anamnese.",
    });
    const xml = buildStructuredAppXml(edited);
    expect(xml).toContain("<documentTitle>Zentrale medizinische Dokumentationsbibliothek – fachlich ungeprüfter Entwurf</documentTitle>");
    expect(xml).toContain("<item type=\"bodyText\">Manuell angepasste Anamnese.</item>");
    expect(combineMedicalOutputSlots({
      1: "Anamnese",
      2: "Vitalwerte",
      3: "Abdomenbefund",
    })).toBe("Anamnese\nVitalwerte\nAbdomenbefund");
  });
});
