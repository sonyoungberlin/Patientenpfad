import { NextRequest, NextResponse } from "next/server";
import { requireOfficePlanningAccess } from "@/lib/authz";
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

  const data = await getPlanningDataForRange(practiceId, startDate, endDate);
  return NextResponse.json({ ok: true, data });
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}