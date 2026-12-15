import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import {
  detachSharedPracticeDocumentationBlocks,
  previewSharedPracticeDocumentationBlocks,
  PracticeDocumentationTemplateBlockError,
} from "@/lib/practice/documentationTemplates";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

async function getPractice(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return { error: auth.error, practiceId: null };
  const practiceId = auth.account.current_practice?.id;
  if (!practiceId) {
    return {
      error: NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 }),
      practiceId: null,
    };
  }
  return { error: null, practiceId };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getPractice(req);
  if (auth.error) return auth.error;
  const preview = await previewSharedPracticeDocumentationBlocks(auth.practiceId, (await params).id);
  if (preview.status === "not_found") {
    return NextResponse.json({ ok: false, error: "Dokumentationsvorlage nicht gefunden." }, { status: 404 });
  }
  if (preview.status === "invalid") {
    return NextResponse.json({ ok: false, error: preview.message }, { status: 409 });
  }
  return NextResponse.json({ ok: true, templateName: preview.templateName, blocks: preview.blocks });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await getPractice(req);
  if (auth.error) return auth.error;
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    !Array.isArray((body as Record<string, unknown>).expectedBlockIds) ||
    !(body as { expectedBlockIds: unknown[] }).expectedBlockIds.every((id) => typeof id === "string") ||
    new Set((body as { expectedBlockIds: unknown[] }).expectedBlockIds).size !== (body as { expectedBlockIds: unknown[] }).expectedBlockIds.length) {
    return NextResponse.json({ ok: false, error: "Ungültige Bestätigung der geteilten Bausteine." }, { status: 400 });
  }

  try {
    const result = await detachSharedPracticeDocumentationBlocks(
      auth.practiceId,
      (await params).id,
      (body as { expectedBlockIds: string[] }).expectedBlockIds,
    );
    if (result.status === "not_found") {
      return NextResponse.json({ ok: false, error: "Dokumentationsvorlage nicht gefunden." }, { status: 404 });
    }
    if (result.status === "conflict") {
      return NextResponse.json({ ok: false, error: result.message }, { status: 409 });
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (cause) {
    if (cause instanceof PracticeDocumentationTemplateBlockError) {
      return NextResponse.json({ ok: false, error: cause.message }, { status: 409 });
    }
    throw cause;
  }
}