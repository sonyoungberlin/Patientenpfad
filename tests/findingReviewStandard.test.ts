jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationBlock: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    practiceDocumentationTemplate: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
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
  FINDING_REVIEW_STANDARD_TEMPLATES,
  getFindingReviewStandardBlockId,
  getFindingReviewStandardTemplateId,
  getFindingReviewStandardTemplatePackageId,
  getFindingReviewStandardTemplatePlacements,
  isFindingReviewStandardTemplateName,
} from "@/lib/practice/findingReviewStandard";
import {
  installFindingReviewStandard,
  replaceFindingReviewStandard,
} from "@/lib/practice/installFindingReviewStandard";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import {
  POST as installFindingReviewStandardRoute,
  PUT as replaceFindingReviewStandardRoute,
} from "@/app/api/practice/documentation-library/finding-review/route";

const requireRole = requirePracticeRole as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const blockDb = prisma.practiceDocumentationBlock as unknown as {
  findUnique: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
};
const templateDb = prisma.practiceDocumentationTemplate as unknown as {
  findUnique: jest.Mock;
  findMany: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
};

const outputVariants = ["patientenbrief", "krankenblatt", "facharztbrief"] as const;
const practiceId = "practice-1";

function buildStandardBlocks() {
  return FINDING_REVIEW_STANDARD_BLOCKS.map((entry) => {
    const validation = validatePracticeDocumentationBlock(entry.input);
    if (!validation.ok) throw new Error(validation.error);
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    definition.block.id = getFindingReviewStandardBlockId(practiceId, entry.key);
    return { entry, definition };
  });
}

function projectAnswers(
  templateKey: string,
  input: Record<string, string | unknown[]>,
  variant: typeof outputVariants[number],
): string {
  const template = FINDING_REVIEW_STANDARD_TEMPLATES.find(({ key }) => key === templateKey);
  if (!template) throw new Error(`Missing standard template ${templateKey}`);
  const blockKeys = template.sections.flat();
  const built = buildStandardBlocks().filter(({ entry }) => blockKeys.includes(entry.key));
  const placements = getFindingReviewStandardTemplatePlacements(practiceId, template);
  const frozenBlocks = resolvePracticeDocumentationBlocks(
    built.map(({ definition }) => ({ definition })),
    placements,
  );
  const answers: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const index = blockKeys.indexOf(key);
    if (index < 0) throw new Error(`Block ${key} is not in ${templateKey}`);
    const question = frozenBlocks.find(({ id }) =>
      id === getFindingReviewStandardBlockId(practiceId, key),
    )?.questions[0];
    if (!question) throw new Error(`Missing primary question for ${key}`);
    answers[question.id] = typeof value === "string" ? value : JSON.stringify(value);
  }
  const projection = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: variant });
  return projection.semanticDocument.sections
    .flatMap((section) => section.items)
    .filter((item) => item.type !== "heading")
    .map((item) => item.text)
    .join("\n\n");
}

const findingAnswers = {
  findings: [{
    source_type: "facharztbericht",
    specialty: "kardiologie",
    assessment: "bekannt_unveraendert",
  }],
  "patient-view": "unveraendert",
  "functional-limitations": "mobilitaet",
  "patient-concerns": "Ist die bisherige Unterstützung ausreichend?",
  counseling: "befundbedeutung,behandlungsmoeglichkeiten",
  understanding: "verstanden",
  "therapy-goals": [{ goal: "Im Alltag sicherer unterwegs sein.", priority: "Selbstständigkeit" }],
  measures: [
    {
      measure_type: "labor",
      recommended: "ja",
      patient_decision: "einverstanden",
      implementation_status: "heute_veranlasst",
      responsible_party: "hausarztpraxis",
      timeframe: "vier_wochen",
    },
    {
      measure_type: "medikament",
      medication_change: "umstellung",
      recommended: "ja",
      patient_decision: "abgelehnt",
      refusal_topics: "nutzen_risiken,folgen_ablehnung,alternativen",
      refusal_details: "Eine Umstellung ist nach erneuter Rücksprache weiterhin möglich.",
    },
  ],
  controls: [{
    control_type: "facharzt",
    timeframe: "vier_wochen",
    responsible_party: "facharzt",
  }],
  "safety-net": [{
    warning_symptom: "Zunehmende Atemnot.",
    action_if_warning: "Zeitnahe ärztliche Vorstellung.",
  }],
};

const carePlanAnswers = {
  "care-situation": "Hausärztlich und fachärztlich betreut.",
  "specialist-care": [{
    specialty: "neurologie",
    care_aspect: "eine Verlaufskontrolle alle sechs Monate.",
  }],
  "patient-view": "unveraendert",
  "functional-limitations": "alltag",
  "patient-concerns": "Die Terminorganisation ist belastend.",
  counseling: "behandlungsmoeglichkeiten,gesundheitliche_risiken",
  understanding: "weitere_erklaerung",
  measures: [{
    measure_type: "rehabilitation",
    recommended: "ja",
    patient_decision: "unentschlossen",
  }],
  "therapy-goals": [{
    goal: "Selbstständigkeit zu Hause erhalten.",
    priority: "Schrittweise",
  }],
  "care-organization": [{
    support: "Angehörige helfen bei der Terminorganisation.",
    participation: "Patientin und Angehörige",
  }],
  "plan-agreements": [{
    agreement: "Wohnortnahes Unterstützungsangebot wird geprüft.",
    responsible_party: "patient",
  }],
  controls: [{
    control_type: "plan_aktualisierung",
    timeframe: "sechs_monate",
    responsible_party: "gemeinsam",
  }],
  "safety-net": [{
    warning_symptom: "Deutliche Verschlechterung der Selbstständigkeit.",
    action_if_warning: "Hausärztliche Rücksprache.",
  }],
  "co-provider": [{
    inform: "ja",
    recipient: "facharzt",
    recipient_specialty: "neurologie",
    information_reason: "behandlungsstrategie",
    relevant_changes: "unterstuetzung,koordination",
    completed_actions: "Versorgungsplan gemeinsam besprochen.",
    attachments: "facharztbefund",
    considerations: "funktion,abstimmung",
    additional_actions: "versorgung_koordiniert",
    special_note: "Belastbarkeit bei der weiteren Planung berücksichtigen.",
  }],
};

const healthCheckAnswers = {
  "health-history": "Keine zusätzlichen gesundheitlichen Anliegen genannt.",
  "risk-factors": "tabakkonsum,familiaere_belastung",
  "health-results": [{ result: "auffaellig", context: "Kontrolle innerhalb von vier Wochen." }],
  "patient-view": "beschwerdefrei",
  "functional-limitations": "mobilitaet",
  "patient-concerns": "Frage zum passenden Vorsorgeintervall.",
  counseling: "gesundheitliche_risiken,folgen_ohne_behandlung",
  understanding: "verstanden",
  "therapy-goals": [{ goal: "Regelmäßige Bewegung in den Alltag integrieren." }],
  prevention: "vorsorge,bewegung,rauchstopp",
  immunization: "pruefbedarf",
  measures: [{
    measure_type: "labor",
    recommended: "ja",
    patient_decision: "einverstanden",
    implementation_status: "heute_veranlasst",
    responsible_party: "hausarztpraxis",
    timeframe: "vier_wochen",
  }],
  controls: [{
    control_type: "hausarzt",
    timeframe: "vier_wochen",
    responsible_party: "hausarztpraxis",
  }],
};

describe("praxisübergreifendes Standardpaket für interne Dokumentation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      practiceDocumentationBlock: blockDb,
      practiceDocumentationTemplate: templateDb,
    }));
    blockDb.findUnique.mockResolvedValue(null);
    blockDb.create.mockResolvedValue({});
    blockDb.update.mockResolvedValue({});
    templateDb.findUnique.mockResolvedValue(null);
    templateDb.findMany.mockResolvedValue([]);
    templateDb.create.mockResolvedValue({});
    templateDb.update.mockResolvedValue({});
    requireRole.mockResolvedValue({
      account: { current_practice: { id: practiceId } },
      error: null,
    });
  });

  it("validiert alle gemeinsamen Bausteine und alle drei Vorlagen für jede Ausgabeart", () => {
    const built = buildStandardBlocks();
    const referencedKeys = FINDING_REVIEW_STANDARD_TEMPLATES.flatMap(({ sections }) => sections.flat());
    expect(new Set(referencedKeys).size).toBe(FINDING_REVIEW_STANDARD_BLOCKS.length);
    expect(referencedKeys.length).toBeGreaterThan(new Set(referencedKeys).size);
    for (const { entry, definition } of built) {
      expect(definition.block.label).toBe(entry.input.title);
      expect({
        key: entry.key,
        variants: getPracticeDocumentationConfiguredOutputVariantIds(definition),
      }).toEqual({ key: entry.key, variants: outputVariants });
    }
    for (const template of FINDING_REVIEW_STANDARD_TEMPLATES) {
      const placements = getFindingReviewStandardTemplatePlacements(practiceId, template);
      expect(new Set(placements.map(({ blockId }) => blockId)).size).toBe(placements.length);
      expect(template.sections).toHaveLength(3);
    }
  });

  it("installiert Bausteine und drei Vorlagen atomar mit stabilen IDs", async () => {
    const result = await installFindingReviewStandard(practiceId);

    expect(result).toEqual({ status: "installed", templateId: getFindingReviewStandardTemplateId(practiceId) });
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(blockDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_BLOCKS.length);
    expect(templateDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_TEMPLATES.length);
    for (const template of FINDING_REVIEW_STANDARD_TEMPLATES) {
      expect(templateDb.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          id: getFindingReviewStandardTemplatePackageId(practiceId, template.key),
          practice_id: practiceId,
          name: template.name,
          block_layout: expect.objectContaining({
            outputVariantIds: ["krankenblatt", "patientenbrief", "facharztbrief"],
          }),
        }),
      });
    }
  });

  it("lässt ein vorhandenes Paket bei normaler Übernahme unverändert", async () => {
    templateDb.findUnique.mockResolvedValue({ id: "installed", practice_id: practiceId });

    await expect(installFindingReviewStandard(practiceId)).resolves.toEqual({
      status: "already_installed",
      templateId: getFindingReviewStandardTemplateId(practiceId),
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(blockDb.update).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
    expect(templateDb.update).not.toHaveBeenCalled();
  });

  it("bewahrt vorhandene angepasste Standardbausteine bei der erstmaligen Übernahme", async () => {
    const firstBlockId = getFindingReviewStandardBlockId(practiceId, FINDING_REVIEW_STANDARD_BLOCKS[0]!.key);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id === firstBlockId ? { id: firstBlockId, practice_id: practiceId, is_active: true } : null,
    );

    await installFindingReviewStandard(practiceId);

    expect(blockDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_BLOCKS.length - 1);
    expect(blockDb.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ id: firstBlockId }),
    }));
    expect(blockDb.update).not.toHaveBeenCalled();
  });

  it("verhindert beim normalen Hinzufügen Doppelvorlagen mit kanonischen Namen", async () => {
    templateDb.findMany.mockResolvedValue([{
      id: "manual-care-plan",
      name: FINDING_REVIEW_STANDARD_TEMPLATES[1]!.name,
    }]);

    await expect(installFindingReviewStandard(practiceId)).resolves.toMatchObject({
      status: "conflict",
      message: expect.stringContaining("Doppelvorlage"),
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
  });

  it("bricht die erstmalige Übernahme vor Schreibvorgängen ab, wenn ein Baustein deaktiviert ist", async () => {
    const disabledBlockId = getFindingReviewStandardBlockId(practiceId, FINDING_REVIEW_STANDARD_BLOCKS[3]!.key);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      where.id === disabledBlockId ? { id: disabledBlockId, practice_id: practiceId, is_active: false } : null,
    );

    await expect(installFindingReviewStandard(practiceId)).resolves.toMatchObject({ status: "conflict" });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
  });

  it("ersetzt das explizit angeforderte Paket atomar und lässt fremde Vorlagen unangetastet", async () => {
    templateDb.findMany.mockResolvedValue([{
      id: getFindingReviewStandardTemplateId(practiceId),
      block_layout: { schemaVersion: 1, placements: [], outputVariantIds: [...outputVariants] },
    }]);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      ({ id: where.id, practice_id: practiceId }),
    );

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toEqual({
      status: "replaced",
      templateIds: FINDING_REVIEW_STANDARD_TEMPLATES.map(({ key }) =>
        getFindingReviewStandardTemplatePackageId(practiceId, key),
      ),
    });
    expect(blockDb.update).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_BLOCKS.length);
    expect(templateDb.update).toHaveBeenCalledTimes(1);
    expect(templateDb.create).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_TEMPLATES.length - 1);
  });

  it("verwendet beim ausdrücklichen Ersetzen manuell angelegte Vorlagen anhand ihres kanonischen Namens wieder", async () => {
    const manualTemplates = FINDING_REVIEW_STANDARD_TEMPLATES.map((template, index) => ({
      id: `manual-template-${index}`,
      name: template.name,
      block_layout: { schemaVersion: 1, placements: [], outputVariantIds: [...outputVariants] },
    }));
    templateDb.findMany.mockResolvedValue(manualTemplates);
    blockDb.findUnique.mockImplementation(({ where }: { where: { id: string } }) =>
      ({ id: where.id, practice_id: practiceId }),
    );

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toEqual({
      status: "replaced",
      templateIds: manualTemplates.map(({ id }) => id),
    });
    expect(templateDb.update).toHaveBeenCalledTimes(FINDING_REVIEW_STANDARD_TEMPLATES.length);
    expect(templateDb.create).not.toHaveBeenCalled();
    expect(templateDb.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: manualTemplates[1]!.id },
      data: expect.objectContaining({ name: FINDING_REVIEW_STANDARD_TEMPLATES[1]!.name }),
    }));
  });

  it("bricht bei mehrdeutigen kanonischen Vorlagennamen ohne Schreibvorgänge ab", async () => {
    templateDb.findMany.mockResolvedValue([
      { id: "manual-care-plan-1", name: FINDING_REVIEW_STANDARD_TEMPLATES[1]!.name },
      { id: "manual-care-plan-2", name: FINDING_REVIEW_STANDARD_TEMPLATES[1]!.name },
    ]);

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toMatchObject({
      status: "conflict",
      message: expect.stringContaining("Mehrere Vorlagen"),
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(blockDb.update).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
    expect(templateDb.update).not.toHaveBeenCalled();
  });

  it("verhindert die Ersetzung gemeinsam verwendeter Standardbausteine ohne Schreibvorgänge", async () => {
    const sharedBlockId = getFindingReviewStandardBlockId(practiceId, "patient-view");
    templateDb.findMany.mockResolvedValue([{
      id: "custom-template",
      block_layout: {
        schemaVersion: 1,
        placements: [{ blockId: sharedBlockId, section: 1, order: 0 }],
        outputVariantIds: [...outputVariants],
      },
    }]);

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toMatchObject({
      status: "conflict",
      message: expect.stringContaining("auch in einer anderen Praxisvorlage"),
    });
    expect(blockDb.create).not.toHaveBeenCalled();
    expect(blockDb.update).not.toHaveBeenCalled();
    expect(templateDb.create).not.toHaveBeenCalled();
    expect(templateDb.update).not.toHaveBeenCalled();
  });

  it("installiert und ersetzt das Paket nur mit berechtigter Praxisrolle", async () => {
    const post = new NextRequest("http://localhost/api/practice/documentation-library/finding-review", { method: "POST" });
    const put = new NextRequest("http://localhost/api/practice/documentation-library/finding-review", { method: "PUT" });

    const installResponse = await installFindingReviewStandardRoute(post);
    expect(installResponse.status).toBe(201);
    expect(requireRole).toHaveBeenLastCalledWith(post, [PracticeRole.OWNER, PracticeRole.ADMIN]);

    const replaceResponse = await replaceFindingReviewStandardRoute(put);
    expect(replaceResponse.status).toBe(200);
    expect(requireRole).toHaveBeenLastCalledWith(put, [PracticeRole.OWNER, PracticeRole.ADMIN]);
  });

  it("erfasst keine bereits im PVS vorhandenen Diagnosen, Laborwerte oder Medikamentendetails erneut", () => {
    const byKey = new Map(FINDING_REVIEW_STANDARD_BLOCKS.map(({ key, input }) => [key, input]));
    const findings = byKey.get("findings")!;
    const measures = byKey.get("measures")!;
    expect(findings.additionalFields?.map(({ id }) => id)).not.toContain("diagnosis_details");
    expect(measures.additionalFields?.map(({ id }) => id)).not.toContain("medication_details");
    expect(byKey.get("health-results")?.additionalFields?.map(({ id }) => id)).not.toContain("labor_value");
  });

  it("liefert für alle drei Vorlagen vollständige repräsentative Ausgaben aller Varianten", () => {
    const examples = Object.fromEntries([
      [FINDING_REVIEW_STANDARD_TEMPLATES[0]!, findingAnswers],
      [FINDING_REVIEW_STANDARD_TEMPLATES[1]!, carePlanAnswers],
      [FINDING_REVIEW_STANDARD_TEMPLATES[2]!, healthCheckAnswers],
    ].map(([template, answers]) => {
      const standardTemplate = template as typeof FINDING_REVIEW_STANDARD_TEMPLATES[number];
      return [standardTemplate.key, {
        patientenbrief: projectAnswers(standardTemplate.key, answers as Record<string, string | unknown[]>, "patientenbrief"),
        krankenblatt: projectAnswers(standardTemplate.key, answers as Record<string, string | unknown[]>, "krankenblatt"),
        facharztbrief: projectAnswers(standardTemplate.key, answers as Record<string, string | unknown[]>, "facharztbrief"),
      }];
    }));

    expect(examples).toMatchInlineSnapshot(`
{
  "finding-review": {
    "facharztbrief": "",
    "krankenblatt": "Befund: Facharztbericht. Fachrichtung: Kardiologie. Einordnung: Bekannte Erkrankung unverändert.

Beschwerden unverändert.

Funktion: Mobilität eingeschränkt.

Anliegen: Ist die bisherige Unterstützung ausreichend?

Besprochen: Befundbedeutung und Behandlungsmöglichkeiten.

Verständnis bestätigt.

Ziel: Im Alltag sicherer unterwegs sein. Priorität: Selbstständigkeit.

Labor. Empfohlen. Zustimmung. Heute veranlasst. Hausarztpraxis zuständig. 4 Wo.

Medikation. Umstellung. Empfohlen. Abgelehnt. Aufklärung: Nutzen/Risiken; Folgen der Ablehnung; Alternativen besprochen. Aufklärung ergänzt: Eine Umstellung ist nach erneuter Rücksprache weiterhin möglich.

Facharztkontrolle. 4 Wo. Facharztpraxis zuständig.

Warnsymptom: Zunehmende Atemnot. Vorgehen: Zeitnahe ärztliche Vorstellung.",
    "patientenbrief": "Liebe Patientin, lieber Patient,

wir haben den aktuellen Befund gemeinsam eingeordnet und besprochen, was nun wichtig ist.

Der Befund wurde anhand eines Facharztberichts eingeordnet. Fachrichtung: Kardiologie. Die bekannte Erkrankung ist unverändert.

Ihre Beschwerden sind unverändert.

Sie berichten über folgende funktionelle Einschränkungen: Mobilität eingeschränkt.

Sie haben folgende Anliegen angesprochen: Ist die bisherige Unterstützung ausreichend?

Zu den besprochenen Themen gehörten: Bedeutung des Befundes und Behandlungsmöglichkeiten.

Sie haben bestätigt, die besprochenen Inhalte verstanden zu haben.

Als Therapieziel wurde genannt: Im Alltag sicherer unterwegs sein. Priorität: Selbstständigkeit.

Folgende Maßnahmen und das weitere Vorgehen haben wir gemeinsam besprochen:

Eine Laborkontrolle wurde als nächster Schritt besprochen. Wir empfehlen Ihnen diesen Schritt. Sie sind damit einverstanden. Die Umsetzung wurde heute veranlasst. Die Hausarztpraxis ist zuständig. Zeitrahmen: innerhalb von vier Wochen.

Eine medikamentöse Behandlung wurde besprochen. Eine Umstellung wurde besprochen. Wir empfehlen Ihnen diesen Schritt. Sie haben den Vorschlag abgelehnt. Nutzen und Risiken wurden besprochen. Mögliche Folgen der Ablehnung wurden besprochen. Alternativen wurden besprochen. Zusätzlich tatsächlich erläutert: Eine Umstellung ist nach erneuter Rücksprache weiterhin möglich.

Eine fachärztliche Kontrolle ist vorgesehen. Zeitpunkt: innerhalb von vier Wochen. Zuständig ist die Facharztpraxis.

Bitte achten Sie auf folgendes Warnsymptom: Zunehmende Atemnot. Falls es auftritt: Zeitnahe ärztliche Vorstellung.",
  },
  "health-check": {
    "facharztbrief": "",
    "krankenblatt": "Anamnese: Keine zusätzlichen gesundheitlichen Anliegen genannt.

Risikofaktoren: Tabakkonsum und familiäre Belastung.

Auffälligkeit eingeordnet. Einordnung: Kontrolle innerhalb von vier Wochen.

Beschwerdefrei.

Funktion: Mobilität eingeschränkt.

Anliegen: Frage zum passenden Vorsorgeintervall.

Besprochen: Risiken und Folgen ohne Behandlung.

Verständnis bestätigt.

Ziel: Regelmäßige Bewegung in den Alltag integrieren.

Besprochen: Vorsorge, Bewegung und Rauchstopp.

Impfstatus-Prüfung offen.

Labor. Empfohlen. Zustimmung. Heute veranlasst. Hausarztpraxis zuständig. 4 Wo.

Hausarztkontrolle. 4 Wo. Hausarztpraxis zuständig.",
    "patientenbrief": "Liebe Patientin, lieber Patient,

bei Ihrer Gesundheitsuntersuchung haben wir die im Gespräch erfassten gesundheitlichen Angaben festgehalten.

Sie haben folgende gesundheitliche Angaben gemacht: Keine zusätzlichen gesundheitlichen Anliegen genannt.

Im Gespräch wurden folgende Risikofaktoren festgehalten: Tabakkonsum und familiäre Belastung.

Eine Auffälligkeit wurde eingeordnet. Für die nächsten Schritte wurde festgehalten: Kontrolle innerhalb von vier Wochen.

Sie berichten, beschwerdefrei zu sein.

Sie berichten über folgende funktionelle Einschränkungen: Mobilität eingeschränkt.

Sie haben folgende Anliegen angesprochen: Frage zum passenden Vorsorgeintervall.

Zu den besprochenen Themen gehörten: gesundheitliche Risiken und mögliche Folgen ohne Behandlung.

Sie haben bestätigt, die besprochenen Inhalte verstanden zu haben.

Als Therapieziel wurde genannt: Regelmäßige Bewegung in den Alltag integrieren.

Besprochene Präventionsthemen: Vorsorge, Bewegung und Rauchstopp.

Der Impfstatus soll noch geprüft werden.

Folgende Maßnahmen und das weitere Vorgehen haben wir gemeinsam besprochen:

Eine Laborkontrolle wurde als nächster Schritt besprochen. Wir empfehlen Ihnen diesen Schritt. Sie sind damit einverstanden. Die Umsetzung wurde heute veranlasst. Die Hausarztpraxis ist zuständig. Zeitrahmen: innerhalb von vier Wochen.

Eine hausärztliche Kontrolle ist vorgesehen. Zeitpunkt: innerhalb von vier Wochen. Zuständig ist die Hausarztpraxis.",
  },
  "personal-care-plan": {
    "facharztbrief": "Für die weitere Mitbehandlung informieren wir Sie über folgende Punkte:

Adressat: Facharztpraxis. Fachrichtung: Neurologie. Anlass: Änderung der Behandlungsstrategie. Relevante Änderungen: Unterstützungs- oder Pflegebedarf und abgestimmtes weiteres Vorgehen. Bereits erfolgt: Versorgungsplan gemeinsam besprochen. Bitte an den Mitbehandler: funktionelle Einschränkungen berücksichtigen und das weitere Vorgehen mit der Hausarztpraxis abstimmen. Weitere Maßnahmen: unterstützende Versorgung koordiniert. Beigefügt: Facharztbefund. Konkretes Anliegen: Belastbarkeit bei der weiteren Planung berücksichtigen.",
    "krankenblatt": "Versorgung: Hausärztlich und fachärztlich betreut.

FA: Neurologie. Aspekt: eine Verlaufskontrolle alle sechs Monate.

Beschwerden unverändert.

Funktion: Alltagsaktivitäten erschwert.

Anliegen: Die Terminorganisation ist belastend.

Besprochen: Behandlungsmöglichkeiten und Risiken.

Weiterer Erklärungsbedarf.

Ziel: Selbstständigkeit zu Hause erhalten. Priorität: Schrittweise.

Rehabilitation. Empfohlen. Unentschlossen.

Unterstützung: Angehörige helfen bei der Terminorganisation. Beteiligung: Patientin und Angehörige.

Vereinbarung: Wohnortnahes Unterstützungsangebot wird geprüft. Zuständigkeit: Patientin / Patient.

Versorgungsplan aktualisieren. 6 Mon. Gemeinsam zuständig.

Warnsymptom: Deutliche Verschlechterung der Selbstständigkeit. Vorgehen: Hausärztliche Rücksprache.

Mitbehandlerinformation gewünscht. An: Facharztpraxis. Fachgebiet: Neurologie.",
    "patientenbrief": "Liebe Patientin, lieber Patient,

wir haben Ihre aktuelle Versorgungssituation gemeinsam eingeordnet. Diese Übersicht fasst die besprochenen Inhalte und – soweit vereinbart – die nächsten Schritte zusammen.

Ihre aktuelle Versorgungssituation: Hausärztlich und fachärztlich betreut.

Die fachärztliche Betreuung erfolgt im Gebiet Neurologie. Für die Versorgung wichtig: eine Verlaufskontrolle alle sechs Monate.

Ihre Beschwerden sind unverändert.

Sie berichten über folgende funktionelle Einschränkungen: Alltagsaktivitäten erschwert.

Sie haben folgende Anliegen angesprochen: Die Terminorganisation ist belastend.

Zu den besprochenen Themen gehörten: Behandlungsmöglichkeiten und gesundheitliche Risiken.

Sie haben weiteren Erklärungsbedarf angesprochen.

Als Therapieziel wurde genannt: Selbstständigkeit zu Hause erhalten. Priorität: Schrittweise.

Folgende Maßnahmen und das weitere Vorgehen haben wir gemeinsam besprochen:

Eine Rehabilitation wurde besprochen. Wir empfehlen Ihnen diesen Schritt. Sie sind noch unentschlossen.

Als Unterstützung ist vorgesehen: Angehörige helfen bei der Terminorganisation. Beteiligt sind: Patientin und Angehörige.

Individuell vereinbart: Wohnortnahes Unterstützungsangebot wird geprüft. Sie kümmern sich darum.

Eine Aktualisierung des Versorgungsplans ist vorgesehen. Zeitpunkt: innerhalb von sechs Monaten. Sie und die Praxis kümmern sich gemeinsam darum.

Bitte achten Sie auf folgendes Warnsymptom: Deutliche Verschlechterung der Selbstständigkeit. Falls es auftritt: Hausärztliche Rücksprache.",
  },
}
`);
  });

  it("gibt für leere Antworten keine Einleitung, leeren Baustein oder Facharztbrief aus", () => {
    for (const template of FINDING_REVIEW_STANDARD_TEMPLATES) {
      expect(projectAnswers(template.key, {}, "patientenbrief")).toBe("");
      expect(projectAnswers(template.key, {}, "krankenblatt")).toBe("");
      expect(projectAnswers(template.key, {}, "facharztbrief")).toBe("");
    }
  });

  it("erzeugt Facharztinformation nur bei ausdrücklicher Auswahl und begrenzt sie auf relevante Angaben", () => {
    const noRequest = projectAnswers("finding-review", {
      "co-provider": [{
        inform: "nein",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        information_reason: "medikamentenaenderung",
      }],
    }, "facharztbrief");
    expect(noRequest).toBe("");

    const selected = projectAnswers("finding-review", {
      "co-provider": [{
        inform: "ja",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        information_reason: "medikamentenaenderung",
        relevant_changes: "therapie,funktion",
        completed_actions: "Laborkontrolle veranlasst.",
        attachments: "facharztbefund",
        considerations: "funktion,abstimmung",
        special_note: "Bitte Verlauf rückmelden.",
      }],
      findings: [{ source_type: "labor", assessment: "unauffaellig" }],
    }, "facharztbrief");

    expect(selected).toContain("Relevante Änderungen: therapeutisches Vorgehen und funktionelle Einschränkung.");
    expect(selected).toContain("Bitte an den Mitbehandler: funktionelle Einschränkungen berücksichtigen und das weitere Vorgehen mit der Hausarztpraxis abstimmen.");
    expect(selected).toContain("Laborkontrolle veranlasst.");
    expect(selected).toContain("Beigefügt: Facharztbefund.");
    expect(selected).toContain("Bitte Verlauf rückmelden.");
    expect(selected).not.toContain("Befundquelle");
    expect(selected).not.toContain("unauffällig");
  });

  it("gibt die jeweilige Begrüßung aus, wenn der erste Baustein leer bleibt", () => {
    const cases: Array<{ templateKey: string; answers: Record<string, string>; greeting: string }> = [
      {
        templateKey: "finding-review",
        answers: { "patient-view": "unveraendert" },
        greeting: "Liebe Patientin, lieber Patient,\n\nwir haben den aktuellen Befund gemeinsam eingeordnet",
      },
      {
        templateKey: "personal-care-plan",
        answers: { "patient-view": "unveraendert" },
        greeting: "Liebe Patientin, lieber Patient,\n\nwir haben Ihre aktuelle Versorgungssituation gemeinsam eingeordnet",
      },
      {
        templateKey: "health-check",
        answers: { "risk-factors": "tabakkonsum" },
        greeting: "Liebe Patientin, lieber Patient,\n\nbei Ihrer Gesundheitsuntersuchung",
      },
    ];

    for (const testCase of cases) {
      const template = FINDING_REVIEW_STANDARD_TEMPLATES.find(({ key }) => key === testCase.templateKey)!;
      const firstBlockKey = template.sections.flat()[0];
      expect(FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === firstBlockKey)?.input.required).toBe(false);
      const output = projectAnswers(testCase.templateKey, testCase.answers, "patientenbrief");
      expect(output.startsWith(testCase.greeting)).toBe(true);
    }
  });

  it("projiziert die wiederhergestellten strukturierten Maßnahmenfelder in Brief und Krankenblatt", () => {
    const measures = [
      {
        measure_type: "facharzt",
        specialty: "neurologie",
        specialist_visit_type: "weiterbehandlung",
        specialist_urgency: "zeitnah",
        recommended: "ja",
        patient_decision: "einverstanden",
        barriers: "organisatorisch,zeitlich",
      },
      {
        measure_type: "lebensstil",
        lifestyle_goals: "rauchstopp,bewegung",
        readiness: "unsicher",
      },
      {
        measure_type: "unterstuetzung",
        support_type: "ernaehrungsberatung",
      },
    ];
    const patientLetter = projectAnswers("finding-review", { measures }, "patientenbrief");
    const chartNote = projectAnswers("finding-review", { measures }, "krankenblatt");

    expect(patientLetter).toContain("Art der Vorstellung: Weiterbehandlung.");
    expect(patientLetter).toContain("Die Vorstellung ist zeitnah vorgesehen.");
    expect(patientLetter).toContain("Als besprochene Lebensstilziele wurden Rauchstopp und mehr Bewegung.");
    expect(patientLetter).toContain("Sie sind noch unsicher.");
    expect(patientLetter).toContain("Konkret ging es um eine Ernährungsberatung.");
    expect(patientLetter).toContain("Als Umsetzungshindernisse wurden genannt: organisatorische Gründe und zeitliche Gründe.");
    expect(chartNote).toContain("Weiterbehandlung.");
    expect(chartNote).toContain("Dringlichkeit: zeitnah.");
    expect(chartNote).toContain("Lebensstilziele: Rauchstopp und Bewegung.");
    expect(chartNote).toContain("Unsicher.");
    expect(chartNote).toContain("Ernährungsberatung.");
    expect(chartNote).toContain("Hindernisse: organisatorisch und zeitlich.");
  });

  it("erkennt manuell angelegte Vorlagen über ihre kanonischen Namen", () => {
    expect(isFindingReviewStandardTemplateName(FINDING_REVIEW_STANDARD_TEMPLATES[0]!.name)).toBe(true);
    expect(isFindingReviewStandardTemplateName("Eigene Vorlage")).toBe(false);
  });
});
