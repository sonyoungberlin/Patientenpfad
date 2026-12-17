import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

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
  FUNCTIONAL_SUPPORT_MAX_ADDITIONAL_FIELDS,
  FUNCTIONAL_SUPPORT_STANDARD_BLOCKS,
  FUNCTIONAL_SUPPORT_STANDARD_NAME,
  FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS,
  getFunctionalSupportStandardBlockId,
  getFunctionalSupportStandardPlacements,
  getFunctionalSupportStandardTemplateId,
} from "@/lib/practice/functionalSupportStandard";
import {
  installFunctionalSupportStandard,
  updateFunctionalSupportStandard,
} from "@/lib/practice/installFunctionalSupportStandard";
import { buildPracticeOutputProjection } from "@/lib/questionnaire/practiceOutputProjection";
import { computeVisibleQuestionIds } from "@/lib/questionnaire/conditionalLogic";
import { validateFrozenAnswers } from "@/lib/questionnaire/validateFrozenAnswers";
import { serializeInternalTemplateLayout } from "@/lib/questionnaire/internalBlockLayout";
import {
  functionalSupportPackageDigest,
  isHistoricalFunctionalSupportPackage,
} from "@/lib/practice/functionalSupportStandardComparison";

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

type HistoricalBlock = {
  id: string;
  title: string;
  block_type: string;
  definition: Record<string, any>;
};

const historicalFixture = JSON.parse(gunzipSync(readFileSync(
  join(__dirname, "fixtures/functionalSupportStandardHistory.json.gz"),
)).toString("utf8")) as {
  sourceCommits: { original: string; labelFix: string };
  cases: { original: HistoricalBlock[]; corrected: HistoricalBlock[] };
};

function currentBlocksAsRows(): HistoricalBlock[] {
  return buildFunctionalSupportStandardDefinitions(practiceId).map(({ input, definition }) => ({
    id: definition.block.id,
    title: input.title,
    block_type: input.blockType,
    definition,
  }));
}

function installUpdateFixture(blocks: readonly HistoricalBlock[]) {
  const rows = blocks.map(({ id, title, block_type, definition }) => ({
    id,
    practice_id: practiceId,
    is_active: true,
    title,
    block_type,
    definition: structuredClone(definition),
  }));
  const templates = [{ id: getFunctionalSupportStandardTemplateId(practiceId), name: FUNCTIONAL_SUPPORT_STANDARD_NAME,
    practice_id: practiceId, block_layout: serializeInternalTemplateLayout(getFunctionalSupportStandardPlacements(practiceId), ["patientenbrief"]) }];
  const tx = {
    practiceDocumentationTemplate: {
      findMany: jest.fn(async () => templates),
      findUnique: jest.fn(async () => templates[0]),
      update: jest.fn(),
    },
    practiceDocumentationBlock: {
      findMany: jest.fn(async () => rows),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => rows.find(({ id }) => id === where.id)),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: object }) =>
        Object.assign(rows.find(({ id }) => id === where.id)!, data)),
    },
    patientQuestionnaireSession: { update: jest.fn(), updateMany: jest.fn() },
  };
  transaction.mockImplementation(async (callback: (value: typeof tx) => unknown) => callback(tx));
  return { tx, rows, templates };
}

(describe)("functional support historical release replay", () => {
  it.each(["original", "installed with corrected labels", "labels corrected after installation"])(
    "atomically upgrades %s without changing templates or snapshots", async (version) => {
      const definitions = version === "original" ? historicalFixture.cases.original : historicalFixture.cases.corrected;
      const { tx, rows, templates } = installUpdateFixture(definitions);
      const shared = { ...templates[0]!, id: "custom-template", name: "Eigene Verlaufsvorlage" };
      templates.push(shared);
      const templateBefore = structuredClone(templates);
      const existingSnapshot = { frozen_blocks: resolvePracticeDocumentationBlocks(rows, getFunctionalSupportStandardPlacements(practiceId)) };
      const snapshotBefore = structuredClone(existingSnapshot);
      const preview = await updateFunctionalSupportStandard(practiceId);
      expect(preview).toMatchObject({ status: "ready", affectedTemplates: [{ id: shared.id, name: shared.name }] });
      expect(tx.practiceDocumentationBlock.update).not.toHaveBeenCalled();
      if (preview.status !== "ready") throw new Error("Expected historical preview");
      shared.name = "Umbenannte Vorlage";
      await expect(updateFunctionalSupportStandard(practiceId, preview.confirmation)).resolves.toMatchObject({ status: "conflict" });
      expect(tx.practiceDocumentationBlock.update).not.toHaveBeenCalled();
      shared.name = templateBefore[1]!.name;
      rows[0]!.definition.questions[0]!.text += " (individuell)";
      await expect(updateFunctionalSupportStandard(practiceId, preview.confirmation)).resolves.toMatchObject({ status: "conflict" });
      expect(tx.practiceDocumentationBlock.update).not.toHaveBeenCalled();
      rows[0]!.definition.questions[0]!.text = buildFunctionalSupportStandardDefinitions(practiceId)[0]!.definition.questions[0]!.text;

      await expect(updateFunctionalSupportStandard(practiceId, preview.confirmation)).resolves.toEqual({ status: "updated" });
      expect(transaction).toHaveBeenLastCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
      expect(tx.practiceDocumentationBlock.update.mock.calls.map(([{ where }]) => where.id).sort()).toEqual(rows.map(({ id }) => id).sort());
      expect(rows.find(({ id }) => id === getFunctionalSupportStandardBlockId(practiceId, "mobility"))?.definition.questions)
        .toEqual(expect.arrayContaining([expect.objectContaining({ id: "mobility_sit" })]));
      expect(templates).toEqual(templateBefore);
      expect(tx.practiceDocumentationTemplate.update).not.toHaveBeenCalled();
      expect(tx.patientQuestionnaireSession.update).not.toHaveBeenCalled();
      expect(tx.patientQuestionnaireSession.updateMany).not.toHaveBeenCalled();
      expect(existingSnapshot).toEqual(snapshotBefore);
      await expect(updateFunctionalSupportStandard(practiceId)).resolves.toEqual({ status: "already_up_to_date" });
    },
  );

  it.each(["original", "corrected"] as const)("keeps the fixed %s package fixture recognized", (version) => {
    const digest = functionalSupportPackageDigest(historicalFixture.cases[version], practiceId);
    expect(isHistoricalFunctionalSupportPackage(digest)).toBe(true);
  });
});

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

function visibleIn(block: ReturnType<typeof blockByKey>, answers: Record<string, string>) {
  return computeVisibleQuestionIds(block.conditionalRules, block.questions.map(({ id }) => id), answers);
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
      const validation = validatePracticeDocumentationBlock(input, FUNCTIONAL_SUPPORT_MAX_ADDITIONAL_FIELDS);
      if (!validation.ok) throw new Error(validation.error);
      const definition = buildPracticeDocumentationBlockDefinition(validation.value);
      expect(getPracticeDocumentationConfiguredOutputVariantIds(definition)).toEqual(["patientenbrief"]);
    }
    expect(FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS).toEqual(["patientenbrief"]);
  });

  it("gates the shared support questions on visible A/T/V answers", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const supportBlock = blockByKey(frozenBlocks, "support");
    const supportQuestion = supportBlock.questions[0]!;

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

  it("shows the original labels for 34 tasks and offers H only with a task-specific aid field", () => {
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
    const { frozenBlocks } = buildFrozenStandard();
    const functionalTasks = frozenBlocks.flatMap((block) =>
      block.questions.filter((question) => question.options?.some((option) =>
        typeof option !== "string" && option.value === "S",
      )),
    );

    expect(functionalTasks).toHaveLength(34);
    expect(functionalTasks.map(({ id }) => id)).toEqual(expect.arrayContaining(["mobility_sit", "mobility_stand", "selfcare_continence"]));
    const noAids = ["cognition_decide", "psychological_anxiety", "psychological_motivation", "psychological_behavior", "therapy_measurements", "therapy_devices", "therapy_appointments", "participation_sleep"];
    for (const task of functionalTasks) {
      const aids = frozenBlocks.some(({ questions }) => questions.some(({ id }) => id === `${task.id}_devices`));
      expect(Boolean(aids)).toBe(!noAids.includes(task.id));
      expect(task.options).toEqual(aids ? expectedOptions : expectedOptions.filter(({ value }) => value !== "H"));
    }
  });

  it("gates mobility details by code and emits only visible selections and free text", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const mobility = blockByKey(frozenBlocks, "mobility");
    const area = { [mobility.questions[0]!.id]: primaryValue(mobility, "Ja") };
    const options = (id: string) => mobility.questions.find((item) => item.id === id)?.options?.map((option) => typeof option === "string" ? option : option.label);
    expect(options("mobility_bed_position_devices")).toEqual(["Pflegebett", "Bettaufrichter", "Haltegriff", "Lagerungshilfen", "Sonstiges"]);
    expect(options("mobility_stairs_handrail")).toEqual(["Einseitiger Handlauf", "Beidseitiger Handlauf"]);
    const prefix = "mobility_outdoor_";
    const fields = (code: string) => [...visibleIn(mobility, { ...area, mobility_outdoor: code })]
      .filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length)).sort();
    for (const code of ["S", "U", "–"]) expect(fields(code)).toEqual([]);
    expect(fields("E")).toEqual(["difficulty"]);
    expect(fields("H")).toEqual(["devices", "difficulty"]);
    for (const code of ["A", "T", "V"]) expect(fields(code)).toEqual(["devices", "difficulty", "help_actions", "help_frequency"]);

    const answers = {
      ...area, mobility_outdoor: "T", mobility_outdoor_devices: "Rollator, Sonstiges",
      mobility_outdoor_devices_other: "Individuelle Gehhilfe", mobility_outdoor_difficulty: "Begrenzte Gehstrecke, Pausenbedarf",
      mobility_outdoor_difficulty_other: "80 m", mobility_outdoor_help_actions: "Sichernd begleiten",
      mobility_outdoor_help_frequency: "Täglich", mobility_stairs: "–", mobility_height_alternative: "Aufzug",
    };
    expect(validateFrozenAnswers(answers, frozenBlocks).ok).toBe(true);
    const report = project(answers, frozenBlocks).projection.noteText;
    for (const text of ["Rollator", "Individuelle Gehhilfe", "80 m", "Sichernd begleiten", "täglich erforderlich", "Alternative zur Überwindung von Höhenunterschieden: Aufzug."]) {
      expect(report).toContain(text);
    }
    expect(report).not.toContain("Treppen steigen");
    expect(project({ ...answers, mobility_outdoor_devices: "Rollator" }, frozenBlocks).projection.noteText).not.toContain("Individuelle Gehhilfe");
    expect(project({ ...answers, mobility_outdoor: "S" }, frozenBlocks).projection.noteText).not.toMatch(/Rollator|80 m|Sichernd begleiten|täglich erforderlich/);
  });

  it("documents continence separately when the rest of self-care is unrestricted", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const selfCare = blockByKey(frozenBlocks, "self-care");
    const nutrition = blockByKey(frozenBlocks, "nutrition-continence");
    expect(nutrition.questions.some(({ id }) => id.startsWith("continence"))).toBe(false);
    expect(nutrition.questions.map(({ id }) => id)).toEqual(expect.arrayContaining(["appetite_change", "swallowing_gate", "weight_loss_amount"]));
    const answers = {
      [selfCare.questions[0]!.id]: primaryValue(selfCare, "Nein – Gesamter Bereich uneingeschränkt"),
      selfcare_continence: "S", continence_types: "Harninkontinenz, Versorgung mit Urinkatheter",
      selfcare_continence_help_actions: "Entleeren", selfcare_toilet: "V",
    };
    const visible = visibleIn(selfCare, answers);
    expect(visible.has("selfcare_toilet")).toBe(false);
    expect(visible.has("selfcare_continence")).toBe(true);
    const independent = project(answers, frozenBlocks).projection.noteText;
    expect(independent).toContain("Versorgung mit Urinkatheter");
    expect(independent).toContain("gelingt selbstständig");
    expect(independent).not.toMatch(/Entleeren|Toilette benutzen|Personeller Unterstützungsbedarf/);
    const support = blockByKey(frozenBlocks, "support");
    const assisted = project({ ...answers, selfcare_continence: "T", [support.questions[0]!.id]: primaryValue(support, "Teilweise") }, frozenBlocks).projection.noteText;
    expect(assisted).toContain("Entleeren");
    expect(assisted).toContain("Die erforderliche personelle Unterstützung ist teilweise verfügbar.");
  });

  it("keeps local support conditions in addition to the global A/T/V trigger", () => {
    const { frozenBlocks } = buildFrozenStandard();
    const therapy = blockByKey(frozenBlocks, "therapy");
    const support = blockByKey(frozenBlocks, "support");
    const answers = {
      [therapy.questions[0]!.id]: primaryValue(therapy, "Ja"), therapy_measurements: "A",
      therapy_measurements_tasks: "Injektionen", therapy_measurements_help_actions: "Messung oder Behandlung vorbereiten",
      [support.questions[0]!.id]: primaryValue(support, "Nicht verfügbar"), support_providers: "Angehörige / Partner",
      night_support: "nein", night_support_frequency: "Regelmäßig",
      caregiver_burden: "Nicht zutreffend", caregiver_burden_source: "Angehörigenangabe",
    };
    const report = project(answers, frozenBlocks).projection.noteText;
    expect(report).toContain("Betroffene Maßnahme oder Gerät bei „Verordnete Messungen und Behandlungen durchführen“: Injektionen.");
    expect(report).not.toMatch(/Unterstützung erfolgt durch|regelmäßig erforderlich|Quelle der Angabe zur Angehörigenbelastung/);
    expect(visibleIn(support, { ...answers, [support.questions[0]!.id]: "" })).toEqual(new Set([support.questions[0]!.id]));
    const visible = visibleIn(support, { ...answers, night_support: "ja", caregiver_burden: "Gering" });
    expect(visible.has("night_support_frequency")).toBe(true);
    expect(visible.has("caregiver_burden_source")).toBe(true);
    expect(visible.has("support_providers")).toBe(false);
    expect(validateFrozenAnswers({ ...answers, therapy_measurements: "H" }, frozenBlocks).ok).toBe(false);
  });

  it("does not report hidden task answers or let them trigger support details", () => {
    const built = buildFrozenStandard();
    const mobility = blockByKey(built.frozenBlocks, "mobility");
    const support = blockByKey(built.frozenBlocks, "support");
    const { projection, frozenBlocks } = project({
      [mobility.questions[0]!.id]: primaryValue(mobility, "Nein – Gesamter Bereich uneingeschränkt"),
      mobility_bed_position: "A",
      mobility_bed_position_devices: "Pflegebett",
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
    expect(projection.noteText).not.toContain("Pflegebett");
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
      mobility_bed_position_devices: "Pflegebett",
      mobility_bed_position_help_actions: "Lagerungshilfe bereitstellen",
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
    expect(projection.noteText).toContain("Pflegebett");
    expect(projection.noteText).toContain("Lagerungshilfe bereitstellen");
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

  it("recognizes an already current installation without rewriting any block", async () => {
    const { tx } = installUpdateFixture(currentBlocksAsRows());
    await expect(updateFunctionalSupportStandard(practiceId)).resolves.toEqual({ status: "already_up_to_date" });
    expect(tx.practiceDocumentationBlock.update).not.toHaveBeenCalled();
  });

  it.each(["definition", "title", "missing", "inactive"])("blocks the entire update for a %s deviation", async (deviation) => {
    const { tx, rows } = installUpdateFixture(currentBlocksAsRows());
    if (deviation === "definition") rows[0]!.definition.questions[0]!.text = "Practice-specific";
    if (deviation === "title") rows[0]!.title = "Practice-specific";
    if (deviation === "missing") rows.pop();
    if (deviation === "inactive") rows[0]!.is_active = false;
    await expect(updateFunctionalSupportStandard(practiceId, "stale")).resolves.toMatchObject({ status: "conflict" });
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