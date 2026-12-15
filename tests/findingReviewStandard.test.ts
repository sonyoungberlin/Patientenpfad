jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));
jest.mock("@/lib/questionnaire/createSession", () => ({
  createQuestionnaireSession: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationBlock: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    practiceDocumentationTemplate: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    practiceLegalProfile: { findUnique: jest.fn() },
  },
}));

import { PracticeRole } from "@prisma/client";
import { NextRequest } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { createQuestionnaireSession } from "@/lib/questionnaire/createSession";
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
  HEALTH_CHECK_STANDARD_KEY,
  HEALTH_CHECK_STANDARD_NAME,
  getFindingReviewStandardBlockId,
  getFindingReviewStandardTemplateId,
  getFindingReviewStandardTemplatePackageId,
  getFindingReviewStandardTemplatePlacements,
  isFindingReviewStandardTemplateName,
} from "@/lib/practice/findingReviewStandard";
import { createInternalDocumentationSession } from "@/lib/questionnaire/internalDocumentationService";
import {
  detachSharedPracticeDocumentationBlocks,
  parsePracticeDocumentationTemplateConfiguration,
} from "@/lib/practice/documentationTemplates";
import {
  installFindingReviewStandard,
  replaceFindingReviewStandard,
} from "@/lib/practice/installFindingReviewStandard";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { buildStructuredAppXml } from "@/lib/questionnaire/appTextXml";
import {
  POST as installFindingReviewStandardRoute,
  PUT as replaceFindingReviewStandardRoute,
} from "@/app/api/practice/documentation-library/finding-review/route";

const requireRole = requirePracticeRole as jest.Mock;
const transaction = prisma.$transaction as jest.Mock;
const blockDb = prisma.practiceDocumentationBlock as unknown as {
  findUnique: jest.Mock;
  findMany: jest.Mock;
  create: jest.Mock;
  update: jest.Mock;
};
const templateDb = prisma.practiceDocumentationTemplate as unknown as {
  findUnique: jest.Mock;
  findFirst: jest.Mock;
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

function projectStandardAnswers(
  templateKey: string,
  input: Record<string, string | unknown[] | Record<string, string>>,
  variant: typeof outputVariants[number],
) {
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
    const block = frozenBlocks.find(({ id }) =>
      id === getFindingReviewStandardBlockId(practiceId, key),
    );
    const question = block?.questions[0];
    if (!question) throw new Error(`Missing primary question for ${key}`);
    if (Array.isArray(value)) {
      answers[question.id] = JSON.stringify(value);
    } else if (typeof value === "object" && value !== null) {
      for (const [fieldId, fieldValue] of Object.entries(value)) {
        const targetQuestion = fieldId === "__primary"
          ? question
          : block.questions.find(({ id }) => id === fieldId);
        if (!targetQuestion) throw new Error(`Field ${fieldId} is not in ${key}`);
        answers[targetQuestion.id] = fieldValue;
      }
    } else {
      answers[question.id] = value;
    }
  }
  return buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: variant });
}

function letterText(projection: ReturnType<typeof buildPracticeOutputProjection>): string {
  return projection.semanticDocument.sections
    .flatMap((section) => section.items)
    .filter((item) => item.type !== "heading")
    .map((item) => item.text)
    .join("\n\n");
}

function projectAnswers(
  templateKey: string,
  input: Parameters<typeof projectStandardAnswers>[1],
  variant: typeof outputVariants[number],
): string {
  return letterText(projectStandardAnswers(templateKey, input, variant));
}

const measureIntroduction = "Folgende Maßnahmen und nächste Schritte haben wir besprochen:";

function measureItems(measures: Array<Record<string, string>>, templateKey = "finding-review") {
  const items = projectStandardAnswers(templateKey, { measures }, "patientenbrief").semanticDocument.sections
    .flatMap(({ items: sectionItems }) => sectionItems);
  return items.slice(items.findIndex(({ text }) => text === measureIntroduction) + 1);
}

function germanList(items: readonly string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} und ${items.at(-1)}`;
}

function allSelections(values: readonly string[]): string[][] {
  const selections: string[][] = [];
  const visit = (index: number, selected: string[]) => {
    if (index === values.length) {
      if (selected.length > 0) selections.push([...selected]);
      return;
    }
    visit(index + 1, selected);
    selected.push(values[index]!);
    visit(index + 1, selected);
    selected.pop();
  };
  visit(0, []);
  return selections;
}

const findingAnswers = {
  findings: [{
    source_type: "facharztbericht",
    specialty: "kardiologie",
    assessment: "bekannt_unveraendert",
  }],
  "patient-view": "unveraendert",
  "functional-limitations": "mobilitaet",
  "patient-concerns": "versorgung",
  counseling: "befundbedeutung,behandlungsmoeglichkeiten",
  understanding: "verstanden",
  "therapy-goals": "selbststaendigkeit",
  measures: [
    {
      measure_type: "labor",
      recommended: "ja",
      patient_decision: "einverstanden",
      diagnostic_status: "anforderung_gestellt",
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
    {
      measure_type: "facharzt_wiedervorstellung_vereinbart",
      specialty: "kardiologie",
      specialist_urgency: "zeitnah",
    },
  ],
  "safety-net": [{
    warning_symptom: "atemnot,brustschmerz",
    action_if_warning: "notruf_112",
  }],
  "co-provider": [{
    inform: "ja",
    recipient: "pflegedienst",
    information_reason: "unterstuetzung",
    considerations: "funktion",
  }],
};

const carePlanAnswers = {
  "care-situation": [{
    care_type: "facharzt",
    specialty: "neurologie",
    care_interval: "halbjaehrlich",
  }],
  "patient-view": "unveraendert",
  "functional-limitations": "alltag",
  "patient-concerns": "alltag",
  counseling: "behandlungsmoeglichkeiten,gesundheitliche_risiken",
  understanding: "unsicher",
  measures: [{
    measure_type: "rehabilitation",
    service_status: "anfrage_gestellt",
    recommended: "ja",
    patient_decision: "unentschlossen",
  }],
  "therapy-goals": "selbststaendigkeit",
  "plan-agreements": "notfallplan,mitwirkung",
  "safety-net": [{
    warning_symptom: "verschlechterung",
    action_if_warning: "hausarztpraxis",
  }],
  "co-provider": [{
    inform: "ja",
    recipient: "facharzt",
    recipient_specialty: "neurologie",
    information_reason: "behandlungsstrategie,unterstuetzung,koordination",
    completed_actions: "hausarztkontrolle_durchgefuehrt,labor_veranlasst",
    attachments: "facharztbefund",
    considerations: "funktion,abstimmung",
    additional_actions: "versorgung_koordiniert",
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
    blockDb.findMany.mockResolvedValue([]);
    blockDb.create.mockResolvedValue({});
    blockDb.update.mockResolvedValue({});
    templateDb.findUnique.mockResolvedValue(null);
    templateDb.findFirst.mockResolvedValue(null);
    templateDb.findMany.mockResolvedValue([]);
    templateDb.create.mockResolvedValue({});
    templateDb.update.mockResolvedValue({});
    (createQuestionnaireSession as jest.Mock).mockReset().mockResolvedValue({ sessionId: "new-session" });
    requireRole.mockResolvedValue({
      account: { current_practice: { id: practiceId } },
      error: null,
    });
  });

  it("validiert die beiden Standardvorlagen und ihre Bausteine für jede Ausgabeart", () => {
    const built = buildStandardBlocks();
    const referencedKeys = FINDING_REVIEW_STANDARD_TEMPLATES.flatMap(({ sections }) => sections.flat());
    expect(FINDING_REVIEW_STANDARD_TEMPLATES.map(({ name }) => name)).toEqual([
      "Befundbesprechung und weiteres Vorgehen",
      "Persönlicher Versorgungsplan",
    ]);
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

  it("installiert Bausteine und beide Vorlagen atomar mit stabilen IDs", async () => {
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

  it("behandelt eine vorhandene Gesundheitsuntersuchung bei der Übernahme als eigenständige Praxisvorlage", async () => {
    const healthTemplateId = getFindingReviewStandardTemplatePackageId(practiceId, HEALTH_CHECK_STANDARD_KEY);
    templateDb.findMany.mockResolvedValue([{
      id: healthTemplateId,
      name: HEALTH_CHECK_STANDARD_NAME,
      block_layout: { schemaVersion: 1, placements: [], outputVariantIds: [...outputVariants] },
    }]);

    await expect(installFindingReviewStandard(practiceId)).resolves.toMatchObject({ status: "installed" });

    expect(templateDb.update).not.toHaveBeenCalled();
    expect(templateDb.create).toHaveBeenCalledTimes(2);
    expect(templateDb.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ id: healthTemplateId }),
    }));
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

  it("ersetzt das Paket, ohne Gesundheitsvorlage oder deren eigene Bausteine anzufassen", async () => {
    const healthTemplateId = getFindingReviewStandardTemplatePackageId(practiceId, HEALTH_CHECK_STANDARD_KEY);
    const healthBlockId = getFindingReviewStandardBlockId(practiceId, "health-history");
    templateDb.findMany.mockResolvedValue([{
      id: getFindingReviewStandardTemplateId(practiceId),
      block_layout: { schemaVersion: 1, placements: [], outputVariantIds: [...outputVariants] },
    }, {
      id: healthTemplateId,
      name: HEALTH_CHECK_STANDARD_NAME,
      block_layout: {
        schemaVersion: 1,
        placements: [{ blockId: healthBlockId, section: 1, order: 0 }],
        outputVariantIds: [...outputVariants],
      },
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
    expect(templateDb.update).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: healthTemplateId } }));
    expect(blockDb.update).not.toHaveBeenCalledWith(expect.objectContaining({ where: { id: healthBlockId } }));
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

  it("entkoppelt zehn geteilte Bausteine, ersetzt das Paket und friert aktualisierte Felder in einer neuen Sitzung ein", async () => {
    const managedTemplates = FINDING_REVIEW_STANDARD_TEMPLATES.map((template) => ({
      id: getFindingReviewStandardTemplatePackageId(practiceId, template.key),
      practice_id: practiceId,
      name: template.name,
      block_layout: {
        schemaVersion: 1,
        placements: getFindingReviewStandardTemplatePlacements(practiceId, template),
        outputVariantIds: [...outputVariants],
      },
    }));
    const sharedEntries = FINDING_REVIEW_STANDARD_BLOCKS.slice(0, 10);
    const healthTemplate = {
      id: getFindingReviewStandardTemplatePackageId(practiceId, HEALTH_CHECK_STANDARD_KEY),
      practice_id: practiceId,
      name: HEALTH_CHECK_STANDARD_NAME,
      block_layout: {
        schemaVersion: 1,
        placements: sharedEntries.map(({ key }, order) => ({
          blockId: getFindingReviewStandardBlockId(practiceId, key),
          section: 1 as const,
          order,
        })),
        outputVariantIds: [...outputVariants],
      },
    };
    const templatesState = [...managedTemplates, healthTemplate];
    const sharedRepeatable = buildPracticeDocumentationBlockDefinition({
      title: sharedEntries[0]!.input.title,
      blockType: "repeatable",
      additionalFields: [
        { id: "task", label: "Aufgabe", type: "text" },
        { id: "team", label: "Team", type: "select", disclosureLabel: "Weitere Angaben", options: [{ value: "red", label: "Rot" }] },
      ],
      outputVariants: { patientenbrief: { repeatableGroups: { __primary: { groupByFieldKeys: ["team"] } } } },
    });
    const blocksState = new Map(sharedEntries.map(({ key, input }, index) => {
      const id = getFindingReviewStandardBlockId(practiceId, key);
      const questionId = `legacy_question_${key}`;
      return [id, {
        id,
        practice_id: practiceId,
        title: input.title,
        block_type: index === 0 ? "repeatable" : input.blockType,
        is_active: true,
        definition: index === 0 ? { ...sharedRepeatable, block: { ...sharedRepeatable.block, id } } : {
          schemaVersion: 1,
          visibleType: input.blockType,
          block: { id, label: input.title, displayOrder: 0, questionIds: [questionId] },
          questions: [{ id: questionId, text: "Alte Felddefinition", type: "textarea", required: false }],
        },
      }] as const;
    }));
    const txBlock = {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const block = blocksState.get(where.id);
        return block ? { id: block.id, practice_id: block.practice_id } : null;
      }),
      findMany: jest.fn(async ({ where }: { where: { id?: { in: string[] } } }) => {
        const rows = [...blocksState.values()].filter((block) => !where.id || where.id.in.includes(block.id));
        return rows.map(({ id, title, block_type, definition, is_active }) => ({ id, title, block_type, definition, is_active }));
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        blocksState.set(String(data.id), data as never);
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const current = blocksState.get(where.id);
        if (current) blocksState.set(where.id, { ...current, ...data } as never);
      }),
    };
    const txTemplate = {
      findFirst: jest.fn(async ({ where }: { where: { id: string; practice_id: string } }) =>
        templatesState.find((template) => template.id === where.id && template.practice_id === where.practice_id) ?? null),
      findMany: jest.fn(async () => templatesState),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        templatesState.find((template) => template.id === where.id) ?? null),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        templatesState.push(data as never);
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const index = templatesState.findIndex((template) => template.id === where.id);
        if (index >= 0) templatesState[index] = { ...templatesState[index], ...data } as typeof templatesState[number];
      }),
      updateMany: jest.fn(async ({ where, data }: { where: { id: string; practice_id: string }; data: Record<string, unknown> }) => {
        const template = templatesState.find((item) => item.id === where.id && item.practice_id === where.practice_id);
        if (!template) return { count: 0 };
        Object.assign(template, data);
        return { count: 1 };
      }),
    };
    transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({
      practiceDocumentationBlock: txBlock,
      practiceDocumentationTemplate: txTemplate,
    }));

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toMatchObject({ status: "conflict" });
    expect(txBlock.update).not.toHaveBeenCalled();

    const expectedSharedIds = sharedEntries.map(({ key }) => getFindingReviewStandardBlockId(practiceId, key));
    const oldFrozen = resolvePracticeDocumentationBlocks([{ definition: blocksState.get(expectedSharedIds[0]!)!.definition }]);
    const oldFrozenBefore = structuredClone(oldFrozen);
    const detached = await detachSharedPracticeDocumentationBlocks(practiceId, healthTemplate.id, expectedSharedIds);
    expect(detached).toMatchObject({ status: "detached", blocks: expect.arrayContaining([
      expect.objectContaining({ sourceId: expectedSharedIds[0], copyTitle: expect.stringContaining("Kopie von") }),
    ]) });
    expect(txBlock.create).toHaveBeenCalledTimes(expectedSharedIds.length);

    await expect(replaceFindingReviewStandard(practiceId)).resolves.toMatchObject({ status: "replaced" });
    const healthPlacements = parsePracticeDocumentationTemplateConfiguration(healthTemplate.block_layout).blockLayout;
    expect(healthPlacements.map(({ blockId }) => blockId)).not.toEqual(expectedSharedIds);
    expect(healthPlacements.every(({ blockId }) => !expectedSharedIds.includes(blockId))).toBe(true);
    const [copyFrozen] = resolvePracticeDocumentationBlocks([{ definition: blocksState.get(healthPlacements[0]!.blockId)!.definition }]);
    const [copyQuestion] = copyFrozen!.questions;
    const copyTeam = copyQuestion!.groupSchema!.find(({ label }) => label === "Team")!;
    expect(copyTeam).toMatchObject({ disclosureLabel: "Weitere Angaben" });
    expect(copyTeam.key).not.toBe("team");
    expect(copyFrozen!.documentationOutputVariants!.patientenbrief!.repeatableGroups![copyQuestion!.id]!.groupByFieldKeys).toEqual([copyTeam.key]);
    expect(oldFrozen).toEqual(oldFrozenBefore);

    const findingTemplate = templatesState.find(({ name }) => name === FINDING_REVIEW_STANDARD_TEMPLATES[0]!.name)!;
    const findingPlacements = parsePracticeDocumentationTemplateConfiguration(findingTemplate.block_layout).blockLayout;
    const sessionKeys = ["patient-concerns", "therapy-goals", "safety-net"];
    const sessionPlacements = sessionKeys.map((key) => findingPlacements.find(({ blockId }) =>
      blockId === getFindingReviewStandardBlockId(practiceId, key),
    )!);
    const sessionBlockIds = sessionPlacements.map(({ blockId }) => blockId);
    blockDb.findMany.mockImplementation(({ where }: { where: { id: { in: string[] } } }) =>
      sessionBlockIds.map((id) => blocksState.get(id)).filter(Boolean),
    );

    await createInternalDocumentationSession({
      selectedBlockIds: sessionBlockIds,
      blockLayout: sessionPlacements,
      patientReference: "81426",
      documentTitleOption: "bericht",
      outputFormat: "formell",
      outputVariantIds: [...outputVariants],
      origin: "https://example.test",
      context: { kind: "practice", practiceId, accountId: "account-1" },
    });

    const sessionInput = (createQuestionnaireSession as jest.Mock).mock.calls[0]![0];
    const frozenBlocks = sessionInput.internalFrozenBlocks as Array<{
      id: string;
      questions: Array<{ id: string; text: string; type: string; required: boolean }>;
    }>;
    expect(frozenBlocks.map(({ id }) => id)).toEqual(sessionBlockIds);
    for (const [index, key] of sessionKeys.entries()) {
      const currentBlock = FINDING_REVIEW_STANDARD_BLOCKS.find((entry) => entry.key === key)!;
      const expected = buildPracticeDocumentationBlockDefinition(currentBlock.input);
      expect(frozenBlocks[index]!.questions.map(({ text, type, required }) => ({ text, type, required })))
        .toEqual(expected.questions.map(({ text, type, required }) => ({ text, type, required })));
    }
    expect(frozenBlocks[0]!.questions[0]!.type).toBe("multi_select");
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
    expect(byKey.has("health-history")).toBe(false);
    expect(byKey.has("risk-factors")).toBe(false);
    expect(byKey.has("health-results")).toBe(false);
  });

  it("erhält wichtige Versorgungsoptionen ohne vorausgewählte medizinische Antworten", () => {
    const byKey = new Map(FINDING_REVIEW_STANDARD_BLOCKS.map(({ key, input }) => [key, input]));
    const optionValues = (blockKey: string, fieldId: string) =>
      byKey.get(blockKey)?.additionalFields?.find(({ id }) => id === fieldId)?.options?.map(({ value }) => value) ?? [];

    expect(optionValues("measures", "measure_type")).toEqual(expect.arrayContaining([
      "hausarztkontrolle",
      "wiedervorstellung_bedarf",
      "plan_aktualisierung",
      "facharztkontrolle_vereinbaren",
      "facharztkontrolle_wahrnehmen",
      "sozialberatung",
      "selbsthilfe",
    ]));
    expect(optionValues("care-situation", "care_type")).toEqual(expect.arrayContaining([
      "hausarzt",
      "facharzt",
      "rehabilitation",
      "heilmittel",
      "hilfsmittel",
      "pflege",
      "sozialberatung",
    ]));
    expect(optionValues("safety-net", "warning_symptom")).toEqual(expect.arrayContaining([
      "atemnot",
      "brustschmerz",
      "bewusstseinsstoerung",
      "neurologische_symptome",
    ]));
    expect(optionValues("safety-net", "action_if_warning")).toEqual(expect.arrayContaining([
      "notruf_112",
      "notaufnahme",
      "bereitschaft_116117",
      "hausarztpraxis",
    ]));
    expect(FINDING_REVIEW_STANDARD_BLOCKS.some(({ input }) =>
      Object.hasOwn(input, "defaultValue") || input.additionalFields?.some((field) =>
        Object.hasOwn(field, "defaultValue") || field.options?.some((option) => Object.hasOwn(option, "defaultSelected")),
      ),
    )).toBe(false);
  });

  it("liefert für beide Vorlagen vollständige repräsentative Ausgaben aller Varianten", () => {
    const examples = Object.fromEntries([
      [FINDING_REVIEW_STANDARD_TEMPLATES[0]!, findingAnswers],
      [FINDING_REVIEW_STANDARD_TEMPLATES[1]!, carePlanAnswers],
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
    "facharztbrief": "Guten Tag,

im Folgenden teilen wir Ihnen die zur weiteren Versorgung ausgewählten Informationen mit.

Dabei geht es um einen Unterstützungs- oder Pflegebedarf. Bitte berücksichtigen Sie bei der weiteren Versorgung funktionelle Einschränkungen.",
    "krankenblatt": "Befund: Facharztbericht. Fachrichtung: Kardiologie. Einordnung: Bekannte Erkrankung unverändert.

Beschwerden unverändert.

Funktion: Mobilität eingeschränkt.

Anliegen: Versorgung oder Organisation.

Besprochen: Befundbedeutung und Behandlungsmöglichkeiten.

Verständnis bestätigt.

Therapieziele: Selbstständigkeit erhalten oder wiedergewinnen.

Laborkontrolle. Empfehlung: ja. Entscheidung: zugestimmt. Anforderung gestellt. Beteiligt: Hausarztpraxis. 4 Wo.

Medikamentöse Behandlung. Umstellung. Empfehlung: ja. Entscheidung: abgelehnt. Aufklärung: Nutzen/Risiken; Folgen der Ablehnung; Alternativen besprochen. Ergänzende Aufklärung: Eine Umstellung ist nach erneuter Rücksprache weiterhin möglich.

Fachärztliche Wiedervorstellung: Termin vereinbart. Fachrichtung: Kardiologie. Dringlichkeit: zeitnah.

Warnzeichen: Atemnot und Brustschmerz. Bei diesen Warnzeichen: Notruf 112.

Mitbehandlerinformation gewünscht. An: Pflegedienst.",
    "patientenbrief": "Liebe Patientin, lieber Patient,

wir haben den Befund gemeinsam besprochen und eingeordnet. Hier finden Sie die wichtigsten Inhalte unseres Gesprächs.

Der Befund wurde anhand eines Facharztberichts eingeordnet. Die Fachrichtung ist Kardiologie. Die bekannte Erkrankung ist unverändert.

Ihre Beschwerden sind unverändert.

Sie erleben Einschränkungen bei Ihrer Mobilität.

Im Gespräch waren Ihnen folgende Themen wichtig: Versorgung oder Organisation.

Wir haben über Bedeutung des Befundes und Behandlungsmöglichkeiten gesprochen.

Sie haben ausdrücklich bestätigt, die besprochenen Inhalte verstanden zu haben.

Sie möchten vor allem Ihre Selbstständigkeit erhalten oder wiedergewinnen.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Laborkontrolle innerhalb von vier Wochen – Anforderung gestellt. Wir empfehlen Ihnen diesen Schritt. Sie haben zugestimmt. Die Hausarztpraxis ist an der Umsetzung beteiligt.

Medikamentöse Behandlung (Umstellung). Wir empfehlen Ihnen diesen Schritt. Sie haben abgelehnt. Besprochen haben wir Nutzen und Risiken, mögliche Folgen der Ablehnung und Alternativen. Außerdem haben wir erläutert: Eine Umstellung ist nach erneuter Rücksprache weiterhin möglich.

Fachärztliche Wiedervorstellung (Kardiologie) – Termin vereinbart. Die Vorstellung ist zeitnah vorgesehen.

Besprochene Warnzeichen: Atemnot und Brustschmerz. Falls eines dieser Warnzeichen auftritt, wählen Sie den Notruf 112.",
  },
  "personal-care-plan": {
    "facharztbrief": "Guten Tag,

im Folgenden teilen wir Ihnen die zur weiteren Versorgung ausgewählten Informationen mit.

Die fachärztliche Mitbehandlung erfolgt in der Fachrichtung Neurologie. Dabei geht es um eine Änderung der Behandlungsstrategie, einen Unterstützungs- oder Pflegebedarf und das abgestimmte weitere Vorgehen. Wir haben bereits eine hausärztliche Kontrolle durchgeführt und eine Laborkontrolle veranlasst. Bitte berücksichtigen Sie bei der weiteren Versorgung funktionelle Einschränkungen und die Abstimmung des weiteren Vorgehens mit der Hausarztpraxis. Außerdem wurde festgehalten: eine koordinierte unterstützende Versorgung. Beigefügt haben wir den Facharztbefund.",
    "krankenblatt": "Fachärztliche Betreuung. FA-Fachrichtung: Neurologie. Halbjährlich.

Beschwerden unverändert.

Funktion: Alltagsaktivitäten erschwert.

Anliegen: Alltag, Beruf oder Belastbarkeit.

Besprochen: Behandlungsmöglichkeiten und Risiken.

Verständnis noch unsicher.

Therapieziele: Selbstständigkeit erhalten oder wiedergewinnen.

Rehabilitation. Empfehlung: ja. Entscheidung: unentschlossen. Anfrage oder Verordnung gestellt.

Besprochen: Notfallplan und Aspekte der Eigenverantwortung und Mitwirkung.

Warnzeichen: deutliche Verschlechterung der besprochenen Beschwerden. Bei diesen Warnzeichen: Hausarztpraxis kontaktieren.

Mitbehandlerinformation gewünscht. An: Facharztpraxis. Fachgebiet: Neurologie.",
    "patientenbrief": "Liebe Patientin, lieber Patient,

Damit Ihre gesundheitliche Versorgung auch weiterhin gut auf Ihre Bedürfnisse abgestimmt ist, fasst diese Übersicht die Inhalte unseres Gesprächs zusammen.

Sie werden bereits fachärztlich betreut. Die Betreuung erfolgt in der Fachrichtung Neurologie. Die Kontrollen finden halbjährlich statt.

Ihre Beschwerden sind unverändert.

Sie erleben Einschränkungen bei Ihren Alltagsaktivitäten.

Im Gespräch waren Ihnen folgende Themen wichtig: Alltag, Beruf oder Belastbarkeit.

Wir haben über Behandlungsmöglichkeiten und gesundheitliche Risiken gesprochen.

Bei einigen Punkten waren Sie noch unsicher oder hatten weiteren Erklärungsbedarf.

Sie möchten vor allem Ihre Selbstständigkeit erhalten oder wiedergewinnen.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Rehabilitation – Anfrage oder Verordnung gestellt. Wir empfehlen Ihnen diesen Schritt. Sie sind noch unentschlossen.

Gemeinsam haben wir besprochen: Notfallplan und Aspekte der Eigenverantwortung und Mitwirkung.

Besprochene Warnzeichen: deutliche Verschlechterung der besprochenen Beschwerden. Falls eines dieser Warnzeichen auftritt, kontaktieren Sie Ihre Hausarztpraxis.",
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

  it("erfindet bei Warnzeichen ohne festgelegtes Vorgehen keine konkrete Handlungsanweisung", () => {
    const output = projectAnswers("finding-review", {
      "safety-net": [{
        warning_symptom: "atemnot",
        action_if_warning: "kein_vorgehen",
      }],
    }, "patientenbrief");

    expect(output).toContain("Besprochene Warnzeichen: Atemnot.");
    expect(output).toContain("Für diese Warnzeichen wurde kein konkretes Vorgehen festgelegt.");
    expect(output).not.toContain("Notruf");
    expect(output).not.toContain("Notaufnahme");
  });

  it("erzeugt Facharztinformation nur bei ausdrücklicher Auswahl und begrenzt sie auf relevante Angaben", () => {
    const noRequest = projectAnswers("finding-review", {
      "co-provider": [{
        inform: "nein",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        information_reason: "medikamentenaenderung",
        completed_actions: "labor_veranlasst",
        attachments: "facharztbefund",
        considerations: "funktion",
      }],
    }, "facharztbrief");
    expect(noRequest).toBe("");

    const selected = projectAnswers("finding-review", {
      "co-provider": [{
        inform: "ja",
        recipient: "facharzt",
        recipient_specialty: "kardiologie",
        recipient_specialty_other: "Neurologie",
        information_reason: "medikamentenaenderung",
        completed_actions: "labor_veranlasst",
        completed_action_other: "Unbestätigte Maßnahme",
        attachments: "facharztbefund",
        other_attachment: "Nicht beigefügtes Dokument",
        considerations: "funktion,abstimmung,sonstige",
        consideration_other: "Verlauf rückmelden",
      }],
      findings: [{ source_type: "labor", assessment: "unauffaellig" }],
    }, "facharztbrief");

    expect(selected).toContain("Dabei geht es um eine Medikamentenänderung.");
    expect(selected).toContain("Bitte berücksichtigen Sie bei der weiteren Versorgung funktionelle Einschränkungen und die Abstimmung des weiteren Vorgehens mit der Hausarztpraxis.");
    expect(selected).toContain("Wir haben bereits eine Laborkontrolle veranlasst.");
    expect(selected).toContain("Beigefügt haben wir den Facharztbefund.");
    expect(selected).toContain("Weitere Bitte: Verlauf rückmelden.");
    expect(selected).not.toContain("An: Facharztpraxis");
    expect(selected).not.toContain("Befundquelle");
    expect(selected).not.toContain("unauffällig");
    expect(selected).not.toContain("Neurologie");
    expect(selected).not.toContain("Unbestätigte Maßnahme");
    expect(selected).not.toContain("Nicht beigefügtes Dokument");
  });

  it("verknüpft alle Patienten- und Mitbehandleroptionen grammatikalisch anschlussfähig", () => {
    const limitationPhrases: Record<string, string> = {
      belastbarkeit: "Ihrer Belastbarkeit",
      mobilitaet: "Ihrer Mobilität",
      alltag: "Ihren Alltagsaktivitäten",
      teilhabe: "Ihrer beruflichen oder sozialen Teilhabe",
    };
    const limitationValues = [...Object.keys(limitationPhrases), "sonstige"];
    for (const selection of allSelections(limitationValues)) {
      const output = projectAnswers("finding-review", {
        "functional-limitations": {
          __primary: selection.join(","),
          functional_limitation_other: "Treppensteigen",
        },
      }, "patientenbrief");

      if (selection.some((value) => value !== "sonstige")) {
        expect(output).toContain("Sie erleben Einschränkungen bei ");
      }
      for (const value of selection) {
        if (limitationPhrases[value]) expect(output).toContain(limitationPhrases[value]!);
      }
      if (selection.includes("sonstige")) {
        expect(output).toContain("Eine weitere Einschränkung betrifft: Treppensteigen.");
      }
      expect(output).not.toContain("Funktionelle Einschränkungen:");
    }

    const goalPhrases: Record<string, string> = {
      beschwerden_lindern: "Ihre Beschwerden lindern",
      alltag_bewaeltigen: "Ihren Alltag besser bewältigen",
      selbststaendigkeit: "Ihre Selbstständigkeit erhalten oder wiedergewinnen",
      verschlechterung_verhindern: "einer Verschlechterung vorbeugen",
      erkrankung_kontrollieren: "Ihre Erkrankung besser kontrollieren",
      behandlung_vereinfachen: "Ihre Behandlung vereinfachen oder besser vertragen",
      sonstiges: "",
    };
    for (const selection of allSelections(Object.keys(goalPhrases))) {
      const output = projectAnswers("finding-review", {
        "therapy-goals": {
          __primary: selection.join(","),
          goal_other: "sich im Alltag sicherer fühlen",
        },
      }, "patientenbrief");

      if (selection.some((value) => value !== "sonstiges")) {
        expect(output).toContain("Sie möchten vor allem ");
      }
      for (const value of selection) {
        if (goalPhrases[value]) expect(output).toContain(goalPhrases[value]!);
      }
      if (selection.includes("sonstiges")) {
        expect(output).toContain("Außerdem ist Ihnen wichtig: sich im Alltag sicherer fühlen.");
      }
    }

    const coProviderBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "co-provider")!.input;
    const coProviderGroup = coProviderBlock.outputVariants!.facharztbrief!.repeatableGroups!.__primary!;
    const coProviderListFields = [
      { fieldId: "information_reason", otherFieldId: "information_reason_other" },
      { fieldId: "completed_actions", otherFieldId: "completed_action_other" },
      { fieldId: "attachments", otherFieldId: "other_attachment" },
      { fieldId: "considerations", otherFieldId: "consideration_other" },
      { fieldId: "additional_actions", otherFieldId: "additional_action_other" },
    ];
    for (const { fieldId, otherFieldId } of coProviderListFields) {
      const fieldOptions = coProviderBlock.additionalFields!.find(({ id }) => id === fieldId)!.options!;
      for (const selection of allSelections(fieldOptions.map(({ value }) => value))) {
        const coProviderAnswers: Record<string, string> = {
          inform: "ja",
          recipient: "facharzt",
          recipient_specialty: "neurologie",
          information_reason: fieldId === "information_reason" ? selection.join(",") : "medikamentenaenderung",
          [fieldId]: selection.join(","),
        };
        if (selection.includes("sonstige")) coProviderAnswers[otherFieldId] = "eine individuell abgestimmte Maßnahme";

        const output = projectAnswers("personal-care-plan", {
          "co-provider": [coProviderAnswers],
        }, "facharztbrief");

        expect(output).toContain("Guten Tag,");
        expect(output).not.toContain("An: Facharztpraxis");
        for (const value of selection) {
          const phrase = coProviderGroup.optionTexts?.[fieldId]?.[value]?.documentationText;
          if (phrase) expect(output).toContain(phrase);
        }
        if (fieldId === "information_reason" && selection.includes("unterstuetzung")) {
          expect(output).toContain("einen Unterstützungs- oder Pflegebedarf");
        }
      }
    }

    const recipientField = coProviderBlock.additionalFields!.find(({ id }) => id === "recipient")!;
    const specialtyField = coProviderBlock.additionalFields!.find(({ id }) => id === "recipient_specialty")!;
    for (const { value } of recipientField.options!) {
      const recipientAnswers: Record<string, string> = {
        inform: "ja",
        recipient: value,
        information_reason: "medikamentenaenderung",
        recipient_specialty: value === "facharzt" ? "neurologie" : "",
        recipient_other: value === "sonstige" ? "Therapiezentrum" : "",
      };
      const output = projectAnswers("personal-care-plan", {
        "co-provider": [recipientAnswers],
      }, "facharztbrief");

      expect(output).toContain("Guten Tag,");
      expect(output).not.toContain("An: Facharztpraxis");
      if (value === "facharzt") expect(output).toContain("Die fachärztliche Mitbehandlung erfolgt in der Fachrichtung Neurologie.");
      if (value === "sonstige") expect(output).toContain("Die Mitteilung richtet sich an folgende Stelle: Therapiezentrum.");
    }

    const specialtyValues = specialtyField.options!.map(({ value }) => value);
    for (const value of specialtyValues) {
      const recipientAnswers: Record<string, string> = {
        inform: "ja",
        recipient: "facharzt",
        recipient_specialty: value,
        recipient_specialty_other: value === "weitere" ? "Schmerzmedizin" : "",
        information_reason: "medikamentenaenderung",
      };
      const output = projectAnswers("personal-care-plan", {
        "co-provider": [recipientAnswers],
      }, "facharztbrief");

      if (value === "weitere") expect(output).toContain("Die Fachrichtung ist Schmerzmedizin.");
      else expect(output).toContain(`Die fachärztliche Mitbehandlung erfolgt in der Fachrichtung ${specialtyField.options!.find((option) => option.value === value)!.label}.`);
    }
  });

  it("prüft alle Patientenwahlfelder und Warnzeichen-/Vorgehensoptionen in der Projektion", () => {
    const patientViewBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "patient-view")!.input;
    const patientViewMap = patientViewBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!;
    for (const { value } of patientViewBlock.options!) {
      const output = projectAnswers("finding-review", { "patient-view": value! }, "patientenbrief");
      expect(output).toContain(patientViewMap[value!]!.documentationText!);
    }

    const concernBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "patient-concerns")!.input;
    const concernMap = concernBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!;
    const concernValues = concernBlock.options!.map(({ value }) => value!);
    for (const selection of allSelections(concernValues)) {
      const output = projectAnswers("finding-review", {
        "patient-concerns": { __primary: selection.join(","), concern_other: "Unterstützung im Alltag" },
      }, "patientenbrief");

      if (selection.some((value) => value !== "sonstiges")) {
        expect(output).toContain("Im Gespräch waren Ihnen folgende Themen wichtig:");
      }
      for (const value of selection) {
        const phrase = concernMap[value]?.documentationText;
        if (phrase) expect(output).toContain(phrase);
      }
      if (selection.includes("sonstiges")) expect(output).toContain("Außerdem: Unterstützung im Alltag.");
      else expect(output).not.toContain("Unterstützung im Alltag");
    }

    const counselingBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "counseling")!.input;
    const counselingMap = counselingBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!;
    for (const selection of allSelections(counselingBlock.options!.map(({ value }) => value!))) {
      const output = projectAnswers("finding-review", { counseling: selection.join(",") }, "patientenbrief");
      expect(output).toContain("Wir haben über ");
      for (const value of selection) {
        expect(output).toContain(counselingMap[value]!.documentationText!);
      }
    }

    const understandingBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "understanding")!.input;
    const understandingMap = understandingBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!;
    for (const { value } of understandingBlock.options!) {
      const output = projectAnswers("finding-review", {
        understanding: { __primary: value!, understanding_details: "die weitere Erklärung" },
      }, "patientenbrief");

      expect(output).toContain(understandingMap[value!]!.documentationText!);
      if (value === "unsicher") expect(output).toContain("Noch offen ist: die weitere Erklärung");
      else expect(output).not.toContain("die weitere Erklärung");
    }

    const agreementBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "plan-agreements")!.input;
    const agreementMap = agreementBlock.outputVariants!.patientenbrief!.optionTexts!.__primary!;
    for (const selection of allSelections(agreementBlock.options!.map(({ value }) => value!))) {
      const output = projectAnswers("personal-care-plan", {
        "plan-agreements": { __primary: selection.join(","), agreement_other: "ein weiterer Gesprächstermin" },
      }, "patientenbrief");

      if (selection.some((value) => value !== "sonstiges")) {
        expect(output).toContain("Gemeinsam haben wir besprochen:");
      }
      for (const value of selection) {
        const phrase = agreementMap[value]?.documentationText;
        if (phrase) expect(output).toContain(phrase);
      }
      if (selection.includes("sonstiges")) {
        expect(output).toContain("Zusätzlich haben wir vereinbart: ein weiterer Gesprächstermin.");
      }
    }

    const safetyBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "safety-net")!.input;
    const safetyGroup = safetyBlock.outputVariants!.patientenbrief!.repeatableGroups!.__primary!;
    const warningField = safetyBlock.additionalFields!.find(({ id }) => id === "warning_symptom")!;
    const warningMap = safetyGroup.optionTexts!.warning_symptom!;
    for (const selection of allSelections(warningField.options!.map(({ value }) => value))) {
      const output = projectAnswers("finding-review", {
        "safety-net": [{
          warning_symptom: selection.join(","),
          warning_other: "plötzlich auftretende Beschwerden",
          action_if_warning: "kein_vorgehen",
        }],
      }, "patientenbrief");

      for (const value of selection) {
        const phrase = warningMap[value]?.documentationText;
        if (phrase) expect(output).toContain(phrase);
      }
      if (selection.includes("sonstiges")) {
        expect(output).toContain("Weiteres besprochenes Warnzeichen: plötzlich auftretende Beschwerden.");
      }
      expect(output).toContain("Für diese Warnzeichen wurde kein konkretes Vorgehen festgelegt.");
    }

    const actionMap = safetyGroup.optionTexts!.action_if_warning!;
    const actionExamples: Record<string, string> = {
      notruf_112: "wählen Sie den Notruf 112",
      notaufnahme: "suchen Sie die Notaufnahme auf",
      bereitschaft_116117: "kontaktieren Sie den Bereitschaftsdienst unter 116117",
      hausarztpraxis: "kontaktieren Sie Ihre Hausarztpraxis",
      individuell: "gilt das individuell vereinbarte Vorgehen: Rücksprache mit der Praxis",
      kein_vorgehen: "wurde kein konkretes Vorgehen festgelegt",
    };
    for (const { value } of safetyBlock.additionalFields!.find(({ id }) => id === "action_if_warning")!.options!) {
      const output = projectAnswers("finding-review", {
        "safety-net": [{
          warning_symptom: "atemnot",
          action_if_warning: value,
          action_other: "Rücksprache mit der Praxis",
        }],
      }, "patientenbrief");
      expect(output).toContain(actionExamples[value]!);
      expect(actionMap[value]).toBeDefined();
    }

    const careBlock = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "care-situation")!.input;
    const careGroup = careBlock.outputVariants!.patientenbrief!.repeatableGroups!.__primary!;
    const careTypeField = careBlock.additionalFields!.find(({ id }) => id === "care_type")!;
    for (const { value } of careTypeField.options!) {
      const output = projectAnswers("personal-care-plan", {
        "care-situation": [{
          care_type: value,
          specialty: "neurologie",
          specialty_other: "Schmerzmedizin",
          care_interval: "halbjaehrlich",
          care_interval_other: "nach dem Kontrolltermin",
          care_type_other: "ambulante Unterstützung",
        }],
      }, "patientenbrief");
      const phrase = careGroup.optionTexts!.care_type![value]!.documentationText;

      if (phrase) expect(output).toContain(phrase);
      if (value === "sonstiges") expect(output).toContain("Es besteht außerdem folgende Versorgung: ambulante Unterstützung.");
      else expect(output).not.toContain("ambulante Unterstützung");
      if (value !== "facharzt") expect(output).not.toContain("Die Betreuung erfolgt in der Fachrichtung Neurologie.");
    }

    const intervalField = careBlock.additionalFields!.find(({ id }) => id === "care_interval")!;
    for (const { value } of intervalField.options!) {
      const output = projectAnswers("personal-care-plan", {
        "care-situation": [{
          care_type: "facharzt",
          specialty: "neurologie",
          care_interval: value,
          care_interval_other: "nach dem Kontrolltermin",
        }],
      }, "patientenbrief");
      const phrase = careGroup.optionTexts!.care_interval![value]!.documentationText;

      if (phrase) expect(output).toContain(phrase);
      if (value === "individuell") expect(output).toContain("Das Kontrollintervall lautet: nach dem Kontrolltermin.");
    }

    const specialtyField = careBlock.additionalFields!.find(({ id }) => id === "specialty")!;
    for (const { value, label } of specialtyField.options!) {
      const output = projectAnswers("personal-care-plan", {
        "care-situation": [{
          care_type: "facharzt",
          specialty: value,
          specialty_other: "Schmerzmedizin",
        }],
      }, "patientenbrief");

      if (value === "weitere") {
        expect(output).toContain("Die Betreuung erfolgt in der Fachrichtung Schmerzmedizin.");
        expect(output).not.toContain("Weitere Fachrichtung.");
      } else {
        expect(output).toContain(`Die Betreuung erfolgt in der Fachrichtung ${label}.`);
      }
    }
  });

  it("gibt die jeweilige Begrüßung aus, wenn der erste Baustein leer bleibt", () => {
    const cases: Array<{ templateKey: string; answers: Record<string, string>; greeting: string }> = [
      {
        templateKey: "finding-review",
        answers: { "patient-view": "unveraendert" },
        greeting: "Liebe Patientin, lieber Patient,\n\nwir haben den Befund gemeinsam besprochen und eingeordnet",
      },
      {
        templateKey: "personal-care-plan",
        answers: { "patient-view": "unveraendert" },
        greeting: "Liebe Patientin, lieber Patient,\n\nDamit Ihre gesundheitliche Versorgung auch weiterhin gut auf Ihre Bedürfnisse abgestimmt ist",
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
        measure_type: "facharzt_wiedervorstellung_vereinbart",
        specialty: "neurologie",
        specialist_urgency: "zeitnah",
        recommended: "ja",
        patient_decision: "einverstanden",
        barriers: "organisatorisch,zeitlich",
        responsible_party: "patient,angehoerige",
      },
      {
        measure_type: "lebensstil",
        lifestyle_goals: "rauchstopp,bewegung",
        readiness: "unsicher",
      },
      {
        measure_type: "ernaehrungsberatung",
        service_status: "anfrage_gestellt",
      },
    ];
    const patientLetter = projectAnswers("finding-review", { measures }, "patientenbrief");
    const chartNote = projectAnswers("finding-review", { measures }, "krankenblatt");

    expect(patientLetter).toContain("Fachärztliche Wiedervorstellung (Neurologie) – Termin vereinbart. Die Vorstellung ist zeitnah vorgesehen. Wir empfehlen Ihnen diesen Schritt. Sie haben zugestimmt. Hindernisse bei der Umsetzung: organisatorische Hürden und zeitliche Hürden. Sie sind an der Umsetzung beteiligt. Ihre Angehörigen oder Bezugspersonen sind ebenfalls an der Umsetzung beteiligt.");
    expect(patientLetter).toContain("Lebensstiländerung. Sie möchten mit dem Rauchen aufhören und mehr Bewegung in den Alltag bringen. Sie sind noch unsicher.");
    expect(patientLetter).toContain("Ernährungsberatung – Anfrage oder Verordnung gestellt.");
    expect(chartNote).toContain("Fachärztliche Wiedervorstellung: Termin vereinbart");
    expect(chartNote).toContain("Dringlichkeit: zeitnah.");
    expect(chartNote).toContain("Lebensstilziele: Rauchstopp und Bewegung.");
    expect(chartNote).toContain("Unsicher.");
    expect(chartNote).toContain("Ernährungsberatung. Anfrage oder Verordnung gestellt.");
    expect(chartNote).toContain("Hindernisse: organisatorisch und zeitlich.");
  });

  it("erkennt manuell angelegte Vorlagen über ihre kanonischen Namen", () => {
    expect(isFindingReviewStandardTemplateName(FINDING_REVIEW_STANDARD_TEMPLATES[0]!.name)).toBe(true);
    expect(isFindingReviewStandardTemplateName(HEALTH_CHECK_STANDARD_NAME)).toBe(false);
    expect(isFindingReviewStandardTemplateName("Eigene Vorlage")).toBe(false);
  });

  it("ordnet konkrete Aufgaben ausschließlich der ausgewählten Stelle und Maßnahme zu", () => {
    const measures: Array<Record<string, string>> = [
      { measure_type: "labor", timeframe: "vier_wochen" },
      { measure_type: "hausarztkontrolle", timeframe: "drei_monate", diagnostic_status: "termin_vereinbart" },
      { measure_type: "facharzt_wiedervorstellung", specialty: "kardiologie", task_appointment: "hausarztpraxis", task_findings: "hausarztpraxis" },
      { measure_type: "labor", task_specialist_check: "facharzt" },
      { measure_type: "rehabilitation", patient_decision: "bedenkzeit", task_information: "patient", further_counseling: "ja", individual_agreement: "Beim nächsten Gespräch klären wir Fragen zum Reha-Antrag." },
      { measure_type: "heilmittel", task_application: "patient", task_application_support: "hausarztpraxis" },
      { measure_type: "labor", task_specialist_check: "hausarztpraxis" },
    ];
    const expected = [
      "Laborkontrolle innerhalb von vier Wochen.",
      "Hausärztliche Kontrolle innerhalb von drei Monaten – Termin bereits vereinbart.",
      "Fachärztliche Wiedervorstellung (Kardiologie) – Termin noch zu vereinbaren. Unsere Praxis wird den Termin vereinbaren. Unsere Praxis wird den Befund anfordern.",
      "Laborkontrolle. Ihre behandelnde Facharztpraxis wird die Kontrolle durchführen.",
      "Rehabilitation. Sie möchten sich noch Bedenkzeit nehmen. Sie werden sich selbst über weitere Möglichkeiten informieren. Sie wünschen weitere Beratung. Beim nächsten Gespräch klären wir Fragen zum Reha-Antrag.",
      "Heilmittelbehandlung. Sie werden den Antrag stellen. Unsere Praxis wird bei der Antragstellung unterstützen.",
      "Laborkontrolle.",
    ];
    for (const templateKey of ["finding-review", "personal-care-plan"]) {
      expect(measureItems(measures, templateKey)).toEqual(expected.map((text) => ({ type: "listItem", text })));
    }
    const chart = letterText(projectStandardAnswers("finding-review", { measures }, "krankenblatt"));
    expect(chart).toContain("Terminorganisation: Hausarztpraxis.");
    expect(chart).toContain("Weitere Beratung gewünscht.");
    expect(chart).toContain("Individuelle Vereinbarung: Beim nächsten Gespräch klären wir Fragen zum Reha-Antrag.");
    expect(projectAnswers("finding-review", { measures }, "facharztbrief"))
      .toBe(projectAnswers("finding-review", {}, "facharztbrief"));
  });

  it("erzeugt Beispielbriefe als durchgehende Word-Liste", () => {
    const projection = projectStandardAnswers("finding-review", { measures: [
      { measure_type: "labor", patient_decision: "einverstanden", responsible_party: "patient", timeframe: "vier_wochen", diagnostic_status: "noch_nicht_veranlasst" },
      { measure_type: "hausarztkontrolle", patient_decision: "einverstanden", responsible_party: "patient", timeframe: "drei_monate", diagnostic_status: "termin_vereinbart" },
    ] }, "patientenbrief");
    expect(letterText(projection)).toMatchInlineSnapshot(`
"Liebe Patientin, lieber Patient,

wir haben den Befund gemeinsam besprochen und eingeordnet. Hier finden Sie die wichtigsten Inhalte unseres Gesprächs.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Laborkontrolle innerhalb von vier Wochen – noch nicht veranlasst. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt.

Hausärztliche Kontrolle innerhalb von drei Monaten – Termin bereits vereinbart. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt."
`);
    const xml = buildStructuredAppXml(projection.semanticDocument);
    expect(xml).toContain('<item type="listItem">Laborkontrolle innerhalb von vier Wochen – noch nicht veranlasst. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt.</item>');
    expect(xml).toContain('<item type="listItem">Hausärztliche Kontrolle innerhalb von drei Monaten – Termin bereits vereinbart. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt.</item>');

    const mixedMeasures: Array<Record<string, string>> = [
      { measure_type: "labor", patient_decision: "einverstanden", responsible_party: "patient", timeframe: "vier_wochen", diagnostic_status: "noch_nicht_veranlasst", recommended: "ja" },
      { measure_type: "bildgebung", patient_decision: "einverstanden", responsible_party: "hausarztpraxis, patient", timeframe: "sechs_monate", diagnostic_status: "anforderung_gestellt", barriers: "organisatorisch, zeitlich" },
      { measure_type: "rehabilitation", patient_decision: "einverstanden", responsible_party: "patient, hausarztpraxis", service_status: "noch_nicht_angefragt" },
      { measure_type: "medikament", medication_change: "umstellung", patient_decision: "abgelehnt", refusal_topics: "nutzen_risiken, alternativen", refusal_details: "Eine Umstellung ist weiterhin möglich.", recommended: "ja" },
    ];
    expect(letterText(projectStandardAnswers("finding-review", { measures: mixedMeasures }, "patientenbrief"))).toMatchInlineSnapshot(`
"Liebe Patientin, lieber Patient,

wir haben den Befund gemeinsam besprochen und eingeordnet. Hier finden Sie die wichtigsten Inhalte unseres Gesprächs.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Laborkontrolle innerhalb von vier Wochen – noch nicht veranlasst. Wir empfehlen Ihnen diesen Schritt. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt.

Untersuchung oder Bildgebung innerhalb von sechs Monaten – Anforderung gestellt. Sie haben zugestimmt. Hindernisse bei der Umsetzung: organisatorische Hürden und zeitliche Hürden. Sie sind an der Umsetzung beteiligt. Die Hausarztpraxis ist ebenfalls an der Umsetzung beteiligt.

Rehabilitation – Anfrage oder Verordnung noch nicht gestellt. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt. Die Hausarztpraxis ist ebenfalls an der Umsetzung beteiligt.

Medikamentöse Behandlung (Umstellung). Wir empfehlen Ihnen diesen Schritt. Sie haben abgelehnt. Besprochen haben wir Nutzen und Risiken und Alternativen. Außerdem haben wir erläutert: Eine Umstellung ist weiterhin möglich."
`);
    expect(measureItems(mixedMeasures).map(({ type }) => type)).toEqual(["listItem", "listItem", "listItem", "listItem"]);
  });

  it("erzeugt Beispielbriefe mit Facharztvorstellung, Lebensstil, Bedenkzeit und individuellem Zeitrahmen", () => {
    expect(letterText(projectStandardAnswers("finding-review", { measures: [
  { measure_type: "facharzt_wiedervorstellung_vereinbart", specialty: "kardiologie", specialist_urgency: "zeitnah", timeframe: "zwei_wochen", patient_decision: "einverstanden", responsible_party: "facharzt" },
  { measure_type: "facharzt_erst", specialty: "weitere", specialty_other: "Schmerzmedizin", timeframe: "vier_wochen" },
  { measure_type: "lebensstil", lifestyle_goals: "rauchstopp, bewegung", readiness: "unsicher", lifestyle_status: "umsetzung_begonnen", patient_decision: "teilweise", responsible_party: "patient, angehoerige" }]
}, "patientenbrief"))).toMatchInlineSnapshot(`
"Liebe Patientin, lieber Patient,

wir haben den Befund gemeinsam besprochen und eingeordnet. Hier finden Sie die wichtigsten Inhalte unseres Gesprächs.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Fachärztliche Wiedervorstellung (Kardiologie) innerhalb von zwei Wochen – Termin vereinbart. Die Vorstellung ist zeitnah vorgesehen. Sie haben zugestimmt. Die Facharztpraxis oder der Leistungserbringer ist an der Umsetzung beteiligt.

Fachärztliche Erstabklärung (Schmerzmedizin) innerhalb von vier Wochen – Praxis noch zu finden.

Lebensstiländerung – Veränderung begonnen. Sie möchten mit dem Rauchen aufhören und mehr Bewegung in den Alltag bringen. Sie sind noch unsicher. Sie haben teilweise zugestimmt. Sie sind an der Umsetzung beteiligt. Ihre Angehörigen oder Bezugspersonen sind ebenfalls an der Umsetzung beteiligt."
`);
    expect(letterText(projectStandardAnswers("personal-care-plan", { measures: [
  { measure_type: "ernaehrungsberatung", service_status: "anfrage_gestellt", patient_decision: "bedenkzeit", responsible_party: "patient" },
  { measure_type: "rehasport", service_status: "beginn_vereinbart", patient_decision: "bedenkzeit", responsible_party: "patient" },
  { measure_type: "labor", diagnostic_status: "anforderung_gestellt", timeframe: "individuell", individual_timeframe: "nach dem Urlaub", patient_decision: "bedenkzeit" },
  { measure_type: "sonstiges", other_measure: "Kontrolle beim Zahnarzt", timeframe: "vier_wochen" }]
}, "patientenbrief"))).toMatchInlineSnapshot(`
"Liebe Patientin, lieber Patient,

Damit Ihre gesundheitliche Versorgung auch weiterhin gut auf Ihre Bedürfnisse abgestimmt ist, fasst diese Übersicht die Inhalte unseres Gesprächs zusammen.

Folgende Maßnahmen und nächste Schritte haben wir besprochen:

Ernährungsberatung – Anfrage oder Verordnung gestellt. Sie möchten sich noch Bedenkzeit nehmen. Sie sind an der Umsetzung beteiligt.

Rehasport – Beginn oder Versorgung vereinbart. Sie möchten sich noch Bedenkzeit nehmen. Sie sind an der Umsetzung beteiligt.

Laborkontrolle – Anforderung gestellt. Sie möchten sich noch Bedenkzeit nehmen. Zeitrahmen: nach dem Urlaub.

Weitere Maßnahme innerhalb von vier Wochen. Dazu haben wir besprochen: Kontrolle beim Zahnarzt"
`);
  });

  it("formuliert jede Maßnahme als eigene kompakte Zeile", () => {
    const expected: Record<string, string> = {
      hausarztkontrolle: "Hausärztliche Kontrolle.",
      labor: "Laborkontrolle.",
      bildgebung: "Untersuchung oder Bildgebung.",
      wiedervorstellung_bedarf: "Hausärztliche Wiedervorstellung bei Bedarf.",
      plan_aktualisierung: "Aktualisierung des Versorgungsplans.",
      facharzt_erst: "Fachärztliche Erstabklärung (Neurologie) – Praxis noch zu finden.",
      facharzt_erst_vereinbart: "Fachärztliche Erstabklärung (Neurologie) – Ersttermin vereinbart.",
      facharzt_erst_wahrnehmen: "Fachärztliche Erstabklärung (Neurologie) – vereinbarter Termin soll wahrgenommen werden.",
      facharzt_wiedervorstellung: "Fachärztliche Wiedervorstellung (Neurologie) – Termin noch zu vereinbaren.",
      facharzt_wiedervorstellung_vereinbart: "Fachärztliche Wiedervorstellung (Neurologie) – Termin vereinbart.",
      facharzt_wiedervorstellung_wahrnehmen: "Fachärztliche Wiedervorstellung (Neurologie) – vereinbarter Termin soll wahrgenommen werden.",
      facharztkontrolle_vereinbaren: "Fachärztliche Verlaufskontrolle – Termin noch zu vereinbaren.",
      facharztkontrolle_wahrnehmen: "Fachärztlicher Kontrolltermin – soll wahrgenommen werden.",
      facharzt_fortfuehren: "Bestehende fachärztliche Betreuung (Neurologie) – soll fortgeführt werden.",
      facharzt_anpassen: "Bestehende fachärztliche Betreuung (Neurologie) – soll angepasst werden.",
      medikament: "Medikamentöse Behandlung (Umstellung).",
      heilmittel: "Heilmittelbehandlung.",
      rehabilitation: "Rehabilitation.",
      hilfsmittel: "Hilfsmittelversorgung.",
      lebensstil: "Lebensstiländerung.",
      diga: "Digitales Gesundheitsangebot (DiGA).",
      ernaehrungsberatung: "Ernährungsberatung.",
      rehasport: "Rehasport.",
      praeventionskurs: "Präventionskurs.",
      selbsthilfe: "Selbsthilfeangebot.",
      sozialberatung: "Sozialberatung.",
      sonstige_unterstuetzung: "Weiteres Unterstützungsangebot.",
      sonstiges: "Weitere Maßnahme.",
    };
    const fields = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "measures")!.input.additionalFields!;
    expect(Object.keys(expected)).toEqual(fields.find(({ id }) => id === "measure_type")!.options!.map(({ value }) => value));
    for (const [measureType, text] of Object.entries(expected)) {
      expect(measureItems([{ measure_type: measureType, specialty: "neurologie", medication_change: "umstellung" }]))
        .toEqual([{ type: "listItem", text }]);
    }
  });

  it("gibt den tatsächlichen Umsetzungsstand hinter dem Gedankenstrich aus", () => {
    const cases: Array<[string, string, string, Record<string, string>]> = [
      ["labor", "diagnostic_status", "Laborkontrolle", { noch_nicht_veranlasst: "noch nicht veranlasst", anforderung_gestellt: "Anforderung gestellt", termin_vereinbart: "Termin bereits vereinbart", durchgefuehrt: "durchgeführt" }],
      ["plan_aktualisierung", "diagnostic_status", "Aktualisierung des Versorgungsplans", { noch_nicht_veranlasst: "noch nicht veranlasst", anforderung_gestellt: "Anforderung gestellt", termin_vereinbart: "Termin bereits vereinbart", durchgefuehrt: "durchgeführt" }],
      ["medikament", "medication_status", "Medikamentöse Behandlung", { noch_nicht_geaendert: "Änderung noch nicht umgesetzt", verordnet: "Änderung verordnet", umsetzung_begonnen: "Änderung begonnen", unveraendert_fortgefuehrt: "Behandlung wird unverändert fortgeführt", abgesetzt: "Medikament abgesetzt" }],
      ["rehabilitation", "service_status", "Rehabilitation", { noch_nicht_angefragt: "Anfrage oder Verordnung noch nicht gestellt", anfrage_gestellt: "Anfrage oder Verordnung gestellt", beginn_vereinbart: "Beginn oder Versorgung vereinbart", begonnen: "Versorgung begonnen oder läuft bereits", abgeschlossen: "Versorgung abgeschlossen" }],
      ["lebensstil", "lifestyle_status", "Lebensstiländerung", { noch_nicht_begonnen: "Veränderung noch nicht begonnen", umsetzung_begonnen: "Veränderung begonnen", wird_fortgefuehrt: "Veränderung wird fortgeführt" }],
    ];
    const fields = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "measures")!.input.additionalFields!;
    for (const [measureType, fieldId, label, tails] of cases) {
      expect(Object.keys(tails)).toEqual(fields.find(({ id }) => id === fieldId)!.options!.map(({ value }) => value));
      for (const [value, tail] of Object.entries(tails)) {
        expect(measureItems([{ measure_type: measureType, [fieldId]: value }])).toEqual([{ type: "listItem", text: `${label} – ${tail}.` }]);
      }
    }
    expect(measureItems([{ measure_type: "medikament", medication_change: "dosisanpassung", medication_status: "verordnet" }]))
      .toEqual([{ type: "listItem", text: "Medikamentöse Behandlung (Dosisanpassung) – Änderung verordnet." }]);
  });

  it("nennt jeden Zeitrahmen genau einmal in der Maßnahmenzeile und blendet unpassende Zeitrahmen aus", () => {
    const phrases: Record<string, string> = {
      sofort: "sofort",
      eine_woche: "innerhalb einer Woche",
      zwei_wochen: "innerhalb von zwei Wochen",
      vier_wochen: "innerhalb von vier Wochen",
      drei_monate: "innerhalb von drei Monaten",
      sechs_monate: "innerhalb von sechs Monaten",
    };
    const fields = FINDING_REVIEW_STANDARD_BLOCKS.find(({ key }) => key === "measures")!.input.additionalFields!;
    const timeframe = fields.find(({ id }) => id === "timeframe")!;
    expect(timeframe.options!.map(({ value }) => value)).toEqual([...Object.keys(phrases), "individuell"]);
    for (const measureType of timeframe.showForOptionValues!) {
      const [{ text: baseText }] = measureItems([{ measure_type: measureType, specialty: "neurologie" }]);
      for (const [value, phrase] of Object.entries(phrases)) {
        const [{ text }] = measureItems([{ measure_type: measureType, specialty: "neurologie", timeframe: value, individual_timeframe: "nach dem Urlaub" }]);
        expect(text.split(phrase)).toHaveLength(2);
        expect(text.replace(` ${phrase}`, "")).toBe(baseText);
        expect(text).not.toContain("nach dem Urlaub");
      }
      expect(measureItems([{ measure_type: measureType, specialty: "neurologie", timeframe: "individuell", individual_timeframe: "nach dem Urlaub" }]))
        .toEqual([{ type: "listItem", text: `${baseText} Zeitrahmen: nach dem Urlaub.` }]);
    }
    expect(measureItems([{ measure_type: "medikament", medication_change: "umstellung", timeframe: "vier_wochen" }]))
      .toEqual([{ type: "listItem", text: "Medikamentöse Behandlung (Umstellung)." }]);
  });

  it("formuliert Entscheidung, Beteiligte, Hindernisse und Aufklärung als zusammenhängende Sätze", () => {
    const decisions: Record<string, string> = {
      einverstanden: "Sie haben zugestimmt.",
      teilweise: "Sie haben teilweise zugestimmt.",
      unentschlossen: "Sie sind noch unentschlossen.",
      bedenkzeit: "Sie möchten sich noch Bedenkzeit nehmen.",
      abgelehnt: "Sie haben abgelehnt.",
    };
    for (const [value, sentence] of Object.entries(decisions)) {
      expect(measureItems([{ measure_type: "labor", patient_decision: value }]))
        .toEqual([{ type: "listItem", text: `Laborkontrolle. ${sentence}` }]);
    }
    expect(measureItems([{ measure_type: "labor", recommended: "ja" }]))
      .toEqual([{ type: "listItem", text: "Laborkontrolle. Wir empfehlen Ihnen diesen Schritt." }]);

    const subjects: Record<string, string> = {
      angehoerige: "Ihre Angehörigen oder Bezugspersonen sind",
      hausarztpraxis: "Die Hausarztpraxis ist",
      facharzt: "Die Facharztpraxis oder der Leistungserbringer ist",
    };
    const parties = ["patient", "angehoerige", "hausarztpraxis", "facharzt"];
    for (const selection of allSelections(parties)) {
      const sentences = selection.map((party) => party === "patient"
        ? "Sie sind an der Umsetzung beteiligt."
        : `${subjects[party]}${selection.includes("patient") ? " ebenfalls" : ""} an der Umsetzung beteiligt.`);
      expect(measureItems([{ measure_type: "labor", responsible_party: [...selection].reverse().join(",") }]))
        .toEqual([{ type: "listItem", text: `Laborkontrolle. ${sentences.join(" ")}` }]);
    }

    const barrierLabels: Record<string, string> = {
      organisatorisch: "organisatorische Hürden",
      zeitlich: "zeitliche Hürden",
      finanziell: "Kosten",
      sprachlich: "Verständigung",
      persoenliche_bedenken: "persönliche Bedenken",
      sonstige_hindernisse: "sonstige Hindernisse",
    };
    for (const selection of allSelections(Object.keys(barrierLabels))) {
      expect(measureItems([{ measure_type: "labor", barriers: selection.join(",") }]))
        .toEqual([{ type: "listItem", text: `Laborkontrolle. Hindernisse bei der Umsetzung: ${germanList(selection.map((value) => barrierLabels[value]!))}.` }]);
    }

    const refusalLabels: Record<string, string> = {
      nutzen_risiken: "Nutzen und Risiken",
      folgen_ablehnung: "mögliche Folgen der Ablehnung",
      alternativen: "Alternativen",
      alternatives_vorgehen: "ein alternatives Vorgehen, das wir vereinbart haben",
    };
    for (const selection of allSelections(Object.keys(refusalLabels))) {
      expect(measureItems([{ measure_type: "labor", patient_decision: "abgelehnt", refusal_topics: selection.join(","), refusal_details: "Weiterhin möglich." }]))
        .toEqual([{ type: "listItem", text: `Laborkontrolle. Sie haben abgelehnt. Besprochen haben wir ${germanList(selection.map((value) => refusalLabels[value]!))}. Außerdem haben wir erläutert: Weiterhin möglich.` }]);
    }
    expect(measureItems([{ measure_type: "labor", patient_decision: "einverstanden", refusal_topics: "alternativen", refusal_details: "Verborgen" }]))
      .toEqual([{ type: "listItem", text: "Laborkontrolle. Sie haben zugestimmt." }]);
  });

  it("formuliert Lebensstilziele, Bereitschaft, Dringlichkeit und sonstige Maßnahmen ohne Fremdangaben", () => {
    const goalLabels: Record<string, string> = {
      rauchstopp: "mit dem Rauchen aufhören",
      ernaehrung: "die Ernährung verändern",
      bewegung: "mehr Bewegung in den Alltag bringen",
      gewichtsreduktion: "Gewicht reduzieren",
      alkoholreduktion: "weniger Alkohol trinken",
    };
    const readiness: Record<string, string> = {
      bereit: "Sie sind bereit, diese Veränderung anzugehen.",
      unsicher: "Sie sind noch unsicher.",
      derzeit_nicht_bereit: "Sie möchten diese Veränderung derzeit nicht angehen.",
    };
    for (const selection of allSelections(Object.keys(goalLabels))) {
      for (const [value, sentence] of Object.entries(readiness)) {
        expect(measureItems([{ measure_type: "lebensstil", lifestyle_goals: selection.join(","), readiness: value }]))
          .toEqual([{ type: "listItem", text: `Lebensstiländerung. Sie möchten ${germanList(selection.map((goal) => goalLabels[goal]!))}. ${sentence}` }]);
      }
    }
    expect(measureItems([{ measure_type: "heilmittel", lifestyle_goals: "rauchstopp", readiness: "bereit" }]))
      .toEqual([{ type: "listItem", text: "Heilmittelbehandlung." }]);

    const urgency: Record<string, string> = {
      regulaer: "Die Vorstellung ist regulär vorgesehen.",
      zeitnah: "Die Vorstellung ist zeitnah vorgesehen.",
      dringlich: "Die Vorstellung ist dringlich.",
    };
    for (const [value, sentence] of Object.entries(urgency)) {
      expect(measureItems([{ measure_type: "facharzt_erst_vereinbart", specialty: "kardiologie", specialist_urgency: value }]))
        .toEqual([{ type: "listItem", text: `Fachärztliche Erstabklärung (Kardiologie) – Ersttermin vereinbart. ${sentence}` }]);
    }
    expect(measureItems([{ measure_type: "labor", specialist_urgency: "dringlich" }]))
      .toEqual([{ type: "listItem", text: "Laborkontrolle." }]);
    expect(measureItems([{ measure_type: "sonstiges", other_measure: "Kontrolle beim Zahnarzt" }]))
      .toEqual([{ type: "listItem", text: "Weitere Maßnahme. Dazu haben wir besprochen: Kontrolle beim Zahnarzt" }]);
  });

  it("behält die Eingabereihenfolge auch bei identischen Vereinbarungen bei", () => {
    const items = measureItems([
      { measure_type: "labor", patient_decision: "einverstanden", responsible_party: "patient" },
      { measure_type: "rehasport", patient_decision: "bedenkzeit", responsible_party: "patient" },
      { measure_type: "hausarztkontrolle", patient_decision: "einverstanden", responsible_party: "patient" },
      { measure_type: "bildgebung", patient_decision: "einverstanden" },
    ]);
    expect(items).toEqual([
      { type: "listItem", text: "Laborkontrolle. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt." },
      { type: "listItem", text: "Rehasport. Sie möchten sich noch Bedenkzeit nehmen. Sie sind an der Umsetzung beteiligt." },
      { type: "listItem", text: "Hausärztliche Kontrolle. Sie haben zugestimmt. Sie sind an der Umsetzung beteiligt." },
      { type: "listItem", text: "Untersuchung oder Bildgebung. Sie haben zugestimmt." },
    ]);
  });
});
