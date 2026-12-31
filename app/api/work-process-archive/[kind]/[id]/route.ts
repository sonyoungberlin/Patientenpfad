import { NextRequest, NextResponse } from "next/server";
import { getCurrentPracticeRole, requireAdmin, requirePracticeCatalogAccess } from "@/lib/authz";
import { archiveKinds, changeWorkProcessArchive, type ArchiveKind } from "@/lib/practiceProcesses/archive";

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!archiveKinds.some((value) => value === kind)) {
    return NextResponse.json({ error: "Unbekannter Inhalt." }, { status: 404 });
  }
  const access = kind === "template" ? await requireAdmin(req) : await requirePracticeCatalogAccess(req);
  if (access.error) return access.error;
  if (!access.account.is_approved) {
    return NextResponse.json({ error: "Account nicht freigeschaltet." }, { status: 403 });
  }
  const practiceId = access.account.current_practice?.id;
  if (kind !== "template" && (!practiceId || getCurrentPracticeRole(access.account) !== "OWNER")) {
    return NextResponse.json({ error: "Nur Praxisinhaber dürfen Arbeitsprozesse archivieren oder löschen." }, { status: 403 });
  }
  const body: unknown = await req.json().catch(() => null);
  const action = body && typeof body === "object" && "action" in body ? body.action : null;
  if (action !== "archive" && action !== "restore" && action !== "delete" && action !== "delete-series") {
    return NextResponse.json({ error: "Ungültige Aktion." }, { status: 400 });
  }
  if ((action === "delete" || action === "delete-series") && (!body || typeof body !== "object" || !("confirm" in body) || body.confirm !== true)) {
    return NextResponse.json({ error: "Bestätigen Sie das endgültige Löschen." }, { status: 400 });
  }
  try {
    const { status, ...result } = await changeWorkProcessArchive({ kind: kind as ArchiveKind, id, action, practiceId: kind === "template" ? undefined : practiceId });
    return NextResponse.json({ ok: status === 200, ...result }, { status });
  } catch (error) {
    if (error instanceof Error && (error.message.includes("work_process_unavailable") || ("code" in error && error.code === "P2034"))) {
      return NextResponse.json({ error: "Der Inhalt wurde gleichzeitig geändert. Bitte laden Sie die Seite neu." }, { status: 409 });
    }
    throw error;
  }
}