jest.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: jest.fn(),
    practiceDocumentationBlock: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    practiceDocumentationTemplate: { findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import {
  buildPracticeDocumentationBlockDefinition,
  getPracticeDocumentationConfiguredOutputVariantIds,
  resolvePracticeDocumentationBlocks,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import {
  buildFunctionalSupportStandardDefinitions,
  FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS,
  FUNCTIONAL_SUPPORT_STANDARD_BLOCKS,
  FUNCTIONAL_SUPPORT_STANDARD_NAME,
  FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS,
  FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS,
  getFunctionalSupportStandardBlockId,
  getFunctionalSupportStandardPlacements,
  getFunctionalSupportStandardTemplateId,
} from "@/lib/practice/functionalSupportStandard";
import {
  installFunctionalSupportStandard,
  updateFunctionalSupportStandardLabels,
} from "@/lib/practice/installFunctionalSupportStandard";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { computeVisibleQuestionIds } from "@/lib/questionnaire/conditionalLogic";

const practiceId = "practice-functional-support";
const transaction = prisma.$transaction as jest.Mock;
const blockDb = prisma.practiceDocumentationBlock as unknown as {
  findUnique: jest.Mock;
  create: jest.Mock;
};
const templateDb = prisma.practiceDocumentationTemplate as unknown as {
  findUnique: jest.Mock;
  findMany: jest.Mock;
  create: jest.Mock;
};

function buildFrozenStandard() {
  const definitions = buildFunctionalSupportStandardDefinitions(practiceId);
  return {
    definitions,
    frozenBlocks: resolvePracticeDocumentationBlocks(
      definitions.map(({ definition }) => ({ definition })),
      getFunctionalSupportStandardPlacements(practiceId),
    ),
  };
}

function blockByKey(frozenBlocks: ReturnType<typeof buildFrozenStandard>["frozenBlocks"], key: string) {
  const block = frozenBlocks.find(({ id }) => id === getFunctionalSupportStandardBlockId(practiceId, key));
  if (!block) throw new Error(`Missing standard block ${key}`);
  return block;
}

function primaryValue(block: ReturnType<typeof blockByKey>, label: string): string {
  const option = block.questions[0]?.options?.find((candidate) =>
    typeof candidate !== "string" && candidate.label.toLowerCase() === label.toLowerCase(),
  );
  if (!option || typeof option === "string") throw new Error(`Missing primary option ${label}`);
  return option.value;
}

function project(
  answers: Record<string, string>,
  frozenBlocks = buildFrozenStandard().frozenBlocks,
) {
  const projection = buildPracticeOutputProjection({
    answers,
    frozenBlocks,
    outputVariantId: "patientenbrief",
    documentTitle: "Ärztlicher Bericht zur funktionellen Selbstständigkeit und zum Unterstützungsbedarf",
  });
  return { projection, frozenBlocks };
}

describe("functional support central standard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("validates every central block and configures only the Patientenbrief variant", () => {
    for (const { input } of FUNCTIONAL_SUPPORT_STANDARD_BLOCKS) {
      expect(validatePracticeDocumentationBlock(input)).toMatchObject({ ok: true });
      const validation = validatePracticeDocumentationBlock(input);
      if (!validation.ok) throw new Error(validation.error);
      const definition = buildPracticeDocumentationBlockDefinition(validation.value);
      expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual(["patientenbrief"]);
    }
    expect(FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS).toEqual(["patientenbrief"]);
  });

  it("has 31 functional tasks and gates the shared support questions on visible A/T/V answers", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const supportBlock = blockByKey(frozenBlocks, "support");
    const supportQuestion = supportBlock.questions[0]!;
    const triggerRules = supportBlock.conditionalRules.filter((rule) => rule.targetId === supportQuestion.id);
    expect(triggerRules).toHaveLength(31 * 3);

    const mobility = blockByKey(frozenBlocks, "mobility");
    const mobilityGate = mobility.questions[0]!;
    const hiddenAnswers = {
      [mobilityGate.id]: primaryValue(mobility, "Nein – Gesamter Bereich uneingeschränkt"),
      mobility_bed_position: "A",
    };
    const allRules = frozenBlocks.flatMap((block) => block.conditionalRules);
    const visibleSupportQuestions = computeVisibleQuestionIds(
      allRules,
      supportBlock.questions.map((question) => question.id),
      hiddenAnswers,
    );
    expect(visibleSupportQuestions.has(supportQuestion.id)).toBe(false);

    const visibleAreaAnswers = {
      [mobilityGate.id]: primaryValue(mobility, "ja"),
      mobility_bed_position: "A",
    };
    const visibleAfterYes = computeVisibleQuestionIds(
      allRules,
      supportBlock.questions.map((question) => question.id),
      visibleAreaAnswers,
    );
    expect(visibleAfterYes.has(supportQuestion.id)).toBe(true);
  });

  it("shows the requested labels for all 31 functional task answers without changing their codes", () => {
    const expectedOptions = [
      { value: "S", label: "Selbstständig" },
      { value: "E", label: "Selbstständig, aber erschwert" },
      { value: "H", label: "Selbstständig mit Hilfsmittel" },
      { value: "A", label: "Anleitung oder Beaufsichtigung erforderlich" },
      { value: "T", label: "Teilweise körperliche Hilfe erforderlich" },
      { value: "V", label: "Weitgehende oder vollständige Übernahme" },
      { value: "U", label: "Nicht beurteilbar" },
      { value: "–", label: "Nicht zutreffend" },
    ];
    const functionalTasks = buildFrozenStandard().frozenBlocks.flatMap((block) =>
      block.questions.filter((question) => question.options?.some((option) =>
        typeof option !== "string" && option.value === "S",
      )),
    );

    expect(functionalTasks).toHaveLength(31);
    for (const task of functionalTasks) {
      expect(task.options).toEqual(expectedOptions);
    }
  });

  it("does not report hidden task answers or let them trigger support details", () => {
    const built = buildFrozenStandard();
    const mobility = blockByKey(built.frozenBlocks, "mobility");
    const support = blockByKey(built.frozenBlocks, "support");
    const { projection, frozenBlocks } = project({
      [mobility.questions[0]!.id]: primaryValue(mobility, "Nein – Gesamter Bereich uneingeschränkt"),
      mobility_bed_position: "A",
      mobility_bed_position_devices: "Rollator",
      mobility_bed_position_help_frequency: "Täglich",
      [support.questions[0]!.id]: primaryValue(support, "Nicht ausreichend"),
      support_providers: "Angehörige / Partner",
    }, built.frozenBlocks);
    const supportBlock = blockByKey(frozenBlocks, "support");
    const visibleSupport = computeVisibleQuestionIds(
      frozenBlocks.flatMap((block) => block.conditionalRules),
      supportBlock.questions.map((question) => question.id),
      {
        [blockByKey(frozenBlocks, "mobility").questions[0]!.id]: primaryValue(blockByKey(frozenBlocks, "mobility"), "Nein – Gesamter Bereich uneingeschränkt"),
        mobility_bed_position: "A",
        [supportBlock.questions[0]!.id]: primaryValue(supportBlock, "Nicht ausreichend"),
        support_providers: "Angehörige / Partner",
      },
    );

    expect(visibleSupport.has(supportBlock.questions[0]!.id)).toBe(false);
    expect(projection.noteText).not.toContain("Aufstehen");
    expect(projection.noteText).not.toContain("erforderliche personelle Unterstützung");
    expect(projection.noteText).not.toContain("Angehörige / Partner");
    expect(projection.noteText).not.toContain("Rollator");
    expect(projection.noteText).not.toContain("täglich erforderlich");
  });

  it("reports aid use alongside person help and names the general source only once", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const basis = blockByKey(frozenBlocks, "basis");
    const mobility = blockByKey(frozenBlocks, "mobility");
    const answers = {
      [basis.questions[0]!.id]: primaryValue(basis, "Eigenanamnese"),
      [mobility.questions[0]!.id]: primaryValue(mobility, "ja"),
      mobility_bed_position: "A",
      mobility_bed_position_devices: "Rollator",
      mobility_bed_position_help_frequency: "Täglich",
      source_override_mobility: "ja",
      source_mobility: "Fremdanamnese",
      [blockByKey(frozenBlocks, "support").questions[0]!.id]: primaryValue(blockByKey(frozenBlocks, "support"), "Nicht ausreichend"),
      support_providers: "Angehörige / Partner",
      night_support: "ja",
      night_support_frequency: "Regelmäßig",
      caregiver_burden: "Stark",
      caregiver_burden_source: "Angehörigenangabe",
    };
    const projection = buildPracticeOutputProjection({ answers, frozenBlocks, outputVariantId: "patientenbrief" });
    expect(projection.noteText).toContain("Im Bett die Position verändern");
    expect(projection.noteText).toContain("Rollator");
    expect(projection.noteText).toContain("ist täglich erforderlich");
    expect(projection.noteText).toContain("Die erforderliche personelle Unterstützung ist nicht ausreichend verfügbar.");
    expect(projection.noteText).toContain("Abweichende Informationsquelle im Bereich A. Mobilität und Körperhaltung: Fremdanamnese.");
    expect(projection.noteText).toContain("Nächtliche Unterstützung ist regelmäßig erforderlich.");
    expect(projection.noteText).toContain("Die unterstützenden Angehörigen berichten eine starke Belastung.");
    expect(projection.noteText).toContain("Quelle der Angabe zur Angehörigenbelastung: Angaben der Angehörigen.");
    expect(projection.noteText.match(/Die Angaben beruhen auf Eigenanamnese\./g)).toHaveLength(1);

    const equipment = blockByKey(frozenBlocks, "equipment").questions.find((question) => question.id === "equipment_used");
    const nightFrequency = blockByKey(frozenBlocks, "support").questions.find((question) => question.id === "night_support_frequency");
    const caregiverBurden = blockByKey(frozenBlocks, "support").questions.find((question) => question.id === "caregiver_burden");
    expect(equipment?.options?.map((option) => typeof option === "string" ? option : option.label)).not.toContain("Keine");
    expect(nightFrequency?.options?.map((option) => typeof option === "string" ? option : option.label)).not.toContain("Keine");
    expect(caregiverBurden?.options?.map((option) => typeof option === "string" ? option : option.label)).toContain("Nicht zutreffend");
    expect(blockByKey(frozenBlocks, "support").questions.find((question) => question.id === "support_providers")?.options?.map((option) => typeof option === "string" ? option : option.label)).toContain("Niemand");
  });

  it("keeps falls independent from the mobility-area response", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const mobility = blockByKey(frozenBlocks, "mobility");
    const falls = blockByKey(frozenBlocks, "falls");
    const projection = buildPracticeOutputProjection({
      answers: {
        [mobility.questions[0]!.id]: primaryValue(mobility, "Nein – Gesamter Bereich uneingeschränkt"),
        [falls.questions[0]!.id]: primaryValue(falls, "ja"),
        fall_frequency: "2–3",
        fall_fear: "ja",
      },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    });
    expect(projection.noteText).toContain("Zwei bis drei Stürze");
    expect(projection.noteText).toContain("aus Angst vor einem Sturz vermieden");
    expect(projection.noteText).toContain("keine Einschränkungen angegeben");
  });

  it("records test results without interpreting them and suppresses an empty test group", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const tests = blockByKey(frozenBlocks, "geriatric-tests");
    const groupQuestion = tests.questions[0]!;
    const output = (answer: string) => buildPracticeOutputProjection({
      answers: { [groupQuestion.id]: answer },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    }).noteText;
    const emptyText = output("");
    expect(emptyText).not.toContain("Durchgeführter Test");

    const report = output(JSON.stringify([{
      test_name: "Timed Up and Go",
      test_date: "2026-12-14",
      test_result: "15",
      test_unit: "Sekunden",
    }]));
    expect(report).toContain("Timed Up and Go");
    expect(report).toContain("15");
    expect(report).toContain("Sekunden");
    expect(report).not.toMatch(/unauffällig|normal|auffällig/i);
  });

  it("installs as an independent package and leaves existing packages untouched", async () => {
    const templateId = getFunctionalSupportStandardTemplateId(practiceId);
    const tx = {
      practiceDocumentationTemplate: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ id: "existing-package", name: "Befundbesprechung und weiteres Vorgehen" }]),
        create: jest.fn().mockResolvedValue({ id: templateId }),
      },
      practiceDocumentationBlock: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));

    await expect(installFunctionalSupportStandard(practiceId)).resolves.toEqual({
      status: "installed",
      templateId,
    });
    expect(tx.practiceDocumentationTemplate.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        id: templateId,
        name: FUNCTIONAL_SUPPORT_STANDARD_NAME,
        block_layout: expect.objectContaining({ outputVariantIds: ["patientenbrief"] }),
      }),
    }));
    expect(tx.practiceDocumentationBlock.create).toHaveBeenCalledTimes(FUNCTIONAL_SUPPORT_STANDARD_BLOCKS.length);
    expect(tx.practiceDocumentationTemplate.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { practice_id: practiceId },
    }));
    expect(tx.practiceDocumentationTemplate.create).toHaveBeenCalledTimes(1);
  });

  it("refuses a conflicting existing template name without creating or changing blocks", async () => {
    const tx = {
      practiceDocumentationTemplate: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([{ id: "manual-template", name: FUNCTIONAL_SUPPORT_STANDARD_NAME }]),
        create: jest.fn(),
      },
      practiceDocumentationBlock: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));

    await expect(installFunctionalSupportStandard(practiceId)).resolves.toMatchObject({ status: "conflict" });
    expect(tx.practiceDocumentationTemplate.create).not.toHaveBeenCalled();
    expect(tx.practiceDocumentationBlock.findUnique).not.toHaveBeenCalled();
    expect(tx.practiceDocumentationBlock.create).not.toHaveBeenCalled();
  });

  it("updates only the eight answer labels in an installed package", async () => {
    const storedDefinitions = new Map<string, Record<string, unknown>>();
    for (const { key, definition } of buildFunctionalSupportStandardDefinitions(practiceId)) {
      storedDefinitions.set(
        getFunctionalSupportStandardBlockId(practiceId, key),
        structuredClone(definition) as unknown as Record<string, unknown>,
      );
    }
    for (const { areaKey, fieldId } of FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS) {
      const definition = storedDefinitions.get(getFunctionalSupportStandardBlockId(practiceId, areaKey))!;
      const questions = definition.questions as Array<Record<string, unknown>>;
      const question = questions.find((candidate) => candidate.id === fieldId)!;
      question.options = (question.options as Array<Record<string, unknown>>).map((option) => ({
        ...option,
        label: option.value,
      }));
    }
    const expectedDefinitions = new Map(
      [...storedDefinitions].map(([id, definition]) => [id, structuredClone(definition)]),
    );
    for (const { areaKey, fieldId } of FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS) {
      const definition = expectedDefinitions.get(getFunctionalSupportStandardBlockId(practiceId, areaKey))!;
      const questions = definition.questions as Array<Record<string, unknown>>;
      const question = questions.find((candidate) => candidate.id === fieldId)!;
      question.options = (question.options as Array<Record<string, unknown>>).map((option) => ({
        ...option,
        label: FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS[option.value as keyof typeof FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS] ?? option.label,
      }));
    }
    const tx = {
      practiceDocumentationTemplate: {
        findUnique: jest.fn().mockResolvedValue({
          id: getFunctionalSupportStandardTemplateId(practiceId),
          practice_id: practiceId,
        }),
      },
      practiceDocumentationBlock: {
        findUnique: jest.fn().mockImplementation(({ where }: { where: { id: string } }) => Promise.resolve({
          id: where.id,
          practice_id: practiceId,
          is_active: true,
          definition: storedDefinitions.get(where.id),
        })),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));

    await expect(updateFunctionalSupportStandardLabels(practiceId)).resolves.toEqual({ status: "updated" });

    const expectedUpdatedBlockIds = new Set(FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS.map(({ areaKey }) =>
      getFunctionalSupportStandardBlockId(practiceId, areaKey),
    ));
    expect(tx.practiceDocumentationBlock.update).toHaveBeenCalledTimes(expectedUpdatedBlockIds.size);
    for (const [call] of tx.practiceDocumentationBlock.update.mock.calls) {
      expect(expectedUpdatedBlockIds.has(call.where.id)).toBe(true);
      expect(call.data.definition).toEqual(expectedDefinitions.get(call.where.id));
      expectedUpdatedBlockIds.delete(call.where.id);
    }
    expect(expectedUpdatedBlockIds.size).toBe(0);
  });

  it("does not partially update labels when an installed task block is missing", async () => {
    const definitions = buildFunctionalSupportStandardDefinitions(practiceId);
    const lastArea = FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS.at(-1)!.areaKey;
    const missingBlockId = getFunctionalSupportStandardBlockId(practiceId, lastArea);
    const definitionsById = new Map(definitions.map(({ key, definition }) => [
      getFunctionalSupportStandardBlockId(practiceId, key),
      definition,
    ]));
    const tx = {
      practiceDocumentationTemplate: {
        findUnique: jest.fn().mockResolvedValue({
          id: getFunctionalSupportStandardTemplateId(practiceId),
          practice_id: practiceId,
        }),
      },
      practiceDocumentationBlock: {
        findUnique: jest.fn().mockImplementation(({ where }: { where: { id: string } }) => {
          if (where.id === missingBlockId) return Promise.resolve(null);
          return Promise.resolve({
            id: where.id,
            practice_id: practiceId,
            is_active: true,
            definition: definitionsById.get(where.id),
          });
        }),
        update: jest.fn(),
      },
    };
    transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));

    await expect(updateFunctionalSupportStandardLabels(practiceId)).resolves.toMatchObject({ status: "conflict" });
    expect(tx.practiceDocumentationBlock.update).not.toHaveBeenCalled();
  });

  it("generates example reports for two functional profiles", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const basis = blockByKey(frozenBlocks, "basis");
    const mobility = blockByKey(frozenBlocks, "mobility");
    const selfCare = blockByKey(frozenBlocks, "self-care");
    const falls = blockByKey(frozenBlocks, "falls");
    const support = blockByKey(frozenBlocks, "support");
    const tests = blockByKey(frozenBlocks, "geriatric-tests");
    const first = buildPracticeOutputProjection({
      answers: {
        [basis.questions[0]!.id]: primaryValue(basis, "Eigenanamnese"),
        [mobility.questions[0]!.id]: primaryValue(mobility, "Nein – Gesamter Bereich uneingeschränkt"),
        [selfCare.questions[0]!.id]: primaryValue(selfCare, "ja"),
        selfcare_wash: "E",
        selfcare_dress: "A",
        selfcare_dress_help_frequency: "Täglich",
        [falls.questions[0]!.id]: primaryValue(falls, "ja"),
        fall_frequency: "1",
        fall_fear: "nein",
        [support.questions[0]!.id]: primaryValue(support, "Teilweise"),
        support_providers: "Angehörige / Partner",
      },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    }).noteText;
    const second = buildPracticeOutputProjection({
      answers: {
        [basis.questions[0]!.id]: primaryValue(basis, "Fremdanamnese"),
        informant_relation: "Angehörige",
        [mobility.questions[0]!.id]: primaryValue(mobility, "ja"),
        mobility_outdoor: "T",
        mobility_outdoor_devices: "Rollator",
        mobility_outdoor_help_frequency: "Wöchentlich oder seltener",
        special_mobility: "Die Gehstrecke beträgt etwa 80 m; danach sind Pausen erforderlich.",
        source_override_mobility: "ja",
        source_mobility: "Ärztlicher Befund",
        [support.questions[0]!.id]: primaryValue(support, "Teilweise"),
        support_providers: "Angehörige / Partner",
        support_absence_effect: "Tätigkeit bleibt unerledigt",
        support_organize_help: "Nur eingeschränkt",
        night_support: "ja",
        night_support_frequency: "Regelmäßig",
        caregiver_burden: "Mäßig",
        caregiver_burden_source: "Angehörigenangabe",
        [tests.questions[0]!.id]: JSON.stringify([{
          test_name: "Timed Up and Go",
          test_date: "2026-12-14",
          test_result: "18",
          test_unit: "Sekunden",
        }]),
      },
      frozenBlocks,
      outputVariantId: "patientenbrief",
    }).noteText;
    expect(first).toContain("Für den Funktionsbereich A. Mobilität und Körperhaltung wurden keine Einschränkungen angegeben.");
    expect(first).toContain("Die Tätigkeit „Waschen, Duschen oder Baden“ gelingt selbstständig, jedoch erschwert, verlangsamt oder unter Beschwerden.");
    expect(first).toContain("Die Unterstützung bei der Tätigkeit „An- und Auskleiden“ ist täglich erforderlich.");
    expect(second).toContain("Timed Up and Go");
    expect(second).toContain("Die Fremdangaben stammen von Angehörigen.");
    expect(second).toContain("Abweichende Informationsquelle im Bereich A. Mobilität und Körperhaltung: Ärztlicher Befund.");
    expect(second).toContain("Die Gehstrecke beträgt etwa 80 m; danach sind Pausen erforderlich.");
    expect(second).toContain("Dokumentiertes Ergebnis: 18.");
    expect(second).not.toMatch(/unauffällig|normal|Pflegegrad/i);
  });
});