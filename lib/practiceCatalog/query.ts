import { prisma } from "@/lib/prisma";
import type { CatalogEntryRow, CatalogEntryDetail } from "./types";
import { isPublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { readCaseProfilesById } from "@/lib/practiceProcesses/caseProfileLibrary";
import { processCategories } from "@/lib/practiceProcesses/processCategories";

const ROW_SELECT = {
  id: true,
  catalog_case_id: true,
  practice_id: true,
  source_session_id: true,
  source_case_profile_id: true,
  title: true,
  description: true,
  version: true,
  is_current_version: true,
  is_catalog_active: true,
  archived_at: true,
  published_at: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Gibt alle aktiven, aktuellen Katalogeinträge einer Praxis zurück.
 * Sortiert nach Titel aufsteigend.
 */
export async function listActiveCatalogEntries(
  practiceId: string,
): Promise<CatalogEntryRow[]> {
  return prisma.practiceCatalogEntry.findMany({
    where: {
      practice_id: practiceId,
      is_catalog_active: true,
      is_current_version: true,
      archived_at: null,
    },
    select: ROW_SELECT,
    orderBy: { title: "asc" },
  });
}

export async function listActivePublishedCatalogEntries(
  practiceId: string,
): Promise<CatalogEntryDetail[]> {
  const entries = await prisma.practiceCatalogEntry.findMany({
    where: {
      practice_id: practiceId,
      is_catalog_active: true,
      is_current_version: true,
      archived_at: null,
    },
    select: { ...ROW_SELECT, snapshot: true },
    orderBy: { title: "asc" },
  });
  const publishedEntries = entries.flatMap((entry) =>
    isPublishedPracticeWorkflowSnapshot(entry.snapshot)
      ? [entry as unknown as CatalogEntryDetail]
      : [],
  );
  return publishedEntries.sort((left, right) =>
    left.snapshot.caseProfileTitle.localeCompare(right.snapshot.caseProfileTitle, "de"),
  );
}

/** Gibt alle veröffentlichten Versionen einer Praxis für die Kettenverwaltung zurück. */
export async function listPublishedCatalogEntries(
  practiceId: string,
  retainedEntryIds: string[] = [],
): Promise<CatalogEntryRow[]> {
  return prisma.practiceCatalogEntry.findMany({
    where: { practice_id: practiceId, OR: [{ archived_at: null }, { id: { in: retainedEntryIds } }] },
    select: ROW_SELECT,
    orderBy: [{ title: "asc" }, { version: "desc" }],
  });
}

export async function readProcessListSources(practiceId: string, ids: string[]) {
  if (!ids.length) return new Map<string, { title: string; version: number; categories: string[] }>();
  const entries = await prisma.practiceCatalogEntry.findMany({ where: { practice_id: practiceId, id: { in: ids } }, select: { id: true, title: true, version: true, snapshot: true } });
  const published = entries.flatMap(({ snapshot, ...entry }) => isPublishedPracticeWorkflowSnapshot(snapshot) ? [{ ...entry, snapshot }] : []);
  const byId = await readCaseProfilesById(published.map(({ snapshot }) => snapshot.caseProfileId));
  return new Map(published.map(({ id, title, version, snapshot }) => [id, {
    title, version, categories: processCategories(byId.get(snapshot.caseProfileId)?.checkpointRefs ?? [], snapshot.checkpoints.map(({ checkpointId }) => checkpointId)),
  }] as const));
}

/**
 * Gibt alle Versionen eines Katalogfalls zurück (identische catalog_case_id),
 * sortiert nach Versionsnummer absteigend.
 */
export async function listCatalogEntryVersions(
  catalogCaseId: string,
  practiceId: string,
): Promise<CatalogEntryRow[]> {
  return prisma.practiceCatalogEntry.findMany({
    where: { catalog_case_id: catalogCaseId, practice_id: practiceId },
    select: ROW_SELECT,
    orderBy: { version: "desc" },
  });
}

/**
 * Gibt einen einzelnen Katalogeintrag inklusive Snapshot zurück.
 * Null wenn nicht gefunden oder Praxis stimmt nicht überein.
 */
export async function getCatalogEntry(
  id: string,
  practiceId: string,
): Promise<CatalogEntryDetail | null> {
  const entry = await prisma.practiceCatalogEntry.findFirst({
    where: { id, practice_id: practiceId },
    select: { ...ROW_SELECT, snapshot: true },
  });
  if (!entry) return null;

  // snapshot ist Json → als PracticeWorkflowSnapshot casted
  return entry as unknown as CatalogEntryDetail;
}
