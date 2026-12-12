import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPracticeDocumentationBlockDefinition,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import {
  FINDING_REVIEW_STANDARD_BLOCKS,
  FINDING_REVIEW_STANDARD_NAME,
  getFindingReviewStandardBlockId,
  getFindingReviewStandardTemplateId,
} from "@/lib/practice/findingReviewStandard";
import {
  serializeInternalTemplateLayout,
  type InternalBlockPlacement,
} from "@/lib/questionnaire/internalBlockLayout";
import type { PracticeDocumentationOutputVariantId } from "@/lib/practice/documentationTemplates";

export type FindingReviewStandardInstallResult =
  | { status: "installed" | "already_installed"; templateId: string }
  | { status: "conflict"; message: string };

export async function installFindingReviewStandard(
  practiceId: string,
): Promise<FindingReviewStandardInstallResult> {
  const templateId = getFindingReviewStandardTemplateId(practiceId);

  try {
    return await prisma.$transaction(async (tx) => {
      const existingTemplate = await tx.practiceDocumentationTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, practice_id: true },
      });
      if (existingTemplate) {
        return existingTemplate.practice_id === practiceId
          ? { status: "already_installed", templateId }
          : { status: "conflict", message: "Die Standardvorlage kann nicht sicher zugeordnet werden." };
      }

      const existingBlocks = new Map<string, { id: string; practice_id: string; is_active: boolean }>();
      for (const block of FINDING_REVIEW_STANDARD_BLOCKS) {
        const blockId = getFindingReviewStandardBlockId(practiceId, block.key);
        const existingBlock = await tx.practiceDocumentationBlock.findUnique({
          where: { id: blockId },
          select: { id: true, practice_id: true, is_active: true },
        });
        if (existingBlock) {
          if (existingBlock.practice_id !== practiceId || !existingBlock.is_active) {
            return {
              status: "conflict",
              message: "Ein benötigter Standardbaustein ist nicht verfügbar. Vorhandene Inhalte wurden nicht geändert.",
            };
          }
          existingBlocks.set(blockId, existingBlock);
        }
      }

      const placements: InternalBlockPlacement[] = [];
      const sectionOrders = new Map<number, number>();
      for (const block of FINDING_REVIEW_STANDARD_BLOCKS) {
        const blockId = getFindingReviewStandardBlockId(practiceId, block.key);
        if (!existingBlocks.has(blockId)) {
          const validation = validatePracticeDocumentationBlock(block.input);
          if (!validation.ok) {
            throw new Error(`Ungültige zentrale Standarddefinition „${block.key}“: ${validation.error}`);
          }
          const definition = buildPracticeDocumentationBlockDefinition(validation.value);
          definition.block.id = blockId;
          await tx.practiceDocumentationBlock.create({
            data: {
              id: blockId,
              practice_id: practiceId,
              title: validation.value.title,
              block_type: validation.value.blockType,
              definition: definition as unknown as Prisma.InputJsonValue,
            },
          });
        }

        const order = sectionOrders.get(block.section) ?? 0;
        sectionOrders.set(block.section, order + 1);
        placements.push({ blockId, section: block.section, order });
      }

      const outputVariantIds: PracticeDocumentationOutputVariantId[] = [
        "krankenblatt",
        "patientenbrief",
        "facharztbrief",
      ];
      await tx.practiceDocumentationTemplate.create({
        data: {
          id: templateId,
          practice_id: practiceId,
          name: FINDING_REVIEW_STANDARD_NAME,
          category: "documentation",
          output_format: "formell",
          document_title_option: "bericht",
          block_layout: serializeInternalTemplateLayout(placements, outputVariantIds) as Prisma.InputJsonValue,
          patient_signature_required: false,
        },
      });

      return { status: "installed", templateId };
    });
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
