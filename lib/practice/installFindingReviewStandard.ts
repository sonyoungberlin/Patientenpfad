import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPracticeDocumentationBlockDefinition,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import {
  FINDING_REVIEW_STANDARD_BLOCKS,
  FINDING_REVIEW_STANDARD_TEMPLATES,
  getFindingReviewStandardBlockId,
  getFindingReviewStandardTemplatePackageId,
  getFindingReviewStandardTemplatePlacements,
  getFindingReviewStandardTemplateId,
  isFindingReviewStandardTemplateId,
  isFindingReviewStandardTemplateName,
} from "@/lib/practice/findingReviewStandard";
import {
  getInternalTemplatePlacements,
  serializeInternalTemplateLayout,
  type InternalBlockPlacement,
} from "@/lib/questionnaire/internalBlockLayout";
import type { PracticeDocumentationOutputVariantId } from "@/lib/practice/documentationTemplates";

type InstallResult =
  | { status: "installed" | "already_installed"; templateId: string }
  | { status: "conflict"; message: string };

export type FindingReviewStandardInstallResult = InstallResult;

export type FindingReviewStandardReplaceResult =
  | { status: "replaced"; templateIds: string[] }
  | { status: "conflict"; message: string };

const outputVariantIds: PracticeDocumentationOutputVariantId[] = [
  "krankenblatt",
  "patientenbrief",
  "facharztbrief",
];

function packageBlockDefinitions(practiceId: string) {
  return FINDING_REVIEW_STANDARD_BLOCKS.map(({ key, input }) => {
    const validation = validatePracticeDocumentationBlock(input);
    if (!validation.ok) {
      throw new Error(`Ungültige zentrale Standarddefinition „${key}“: ${validation.error}`);
    }
    const definition = buildPracticeDocumentationBlockDefinition(validation.value);
    definition.block.id = getFindingReviewStandardBlockId(practiceId, key);
    return { key, input: validation.value, definition };
  });
}

function packageTemplateData(practiceId: string) {
  return FINDING_REVIEW_STANDARD_TEMPLATES.map((template) => {
    const placements: InternalBlockPlacement[] = getFindingReviewStandardTemplatePlacements(practiceId, template);
    return {
      id: getFindingReviewStandardTemplatePackageId(practiceId, template.key),
      name: template.name,
      practice_id: practiceId,
      category: "documentation",
      output_format: "formell",
      document_title_option: "bericht",
      block_layout: serializeInternalTemplateLayout(placements, outputVariantIds) as Prisma.InputJsonValue,
      patient_signature_required: false,
    };
  });
}

function referencesBlock(template: { id: string; block_layout: unknown }, blockId: string): boolean {
  return getInternalTemplatePlacements(template.block_layout).some((placement) =>
    placement && typeof placement === "object" && !Array.isArray(placement) &&
    (placement as Record<string, unknown>).blockId === blockId,
  );
}

export async function installFindingReviewStandard(practiceId: string): Promise<FindingReviewStandardInstallResult> {
  const templateId = getFindingReviewStandardTemplateId(practiceId);
  const definitions = packageBlockDefinitions(practiceId);
  const templates = packageTemplateData(practiceId);

  try {
    return await prisma.$transaction(async (tx) => {
      const currentPackage = await tx.practiceDocumentationTemplate.findUnique({
        where: { id: templateId },
        select: { id: true, practice_id: true },
      });
      if (currentPackage) {
        return currentPackage.practice_id === practiceId
          ? { status: "already_installed", templateId }
          : { status: "conflict", message: "Das Standardpaket kann nicht sicher zugeordnet werden." };
      }

      const existingTemplates = await tx.practiceDocumentationTemplate.findMany({
        where: { practice_id: practiceId },
        select: { id: true, name: true },
      });
      if (existingTemplates.some(({ name }) => isFindingReviewStandardTemplateName(name))) {
        return {
          status: "conflict",
          message: "Eine Vorlage mit einem Namen des Standardpakets ist bereits vorhanden. Verwenden Sie die ausdrücklich bestätigte Ersetzung, damit keine Doppelvorlage entsteht.",
        };
      }

      for (const template of templates.slice(1)) {
        const existing = await tx.practiceDocumentationTemplate.findUnique({
          where: { id: template.id },
          select: { id: true, practice_id: true },
        });
        if (existing) {
          return {
            status: "conflict",
            message: "Ein Teil des Standardpakets ist bereits vorhanden. Bitte verwenden Sie die ausdrücklich bestätigte Ersetzung.",
          };
        }
      }

      const existingBlocks = new Set<string>();
      for (const { definition } of definitions) {
        const blockId = definition.block.id;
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
          existingBlocks.add(blockId);
        }
      }

      for (const { definition, input } of definitions) {
        const blockId = definition.block.id;
        if (existingBlocks.has(blockId)) continue;
        await tx.practiceDocumentationBlock.create({
          data: {
            id: blockId,
            practice_id: practiceId,
            title: input.title,
            block_type: input.blockType,
            definition: definition as unknown as Prisma.InputJsonValue,
          },
        });
      }

      for (const template of templates) {
        await tx.practiceDocumentationTemplate.create({ data: template });
      }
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

export async function replaceFindingReviewStandard(
  practiceId: string,
): Promise<FindingReviewStandardReplaceResult> {
  const definitions = packageBlockDefinitions(practiceId);
  const templates = packageTemplateData(practiceId);

  return prisma.$transaction(async (tx) => {
    const existingTemplates = await tx.practiceDocumentationTemplate.findMany({
      where: { practice_id: practiceId },
      select: { id: true, name: true, block_layout: true },
    });

    const templateTargets: Array<{ template: (typeof templates)[number]; targetId: string }> = [];
    for (const template of templates) {
      const matchesByName = existingTemplates.filter(({ name }) => name === template.name);
      const matchById = existingTemplates.find(({ id }) => id === template.id);
      if (matchesByName.length > 1 || (
        matchesByName.length === 1 && matchById && matchesByName[0]!.id !== matchById.id
      )) {
        return {
          status: "conflict",
          message: `Mehrere Vorlagen passen zum Standardnamen „${template.name}“. Bitte bereinigen Sie die Vorlagenliste; es wurden keine Inhalte geändert.`,
        };
      }
      templateTargets.push({
        template,
        targetId: matchesByName[0]?.id ?? template.id,
      });
    }

    const managedTemplateIds = new Set(templateTargets.map(({ targetId }) => targetId));
    for (const template of templates) {
      const existing = await tx.practiceDocumentationTemplate.findUnique({
        where: { id: template.id },
        select: { id: true, practice_id: true },
      });
      if (existing && existing.practice_id !== practiceId) {
        return {
          status: "conflict",
          message: "Eine Standardvorlage kann nicht sicher dieser Praxis zugeordnet werden. Es wurden keine Inhalte geändert.",
        };
      }
    }

    const externalTemplate = existingTemplates.find((template) =>
      !managedTemplateIds.has(template.id) &&
      definitions.some(({ definition }) => referencesBlock(template, definition.block.id)),
    );
    if (externalTemplate) {
      return {
        status: "conflict",
        message: "Mindestens ein Standardbaustein wird auch in einer anderen Praxisvorlage verwendet. Bitte lösen Sie diese gemeinsame Nutzung zuerst; es wurden keine Inhalte geändert.",
      };
    }

    const existingBlocks = new Map<string, { id: string; practice_id: string }>();
    for (const { definition } of definitions) {
      const existing = await tx.practiceDocumentationBlock.findUnique({
        where: { id: definition.block.id },
        select: { id: true, practice_id: true },
      });
      if (existing && existing.practice_id !== practiceId) {
        return {
          status: "conflict",
          message: "Ein Standardbaustein kann nicht sicher dieser Praxis zugeordnet werden. Es wurden keine Inhalte geändert.",
        };
      }
      if (existing) existingBlocks.set(existing.id, existing);
    }

    for (const { definition, input } of definitions) {
      const blockId = definition.block.id;
      const data = {
        practice_id: practiceId,
        title: input.title,
        block_type: input.blockType,
        definition: definition as unknown as Prisma.InputJsonValue,
        is_active: true,
      };
      if (existingBlocks.has(blockId)) {
        await tx.practiceDocumentationBlock.update({ where: { id: blockId }, data });
      } else {
        await tx.practiceDocumentationBlock.create({ data: { id: blockId, ...data } });
      }
    }

    for (const { template, targetId } of templateTargets) {
      const data = { ...template, id: targetId };
      if (existingTemplates.some((existing) => existing.id === targetId)) {
        await tx.practiceDocumentationTemplate.update({ where: { id: targetId }, data });
      } else {
        await tx.practiceDocumentationTemplate.create({ data });
      }
    }

    return { status: "replaced", templateIds: templateTargets.map(({ targetId }) => targetId) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function isFindingReviewStandardTemplate(templateId: string, practiceId: string): boolean {
  return isFindingReviewStandardTemplateId(templateId, practiceId);
}
