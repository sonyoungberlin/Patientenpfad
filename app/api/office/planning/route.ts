import { NextRequest, NextResponse } from "next/server";
import { getCurrentPracticeRole, requireOfficePlanningAccess } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import { addDays } from "@/lib/office/planning/dates";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireOfficePlanningAccess(req);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice?.id;
  if (!practiceId) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const url = new URL(req.url);
  const startDate = url.searchParams.get("start") ?? "";
  const endDate = url.searchParams.get("end") ?? "";
  if (!isDateKey(startDate) || !isDateKey(endDate) || startDate > endDate) {
    return NextResponse.json({ ok: false, error: "Ungültiger Planungszeitraum." }, { status: 400 });
  }
  const dayCount = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000;
  if (dayCount > 6 || addDays(startDate, dayCount) !== endDate) {
    return NextResponse.json({ ok: false, error: "Es können höchstens sieben Tage geladen werden." }, { status: 400 });
  }

  const data = await getPlanningDataForRange(practiceId, startDate, endDate, { includeAreas: true });
  return NextResponse.json({ ok: true, data });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireOfficePlanningAccess(req);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice?.id;
  if (!practiceId || getCurrentPracticeRole(auth.account) !== "OWNER") {
    return NextResponse.json({ ok: false, error: "Nur die Praxisleitung kann die Standardansicht ändern." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const weekdays: unknown = body?.weekdays;
  if (!Array.isArray(weekdays) || weekdays.length < 1 || weekdays.length > 7 || new Set(weekdays).size !== weekdays.length ||
    weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    return NextResponse.json({ ok: false, error: "Bitte mindestens einen gültigen Wochentag auswählen." }, { status: 400 });
  }
  const { planning_weekdays } = await prisma.practice.update({ where: { id: practiceId },
    data: { planning_weekdays: weekdays }, select: { planning_weekdays: true } });
  return NextResponse.json({ ok: true, weekdays: planning_weekdays });
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}