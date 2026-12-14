import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildFunctionalSupportStandardDefinitions,
  FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS,
  FUNCTIONAL_SUPPORT_STANDARD_NAME,
  FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS,
  FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS,
  getFunctionalSupportStandardBlockId,
  getFunctionalSupportStandardPlacements,
  getFunctionalSupportStandardTemplateId,
} from "@/lib/practice/functionalSupportStandard";
import { serializeInternalTemplateLayout } from "@/lib/questionnaire/internalBlockLayout";

export type FunctionalSupportStandardInstallResult =
  | { status: "installed" | "already_installed"; templateId: string }
  | { status: "conflict"; message: string };

function packageTemplateData(practiceId: string) {
  return {
    id: getFunctionalSupportStandardTemplateId(practiceId),
    name: FUNCTIONAL_SUPPORT_STANDARD_NAME,
    practice_id: practiceId,
    category: "documentation",
    output_format: "formell",
    document_title_option: "bericht",
    block_layout: serializeInternalTemplateLayout(
      getFunctionalSupportStandardPlacements(practiceId),
      FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS,
    ) as Prisma.InputJsonValue,
    patient_signature_required: false,
  };
}

export async function installFunctionalSupportStandard(
  practiceId: string,
): Promise<FunctionalSupportStandardInstallResult> {
  const templateId = getFunctionalSupportStandardTemplateId(practiceId);
  const definitions = buildFunctionalSupportStandardDefinitions(practiceId);
  const template = packageTemplateData(practiceId);

  try {
    return await prisma.$transaction(async (tx) => {
      const currentPackage = await tx.practiceDocumentationTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, practice_id: true },
      });
      if (currentPackage) {
        return currentPackage.practice_id === practiceId
          ? { status: "already_installed", templateId }
          : { status: "conflict", message: "Die Standardvorlage kann nicht sicher dieser Praxis zugeordnet werden." };
      }

      const existingTemplates = await tx.practiceDocumentationTemplate.findMany({
        where: { practice_id: practiceId },
        select: { id: true, name: true },
      });
      if (existingTemplates.some(({ name }) => name === FUNCTIONAL_SUPPORT_STANDARD_NAME)) {
        return {
          status: "conflict",
          message: "Eine Vorlage mit diesem Standardnamen ist bereits vorhanden. Vorhandene Inhalte wurden nicht geändert.",
        };
      }

      const existingBlocks = new Set<string>();
      for (const { key, definition } of definitions) {
        const blockId = getFunctionalSupportStandardBlockId(practiceId, key);
        const existingBlock = await tx.practiceDocumentationBlock.findUnique({
          where: { id: blockId },
          select: { id: true, practice_id: true, is_active: true },
        });
        if (!existingBlock) continue;
        if (existingBlock.practice_id !== practiceId || !existingBlock.is_active) {
          return {
            status: "conflict",
            message: "Ein benötigter Standardbaustein ist nicht verfügbar. Vorhandene Inhalte wurden nicht geändert.",
          };
        }
        existingBlocks.add(definition.block.id);
      }

      for (const { input, definition } of definitions) {
        if (existingBlocks.has(definition.block.id)) continue;
        await tx.practiceDocumentationBlock.create({
          data: {
            id: definition.block.id,
            practice_id: practiceId,
            title: input.title,
            block_type: input.blockType,
            definition: definition as unknown as Prisma.InputJsonValue,
          },
        });
      }

      await tx.practiceDocumentationTemplate.create({ data: template });
      return { status: "installed", templateId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (cause) {
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2002") {
      const existingTemplate = await prisma.practiceDocumentationTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, practice_id: true },
      });
      if (existingTemplate?.practice_id === practiceId) {
        return { status: "already_installed", templateId };
      }
    }
    throw cause;
  }
}

export type FunctionalSupportStandardLabelsUpdateResult =
  | { status: "updated" | "already_up_to_date" }
  | { status: "conflict"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export async function updateFunctionalSupportStandardLabels(
  practiceId: string,
): Promise<FunctionalSupportStandardLabelsUpdateResult> {
  const taskFieldsByArea = new Map<string, string[]>();
  for (const { areaKey, fieldId } of FUNCTIONAL_SUPPORT_ACTIVITY_FIELDS) {
    taskFieldsByArea.set(areaKey, [...(taskFieldsByArea.get(areaKey) ?? []), fieldId]);
  }

  return prisma.$transaction(async (tx) => {
    const templateId = getFunctionalSupportStandardTemplateId(practiceId);
    const template = await tx.practiceDocumentationTemplate.findUnique({
      where: { id: templateId },
      select: { id: true, practice_id: true },
    });
    if (!template || template.practice_id !== practiceId) {
      return {
        status: "conflict",
        message: "Die installierte Standardvorlage wurde nicht gefunden. Es wurden keine Inhalte geändert.",
      };
    }

    const updates: Array<{ id: string; definition: Record<string, unknown> }> = [];
    for (const [areaKey, fieldIds] of taskFieldsByArea) {
      const blockId = getFunctionalSupportStandardBlockId(practiceId, areaKey);
      const block = await tx.practiceDocumentationBlock.findUnique({
        where: { id: blockId },
        select: { id: true, practice_id: true, is_active: true, definition: true },
      });
      const definition = block?.definition as unknown;
      if (!block || block.practice_id !== practiceId || !block.is_active || !isRecord(definition) || !Array.isArray(definition.questions)) {
        return {
          status: "conflict",
          message: "Ein Tätigkeitsbaustein fehlt oder wurde verändert. Es wurden keine Inhalte geändert.",
        };
      }

      const questions = definition.questions;
      const nextQuestions = [...questions];
      let definitionChanged = false;
      for (const fieldId of fieldIds) {
        const matchingQuestions = questions
          .map((question, index) => ({ question, index }))
          .filter(({ question }) => isRecord(question) && question.id === fieldId);
        if (matchingQuestions.length !== 1) {
          return {
            status: "conflict",
            message: "Ein Tätigkeitsfeld wurde verändert und kann nicht sicher aktualisiert werden. Es wurden keine Inhalte geändert.",
          };
        }

        const { question, index } = matchingQuestions[0]!;
        if (!isRecord(question) || !Array.isArray(question.options)) {
          return {
            status: "conflict",
            message: "Die Antwortoptionen eines Tätigkeitsfelds wurden verändert. Es wurden keine Inhalte geändert.",
          };
        }
        const foundCodes = new Set<string>();
        let invalidOptions = false;
        let questionChanged = false;
        const nextOptions = question.options.map((option) => {
          if (!isRecord(option) || typeof option.value !== "string" ||
            !Object.prototype.hasOwnProperty.call(FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS, option.value)) {
            return option;
          }
          if (foundCodes.has(option.value)) {
            invalidOptions = true;
            return option;
          }
          foundCodes.add(option.value);
          const label = FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS[option.value as keyof typeof FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS];
          if (option.label === label) return option;
          questionChanged = true;
          definitionChanged = true;
          return { ...option, label };
        });
        if (invalidOptions || foundCodes.size !== Object.keys(FUNCTIONAL_SUPPORT_TASK_OPTION_LABELS).length) {
          return {
            status: "conflict",
            message: "Die Antwortcodes eines Tätigkeitsfelds stimmen nicht mit dem Standard überein. Es wurden keine Inhalte geändert.",
          };
        }
        if (questionChanged) {
          nextQuestions[index] = { ...question, options: nextOptions };
        }
      }

      if (definitionChanged) {
        updates.push({ id: block.id, definition: { ...definition, questions: nextQuestions } });
      }
    }

    for (const { id, definition } of updates) {
      await tx.practiceDocumentationBlock.update({
        where: { id },
        data: { definition: definition as Prisma.InputJsonValue },
      });
    }
    return { status: updates.length > 0 ? "updated" : "already_up_to_date" };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}