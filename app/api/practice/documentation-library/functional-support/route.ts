import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import {
  installFunctionalSupportStandard,
  updateFunctionalSupportStandardLabels,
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

export async function PUT(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const result = await updateFunctionalSupportStandardLabels(practice.id);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json({ ok: true, status: result.status }, { status: 200 });
}