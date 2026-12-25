import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];
const PERSON_COLORS = ["#246b8e", "#28766d", "#a65351", "#66558a", "#8a641e", "#496f3a", "#a14f76", "#526779"];

export async function POST(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  const name = isRecord(body) && typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) {
    return NextResponse.json({ ok: false, error: "Name muss zwischen 1 und 80 Zeichen lang sein." }, { status: 422 });
  }

  try {
    const position = await prisma.practicePlanningPerson.count({
      where: { practice_id: practice.id },
    });
    const person = await prisma.practicePlanningPerson.create({
      data: {
        practice_id: practice.id,
        name,
        initials: initialsFromName(name),
        color: PERSON_COLORS[position % PERSON_COLORS.length],
        position,
      },
    });
    return NextResponse.json({ ok: true, person }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "Planperson konnte nicht angelegt werden." }, { status: 503 });
  }
}

function initialsFromName(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}