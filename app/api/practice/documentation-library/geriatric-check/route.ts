import { PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { manageGeriatricCheckStandard } from "@/lib/practice/installGeriatricCheckStandard";

async function handle(req: NextRequest, action: "install" | "preview" | "replace") {
  const auth = await requirePracticeRole(req, [PracticeRole.OWNER, PracticeRole.ADMIN]);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });

  let operation: Parameters<typeof manageGeriatricCheckStandard>[1];
  if (action === "replace") {
    const body: unknown = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || !("confirmation" in body) ||
      typeof body.confirmation !== "string" || !/^[0-9a-f]{64}$/.test(body.confirmation)) {
      return NextResponse.json({ ok: false, error: "Bitte prüfen und bestätigen Sie die Ersetzung zuerst." }, { status: 400 });
    }
    operation = { confirmation: body.confirmation };
  } else {
    operation = action;
  }
  const result = await manageGeriatricCheckStandard(practice.id, operation);
  return result.status === "conflict"
    ? NextResponse.json({ ok: false, error: result.message }, { status: 409 })
    : NextResponse.json({ ok: true, ...result }, {
      status: result.status === "installed" ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
}

export const POST = (req: NextRequest) => handle(req, "install");
export const GET = (req: NextRequest) => handle(req, "preview");
export const PUT = (req: NextRequest) => handle(req, "replace");