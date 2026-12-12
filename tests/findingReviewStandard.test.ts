jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationBlock: { findUnique: jest.fn(), create: jest.fn() },
    practiceDocumentationTemplate: { findUnique: jest.fn(), create: jest.fn() },
  },
}));

import { PracticeRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import {
  buildPracticeDocumentationBlockDefinition,
  getPracticeDocumentationConfiguredOutputVariantIds,
  resolvePracticeDocumentationBlocks,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import {
  FINDING_REVIEW_STANDARD_BLOCKS,
  getFindingReviewStandardBlockId,
  getFindingReviewStandardTemplateId,
} from "@/lib/practice/findingReviewStandard";
import { installFindingReviewStandard } from "@/lib/practice/installFindingReviewStandard";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { POST as installFindingReviewStandardRoute } from "@/app/api/practice/documentation-library/finding-review/route";

const requireRole = requirePracticeRole as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const blockDb = prisma.practiceDocumentationBlock as unknown as {
  findUnique: jest.Mock;
  create: jest.Mock;
};
const templateDb = prisma.practiceDocumentationTemplate as unknown as {
  findUnique: jest.Mock;
  create: jest.Mock;
};

const outputVariants = ["krankenblatt", "patientenbrief", "facharztbrief"] as const;

function buildStandardBlocks() {
  return FINDING_REVIEW_STANDARD_BLOCKS.map((entry) => {
    const validation = validatePracticeDocumentationBlock(entry.input);
    if (!validation.ok) throw new Error(validation.error);
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    return { entry, definition };
  });
}

function projectAnswers(input: Record<string, string | unknown[]>, variant: typeof outputVariants[number]) {
  const built = buildStandardBlocks();
  const frozenBlocks = resolvePracticeDocumentationBlocks(
    built.map(({ definition }) => ({ definition })),
    built.map(({ entry, definition }) => ({
      blockId: definition.block.id,
      section: entry.section,
      order: FINDING_REVIEW_STANDARD_BLOCKS.indexOf(entry),
    })),
  );
  const answers: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const index = FINDING_REVIEW_STANDARD_BLOCKS.findIndex((entry) => entry.key === key);
    const question = frozenBlocks[index]?.questions[0];
    if (!question) throw new Error(`Missing primary question for ${key}`);
    answers[question.id] = typeof value === "string" ? value : JSON.stringify(value);
  }
  const projection = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: variant });
  return projection.semanticDocument.sections
    .flatMap((section) => section.items)
    .filter((item) => item.type !== "heading")
    .map((item) => item.text)
    .join("\n");
}

describe("praxisübergreifende Standardvorlage Befundbesprechung", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      practiceDocumentationBlock: blockDb,
      practiceDocumentationTemplate: templateDb,
    }));
    blockDb.findUnique.mockResolvedValue(null);
    blockDb.create.mockResolvedValue({});
    templateDb.findUnique.mockResolvedValue(null);
    templateDb.create.mockResolvedValue({});
    requireRole.mockResolvedValue({
      account: { current_practice: { id: "practice-1" } },
      error: null,
    });
  });

  it("validiert alle zentralen Bausteine für die drei Ausgabevarianten", () => {
    for (const { entry, definition } of buildStandardBlocks()) {
      expect(definition.block.label).toBe(entry.input.title);
      expect(getPracticeDocumentationConfiguredOutputVariantIds(definition))
        .toEqual(outputVariants);
    }
  });

  it("installiert Bausteine und Vorlage atomar mit stabilen IDs", async () => {
    const result = await installFindingReviewStandard("practice-1");

    expect(result).toEqual({
      status: "installed",
      templateId: getFindingReviewStandardTemplateId("practice-1"),
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(blockDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_BLOCKS.length);
    expect(templateDb.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: getFindingReviewStandardTemplateId("practice-1"),
        practice_id: "practice-1",
        name: "Befundbesprechung und weiteres Vorgehen",
        block_layout: expect.objectContaining({ outputVariantIds: outputVariants }),
      }),
    });
  });

  it("meldet eine bereits vorhandene Vorlage ohne erneute Schreibvorgänge", async () => {
    templateDb.findUnique.mockResolvedValue({ id: "installed", practice_id: "practice-1" });

    await expect(installFindingReviewStandard("practice-1")).resolves.toEqual({
      status: "already_installed",
      templateId: getFindingReviewStandardTemplateId("practice-1"),
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
  });

  it("bewahrt vorhandene angepasste Standardbausteine bei der Übernahme", async () => {
    const firstBlockId = getFindingReviewStandardBlockId("practice-1", FINDING_REVIEW_STANDARD_BLOCKS[0]!.key);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id === firstBlockId
        ? { id: firstBlockId, practice_id: "practice-1", is_active: true }
        : null,
    );

    await installFindingReviewStandard("practice-1");

    expect(blockDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_BLOCKS.length - 1);
    expect(blockDb.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ id: firstBlockId }),
    }));
  });

  it("bricht vor Schreibvorgängen ab, wenn ein erforderlicher Baustein deaktiviert ist", async () => {
    const disabledBlockId = getFindingReviewStandardBlockId("practice-1", FINDING_REVIEW_STANDARD_BLOCKS[3]!.key);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id === disabledBlockId
        ? { id: disabledBlockId, practice_id: "practice-1", is_active: false }
        : null,
    );

    await expect(installFindingReviewStandard("practice-1")).resolves.toEqual({
      status: "conflict",
      message: "Ein benötigter Standardbaustein ist nicht verfügbar. Vorhandene Inhalte wurden nicht geändert.",
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
  });

  it("installiert nur über den authentifizierten Praxiszugriff und mit berechtigter Rolle", async () => {
    const request = new NextRequest("http://localhost/api/practice/documentation-library/finding-review", {
      method: "POST",
    });

    const response = await installFindingReviewStandardRoute(request);

    expect(response.status).toBe(201);
    expect(requireRole).toHaveBeenCalledWith(request, [PracticeRole.OWNER, PracticeRole.ADMIN]);
    expect(templateDb.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ practice_id: "practice-1" }),
    });
  });

  it("vermeidet erneute Eingaben konkreter PVS-Primärdaten", () => {
    const findings = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "findings")!.input;
    const measures = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "measures")!.input;
    const findingFieldIds = findings.additionalFields?.map(({ id }) => id);
    const measureFieldIds = measures.additionalFields?.map(({ id }) => id);

    expect(findingFieldIds).not.toContain("finding_details");
    expect(findingFieldIds).not.toContain("diagnosis_details");
    expect(measureFieldIds).not.toContain("medication_details");
    expect(measureFieldIds).not.toContain("specialist_question");
  });

  it("dokumentiert Ablehnung und nur tatsächlich ausgewählte Aufklärung, ohne widersprüchliche Umsetzung", () => {
    const answers = {
      measures: [{
        measure_type: "medikament",
        recommended: "ja",
        medication_change: "umstellung",
        patient_decision: "abgelehnt",
        refusal_topics: "folgen_ablehnung,alternativen",
        implementation_status: "heute_veranlasst",
        responsible_party: "hausarztpraxis",
        timeframe: "vier_wochen",
      }],
    };

    const record = projectAnswers(answers, "krankenblatt");
    const patientLetter = projectAnswers(answers, "patientenbrief");

    expect(record).toContain("Ärztlich empfohlen.");
    expect(record).toContain("Patientenentscheidung: abgelehnt.");
    expect(record).toContain("Mögliche Folgen der Ablehnung wurden tatsächlich besprochen.");
    expect(record).toContain("Alternativen wurden tatsächlich besprochen.");
    expect(record).not.toContain("Umsetzung: heute veranlasst.");
    expect(patientLetter).toContain("Sie haben die Maßnahme abgelehnt.");
    expect(patientLetter).toContain("Wir haben mögliche Folgen einer Ablehnung besprochen.");
    expect(patientLetter).toContain("Wir haben mögliche Alternativen besprochen.");
    expect(patientLetter).not.toContain("Die Maßnahme wurde heute veranlasst.");
  });

  it("erzeugt Krankenblatt, Patientenbrief und Mitbehandlerinformation aus denselben ausgewählten Angaben", () => {
    const answers = {
      findings: [{
        source_type: "facharztbericht",
        specialty: "kardiologie",
        assessment: "bekannt_unveraendert",
      }],
      "patient-view": "unveraendert",
      "functional-limitations": "belastbarkeit",
      counseling: "befundbedeutung,behandlungsmoeglichkeiten",
      understanding: "verstanden",
      measures: [{
        measure_type: "medikament",
        recommended: "ja",
        medication_change: "dosisanpassung",
        patient_decision: "einverstanden",
        implementation_status: "heute_veranlasst",
      }],
      controls: [{
        control_type: "hausarzt",
        timeframe: "vier_wochen",
        responsible_party: "hausarztpraxis",
      }],
      "safety-net": [{
        warning_symptom: "Neue Beschwerden bei Belastung.",
        action_if_warning: "Zeitnahe hausärztliche Vorstellung.",
      }],
      "co-provider": [{
        inform: "ja",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        information_reason: "medikamentenaenderung,behandlungsstrategie",
        relevant_changes: "therapie,funktion",
        attachments: "medikationsplan,facharztbefund",
        considerations: "funktion",
        additional_actions: "versorgung_koordiniert",
        special_note: "Bitte Rückmeldung nach Verlaufskontrolle.",
      }],
    };

    const record = projectAnswers(answers, "krankenblatt");
    const patientLetter = projectAnswers(answers, "patientenbrief");
    const coProviderLetter = projectAnswers(answers, "facharztbrief");

    expect({ record, patientLetter, coProviderLetter }).toMatchInlineSnapshot(`
{
  "coProviderLetter": "Mitteilung zur weiteren Mitbehandlung an Facharzt (Kardiologie). Anlass: Medikamentenänderung, Änderung der Behandlungsstrategie.
Relevante Veränderungen: Therapeutisches Vorgehen, Funktionelle Einschränkung.
Beigefügt: aktueller Medikationsplan.
Beigefügt: Facharztbefund.
Bitte die funktionellen Einschränkungen berücksichtigen.
Unterstützende Versorgung koordiniert.
Besondere Hinweise: Bitte Rückmeldung nach Verlaufskontrolle.",
  "patientLetter": "Wir haben den Facharztbericht besprochen.
Der Bericht stammt aus dem Fachgebiet Kardiologie.
Die bekannte Erkrankung ist unverändert.
Die Beschwerden sind unverändert.
Sie berichten über eine eingeschränkte Belastbarkeit.
Wir haben die Bedeutung des Befundes besprochen.
Wir haben die Behandlungsmöglichkeiten besprochen.
Sie haben bestätigt, dass Sie die besprochenen Inhalte verstanden haben.
Als nächster Schritt wurde eine medikamentöse Therapie besprochen.
Besprochen wurde eine Anpassung der Medikamentendosis.
Diese Maßnahme wurde ärztlich empfohlen.
Sie haben der Maßnahme zugestimmt.
Die Maßnahme wurde heute veranlasst.
Eine hausärztliche Kontrolle wurde besprochen.
Die Kontrolle ist innerhalb von vier Wochen vorgesehen.
Für diese Kontrolle ist die Hausarztpraxis zuständig.
Bitte achten Sie auf dieses Warnsymptom: Neue Beschwerden bei Belastung.
Wenn dieses Warnsymptom auftritt, gilt folgende Handlungsempfehlung: Zeitnahe hausärztliche Vorstellung.",
  "record": "Befundgrundlage: Facharztbericht.
Fachrichtung: Kardiologie.
Ärztliche Einordnung: Die bekannte Erkrankung ist unverändert.
Die Beschwerden sind unverändert.
Funktionelle Einschränkung: Belastbarkeit eingeschränkt.
Besprochen: Bedeutung des Befundes.
Besprochen: Behandlungsmöglichkeiten.
Verständnis des besprochenen Inhalts wurde bestätigt.
Maßnahme: Medikamentöse Therapie.
Medikamentöse Konsequenz: Dosisanpassung.
Ärztlich empfohlen.
Patientenentscheidung: einverstanden.
Umsetzung: heute veranlasst.
Kontrolle: Hausärztliche Kontrolle.
Kontrollzeitraum: Innerhalb von vier Wochen.
Zuständigkeit: Hausarztpraxis.
Besprochenes Warnsymptom: Neue Beschwerden bei Belastung.
Handlungsempfehlung bei Warnsymptomen: Zeitnahe hausärztliche Vorstellung.
Mitbehandlerinformation ausdrücklich gewünscht.
Empfänger: Facharzt.
Fachrichtung: Kardiologie.
Anlass: Medikamentenänderung, Änderung der Behandlungsstrategie.
Relevante Veränderungen: Therapeutisches Vorgehen, Funktionelle Einschränkung.
Beigefügt: aktueller Medikationsplan.
Beigefügt: Facharztbefund.
Bitte die funktionellen Einschränkungen berücksichtigen.
Unterstützende Versorgung koordiniert.
Besondere Hinweise: Bitte Rückmeldung nach Verlaufskontrolle.",
}
`);
    expect(record).toContain("Funktionelle Einschränkung: Belastbarkeit eingeschränkt.");
    expect(record).toContain("Medikamentöse Konsequenz: Dosisanpassung.");
    expect(record).toContain("Umsetzung: heute veranlasst.");
    expect(patientLetter).toContain("Sie berichten über eine eingeschränkte Belastbarkeit.");
    expect(patientLetter).toContain("Die Maßnahme wurde heute veranlasst.");
    expect(patientLetter).toContain("Die Kontrolle ist innerhalb von vier Wochen vorgesehen.");
    expect(patientLetter).not.toContain("Mitbehandlerinformation");
    expect(coProviderLetter).toContain(
      "Mitteilung zur weiteren Mitbehandlung an Facharzt (Kardiologie). Anlass: Medikamentenänderung, Änderung der Behandlungsstrategie.",
    );
    expect(coProviderLetter).toContain("Relevante Veränderungen: Therapeutisches Vorgehen, Funktionelle Einschränkung.");
    expect(coProviderLetter).toContain("Beigefügt: aktueller Medikationsplan.");
    expect(coProviderLetter).toContain("Beigefügt: Facharztbefund.");
    expect(coProviderLetter).toContain("Bitte die funktionellen Einschränkungen berücksichtigen.");
    expect(coProviderLetter).toContain("Unterstützende Versorgung koordiniert.");
    expect(coProviderLetter).toContain("Bitte Rückmeldung nach Verlaufskontrolle.");
    expect(coProviderLetter).not.toContain("Beigefügt: Entlassungsbericht.");
    expect(coProviderLetter).not.toContain("Beispielpräparat");
    expect(coProviderLetter).not.toContain("Diagnose:");
  });

  it("erzeugt keine Mitbehandlerinformation aus einer Überweisungsempfehlung allein", () => {
    const coProviderLetter = projectAnswers({
      measures: [{
        measure_type: "facharzt",
        specialty: "neurologie",
        specialist_visit_type: "erstabklaerung",
        patient_decision: "einverstanden",
        implementation_status: "vereinbart",
      }],
    }, "facharztbrief");

    expect(coProviderLetter).toBe("");
  });

  it("erzeugt keine Mitbehandlerinformation ohne ausdrückliche Auswahl", () => {
    const coProviderLetter = projectAnswers({
      "co-provider": [{
        inform: "nein",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        information_reason: "medikamentenaenderung",
        attachments: "medikationsplan",
      }],
    }, "facharztbrief");

    expect(coProviderLetter).toBe("");
  });

  it("erzeugt bei ausdrücklichem Wunsch ohne ausgewählten Anlass keinen leeren Mitbehandlertext", () => {
    const coProviderLetter = projectAnswers({
      "co-provider": [{
        inform: "ja",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
      }],
    }, "facharztbrief");

    expect(coProviderLetter).toBe("");
  });
});
