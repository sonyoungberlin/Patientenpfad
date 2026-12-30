/**
 * POST /api/workflow-cases/internal-protocol/start
 *
 * Erzeugt einen initialen PracticeWorkflowSnapshot mit DB-aktuellen
 * Checkpoint-Daten (DB-first, statischer Katalog als Fallback).
 *
 * Der Snapshot wird NICHT in der DB gespeichert – das geschieht erst
 * beim ersten Speichern über `savePracticeWorkflowDraft`.
 */

import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { getSessionAccount } from "@/lib/auth";
import { requirePracticeCatalogAccess } from "@/lib/authz";
import { requirePracticeId } from "@/lib/practiceCatalog/scope";
import { ensurePracticeWorkingSession } from "@/lib/practiceCatalog/workingState";
import { getCaseProfileFromLib } from "@/lib/practiceProcesses/caseProfileLibrary";
import { getCheckpointFromLib } from "@/lib/practiceProcesses/checkpointLibrary";
import { buildInitialPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import type { PracticeCheckpoint } from "@/lib/practiceProcesses";

export async function POST(req: NextRequest) {
  const access = await requirePracticeCatalogAccess(req);
  if (access.error) return access.error;
  const account = access.account;

  let body: { caseProfileId?: unknown };
  try {
    body = (await req.json()) as { caseProfileId?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "Ungültiges JSON." }, { status: 400 });
  }

  if (typeof body.caseProfileId !== "string" || !body.caseProfileId) {
    return NextResponse.json({ ok: false, error: "caseProfileId fehlt." }, { status: 400 });
  }

  const profile = await getCaseProfileFromLib(body.caseProfileId);
  if (!profile) {
    return NextResponse.json({ ok: false, error: "Praxisfall nicht gefunden." }, { status: 404 });
  }

  // Alle Checkpoints des Profils aus DB-Library laden (DB-first, Katalog-Fallback)
  const cpEntries = await Promise.all(
    profile.checkpointRefs.map(async (ref) => {
      const cp = await getCheckpointFromLib(ref.checkpointId);
      return [ref.checkpointId, cp] as [string, PracticeCheckpoint | undefined];
    }),
  );
  const checkpointMap = new Map<string, PracticeCheckpoint>(
    cpEntries.filter((e): e is [string, PracticeCheckpoint] => e[1] !== undefined),
  );
  const snapshot = buildInitialPracticeWorkflowSnapshot(
    profile,
    (id) => checkpointMap.get(id),
  );

  let practiceId: string;
  try {
    practiceId = requirePracticeId(account);
  } catch {
    return NextResponse.json({ ok: false, error: "Kein Praxiskontext vorhanden." }, { status: 403 });
  }

  try {
    const session = await ensurePracticeWorkingSession({
      accountId: account.id,
      practiceId,
      caseProfileId: profile.id,
      title: profile.title,
      snapshot: snapshot as unknown as Prisma.InputJsonValue,
    });
    return NextResponse.json({ ok: true, sessionId: session.id, snapshot, alreadyExists: session.alreadyExists });
  } catch (error) {
    if (error instanceof Error && "statusCode" in error && error.statusCode === 409) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    throw error;
  }
}
