import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCaseProfile } from "./caseProfileCatalog";
import { isPracticeWorkflowDraftSnapshot, isPublishedPracticeWorkflowSnapshot } from "./workflowSnapshot";

export const archiveKinds = ["template", "draft", "published"] as const;
export type ArchiveKind = typeof archiveKinds[number];
export type ArchiveAction = "archive" | "restore" | "delete" | "delete-series";
type Use = { location: string; id: string; title: string | null; practice_id: string | null };
type VisibleUse = { label: string; href?: string };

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
    let entryVersion: number | undefined;
    let seriesEntries: Array<{ id: string; version: number; archived_at: Date | null }> = [];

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
        entryVersion = row.version;
        update = () => tx.practiceCatalogEntry.update({ where: { id }, data: { archived_at: now } });
        remove = async () => {
          await tx.deletedPracticeCatalogVersion.create({ data: { practice_id: practiceId!, catalog_case_id: seriesId!, version: entryVersion! } });
          await tx.practiceCatalogEntry.delete({ where: { id } });
        };
        break;
      }
    }

    if (action === "delete-series" && kind !== "published") {
      return { status: 400, error: "Nur veröffentlichte Fassungsreihen können gemeinsam gelöscht werden." };
    }

    if (action !== "delete" && action !== "delete-series") {
      if (Boolean(archived) !== Boolean(now)) {
        await advanceWorkProcessArchiveFence(tx);
        await update();
      }
      return { status: 200 };
    }
    if (!archived) return { status: 409, error: "Archivieren Sie den Inhalt vor dem endgültigen Löschen." };

    if (action === "delete-series") {
      seriesEntries = await tx.practiceCatalogEntry.findMany({
        where: { catalog_case_id: seriesId, practice_id: practiceId },
        select: { id: true, version: true, archived_at: true },
      });
      if (!seriesEntries.length || seriesEntries.some((entry) => !entry.archived_at)) {
        return { status: 409, error: "Zum gemeinsamen Löschen müssen alle Fassungen dieser Reihe archiviert sein." };
      }
    }

    const targetIds = action === "delete-series" ? seriesEntries.map((entry) => entry.id) : [id];
    const uses = await tx.$queryRaw<Use[]>`
      SELECT DISTINCT location, id, title, practice_id FROM work_process_references
      WHERE kind = ${kind} AND target IN (${Prisma.join(targetIds)})
      ORDER BY location, title, id`;
    if (uses.length) {
      const visibleUses = new Map<string, VisibleUse>();
      for (const use of uses) {
        const ownUse = practiceId && use.practice_id === practiceId;
        const label = ownUse && use.title ? `${use.location}: ${use.title}` : use.location;
        const href = ownUse ? use.location === "Prozesskette" ? `/practice/chains/${use.id}`
          : use.location === "Gespeicherter Plan" ? `/office/organization-plans/${use.id}/team`
          : use.location === "Entwurf" || use.location === "Überarbeitungsentwurf" ? "/workflow-cases"
          : use.location === "Veröffentlichte Fassung" ? "/practice/catalog"
          : use.location === "Aufgabenpaket" || use.location === "Organisationsvorlage" || use.location === "Organisationsregel" || use.location === "Aufgabenprofil"
            ? "/practice/organization" : undefined : undefined;
        visibleUses.set(`${label}:${href ?? ""}`, { label, ...(href ? { href } : {}) });
      }
      return { status: 409, error: "Der Inhalt kann nicht gelöscht werden. Er wird noch verwendet:", uses: [...visibleUses.values()] };
    }
    await advanceWorkProcessArchiveFence(tx);
    if (action === "delete-series") {
      await tx.deletedPracticeCatalogVersion.createMany({ data: seriesEntries.map((entry) => ({
        practice_id: practiceId!, catalog_case_id: seriesId!, version: entry.version,
      })) });
      await tx.practiceCatalogEntry.deleteMany({ where: { practice_id: practiceId, id: { in: targetIds } } });
    } else {
      await remove();
    }
    return { status: 200 };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
}