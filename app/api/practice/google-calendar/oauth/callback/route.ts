import { NextRequest, NextResponse } from "next/server";
import { GoogleCalendarConnectionStatus, PlanningProvider, PlanningSourceConnectionStatus, PracticeRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";
import {
  exchangeGoogleAuthorizationCode,
  getGoogleOAuthConfig,
  GOOGLE_CALENDAR_SCOPES,
  GoogleOAuthError,
} from "@/lib/googleCalendar/oauth";
import { hashOAuthState } from "@/lib/googleCalendar/planningData";
import {
  decryptGoogleCalendarSecret,
  encryptGoogleCalendarSecret,
  isGoogleCalendarSecretConfigured,
} from "@/lib/googleCalendar/secrets";

const WRITE_ROLES = [PracticeRole.OWNER, PracticeRole.ADMIN];

export async function GET(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  const url = new URL(req.url);
  const state = url.searchParams.get("state");
  if (!practice || !state || !/^[a-f0-9]{64}$/.test(state)) {
    return NextResponse.redirect(settingsUrl(req, "invalid_state"));
  }

  const transaction = await prisma.googleCalendarOAuthTransaction.findUnique({
    where: { state_hash: hashOAuthState(state) },
  }).catch(() => null);
  if (
    !transaction ||
    transaction.account_id !== auth.account.id ||
    transaction.practice_id !== practice.id ||
    transaction.expires_at.getTime() <= Date.now()
  ) {
    return NextResponse.redirect(settingsUrl(req, "invalid_state"));
  }
  const consumed = await prisma.googleCalendarOAuthTransaction.deleteMany({
    where: {
      id: transaction.id,
      state_hash: transaction.state_hash,
      expires_at: { gt: new Date() },
    },
  }).catch(() => ({ count: 0 }));
  if (consumed.count !== 1) {
    return NextResponse.redirect(settingsUrl(req, "invalid_state"));
  }

  if (url.searchParams.has("error")) {
    return NextResponse.redirect(settingsUrl(req, "denied"));
  }
  const code = url.searchParams.get("code");
  const config = getGoogleOAuthConfig();
  if (!code || !config || !isGoogleCalendarSecretConfigured()) {
    return NextResponse.redirect(settingsUrl(req, "configuration"));
  }

  try {
    const verifier = decryptGoogleCalendarSecret(
      transaction.pkce_encrypted,
      "pkce-verifier",
    );
    const tokens = await exchangeGoogleAuthorizationCode(config, code, verifier);
    if (tokens.scope) {
      const grantedScopes = new Set(tokens.scope.split(/\s+/));
      if (GOOGLE_CALENDAR_SCOPES.some((scope) => !grantedScopes.has(scope))) {
        return NextResponse.redirect(settingsUrl(req, "scope"));
      }
    }

    let refreshToken = tokens.refresh_token;
    if (!refreshToken) {
      const existing = await prisma.googleCalendarConnection.findUnique({
        where: { practice_id: practice.id },
        select: { refresh_token_encrypted: true },
      });
      if (existing) {
        refreshToken = decryptGoogleCalendarSecret(
          existing.refresh_token_encrypted,
          "refresh-token",
        );
      }
    }
    if (!refreshToken) {
      return NextResponse.redirect(settingsUrl(req, "refresh_token"));
    }

    await prisma.$transaction(async (tx) => {
      const leading = await tx.practicePlanningSource.findUnique({
        where: { leading_practice_id: practice.id }, select: { provider: true },
      });
      const mayLead = !leading || leading.provider === PlanningProvider.GOOGLE_CALENDAR;
      const source = await tx.practicePlanningSource.upsert({
        where: {
          practice_id_provider: {
            practice_id: practice.id,
            provider: PlanningProvider.GOOGLE_CALENDAR,
          },
        },
        create: {
          practice_id: practice.id,
          provider: PlanningProvider.GOOGLE_CALENDAR,
          is_active: mayLead,
          leading_practice_id: mayLead ? practice.id : null,
          connection_status: PlanningSourceConnectionStatus.CONNECTED,
          connected_at: new Date(),
          last_error: null,
        },
        update: {
          ...(mayLead ? { is_active: true, leading_practice_id: practice.id } : {}),
          connection_status: PlanningSourceConnectionStatus.CONNECTED,
          connected_at: new Date(),
          last_error: null,
        },
      });
      await tx.googleCalendarConnection.upsert({
        where: { practice_id: practice.id },
        create: {
          practice_id: practice.id,
          source_id: source.id,
          refresh_token_encrypted: encryptGoogleCalendarSecret(refreshToken, "refresh-token"),
          status: GoogleCalendarConnectionStatus.CONNECTED,
          last_error: null,
        },
        update: {
          source_id: source.id,
          refresh_token_encrypted: encryptGoogleCalendarSecret(refreshToken, "refresh-token"),
          status: GoogleCalendarConnectionStatus.CONNECTED,
          last_error: null,
          connected_at: new Date(),
        },
      });
    }, { isolationLevel: "Serializable" });
    return NextResponse.redirect(settingsUrl(req, "connected"));
  } catch (error) {
    if (error instanceof GoogleOAuthError && error.reauthorizationRequired) {
      return NextResponse.redirect(settingsUrl(req, "reauthorize"));
    }
    return NextResponse.redirect(settingsUrl(req, "oauth"));
  }
}

function settingsUrl(req: NextRequest, message: string): URL {
  const url = new URL("/practice/calendar-planning", req.url);
  url.searchParams.set(message === "connected" ? "connected" : "error", message);
  return url;
}