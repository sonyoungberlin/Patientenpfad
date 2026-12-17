import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import {
  installFunctionalSupportStandard,
  updateFunctionalSupportStandard,
} from "@/lib/practice/installFunctionalSupportStandard";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

export async function POST(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const result = await installFunctionalSupportStandard(practice.id);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json(
    { ok: true, status: result.status, templateId: result.templateId },
    { status: result.status === "installed" ? 201 : 200 },
  );
}

export async function GET(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const result = await updateFunctionalSupportStandard(practice.id);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || !("confirmation" in body) ||
    typeof body.confirmation !== "string" || !/^[0-9a-f]{64}$/.test(body.confirmation)) {
    return NextResponse.json({ ok: false, error: "Bitte prüfen und bestätigen Sie die Paketaktualisierung zuerst." }, { status: 400 });
  }
  const result = await updateFunctionalSupportStandard(practice.id, body.confirmation);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json({ ok: true, status: result.status }, { status: 200 });
}