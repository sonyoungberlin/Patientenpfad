import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import {
  installFindingReviewStandard,
  replaceFindingReviewStandard,
} from "@/lib/practice/installFindingReviewStandard";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

async function getPractice(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return { error: auth.error, practice: null };
  const practice = auth.account.current_practice;
  if (!practice) {
    return { error: NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 }), practice: null };
  }
  return { error: null, practice };
}

export async function POST(req: NextRequest) {
  const auth = await getPractice(req);
  if (auth.error) return auth.error;
  const result = await installFindingReviewStandard(auth.practice.id);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json(
    { ok: true, status: result.status, templateId: result.templateId },
    { status: result.status === "installed" ? 201 : 200 },
  );
}

export async function PUT(req: NextRequest) {
  const auth = await getPractice(req);
  if (auth.error) return auth.error;
  const result = await replaceFindingReviewStandard(auth.practice.id);
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
  }
  return NextResponse.json({ ok: true, status: result.status }, { status: 200 });
}
