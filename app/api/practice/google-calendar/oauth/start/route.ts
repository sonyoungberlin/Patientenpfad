import { NextRequest, NextResponse } from "next/server";
import { PracticeRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";
import {
  createGoogleAuthorizationUrl,
  getGoogleOAuthConfig,
} from "@/lib/googleCalendar/oauth";
import {
  createPkcePair,
  hashOAuthState,
} from "@/lib/googleCalendar/planningData";
import {
  encryptGoogleCalendarSecret,
  isGoogleCalendarSecretConfigured,
} from "@/lib/googleCalendar/secrets";
import { randomBytes } from "crypto";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

export async function GET(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const config = getGoogleOAuthConfig();
  if (!config || !isGoogleCalendarSecretConfigured()) {
    return NextResponse.redirect(settingsUrl(req, "configuration"));
  }

  const state = randomBytes(32).toString("hex");
  const pkce = createPkcePair();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  try {
    await prisma.googleCalendarOAuthTransaction.deleteMany({
      where: { practice_id: practice.id, expires_at: { lt: new Date() } },
    });
    await prisma.googleCalendarOAuthTransaction.create({
      data: {
        state_hash: hashOAuthState(state),
        pkce_encrypted: encryptGoogleCalendarSecret(pkce.verifier, "pkce-verifier"),
        account_id: auth.account.id,
        practice_id: practice.id,
        expires_at: expiresAt,
      },
    });
  } catch {
    return NextResponse.redirect(settingsUrl(req, "unavailable"));
  }

  return NextResponse.redirect(
    createGoogleAuthorizationUrl(config, state, pkce.challenge),
  );
}

function settingsUrl(req: NextRequest, error: string): URL {
  const url = new URL("/practice/calendar-planning", req.url);
  url.searchParams.set("error", error);
  return url;
}