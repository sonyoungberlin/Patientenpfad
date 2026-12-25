import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ personId: string }> },
) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }
  const { personId } = await context.params;
  const body: unknown = await req.json().catch(() => null);
  if (!isRecord(body)) {
    return NextResponse.json({ ok: false, error: "Ungültige Personendaten." }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const color = typeof body.color === "string" ? body.color : "";
  const position = body.position;
  if (!name || name.length > 80 || !HEX_COLOR.test(color) || !Number.isInteger(position) || (position as number) < 0) {
    return NextResponse.json({ ok: false, error: "Name, Farbe oder Reihenfolge sind ungültig." }, { status: 422 });
  }
  try {
    const result = await prisma.practicePlanningPerson.updateMany({
      where: { id: personId, practice_id: practice.id },
      data: {
        name,
        initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""),
        color,
        position: position as number,
      },
    });
    if (result.count === 0) return NextResponse.json({ ok: false, error: "Planperson nicht gefunden." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Planperson konnte nicht gespeichert werden." }, { status: 503 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ personId: string }> },
) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }
  const { personId } = await context.params;
  try {
    const result = await prisma.practicePlanningPerson.deleteMany({
      where: { id: personId, practice_id: practice.id },
    });
    if (result.count === 0) return NextResponse.json({ ok: false, error: "Planperson nicht gefunden." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Planperson konnte nicht gelöscht werden." }, { status: 503 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}