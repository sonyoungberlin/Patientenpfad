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
import { getInternalTemplatePlacements, serializeInternalTemplateLayout } from "@/lib/questionnaire/internalBlockLayout";
import {
  digestFunctionalSupportUpdateState,
  functionalSupportPackageDigest,
  isHistoricalFunctionalSupportPackage,
} from "@/lib/practice/functionalSupportStandardComparison";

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

export async function updateFunctionalSupportStandard(practiceId: string, confirmation?: string) {
  const templateId = getFunctionalSupportStandardTemplateId(practiceId);
  const prefix = `${templateId}_`;
  const target = buildFunctionalSupportStandardDefinitions(practiceId).map(({ input, definition }) => ({
    id: definition.block.id,
    title: input.title,
    block_type: input.blockType,
    definition,
  }));
  const expectedIds = new Set(target.map(({ id }) => id));
  const targetDigest = functionalSupportPackageDigest(target, practiceId);

  return prisma.$transaction(async (tx) => {
    const conflict = (message: string) => ({ status: "conflict" as const, message });
    const templates = await tx.practiceDocumentationTemplate.findMany({
      where: { practice_id: practiceId },
      select: { id: true, name: true, block_layout: true },
      orderBy: { id: "asc" },
    });
    if (!templates.some(({ id }) => id === templateId)) {
      return conflict("Die installierte Standardvorlage wurde nicht gefunden. Es wurden keine Inhalte geändert.");
    }
    const blocks = await tx.practiceDocumentationBlock.findMany({
      where: { practice_id: practiceId, id: { startsWith: prefix } },
      select: { id: true, title: true, block_type: true, definition: true, is_active: true },
    });
    if (blocks.length !== expectedIds.size || blocks.some(({ id, is_active }) => !expectedIds.has(id) || !is_active)) {
      return conflict("Standardbausteine fehlen, sind inaktiv oder gehören nicht zum bekannten Paketumfang. Es wurden keine Inhalte geändert.");
    }
    const digest = functionalSupportPackageDigest(blocks, practiceId);
    if (digest && digest === targetDigest) return { status: "already_up_to_date" as const };
    if (!targetDigest || !isHistoricalFunctionalSupportPackage(digest)) {
      return conflict("Der installierte Stand weicht von den bekannten Standarddefinitionen ab. Individuelle Inhalte wurden nicht geändert.");
    }
    const affectedTemplates = templates.filter(({ id, block_layout }) => id !== templateId &&
      getInternalTemplatePlacements(block_layout).some((placement) =>
        isRecord(placement) && typeof placement.blockId === "string" && expectedIds.has(placement.blockId),
      ),
    ).map(({ id, name }) => ({ id, name }));
    const expectedConfirmation = digestFunctionalSupportUpdateState([practiceId, digest, targetDigest, affectedTemplates]);
    if (confirmation === undefined) {
      return { status: "ready" as const, affectedTemplates, confirmation: expectedConfirmation };
    }
    if (confirmation !== expectedConfirmation) {
      return conflict("Der Paketstand oder die Vorlagenverwendung hat sich seit der Vorschau geändert. Bitte prüfen Sie die Aktualisierung erneut.");
    }
    for (const { id, definition, ...data } of target) {
      await tx.practiceDocumentationBlock.update({
        where: { id, practice_id: practiceId },
        data: { ...data, definition: definition as unknown as Prisma.InputJsonValue },
      });
    }
    return { status: "updated" as const };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
