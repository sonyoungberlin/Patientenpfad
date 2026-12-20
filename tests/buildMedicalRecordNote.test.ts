/**
 * Tests für buildMedicalRecordNote.
 *
 * Prüft den blockbasierten Aufbau:
 * - Titel-Logik (AU, Rezept, gemischt) bleibt unverändert
 * - Block-Header werden aus BLOCK_CATALOG[id].label übernommen
 * - Pro Block werden die Fragen in Katalog-Reihenfolge ausgegeben
 * - Doppelte questionIds erscheinen blockübergreifend nur einmal
 * - Leere Werte werden weggelassen
 * - Mehrzeilige Textarea-Werte (z.B. ADDRESS_POSTAL) erhalten ihre
 *   Newlines als Folgezeilen unterhalb des Labels
 * - Gespeicherte Inhalte werden vollständig ausgegeben
 */

import { buildMedicalRecordNote, buildMedicalRecordOutput } from "@/lib/questionnaire/buildMedicalRecordNote";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import { QUESTION_CATALOG } from "@/lib/questionnaire/blockCatalog";
import { buildFrozenBlocks } from "@/lib/questionnaire/frozenBlocks";
import { buildInternalWorkflowBlocks } from "@/lib/questionnaire/internalWorkflowRegistry";
import { normalizeTextForPvs } from "@/lib/questionnaire/normalizeTextForPvs";
import { getQuestionOptionValues } from "@/lib/questionnaire/questionOptions";

describe("normalizeTextForPvs", () => {
  it("ersetzt nur die bekannten typografischen Sonderzeichen", () => {
    expect(normalizeTextForPvs("– — … “Zitat” „Zitat“ «Zitat» ‘Zitat’ ’Zitat’\u00a0•"))
      .toBe('- - ... "Zitat" "Zitat" "Zitat" \'Zitat\' \'Zitat\' -');
  });

  it("erhält deutsche Buchstaben und entfernt Fragezeichen", () => {
    const text = "Ä Ö Ü ä ö ü ß: Weiß? Größe – Ende";
    expect(normalizeTextForPvs(text)).toBe("Ä Ö Ü ä ö ü ß: Weiß Größe - Ende");
  });
});

describe("buildMedicalRecordNote – DigitalRequest-Snapshot", () => {
  it("setzt den ursprünglichen Kontext vor die Folgeantworten", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
      digitalRequestSnapshot: {
        submitter_name: "Erika Muster",
        birth_date: null,
        submitter_email: "erika@example.com",
        patient_relationship: "existing_patient",
        request_intent: "existing_appointment",
        concern_text: "Terminfrage",
        requested_topics: ["AU"],
      },
    });

    expect(result.indexOf("Ursprüngliche digitale Anfrage")).toBeLessThan(result.indexOf("Beschwerden: Husten"));
    expect(result).toContain("Patientenangabe: Bestandspatient/in");
    expect(result).toContain("Art der Anfrage: Ergänzung zu bestehendem Termin");
    expect(result).toContain("Anfragekategorien: Arbeitsunfähigkeitsbescheinigung");
    expect(result).not.toContain("existing_patient");
  });

  it("bleibt ohne Snapshot unverändert und akzeptiert null-Felder", () => {
    const legacy = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const withEmptySnapshot = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
      digitalRequestSnapshot: {
        submitter_name: null,
        birth_date: null,
        submitter_email: null,
        patient_relationship: null,
        request_intent: null,
        concern_text: null,
        requested_topics: null,
      },
    });
    expect(withEmptySnapshot).toContain("Ursprüngliche digitale Anfrage");
    expect(buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
      digitalRequestSnapshot: null,
    })).toBe(legacy);
  });
});

describe("buildMedicalRecordNote – dokumentweiter Patientenabschluss", () => {
  const input = {
    answers: {
      FACHAERZTE: JSON.stringify([
        { erkrankung: "Befund", bereich: "Kardiologie", name: "Praxis 1", adresse: "Adresse 1" },
        { erkrankung: "Befund", bereich: "Neurologie", name: "Praxis 2", adresse: "Adresse 2" },
        { erkrankung: "Befund", bereich: "Dermatologie", name: "Praxis 3", adresse: "Adresse 3" },
        { erkrankung: "Befund", bereich: "Orthopädie", name: "Praxis 4", adresse: "Adresse 4" },
        { erkrankung: "Befund", bereich: "Radiologie", name: "Praxis 5", adresse: "Adresse 5" },
      ]),
    },
    selected_block_ids: ["FACHAERZTE"],
    submittedAt: new Date("2026-09-20T10:00:00.000Z"),
  };

  it("erscheint bei true genau einmal mit Ort und Dokumentdatum in allen strukturierten Textpfaden", () => {
    const output = buildMedicalRecordOutput({
      ...input,
      patientSignatureRequired: true,
      patientSignatureCity: "Berlin",
    });
    expect(output.noteText.match(/Unterschrift Patient\/in:/g)).toHaveLength(1);
    expect(output.noteText).toContain("Ort, Datum: Berlin, 20.09.26");
    expect(output.semanticDocument.sections[2].items).toHaveLength(1);
    expect(buildStructuredAppXml(output.semanticDocument)).toContain("Unterschrift Patient/in:");
  });

  it("gibt bei false keinen Abschluss aus und erfindet ohne Ort keine Ortsangabe", () => {
    const withoutSignature = buildMedicalRecordNote({ ...input, patientSignatureRequired: false });
    expect(withoutSignature).not.toContain("Unterschrift Patient/in:");

    const withoutCity = buildMedicalRecordNote({
      ...input,
      patientSignatureRequired: true,
      submittedAt: null,
    });
    expect(withoutCity).toContain("Ort, Datum: -");
    expect(withoutCity).not.toContain("Berlin");
  });
});

describe("buildMedicalRecordNote – Titel", () => {
  it("liefert 'AU-Anfrage (digital)' wenn nur ARBEITSUNFAEHIGKEIT gewählt", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten", AU_START_DATE: "2024-01-10" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result.split("\n")[0]).toBe("AU-Anfrage (digital)");
  });

  it("liefert 'Rezeptanfrage (digital)' wenn nur REZEPT gewählt", () => {
    const result = buildMedicalRecordNote({
      answers: { PRESCRIPTION_TYPE: "Dauermedikation" },
      selected_block_ids: ["REZEPT"],
    });
    expect(result.split("\n")[0]).toBe("Rezeptanfrage (digital)");
  });

  it("liefert 'Digitale Anfrage' bei AU + REZEPT", () => {
    const result = buildMedicalRecordNote({
      answers: {},
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT", "REZEPT"],
    });
    expect(result.split("\n")[0]).toBe("Digitale Anfrage");
  });

  it("liefert 'Digitale Anfrage' wenn nur UEBERWEISUNG gewählt", () => {
    const result = buildMedicalRecordNote({
      answers: { REF_SPECIALTY: "Kardiologie" },
      selected_block_ids: ["UEBERWEISUNG"],
    });
    expect(result.split("\n")[0]).toBe("Digitale Anfrage");
  });

  it("liefert 'Digitale Anfrage' wenn keine relevanten Blöcke gewählt", () => {
    const result = buildMedicalRecordNote({
      answers: {},
      selected_block_ids: ["KONTAKT"],
    });
    expect(result.split("\n")[0]).toBe("Digitale Anfrage");
  });
});

describe("buildMedicalRecordNote – AU-Block", () => {
  it("enthält Beschwerden und Beginn", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten, Fieber", AU_START_DATE: "2024-01-08" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Beschwerden: Husten, Fieber");
    expect(lines).toContain("Beginn: 2024-01-08");
  });

  it("lässt leere Felder weg", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "", AU_START_DATE: "" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Beschwerden:"))).toBe(false);
    expect(lines.some((l) => l.startsWith("Beginn:"))).toBe(false);
  });

  it("lässt AU-Felder weg wenn ARBEITSUNFAEHIGKEIT nicht in Block-IDs", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: "Husten", AU_START_DATE: "2024-01-08" },
      selected_block_ids: ["REZEPT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Beschwerden:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – Rezept-Block", () => {
  it("enthält Rezeptart und Medikament", () => {
    const result = buildMedicalRecordNote({
      answers: {
        PRESCRIPTION_TYPE: "Dauermedikation",
        PRESCRIPTION_MEDICATION: "Metformin 500 mg",
      },
      selected_block_ids: ["REZEPT"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Rezeptart: Dauermedikation");
    expect(lines).toContain("Medikament: Metformin 500 mg");
  });

  it("lässt optionales Medikament weg wenn leer", () => {
    const result = buildMedicalRecordNote({
      answers: { PRESCRIPTION_TYPE: "Dauermedikation", PRESCRIPTION_MEDICATION: "" },
      selected_block_ids: ["REZEPT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Medikament:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – Überweisung-Block", () => {
  it("enthält Fachrichtung und Termin-Status", () => {
    const result = buildMedicalRecordNote({
      answers: { REF_SPECIALTY: "Orthopädie", REF_APPOINTMENT_EXISTS: "Ja" },
      selected_block_ids: ["UEBERWEISUNG"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Fachrichtung: Orthopädie");
    expect(lines).toContain("Termin vorhanden: Ja");
  });

  it("lässt Termin weg wenn leer", () => {
    const result = buildMedicalRecordNote({
      answers: { REF_SPECIALTY: "Dermatologie", REF_APPOINTMENT_EXISTS: "" },
      selected_block_ids: ["UEBERWEISUNG"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Termin vorhanden:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – Kontakt-Block", () => {
  it("gibt 'Kontaktdaten'-Header und Telefonnummer aus", () => {
    const result = buildMedicalRecordNote({
      answers: { CONTACT_PHONE: "0170 1234567" },
      selected_block_ids: ["KONTAKT", "ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Kontaktdaten");
    expect(lines).toContain("Tel.: 0170 1234567");
  });

  it("lässt Telefon weg wenn KONTAKT nicht in Block-IDs", () => {
    const result = buildMedicalRecordNote({
      answers: { CONTACT_PHONE: "0170 1234567" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Tel.:"))).toBe(false);
    expect(lines).not.toContain("Kontaktdaten");
  });

  it("lässt Telefon und Header weg wenn alle Werte leer", () => {
    const result = buildMedicalRecordNote({
      answers: { CONTACT_PHONE: "" },
      selected_block_ids: ["KONTAKT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Tel.:"))).toBe(false);
    expect(lines).not.toContain("Kontaktdaten");
  });

  it("enthält E-Mail und Doctolib zusätzlich zur Telefonnummer", () => {
    const result = buildMedicalRecordNote({
      answers: {
        CONTACT_PHONE: "0170 1234567",
        CONTACT_EMAIL: "patient@example.com",
        CONTACT_DOCTOLIB: "ja",
      },
      selected_block_ids: ["KONTAKT"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Kontaktdaten");
    expect(lines).toContain("Tel.: 0170 1234567");
    expect(lines).toContain("E-Mail: patient@example.com");
    expect(lines).toContain("Doctolib: Ja");
  });
});

describe("buildMedicalRecordNote – Adresse-Block", () => {
  it("gibt eigenen 'Adresse'-Header aus (nicht kombiniert mit Kontakt)", () => {
    const result = buildMedicalRecordNote({
      answers: { ADDRESS_POSTAL: "Musterstraße 1, 10115 Berlin" },
      selected_block_ids: ["ADRESSE"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Adresse");
    expect(lines).toContain("Adresse: Musterstraße 1, 10115 Berlin");
    expect(lines).not.toContain("Kontakt/Adresse");
  });

  it("erhält Newlines in ADDRESS_POSTAL als Folgezeilen", () => {
    const result = buildMedicalRecordNote({
      answers: { ADDRESS_POSTAL: "Straße\nOrt" },
      selected_block_ids: ["ADRESSE"],
    });
    const lines = result.split("\n");
    const idx = lines.indexOf("Adresse: Straße");
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(lines[idx + 1]).toBe("Ort");
  });

  it("zeigt Adresse- und Kontaktdaten-Header bei kombinierten Blöcken getrennt", () => {
    const result = buildMedicalRecordNote({
      answers: {
        CONTACT_PHONE: "0170 1234567",
        ADDRESS_POSTAL: "Musterstr. 1",
      },
      selected_block_ids: ["KONTAKT", "ADRESSE"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Kontaktdaten");
    expect(lines).toContain("Adresse");
    // Reihenfolge nach displayOrder: KONTAKT (10) vor ADRESSE (20)
    expect(lines.indexOf("Kontaktdaten")).toBeLessThan(lines.indexOf("Adresse"));
  });
});

describe("buildMedicalRecordNote – Identität-Block", () => {
  it("gibt nur Identitätsfelder (ohne Versicherungsart) mit eigenem Header aus", () => {
    const result = buildMedicalRecordNote({
      answers: {
        IDENTITY_FIRST_NAME: "Son-Young",
        IDENTITY_LAST_NAME: "Test",
        IDENTITY_BIRTHDATE: "1999-01-05",
      },
      selected_block_ids: ["IDENTITAET"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Identität");
    expect(lines).toContain("Vorname: Son-Young");
    expect(lines).toContain("Nachname: Test");
    expect(lines).toContain("Geburtsdatum: 1999-01-05");
    expect(lines).not.toContain("Versicherungsart: gesetzlich versichert");
  });

  it("gibt Versicherungsart im separaten Block VERSICHERUNG aus", () => {
    const result = buildMedicalRecordNote({
      answers: {
        IDENTITY_INSURANCE_TYPE: "gesetzlich versichert",
      },
      selected_block_ids: ["VERSICHERUNG"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Versicherungsdaten");
    expect(lines).toContain("Versicherungsart: gesetzlich versichert");
  });

  it("gibt die IK-Nummer mit dem neuen Kurzlabel aus", () => {
    const result = buildMedicalRecordNote({
      answers: {
        INSURANCE_CARD_IDENTIFIER: "109876543",
      },
      selected_block_ids: ["VERSICHERUNG"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("IK-Nummer Krankenkasse: 109876543");
  });

  it("erscheint als erster Block (displayOrder 5) vor Kontakt", () => {
    const result = buildMedicalRecordNote({
      answers: {
        IDENTITY_FIRST_NAME: "Son-Young",
        CONTACT_PHONE: "0170 1234567",
      },
      selected_block_ids: ["KONTAKT", "IDENTITAET"],
    });
    const lines = result.split("\n");
    expect(lines.indexOf("Identität")).toBeLessThan(lines.indexOf("Kontaktdaten"));
  });

});

describe("buildMedicalRecordNote – vollständige Inhalte", () => {
  it("gibt gespeicherten Freitext ohne Output-Kürzung aus", () => {
    const longText = "a".repeat(200);
    const result = buildMedicalRecordNote({
      answers: { PRESCRIPTION_MEDICATION: longText },
      selected_block_ids: ["REZEPT"],
    });
    const medLine = result.split("\n").find((l) => l.startsWith("Medikament:")) ?? "";
    const content = medLine.replace("Medikament: ", "");
    expect(content).toBe(longText);
    expect(content.endsWith("...")).toBe(false);
  });

  it("gibt unbekannte Multi-Select-Antworten nicht roh aus", () => {
    const value = ("Option A, " + "Option B ".repeat(20)).trimEnd();
    const result = buildMedicalRecordNote({
      answers: { AU_SYMPTOMS: value },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result).toContain("Beschwerden: Unbekannter Wert");
    expect(result).not.toContain(value);
  });

  it("erhält mehrzeiligen Text als Folgezeilen unterhalb des Labels", () => {
    const result = buildMedicalRecordNote({
      answers: { PRESCRIPTION_MEDICATION: "Zeile 1\nZeile 2" },
      selected_block_ids: ["REZEPT"],
    });
    const lines = result.split("\n");
    const idx = lines.findIndex((l) => l === "Medikament: Zeile 1");
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(lines[idx + 1]).toBe("Zeile 2");
  });
});

describe("buildMedicalRecordNote – health_check_v1", () => {
  const frozenBlocks = buildInternalWorkflowBlocks("health_check_v1");
  const selectedBlockIds = frozenBlocks.map((block) => block.id);

  it("verwendet für jede klinische Option den eingefrorenen Dokumentationstext", () => {
    for (const question of frozenBlocks[0].questions.slice(0, 9)) {
      for (const option of question.options ?? []) {
        expect(typeof option).toBe("object");
        if (typeof option === "string") continue;
        const note = buildMedicalRecordNote({
          answers: { [question.id]: option.value },
          selected_block_ids: selectedBlockIds,
          internalWorkflowId: "health_check_v1",
          frozenBlocks,
        });

        expect(note).toContain(option.documentationText);
        expect(note).not.toContain(`${question.text}:`);
      }
    }
  });

  it("gibt bewusste Negation und optionale Hinweise vollständig aus", () => {
    const note = buildMedicalRecordNote({
      answers: {
        HEALTH_CHECK_GENERAL_STATUS: "unauffällig",
        HEALTH_CHECK_FOLLOW_UP_REQUIRED: "nein",
        HEALTH_CHECK_NEXT_STEPS_NOTE: "Keine Kontrolle aktuell erforderlich",
      },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks,
    });

    expect(note).toContain("Allgemeinzustand unauffällig.");
    expect(note).not.toContain("Allgemeinzustand:");
    expect(note).toContain("Keine weitere Abklärung oder Kontrolle erforderlich.");
    expect(note).toContain("Kurzer Hinweis: Keine Kontrolle aktuell erforderlich");
    expect(note).not.toContain("Labor\n");
    expect(note).not.toContain("Urinstatus\n");
  });

  it("gibt bei ja die aktive Maßnahme aus und erfindet keine Negation", () => {
    const note = buildMedicalRecordNote({
      answers: {
        HEALTH_CHECK_FOLLOW_UP_REQUIRED: "ja",
        HEALTH_CHECK_NEXT_STEPS: "Fachärztliche Abklärung empfohlen",
      },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks,
    });

    expect(note).toContain("Weiteres Vorgehen erforderlich");
    expect(note).toContain("Maßnahmen: Fachärztliche Abklärung empfohlen");
    expect(note).not.toContain("Keine weitere Abklärung oder Kontrolle erforderlich.");
  });

  it("gibt bei nein zusätzlich dokumentierte Maßnahmen aus", () => {
    const note = buildMedicalRecordNote({
      answers: {
        HEALTH_CHECK_FOLLOW_UP_REQUIRED: "nein",
        HEALTH_CHECK_NEXT_STEPS: "Fachärztliche Abklärung empfohlen",
      },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks,
    });

    expect(note).toContain("Keine weitere Abklärung oder Kontrolle erforderlich.");
    expect(note).toContain("Maßnahmen: Fachärztliche Abklärung empfohlen");
  });

  it("gibt den Health-Check-BMI mathematisch formatiert aus", () => {
    const note = buildMedicalRecordNote({
      answers: {
        HEALTH_CHECK_HEIGHT_CM: "175",
        HEALTH_CHECK_WEIGHT_KG: "70",
        HEALTH_CHECK_FOLLOW_UP_REQUIRED: "nein",
      },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks,
    });

    expect(note).toContain("Gesundheitsuntersuchung");
    expect(note).toContain("Berechnete Werte");
    expect(note).toContain("BMI: 22,9 kg/m²");
    expect(note).not.toMatch(/Normalbereich|Kategorie|Warnung|Empfehlung/);
  });

  it("gibt ein ausgefülltes Labor mit Heading und beantworteten Werten aus", () => {
    const note = buildMedicalRecordNote({
      answers: {
        HEALTH_CHECK_LIPID_PROFILE_STATUS: "unauffällig",
        HEALTH_CHECK_FOLLOW_UP_REQUIRED: "nein",
      },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks,
    });

    expect(note).toContain("Labor\n");
    expect(note).toContain("Lipidprofil: unauffällig");
  });

  it("behält die Follow-up-Negation für historische markerlose Frozen Blocks", () => {
    const legacyBlocks = frozenBlocks.map(({ outputSemantics: _outputSemantics, ...block }) => ({
      ...block,
      questions: block.questions.map(({ presentation: _presentation, ...question }) => question),
    }));
    const note = buildMedicalRecordNote({
      answers: { HEALTH_CHECK_FOLLOW_UP_REQUIRED: "nein" },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks: legacyBlocks,
    });

    expect(note).toContain("Keine weitere Abklärung oder Kontrolle erforderlich.");
  });

  it("behält die rohe Yes-No-Ausgabe für historische Health-Check Blocks", () => {
    const legacyBlocks = frozenBlocks.map(({ outputSemantics: _outputSemantics, ...block }) => ({
      ...block,
      questions: block.questions.map(({ presentation: _presentation, ...question }) => ({
        ...question,
        ...(question.options ? { options: getQuestionOptionValues(question) } : {}),
      })),
    }));
    const note = buildMedicalRecordNote({
      answers: { HEALTH_CHECK_GENERAL_STATUS: "unauffällig" },
      selected_block_ids: selectedBlockIds,
      internalWorkflowId: "health_check_v1",
      frozenBlocks: legacyBlocks,
    });

    expect(note).toContain("Allgemeinzustand: unauffällig");
    expect(note).not.toContain("Allgemeinzustand: Unauffällig");
  });
});

describe("buildMedicalRecordNote – legacy care plan", () => {
  it("behält leere Blocküberschriften in historischen Sessions", () => {
    const legacyBlocks = buildInternalWorkflowBlocks("care_plan_v1").map(
      ({ outputSemantics: _outputSemantics, ...block }) => block,
    );
    const note = buildMedicalRecordNote({
      answers: { CARE_PLAN_HA_REASON: "test" },
      selected_block_ids: legacyBlocks.map((block) => block.id),
      internalWorkflowId: "care_plan_v1",
      frozenBlocks: legacyBlocks,
    });

    expect(note).toContain("Unterstützende Personen");
    expect(note).toContain("Gemeinsame Vereinbarung");
  });
});

describe("buildMedicalRecordNote – care_plan_v1 Frozen Labels", () => {
  it("gibt den vollständigen Versorgungsplan ohne redundante Überschriften aus", () => {
    const fullLengthNote = "a".repeat(120);
    const note = buildMedicalRecordNote({
      answers: {
        CARE_PLAN_HA_DATE: "2026-09-08",
        CARE_PLAN_HA_REASON: "test",
        CARE_PLAN_HA_MEDICAL_INTERVAL: "1x im Quartal",
        CARE_PLAN_HA_LAB_INTERVAL: "1x im Quartal",
        CARE_PLAN_HA_NOTES: fullLengthNote,
        CARE_PLAN_SPECIALISTS: JSON.stringify([{
          specialty: "Diabetologie",
          practice: "Dr. Zucker",
          interval: "jährlich",
          note: "Befund bitte an Hausarzt senden",
        }]),
        CARE_PLAN_SPECIALIST_REPORTS: "Patientin / Patient und Praxis",
        CARE_PLAN_PRESCRIPTION_RENEWAL: "Nach vorheriger ärztlicher Rücksprache",
        CARE_PLAN_REFERRAL: "Ohne vorherige ärztliche Rücksprache",
        CARE_PLAN_SUPPLY_NOTES: "Weitere Versorgung abstimmen",
        CARE_PLAN_SUPPORT: "Angehörige / Bezugsperson informiert",
        CARE_PLAN_SUPPORT_NOTES: "Tochter ist dabei",
        CARE_PLAN_AGREEMENT: "Warnsymptome erklärt, Notfallplan besprochen, Eigenverantwortung und Mitwirkung besprochen",
        CARE_PLAN_AGREEMENT_TEXT: "Facharzttermine einhalten",
        CARE_PLAN_AGREEMENT_DATE: "2026-09-01",
      },
      selected_block_ids: buildInternalWorkflowBlocks("care_plan_v1").map((block) => block.id),
      internalWorkflowId: "care_plan_v1",
      frozenBlocks: buildInternalWorkflowBlocks("care_plan_v1"),
    });

    expect(note).toBe([
      "Persönlicher Versorgungsplan",
      "",
      "Hausärztliche Betreuung",
      "Datum des Gesprächs: 2026-09-08",
      "Anlass / Diagnose: test",
      "Ärztliche Kontrolle: 1x im Quartal",
      "Laborkontrolle: 1x im Quartal",
      `Notizen / Vereinbarungen: ${fullLengthNote}`,
      "",
      "Fachärztliche Betreuung",
      "  1. Eintrag",
      "     Fachrichtung: Diabetologie",
      "     Praxis / Arzt: Dr. Zucker",
      "     Kontrollintervall: jährlich",
      "     Hinweis: Befund bitte an Hausarzt senden",
      "",
      "Versorgung und Organisation",
      "Die erforderlichen Facharztberichte werden durch die Patientin bzw. den Patienten und die Praxis angefordert.",
      "Rezepte für Dauermedikation werden nach vorheriger ärztlicher Rücksprache ausgestellt.",
      "Überweisungen werden ohne vorherige ärztliche Rücksprache ausgestellt.",
      "Notizen / Offene Punkte: Weitere Versorgung abstimmen",
      "",
      "Unterstützende Personen",
      "Angehörige / Bezugsperson informiert",
      "Notizen: Tochter ist dabei",
      "",
      "Gemeinsame Vereinbarung",
      "Warnsymptome erklärt, Notfallplan besprochen, Eigenverantwortung und Mitwirkung besprochen",
      "Individuelle Vereinbarung: Facharzttermine einhalten",
      "Datum der Vereinbarung: 2026-09-01",
    ].join("\n"));
    expect(note).not.toContain("CARE_PLAN_");
    expect(note).not.toContain("?");
  });

  it("lässt vollständig leere Care-Plan-Blöcke aus", () => {
    const note = buildMedicalRecordNote({
      answers: { CARE_PLAN_HA_REASON: "test" },
      selected_block_ids: buildInternalWorkflowBlocks("care_plan_v1").map((block) => block.id),
      internalWorkflowId: "care_plan_v1",
      frozenBlocks: buildInternalWorkflowBlocks("care_plan_v1"),
    });

    expect(note).not.toContain("Unterstützende Personen");
    expect(note).not.toContain("Gemeinsame Vereinbarung");
    expect(note).toContain("Anlass / Diagnose: test");
  });

  it("behält SHORT_LABELS vor dem Frozen-Fragetext", () => {
    const question = { ...QUESTION_CATALOG.PRESCRIPTION_MEDICATION, text: "Frozen Langtext" };
    const note = buildMedicalRecordNote({
      answers: { PRESCRIPTION_MEDICATION: "Metformin" },
      selected_block_ids: ["REZEPT"],
      frozenBlocks: [{ id: "REZEPT", label: "Rezept", displayOrder: 80, questions: [question], conditionalRules: [], initiallyVisible: true }],
    });
    expect(note).toContain("Medikament: Metformin");
    expect(note).not.toContain("Frozen Langtext");
  });
});

describe("buildMedicalRecordNote – PVS-Kompatibilität", () => {
  it("normalisiert den tatsächlichen IMPFBERATUNG-Hinweis vor dem Kopieren", () => {
    const note = buildMedicalRecordNote({
      answers: {
        IMPFBERATUNG_ANLASS: "Vorsorge / Impfschutz überprüfen",
        IMPFBERATUNG_NACHWEIS_BEDARF: "Ja",
        IMPFBERATUNG_NACHWEIS_ZWECK: "Einreisebestimmung",
      },
      selected_block_ids: ["IMPFBERATUNG"],
      frozenBlocks: buildFrozenBlocks(["IMPFBERATUNG"]),
    });

    expect(note).toContain(
      "Warum möchten Sie sich zu Ihrem Impfschutz beraten lassen: Vorsorge / Impfschutz überprüfen",
    );
    expect(note).toContain("Nachweis erforderlich - Einreisebestimmung");
    expect(note).not.toContain("\u2013");
    expect(note).not.toContain("?");
  });
});

describe("buildMedicalRecordNote – null / fehlende answers", () => {
  it("funktioniert mit null als answers", () => {
    const result = buildMedicalRecordNote({
      answers: null,
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result).toBe("AU-Anfrage (digital)");
  });

  it("funktioniert mit undefined als answers", () => {
    const result = buildMedicalRecordNote({
      answers: undefined,
      selected_block_ids: ["REZEPT"],
    });
    expect(result).toBe("Rezeptanfrage (digital)");
  });

  it("liefert bei leeren Block-IDs nur den Titel", () => {
    const result = buildMedicalRecordNote({
      answers: {},
      selected_block_ids: [],
    });
    expect(result).toBe("Digitale Anfrage");
  });
});

describe("buildMedicalRecordNote – AU_IS_FOLLOWUP (Folge-AU)", () => {
  it("enthält 'Folge-AU: Ja' wenn AU_IS_FOLLOWUP = 'ja'", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_START_DATE: "2024-01-08", AU_IS_FOLLOWUP: "ja" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result.split("\n")).toContain("Folge-AU: Ja");
  });

  it("enthält 'Folge-AU: Nein' wenn AU_IS_FOLLOWUP = 'nein'", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_START_DATE: "2024-01-08", AU_IS_FOLLOWUP: "nein" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result.split("\n")).toContain("Folge-AU: Nein");
  });

  it("lässt Folge-AU weg wenn nicht ausgefüllt", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_START_DATE: "2024-01-08" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result.split("\n").some((l) => l.startsWith("Folge-AU:"))).toBe(false);
  });

  it("zeigt keinen Folge-AU-Eintrag wenn ARBEITSUNFAEHIGKEIT nicht in Block-IDs", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_IS_FOLLOWUP: "ja" },
      selected_block_ids: ["REZEPT"],
    });
    expect(result).not.toContain("Folge-AU");
  });
});

describe("buildMedicalRecordNote – AU_END_DATE (AU bis)", () => {
  it("enthält AU-bis-Datum wenn vorhanden", () => {
    const result = buildMedicalRecordNote({
      answers: {
        AU_SYMPTOMS: "Husten",
        AU_START_DATE: "2024-01-08",
        AU_END_DATE: "2024-01-15",
      },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("AU bis: 2024-01-15");
  });

  it("lässt AU-bis-Datum weg wenn nicht ausgefüllt", () => {
    const result = buildMedicalRecordNote({
      answers: { AU_START_DATE: "2024-01-08" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("AU bis:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – Überweisung erweiterte Felder", () => {
  it("enthält Facharzt-Name, Adresse, Termin-Datum und Grund wenn vorhanden", () => {
    const result = buildMedicalRecordNote({
      answers: {
        REF_SPECIALTY: "Kardiologie",
        REF_DOCTOR_NAME: "Dr. Müller",
        REF_ADDRESS: "Musterstr. 1, 10115 Berlin",
        REF_APPOINTMENT_EXISTS: "Ja",
        REF_APPOINTMENT_DATE: "2024-03-20",
        REF_REASON: "Herzcheck",
      },
      selected_block_ids: ["UEBERWEISUNG"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Facharzt: Dr. Müller");
    expect(lines).toContain("Adresse Facharzt: Musterstr. 1, 10115 Berlin");
    expect(lines).toContain("Termin: 2024-03-20");
    expect(lines).toContain("Grund: Herzcheck");
  });

  it("lässt optionale Überweisung-Felder weg wenn leer", () => {
    const result = buildMedicalRecordNote({
      answers: { REF_SPECIALTY: "Kardiologie" },
      selected_block_ids: ["UEBERWEISUNG"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Facharzt:"))).toBe(false);
    expect(lines.some((l) => l.startsWith("Termin:"))).toBe(false);
    expect(lines.some((l) => l.startsWith("Grund:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – Kurzanamnese-Block (vollständig)", () => {
  it("enthält Header und alle Kurzanamnese-Felder als separate Zeilen", () => {
    const result = buildMedicalRecordNote({
      answers: {
        ANAMNESE_GP: "nein",
        ANAMNESE_HEIGHT: "187",
        ANAMNESE_WEIGHT: "90",
        ANAMNESE_CHRONIC: "keine",
        ANAMNESE_HEREDITARY: "keine",
        ANAMNESE_ALLERGIES: "pollen",
        ANAMNESE_MEDICATIONS: "nix",
        ANAMNESE_SMOKING: "ja",
        ANAMNESE_ALCOHOL: "nein",
        ANAMNESE_SUBSTANCES: "kaffee",
        VOLLST_IMPF_BEKANNT: "Ja",
      },
      selected_block_ids: ["KURZANAMNESE"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Kurzanamnese");
    expect(lines).toContain("Hausarzt: Nein");
    expect(lines).toContain("Größe: 187");
    expect(lines).toContain("Gewicht: 90");
    expect(lines).toContain("Chronische Erkrankungen: keine");
    expect(lines).toContain("Erbkrankheiten: keine");
    expect(lines).toContain("Allergien: pollen");
    expect(lines).toContain("Medikamente: nix");
    expect(lines).toContain("Rauchen: Ja");
    expect(lines).toContain("Alkohol: Nein");
    expect(lines).toContain("Sonstige Substanzen: kaffee");
    expect(lines).toContain("Impfstatus bekannt: Ja");
  });

  it("zeigt Größe und Gewicht jeweils als eigene Zeile", () => {
    const result = buildMedicalRecordNote({
      answers: { ANAMNESE_HEIGHT: "175 cm", ANAMNESE_WEIGHT: "70 kg" },
      selected_block_ids: ["KURZANAMNESE"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Größe: 175 cm");
    expect(lines).toContain("Gewicht: 70 kg");
  });

  it("zeigt Größe allein wenn Gewicht fehlt", () => {
    const result = buildMedicalRecordNote({
      answers: { ANAMNESE_HEIGHT: "175 cm" },
      selected_block_ids: ["KURZANAMNESE"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Größe: 175 cm");
    expect(lines.some((l) => l.startsWith("Gewicht:"))).toBe(false);
  });

  it("zeigt kein Kurzanamnese-Header wenn keine Felder ausgefüllt", () => {
    const result = buildMedicalRecordNote({
      answers: {},
      selected_block_ids: ["KURZANAMNESE"],
    });
    expect(result).not.toContain("Kurzanamnese");
  });

  it("zeigt keinen Kurzanamnese-Abschnitt wenn Block nicht gewählt", () => {
    const result = buildMedicalRecordNote({
      answers: { ANAMNESE_GP: "Ja" },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT"],
    });
    expect(result).not.toContain("Kurzanamnese");
    expect(result).not.toContain("Hausarzt");
  });
});

describe("buildMedicalRecordNote – Practice-Confirmations", () => {
  it("zeigt den eingefrorenen Text verständlich statt ID oder true", () => {
    const result = buildMedicalRecordNote({
      answers: { PRACTICE_CONFIRMATION_1: "true" },
      selected_block_ids: ["KONTAKT"],
      frozenBlocks: [
        {
          id: "PRACTICE_CONFIRMATIONS",
          label: "Bestätigungen",
          displayOrder: 10_000,
          initiallyVisible: true,
          conditionalRules: [],
          questions: [
            {
              id: "PRACTICE_CONFIRMATION_1",
              text: "Ich bestätige den Praxistext.",
              type: "confirmation",
              required: true,
            },
          ],
        },
      ],
    });
    expect(result).toContain("Bestätigt: Ich bestätige den Praxistext.");
    expect(result).not.toContain("PRACTICE_CONFIRMATION_1");
    expect(result).not.toContain(": true");
  });
});

describe("buildMedicalRecordNote – Deduplizierung", () => {
  it("zeigt Tel. nur einmal wenn KONTAKT mehrfach impliziert wird", () => {
    const result = buildMedicalRecordNote({
      answers: {
        AU_SYMPTOMS: "Husten",
        AU_START_DATE: "2024-01-08",
        PRESCRIPTION_TYPE: "Dauermedikation",
        CONTACT_PHONE: "0170 9999999",
      },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT", "REZEPT", "KONTAKT"],
    });
    const lines = result.split("\n");
    const telLines = lines.filter((l) => l.startsWith("Tel.:"));
    expect(telLines).toHaveLength(1);
  });

  it("zeigt jeden Block-Header maximal einmal", () => {
    const result = buildMedicalRecordNote({
      answers: {
        CONTACT_PHONE: "0170 9999999",
        ADDRESS_POSTAL: "Musterstr. 1",
      },
      selected_block_ids: ["KONTAKT", "ADRESSE", "KONTAKT"],
    });
    const lines = result.split("\n");
    expect(lines.filter((l) => l === "Kontaktdaten")).toHaveLength(1);
    expect(lines.filter((l) => l === "Adresse")).toHaveLength(1);
  });
});

describe("buildMedicalRecordNote – keine Frageformulierungen", () => {
  it("enthält keine vollständigen Frageformulierungen im Kurztext", () => {
    const result = buildMedicalRecordNote({
      answers: {
        AU_SYMPTOMS: "Husten",
        AU_START_DATE: "2024-01-08",
        CONTACT_PHONE: "0170 123456",
      },
      selected_block_ids: ["ARBEITSUNFAEHIGKEIT", "KONTAKT"],
    });
    expect(result).not.toContain("Welche Beschwerden haben Sie?");
    expect(result).not.toContain("Seit wann bestehen die Beschwerden?");
    expect(result).not.toContain("Wie lautet Ihre Telefonnummer");
  });
});

describe("buildMedicalRecordNote – Block-Reihenfolge nach displayOrder", () => {
  it("ordnet Blöcke unabhängig von Eingabe-Reihenfolge nach displayOrder", () => {
    const result = buildMedicalRecordNote({
      answers: {
        IDENTITY_FIRST_NAME: "Son-Young",
        CONTACT_PHONE: "0170 1234567",
        ADDRESS_POSTAL: "Straße",
        ANAMNESE_GP: "nein",
      },
      selected_block_ids: ["KURZANAMNESE", "ADRESSE", "KONTAKT", "IDENTITAET"],
    });
    const lines = result.split("\n");
    const idents = lines.indexOf("Identität");
    const kontakt = lines.indexOf("Kontaktdaten");
    const adresse = lines.indexOf("Adresse");
    const kurz = lines.indexOf("Kurzanamnese");
    expect(idents).toBeGreaterThanOrEqual(0);
    expect(idents).toBeLessThan(kontakt);
    expect(kontakt).toBeLessThan(adresse);
    expect(adresse).toBeLessThan(kurz);
  });

  it("entspricht dem dokumentierten Soll-Output für Identität+Versicherung+Kontakt+Adresse+Kurzanamnese", () => {
    // Fixer Testzeitpunkt: 2024-01-15. IDENTITY_BIRTHDATE 1999-01-05 → Alter 25.
    // ANAMNESE_HEIGHT=187, ANAMNESE_WEIGHT=90 → BMI 25,7 kg/m²
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2024-01-15T12:00:00Z"));
    const result = buildMedicalRecordNote({
      answers: {
        IDENTITY_FIRST_NAME: "Son-Young",
        IDENTITY_LAST_NAME: "Test",
        IDENTITY_BIRTHDATE: "1999-01-05",
        IDENTITY_INSURANCE_TYPE: "gesetzlich versichert",
        CONTACT_PHONE: "09043219875167",
        CONTACT_DOCTOLIB: "ja",
        ADDRESS_POSTAL: "Straße\nOrt",
        ANAMNESE_GP: "nein",
        ANAMNESE_HEIGHT: "187",
        ANAMNESE_WEIGHT: "90",
        ANAMNESE_CHRONIC: "keine",
        ANAMNESE_HEREDITARY: "keine",
        ANAMNESE_ALLERGIES: "pollen",
        ANAMNESE_MEDICATIONS: "nix",
        ANAMNESE_SMOKING: "ja",
        ANAMNESE_ALCOHOL: "nein",
        ANAMNESE_SUBSTANCES: "kaffee",
        VOLLST_IMPF_BEKANNT: "Ja",
      },
      selected_block_ids: [
        "IDENTITAET",
        "VERSICHERUNG",
        "KONTAKT",
        "ADRESSE",
        "KURZANAMNESE",
      ],
    });
    const expected = [
      "Digitale Anfrage",
      "",
      "Berechnete Werte",
      "Alter: 25 Jahre",
      "BMI: 25,7 kg/m²",
      "",
      "Identität",
      "Vorname: Son-Young",
      "Nachname: Test",
      "Geburtsdatum: 1999-01-05",
      "",
      "Kontaktdaten",
      "Tel.: 09043219875167",
      "Doctolib: Ja",
      "",
      "Adresse",
      "Adresse: Straße",
      "Ort",
      "",
      "Versicherungsdaten",
      "Versicherungsart: gesetzlich versichert",
      "",
      "Kurzanamnese",
      "Hausarzt: Nein",
      "Größe: 187",
      "Gewicht: 90",
      "Chronische Erkrankungen: keine",
      "Erbkrankheiten: keine",
      "Allergien: pollen",
      "Medikamente: nix",
      "Rauchen: Ja",
      "Alkohol: Nein",
      "Sonstige Substanzen: kaffee",
      "Impfstatus bekannt: Ja",
    ].join("\n");
    expect(result).toBe(expected);
    jest.useRealTimers();
  });

  it("rendert eine bestehende Frozen Session mit der Legacy-ID weiter", () => {
    const legacyQuestion = QUESTION_CATALOG.ANAMNESE_VACCINATION;
    const result = buildMedicalRecordNote({
      answers: { ANAMNESE_VACCINATION: "ja" },
      selected_block_ids: ["KURZANAMNESE"],
      frozenBlocks: [{
        id: "KURZANAMNESE",
        label: "Kurzanamnese",
        displayOrder: 60,
        questions: [legacyQuestion],
        conditionalRules: [],
        initiallyVisible: true,
      }],
    });

    expect(result).toContain("Impfstatus bekannt: Ja");
  });
});

describe("buildMedicalRecordNote – Kontaktperson-Block", () => {
  it("gibt 'Kontaktperson'-Header und Name aus", () => {
    const result = buildMedicalRecordNote({
      answers: {
        KONTAKTPERSON_NAME: "Max Mustermann",
        KONTAKTPERSON_RELATIONSHIP: "Sohn",
      },
      selected_block_ids: ["KONTAKTPERSON"],
    });
    const lines = result.split("\n");
    expect(lines).toContain("Kontaktperson");
    expect(lines).toContain("Kontaktperson: Max Mustermann");
    expect(lines).toContain("Beziehung: Sohn");
  });

  it("lässt Block weg wenn KONTAKTPERSON nicht in Block-IDs", () => {
    const result = buildMedicalRecordNote({
      answers: { KONTAKTPERSON_NAME: "Max Mustermann" },
      selected_block_ids: ["KONTAKT"],
    });
    const lines = result.split("\n");
    expect(lines.some((l) => l.startsWith("Kontaktperson:"))).toBe(false);
  });
});

describe("buildMedicalRecordNote – FACHAERZTE-Block", () => {
  it("gibt mehrere Facharzt-Einträge aus", () => {
    const result = buildMedicalRecordNote({
      answers: {
        FACHAERZTE: JSON.stringify([
          {
            erkrankung: "Herzrhythmusstörungen",
            bereich: "Kardiologie",
            name: "Dr. Müller",
            adresse: "Hauptstr. 1, Berlin",
          },
          {
            erkrankung: "Rückenschmerzen",
            bereich: "Orthopädie",
            name: "Praxis am Markt",
            adresse: "",
          },
        ]),
      },
      selected_block_ids: ["FACHAERZTE"],
    });

    const lines = result.split("\n");
    expect(lines).toContain("Fachärzte");
    expect(lines.some((l) => l.includes("1. Eintrag"))).toBe(true);
    expect(lines.some((l) => l.includes("Herzrhythmusstörungen"))).toBe(true);
    expect(lines.some((l) => l.includes("Dr. Müller"))).toBe(true);
    expect(lines.some((l) => l.includes("2. Eintrag"))).toBe(true);
    expect(lines.some((l) => l.includes("Orthopädie"))).toBe(true);
  });

  it("lässt leere Arrays weg", () => {
    const result = buildMedicalRecordNote({
      answers: { FACHAERZTE: "[]" },
      selected_block_ids: ["FACHAERZTE"],
    });
    expect(result).not.toContain("Fachärzte");
  });

  it("ignoriert ungültiges JSON", () => {
    const result = buildMedicalRecordNote({
      answers: { FACHAERZTE: "nicht-json" },
      selected_block_ids: ["FACHAERZTE"],
    });
    expect(result).not.toContain("Fachärzte");
  });

  it("formatiert Erkrankung als mehrzeiligen Text", () => {
    const result = buildMedicalRecordNote({
      answers: {
        FACHAERZTE: JSON.stringify([
          {
            erkrankung: "Diabetes Typ 2\nBluthochdruck\nHoher Cholesterinspiegel",
            bereich: "Innere Medizin",
            name: "Dr. Schmidt",
            adresse: "",
          },
        ]),
      },
      selected_block_ids: ["FACHAERZTE"],
    });

    const lines = result.split("\n");
    expect(lines.some((l) => l.includes("Erkrankung / Grund"))).toBe(true);
    expect(lines.some((l) => l.includes("Diabetes Typ 2"))).toBe(true);
    expect(lines.some((l) => l.includes("Bluthochdruck"))).toBe(true);
    expect(lines.some((l) => l.includes("Hoher Cholesterinspiegel"))).toBe(true);
  });

  it("lässt Block weg wenn FACHAERZTE nicht in Block-IDs", () => {
    const result = buildMedicalRecordNote({
      answers: {
        FACHAERZTE: JSON.stringify([
          { erkrankung: "Test", bereich: "K", name: "Dr. T", adresse: "" },
        ]),
      },
      selected_block_ids: ["KONTAKT"],
    });
    expect(result).not.toContain("Fachärzte");
  });
});
