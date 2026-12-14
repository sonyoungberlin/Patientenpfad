import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildFunctionalSupportStandardDefinitions,
  FUNCTIONAL_SUPPORT_STANDARD_NAME,
  FUNCTIONAL_SUPPORT_STANDARD_OUTPUT_VARIANTS,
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