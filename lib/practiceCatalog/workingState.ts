import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type EnsurePracticeWorkingSessionInput = {
  accountId: string;
  practiceId: string;
  caseProfileId: string;
  title: string;
  snapshot: Prisma.InputJsonValue;
  sourceCatalogEntryId?: string;
};

export async function ensurePracticeWorkingSession(
  input: EnsurePracticeWorkingSessionInput,
): Promise<{ id: string; alreadyExists: boolean }> {
  if (!input.practiceId) {
    throw Object.assign(new Error("Kein Praxiskontext vorhanden."), { statusCode: 403 });
  }

  function reuse(session: { id: string; source_catalog_entry_id: string | null }) {
    if (input.sourceCatalogEntryId && session.source_catalog_entry_id !== input.sourceCatalogEntryId) {
      throw Object.assign(new Error("Zu diesem Fallprofil ist bereits ein anderer Entwurf offen. Bearbeiten oder verwerfen Sie diesen, bevor Sie die gewählte Fassung revidieren."), { statusCode: 409 });
    }
    return { id: session.id, alreadyExists: true };
  }

  const existing = await prisma.workflowSession.findFirst({
    where: {
      owner_practice_id: input.practiceId,
      case_profile_id: input.caseProfileId,
      archived_at: null,
    },
    select: { id: true, source_catalog_entry_id: true },
  });

  if (existing) return reuse(existing);

  try {
    const created = await prisma.workflowSession.create({
      data: {
        title: input.title,
        process_snapshot: input.snapshot,
        internal_saved_at: new Date(),
        owner_account_id: input.accountId,
        case_profile_id: input.caseProfileId,
        owner_practice_id: input.practiceId,
        ...(input.sourceCatalogEntryId
          ? { source_catalog_entry_id: input.sourceCatalogEntryId }
          : {}),
      },
      select: { id: true },
    });
    return { id: created.id, alreadyExists: false };
  } catch (error) {
    if (error instanceof Error && error.message.includes("work_process_unavailable")) {
      throw Object.assign(new Error("Diese Vorlage oder Ausgangsfassung ist nicht mehr verfügbar."), { statusCode: 409 });
    }
    if (!(error instanceof Error) || !error.message.includes("Unique constraint failed")) {
      throw error;
    }

    const concurrent = await prisma.workflowSession.findFirst({
      where: {
        owner_practice_id: input.practiceId,
        case_profile_id: input.caseProfileId,
        archived_at: null,
      },
      select: { id: true, source_catalog_entry_id: true },
    });
    if (!concurrent) {
      if (input.sourceCatalogEntryId) {
        throw Object.assign(new Error("Zu dieser Fassung besteht bereits ein archivierter Entwurf. Stellen Sie ihn im Archiv wieder her."), { statusCode: 409 });
      }
      throw error;
    }
    return reuse(concurrent);
  }
}