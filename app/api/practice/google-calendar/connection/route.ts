import { NextRequest, NextResponse } from "next/server";
import { PlanningProvider, PlanningSourceConnectionStatus, PracticeRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";
import { decryptGoogleCalendarSecret } from "@/lib/googleCalendar/secrets";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

export async function DELETE(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const connection = await prisma.googleCalendarConnection.findUnique({
    where: { practice_id: practice.id },
  });
  let refreshToken: string | null = null;
  if (connection) {
    try {
      refreshToken = decryptGoogleCalendarSecret(
        connection.refresh_token_encrypted,
        "refresh-token",
      );
    } catch {
      refreshToken = null;
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.googleCalendarOAuthTransaction.deleteMany({ where: { practice_id: practice.id } });
      await tx.googleCalendarConnection.deleteMany({ where: { practice_id: practice.id } });
      await tx.practicePlanningSource.updateMany({
        where: { practice_id: practice.id, provider: PlanningProvider.GOOGLE_CALENDAR },
        data: {
          is_active: false,
          leading_practice_id: null,
          connection_status: PlanningSourceConnectionStatus.DISCONNECTED,
          last_error: null,
        },
      });
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Google-Kalenderverbindung konnte nicht getrennt werden." },
      { status: 503 },
    );
  }

  if (refreshToken) {
    await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true });
}