import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getInternalTemplatePlacements, serializeInternalTemplateLayout } from "@/lib/questionnaire/internalBlockLayout";
import {
  buildGeriatricCheckDefinitions, GERIATRIC_CHECK_NAME, GERIATRIC_CHECK_VARIANTS,
  geriatricCheckPlacements, geriatricCheckTemplateId,
} from "./geriatricCheckStandard";

const conflict = (message: string) => ({ status: "conflict" as const, message });

export async function manageGeriatricCheckStandard(practiceId: string, operation: "install" | "preview" | { confirmation: string }) {
  const templateId = geriatricCheckTemplateId(practiceId);
  const template = {
    id: templateId, practice_id: practiceId, name: GERIATRIC_CHECK_NAME,
    category: "documentation", output_format: "formell", document_title_option: "bericht",
    patient_signature_required: false, is_active: true,
    block_layout: serializeInternalTemplateLayout(geriatricCheckPlacements(practiceId), GERIATRIC_CHECK_VARIANTS) as Prisma.InputJsonValue,
  };
  const targetBlocks = buildGeriatricCheckDefinitions(practiceId).map(({ input, definition }) => ({
    id: definition.block.id, practice_id: practiceId, title: input.title, block_type: input.blockType,
    definition: definition as unknown as Prisma.InputJsonValue, is_active: true,
  }));
  const targetIds = new Set(targetBlocks.map(({ id }) => id));

  try {
    return await prisma.$transaction(async (tx) => {
      const current = await tx.practiceDocumentationTemplate.findUnique({ where: { id: templateId } });
      if (current && current.practice_id !== practiceId) return conflict("Die Standardvorlage kann dieser Praxis nicht sicher zugeordnet werden.");
      if (operation === "install" && current) return { status: "already_installed" as const, templateId };
      if (operation !== "install" && !current) return conflict("Das installierte Standardpaket wurde nicht gefunden.");

      const templates = await tx.practiceDocumentationTemplate.findMany({
        where: { practice_id: practiceId, id: { not: templateId } },
        select: { id: true, name: true, block_layout: true }, orderBy: { id: "asc" },
      });
      if (templates.some(({ name }) => name === GERIATRIC_CHECK_NAME)) {
        return conflict("Eine andere Praxisvorlage hat bereits diesen Namen. Vorhandene Inhalte wurden nicht geändert.");
      }
      const existing = await tx.practiceDocumentationBlock.findMany({
        where: { id: { in: [...targetIds] } }, orderBy: { id: "asc" },
      });
      if (existing.some(({ practice_id }) => practice_id !== practiceId)) return conflict("Ein Baustein kann dieser Praxis nicht sicher zugeordnet werden.");
      if (operation === "install" && existing.length) {
        return conflict("Es sind bereits Bausteine mit Paket-IDs vorhanden. Vorhandene Inhalte wurden nicht geändert.");
      }
      if (operation !== "install") {
        const shared = templates.filter(({ block_layout }) => getInternalTemplatePlacements(block_layout).some((placement) =>
          !!placement && typeof placement === "object" && "blockId" in placement &&
          typeof placement.blockId === "string" && targetIds.has(placement.blockId),
        ));
        if (shared.length) return conflict(`Andere Vorlagen verwenden Bausteine des Pakets: ${shared.map(({ name }) => name).join(", ")}. Es wurden keine Inhalte geändert.`);
        const confirmation = createHash("sha256")
          .update(JSON.stringify([current, existing, template, targetBlocks])).digest("hex");
        if (operation === "preview") return { status: "ready" as const, confirmation, templateName: current!.name };
        if (confirmation !== operation.confirmation) return conflict("Der Paketstand hat sich seit der Vorschau geändert. Bitte prüfen Sie die Ersetzung erneut.");
      }
      const existingIds = new Set(existing.map(({ id }) => id));
      for (const { id, ...data } of targetBlocks) {
        if (existingIds.has(id)) await tx.practiceDocumentationBlock.update({ where: { id, practice_id: practiceId }, data });
        else await tx.practiceDocumentationBlock.create({ data: { id, ...data } });
      }
      if (operation === "install") {
        await tx.practiceDocumentationTemplate.create({ data: template });
        return { status: "installed" as const, templateId };
      }
      await tx.practiceDocumentationTemplate.update({ where: { id: templateId, practice_id: practiceId }, data: template });
      return { status: "replaced" as const, templateId };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) {
      return conflict("Die Praxisbibliothek wurde gleichzeitig geändert. Bitte laden Sie die Seite neu und prüfen Sie den Paketstand erneut.");
    }
    throw error;
  }
}