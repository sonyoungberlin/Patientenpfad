import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCaseProfile } from "./caseProfileCatalog";
import { isPracticeWorkflowDraftSnapshot, isPublishedPracticeWorkflowSnapshot } from "./workflowSnapshot";

export const archiveKinds = ["template", "draft", "published"] as const;
export type ArchiveKind = typeof archiveKinds[number];
export type ArchiveAction = "archive" | "restore" | "delete";
type Use = { location: string; id: string; title: string | null; practice_id: string | null };

export async function lockWorkProcesses(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT work_process_lock()`;
}

async function advanceWorkProcessArchiveFence(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT work_process_lock(true)`;
}

function missing() { return { status: 404, error: "Arbeitsprozess oder Vorlage nicht gefunden." }; }

export async function changeWorkProcessArchive(input: { kind: ArchiveKind; id: string; action: ArchiveAction; practiceId?: string }) {
  const { kind, id, action, practiceId } = input;
  return prisma.$transaction(async (tx) => {
    await lockWorkProcesses(tx);
    const now = action === "restore" ? null : new Date();
    let update: () => Promise<unknown>;
    let remove: () => Promise<unknown>;
    let archived: Date | null;
    let seriesId: string | undefined;

    switch (kind) {
      case "template": {
        const row = await tx.libraryCaseProfile.findUnique({ where: { id } });
        if (!row) {
          const template = getCaseProfile(id);
          if (!template || action !== "archive" || await tx.deletedLibraryCaseProfile.findUnique({ where: { id } })) return missing();
          await advanceWorkProcessArchiveFence(tx);
          await tx.libraryCaseProfile.create({ data: {
            id, title: template.title, description: template.description,
            checkpoint_refs: template.checkpointRefs.map(({ checkpointId, group }) => ({ checkpointId, ...(group ? { group } : {}) })),
            archived_at: now,
          } });
          return { status: 200 };
        }
        archived = row.archived_at;
        update = () => tx.libraryCaseProfile.update({ where: { id }, data: { archived_at: now } });
        remove = async () => {
          await tx.deletedLibraryCaseProfile.create({ data: { id } });
          await tx.libraryCaseProfile.delete({ where: { id } });
        };
        break;
      }
      case "draft": {
        if (!practiceId) return missing();
        const row = await tx.workflowSession.findFirst({ where: { id, owner_practice_id: practiceId } });
        if (!row || !isPracticeWorkflowDraftSnapshot(row.process_snapshot)) return missing();
        archived = row.archived_at;
        update = () => tx.workflowSession.update({ where: { id }, data: { archived_at: now } });
        remove = () => tx.workflowSession.delete({ where: { id } });
        break;
      }
      case "published": {
        if (!practiceId) return missing();
        const row = await tx.practiceCatalogEntry.findFirst({ where: { id, practice_id: practiceId } });
        if (!row || !isPublishedPracticeWorkflowSnapshot(row.snapshot)) return missing();
        archived = row.archived_at;
        seriesId = row.catalog_case_id;
        update = () => tx.practiceCatalogEntry.update({ where: { id }, data: { archived_at: now } });
        remove = () => tx.practiceCatalogEntry.delete({ where: { id } });
        break;
      }
    }

    if (action !== "delete") {
      if (Boolean(archived) !== Boolean(now)) {
        await advanceWorkProcessArchiveFence(tx);
        await update();
      }
      return { status: 200 };
    }
    if (!archived) return { status: 409, error: "Archivieren Sie den Inhalt vor dem endgültigen Löschen." };

    const uses = await tx.$queryRaw<Use[]>`
      SELECT DISTINCT location, id, title, practice_id FROM work_process_references
      WHERE kind = ${kind} AND target = ${id}
      ORDER BY location, title, id`;
    if (seriesId) {
      const versions = await tx.practiceCatalogEntry.findMany({
        where: { catalog_case_id: seriesId, practice_id: practiceId, id: { not: id } },
        select: { id: true, title: true, version: true },
      });
      for (const version of versions) uses.push({ location: "Versionsreihe", id: version.id, title: `${version.title} (Fassung ${version.version})`, practice_id: practiceId ?? null });
    }
    if (uses.length) {
      const visibleUses = new Set(uses.map(({ location, title, practice_id }) =>
        practiceId && practice_id === practiceId && title ? `${location}: ${title}` : location));
      return { status: 409, error: "Der Inhalt kann nicht gelöscht werden. Er wird noch verwendet:", uses: [...visibleUses] };
    }
    await advanceWorkProcessArchiveFence(tx);
    await remove();
    return { status: 200 };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}