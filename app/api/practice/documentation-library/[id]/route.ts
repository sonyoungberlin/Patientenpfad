import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import {
  duplicatePracticeDocumentationBlock,
  deletePracticeDocumentationBlock,
  updatePracticeDocumentationBlock,
  validatePracticeDocumentationBlock,
} from "@/lib/practice/documentationBlocks";
import { isCentralStandardDocumentationBlockId } from "@/lib/practice/standardDocumentationBlocks";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }
  const block = await duplicatePracticeDocumentationBlock(practice.id, (await params).id);
  if (!block) {
    return NextResponse.json({ ok: false, error: "Dokumentationsbaustein nicht gefunden." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, block }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const blockId = (await params).id;
  const isDeactivation = body && typeof body === "object" && !Array.isArray(body) &&
    (body as Record<string, unknown>).isActive === false
    ? true
    : false;
  if (!isDeactivation && isCentralStandardDocumentationBlockId(blockId, practice.id)) {
    return NextResponse.json({
      ok: false,
      error: "Zentrale Standardbausteine können nicht inhaltlich bearbeitet werden. Duplizieren Sie den Baustein für eigene Anpassungen.",
    }, { status: 403 });
  }
  const input = isDeactivation
    ? { isActive: false as const }
    : validatePracticeDocumentationBlock(body);
  if ("ok" in input && !input.ok) {
    return NextResponse.json({ ok: false, error: input.error }, { status: 400 });
  }

  const updated = await updatePracticeDocumentationBlock(
    practice.id,
    blockId,
    "ok" in input ? input.value : input,
  );
  if (updated === "not_found") {
    return NextResponse.json({ ok: false, error: "Dokumentationsbaustein nicht gefunden." }, { status: 404 });
  }
  if (updated === "in_use") {
    return NextResponse.json({ ok: false, error: "Der Baustein wird von einer aktiven Vorlage verwendet." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const result = await deletePracticeDocumentationBlock(practice.id, (await params).id);
  if (result.status === "not_found") {
    return NextResponse.json({ ok: false, error: "Dokumentationsbaustein nicht gefunden." }, { status: 404 });
  }
  if (result.status === "conflict") {
    return NextResponse.json({ ok: false, error: result.error, dependencies: result.dependencies }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}