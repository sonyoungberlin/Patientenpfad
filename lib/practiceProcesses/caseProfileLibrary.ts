/**
 * Async DB-Layer für die Praxisfall-Bibliothek.
 *
 * DB-Einträge überschreiben den statischen Katalog (caseProfileCatalog.ts).
 * Existiert kein DB-Eintrag, wird auf den Katalog zurückgefallen (DB-first).
 *
 * Nur für Server-seitige Verwendung (Admin-Pages, API-Routen).
 */

import { prisma } from "@/lib/prisma";
import type { PracticeCaseProfile, PracticeCheckpointRef } from "./types";
import {
  getCaseProfile as getCatalogProfile,
  listCaseProfiles as listCatalogProfiles,
} from "./caseProfileCatalog";

// ---------------------------------------------------------------------------
// Interne Helpers
// ---------------------------------------------------------------------------

function parseCheckpointRefs(raw: unknown): PracticeCheckpointRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (r): r is { checkpointId: string; group?: string } =>
      r !== null &&
      typeof r === "object" &&
      typeof (r as Record<string, unknown>).checkpointId === "string" &&
      (r as Record<string, unknown>).checkpointId !== "",
  );
}

function dbRowToProfile(row: {
  id: string;
  title: string;
  description: string | null;
  checkpoint_refs: unknown;
}): PracticeCaseProfile {
  return {
    id: row.id,
    title: row.title,
    ...(row.description != null ? { description: row.description } : {}),
    checkpointRefs: parseCheckpointRefs(row.checkpoint_refs),
  };
}

// ---------------------------------------------------------------------------
// Öffentliche Lese-API (server-only)
// ---------------------------------------------------------------------------

/** Lädt einen Praxisfall aus der DB; fällt auf den statischen Katalog zurück. */
export async function getCaseProfileFromLib(
  id: string,
  { includeArchived = false } = {},
): Promise<PracticeCaseProfile | undefined> {
  const row = await prisma.libraryCaseProfile.findUnique({ where: { id } });
  if (row) return row.archived_at && !includeArchived ? undefined : dbRowToProfile(row);
  const profile = getCatalogProfile(id);
  if (!profile || await prisma.deletedLibraryCaseProfile.findUnique({ where: { id } })) return undefined;
  return profile;
}

export async function readCaseProfilesById(ids: readonly (string | null)[]): Promise<Map<string, PracticeCaseProfile>> {
  const keys = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!keys.length) return new Map();
  const [rows, deleted] = await Promise.all([
    prisma.libraryCaseProfile.findMany({ where: { id: { in: keys } } }),
    prisma.deletedLibraryCaseProfile.findMany({ where: { id: { in: keys } } }),
  ]);
  const deletedIds = new Set(deleted.map(({ id }) => id));
  const byId = new Map(rows.map((row) => [row.id, dbRowToProfile(row)]));
  for (const id of keys) {
    const profile = byId.has(id) || deletedIds.has(id) ? undefined : getCatalogProfile(id);
    if (profile) byId.set(id, profile);
  }
  return byId;
}

/**
 * Liefert alle Praxisfälle: DB-Einträge überschreiben Katalogeinträge bei gleicher ID.
 * Reihenfolge: Katalog-Reihenfolge bleibt erhalten; DB-only-Einträge werden hinten angehängt.
 */
export async function listCaseProfilesFromLib({ includeArchived = false } = {}): Promise<PracticeCaseProfile[]> {
  const [rows, deleted] = await Promise.all([
    prisma.libraryCaseProfile.findMany({ orderBy: { updatedAt: "desc" } }),
    prisma.deletedLibraryCaseProfile.findMany({ select: { id: true } }),
  ]);
  const dbMap = new Map(rows.map((row) => [row.id, row]));
  const deletedIds = new Set(deleted.map(({ id }) => id));
  const catalog = listCatalogProfiles();
  const ids = new Set([...catalog.map(({ id }) => id), ...dbMap.keys()]);
  return [...ids].flatMap((id) => {
    const row = dbMap.get(id);
    if (deletedIds.has(id) || (row?.archived_at && !includeArchived)) return [];
    const profile = row ? dbRowToProfile(row) : getCatalogProfile(id);
    return profile ? [profile] : [];
  });
}

// ---------------------------------------------------------------------------
// Schreib-API (nur Admin-Routen)
// ---------------------------------------------------------------------------

export interface CaseProfileWriteInput {
  id: string;
  title: string;
  description: string;
  checkpointRefs: Array<{ checkpointId: string; group?: string }>;
}

/**
 * Legt einen neuen Praxisfall an oder überschreibt einen bestehenden DB-Eintrag.
 * Gibt den persistierten Stand zurück.
 */
export async function upsertLibraryCaseProfile(
  input: CaseProfileWriteInput,
): Promise<PracticeCaseProfile> {
  const row = await prisma.libraryCaseProfile.upsert({
    where: { id: input.id },
    update: {
      title: input.title,
      description: input.description || null,
      checkpoint_refs: input.checkpointRefs,
      updatedAt: new Date(),
    },
    create: {
      id: input.id,
      title: input.title,
      description: input.description || null,
      checkpoint_refs: input.checkpointRefs,
    },
  });
  return dbRowToProfile(row);
}
