import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import {
  isPracticeWorkflowDraftSnapshot,
  type PracticeWorkflowDraftSnapshot,
  type PublishedPracticeWorkflowSnapshot,
} from "@/lib/practiceProcesses/workflowSnapshot";
import { resolveDefinitionsForPublish } from "@/lib/practiceProcesses/practiceDefinitionService";
import type { PublishToCatalogInput, PublishToCatalogResult } from "./types";
import { lockWorkProcesses } from "@/lib/practiceProcesses/archive";

/**
 * Publiziert eine abgeschlossene WorkflowSession als stabilen Praxiskatalog-Eintrag.
 *
 * Idempotent: Wurde diese Session bereits publiziert, wird der bestehende Eintrag
 * zurückgegeben (alreadyPublished: true).
 *
 * Versionierung: Hat die Session eine source_catalog_entry_id, wird eine neue
 * Version innerhalb desselben catalog_case_id erstellt. Alte is_current_version-
 * Flags werden in derselben Transaktion zurückgesetzt.
 *
 * @throws Error mit HTTP-Statuscode-Präfix bei Validierungsfehlern.
 */
export async function publishToCatalog(
  input: PublishToCatalogInput,
): Promise<PublishToCatalogResult> {
  const { sessionId, title, description, practiceId } = input;

  // A — Persistenter Retry-Key zuerst prüfen: die Working Session darf bereits gelöscht sein.
  const existingPublished = await prisma.practiceCatalogEntry.findFirst({
    where: { source_session_id: sessionId, practice_id: practiceId },
    select: { id: true },
  });
  if (existingPublished) {
    return { ok: true, id: existingPublished.id, alreadyPublished: true };
  }

  // B — Session laden + Ownership prüfen
  const session = await prisma.workflowSession.findFirst({
    where: { id: sessionId, owner_practice_id: practiceId, archived_at: null },
  });

  if (!session) {
    throw Object.assign(new Error("WorkflowSession nicht gefunden oder kein Zugriff."), {
      statusCode: 404,
    });
  }

  // C — Snapshot validieren
  const rawSnapshot = session.process_snapshot;

  if (!isPracticeWorkflowDraftSnapshot(rawSnapshot)) {
    throw Object.assign(new Error("Snapshot ist kein PracticeWorkflowSnapshot."), {
      statusCode: 400,
    });
  }

  const allDecided = rawSnapshot.checkpoints.every(
    (cp) => cp.decision !== undefined,
  );
  if (!allDecided) {
    throw Object.assign(
      new Error("Nicht alle Checkpoints haben eine Entscheidung (PFLICHT/OPTIONAL/NICHT_RELEVANT)."),
      { statusCode: 400 },
    );
  }

  const definitions = await resolveDefinitionsForPublish({
    practiceId,
    checkpoints: rawSnapshot.checkpoints,
  });
  const draftSnapshot = rawSnapshot as PracticeWorkflowDraftSnapshot;
  const publishedSnapshot: PublishedPracticeWorkflowSnapshot = {
    ...draftSnapshot,
    completedAt: new Date().toISOString(),
    checkpoints: draftSnapshot.checkpoints.map((checkpoint) => {
      const definition = definitions.find((item) => item.checkpointId === checkpoint.checkpointId)!;
      return {
        ...checkpoint,
        checkpointTitle: definition.checkpointTitle,
        definition,
      };
    }),
  };

  // D/E — Versionierung bestimmen
  let catalogCaseId: string;

  if (session.source_catalog_entry_id) {
    // Revision: parent-Eintrag laden
    const parent = await prisma.practiceCatalogEntry.findFirst({
      where: { id: session.source_catalog_entry_id, practice_id: practiceId, archived_at: null },
      select: { catalog_case_id: true },
    });
    if (!parent) {
      throw Object.assign(
        new Error("Eltern-Katalogeintrag nicht gefunden oder kein Zugriff."),
        { statusCode: 404 },
      );
    }
    catalogCaseId = parent.catalog_case_id;
  } else {
    // Erstpublikation
    catalogCaseId = nanoid();
  }

  // F — Transaktion: alte Versionen demarkieren, neuen Eintrag anlegen und Working State löschen
  let newEntryId: string;

  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockWorkProcesses(tx);
      const current = await tx.workflowSession.findFirst({ where: { id: sessionId, owner_practice_id: practiceId, archived_at: null } });
      if (!current) {
        const published = await tx.practiceCatalogEntry.findFirst({ where: { source_session_id: sessionId, practice_id: practiceId }, select: { id: true } });
        if (published) return { ok: true as const, id: published.id, alreadyPublished: true as const };
      }
      if (!current || current.updatedAt?.getTime() !== session.updatedAt?.getTime()) {
        throw Object.assign(new Error("Der Entwurf ist nicht mehr verfügbar oder wurde geändert."), { statusCode: 409 });
      }
      if (session.source_catalog_entry_id && !await tx.practiceCatalogEntry.findFirst({
        where: { id: session.source_catalog_entry_id, practice_id: practiceId, archived_at: null }, select: { id: true },
      })) throw Object.assign(new Error("Die Ausgangsfassung ist nicht mehr verfügbar."), { statusCode: 409 });
      if (!session.source_catalog_entry_id && !input.confirmNewSeries) {
        const existing = await tx.practiceCatalogEntry.findMany({
          where: { practice_id: practiceId, is_current_version: true, archived_at: null, OR: [
            { title: { equals: title, mode: "insensitive" } },
            { source_case_profile_id: rawSnapshot.caseProfileId },
          ] },
          orderBy: [{ title: "asc" }, { catalog_case_id: "asc" }],
          select: { id: true, title: true, version: true, catalog_case_id: true, is_catalog_active: true },
        });
        if (existing.length) return { ok: false as const, existingSeries: existing.map((entry) => ({
          id: entry.id, title: entry.title, version: entry.version, seriesId: entry.catalog_case_id, active: entry.is_catalog_active,
        })) };
      }
      let nextVersion = 1;
      if (session.source_catalog_entry_id) {
        const [entries, deletedVersion] = await Promise.all([
          tx.practiceCatalogEntry.aggregate({ where: { catalog_case_id: catalogCaseId }, _max: { version: true } }),
          tx.deletedPracticeCatalogVersion.findFirst({
            where: { catalog_case_id: catalogCaseId },
            orderBy: { version: "desc" },
            select: { version: true },
          }),
        ]);
        nextVersion = Math.max(entries._max.version ?? 0, deletedVersion?.version ?? 0) + 1;
      }
      if (nextVersion > 1) {
        await tx.practiceCatalogEntry.updateMany({
          where: { catalog_case_id: catalogCaseId, is_current_version: true },
          data: { is_current_version: false },
        });
      }

      const entry = await tx.practiceCatalogEntry.create({
        data: {
          catalog_case_id: catalogCaseId,
          practice_id: practiceId,
          source_session_id: sessionId,
          source_case_profile_id: rawSnapshot.caseProfileId ?? null,
          title,
          description: description ?? null,
          snapshot: publishedSnapshot as object,
          version: nextVersion,
          is_current_version: true,
          is_catalog_active: true,
          published_at: new Date(),
        },
        select: { id: true },
      });

      await tx.workflowSession.delete({ where: { id: sessionId } });

      return { ok: true as const, id: entry.id };
    }, { isolationLevel: "ReadCommitted" });

    if (!result.ok || result.alreadyPublished) return result;
    newEntryId = result.id;
  } catch (err: unknown) {
    // @@unique([catalog_case_id, version]) Verletzung → Nebenläufigkeit
    const isUniqueViolation =
      err instanceof Error && err.message.includes("Unique constraint failed");
    if (isUniqueViolation || (err as { code?: string })?.code === "P2034") {
      const concurrentEntry = await prisma.practiceCatalogEntry.findFirst({
        where: { source_session_id: sessionId, practice_id: practiceId },
        select: { id: true },
      });
      if (concurrentEntry) {
        return { ok: true, id: concurrentEntry.id, alreadyPublished: true };
      }
      throw Object.assign(new Error("Versionsnummern-Konflikt. Bitte erneut versuchen."), {
        statusCode: 409,
      });
    }
    if (err instanceof Error && err.message.includes("work_process_unavailable")) {
      throw Object.assign(new Error("Der Entwurf oder seine Vorlage ist nicht mehr verfügbar."), { statusCode: 409 });
    }
    if (err instanceof Error && err.message.includes("work_process_version_reserved")) {
      throw Object.assign(new Error("Diese Fassungsnummer ist bereits reserviert. Bitte versuchen Sie es erneut."), { statusCode: 409 });
    }
    throw err;
  }

  return { ok: true, id: newEntryId };
}
