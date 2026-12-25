import { createHash, randomBytes } from "crypto";
import { GoogleCalendarConnectionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  decryptGoogleCalendarSecret,
  encryptGoogleCalendarSecret,
  isGoogleCalendarSecretConfigured,
} from "./secrets";
import {
  GoogleOAuthError,
  getGoogleOAuthConfig,
  refreshGoogleAccessToken,
} from "./oauth";

export class GoogleCalendarServiceError extends Error {
  constructor(
    message: string,
    readonly reauthorizationRequired = false,
    readonly notConfigured = false,
  ) {
    super(message);
    this.name = "GoogleCalendarServiceError";
  }
}

export function hashOAuthState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export async function getGoogleCalendarAccessToken(
  practiceId: string,
  sourceId?: string,
): Promise<string> {
  const connection = await prisma.googleCalendarConnection.findUnique({
    where: { practice_id: practiceId },
  });
  if (!connection) {
    throw new GoogleCalendarServiceError("Es ist kein Google-Kalender verbunden.", false, true);
  }
  if (sourceId && connection.source_id !== sourceId) {
    throw new GoogleCalendarServiceError("Die Google-Verbindung gehört nicht zur aktiven Schichtplanquelle.", false, true);
  }
  if (connection.status !== GoogleCalendarConnectionStatus.CONNECTED) {
    if (connection.status === GoogleCalendarConnectionStatus.REAUTH_REQUIRED) {
      await prisma.practicePlanningSource.updateMany({
        where: { id: connection.source_id, practice_id: practiceId },
        data: {
          connection_status: "REAUTH_REQUIRED",
          last_error: connection.last_error ?? "Die Google-Autorisierung muss erneuert werden.",
        },
      }).catch(() => undefined);
    }
    throw new GoogleCalendarServiceError(
      "Die Google-Autorisierung muss erneuert werden.",
      true,
    );
  }

  const config = getGoogleOAuthConfig();
  if (!config || !isGoogleCalendarSecretConfigured()) {
    throw new GoogleCalendarServiceError("Die Google-Kalenderkonfiguration ist unvollständig.", false, true);
  }

  let refreshToken: string;
  try {
    refreshToken = decryptGoogleCalendarSecret(
      connection.refresh_token_encrypted,
      "refresh-token",
    );
  } catch {
    await prisma.googleCalendarConnection.update({
      where: { id: connection.id },
      data: {
        status: GoogleCalendarConnectionStatus.REAUTH_REQUIRED,
        last_error: "Das gespeicherte Google-Token kann nicht gelesen werden.",
      },
    }).catch(() => undefined);
    await prisma.practicePlanningSource.updateMany({
      where: { id: connection.source_id, practice_id: practiceId },
      data: {
        connection_status: "REAUTH_REQUIRED",
        last_error: "Das gespeicherte Google-Token kann nicht gelesen werden.",
      },
    }).catch(() => undefined);
    throw new GoogleCalendarServiceError(
      "Das gespeicherte Google-Token kann nicht gelesen werden. Bitte autorisieren Sie Google erneut.",
      true,
    );
  }

  try {
    const tokens = await refreshGoogleAccessToken(config, refreshToken);
    if (tokens.refresh_token) {
      await prisma.googleCalendarConnection.update({
        where: { id: connection.id },
        data: {
          refresh_token_encrypted: encryptGoogleCalendarSecret(
            tokens.refresh_token,
            "refresh-token",
          ),
          status: GoogleCalendarConnectionStatus.CONNECTED,
          last_error: null,
        },
      });
      await prisma.practicePlanningSource.updateMany({
        where: { id: connection.source_id, practice_id: practiceId },
        data: { connection_status: "CONNECTED", last_error: null },
      });
    } else if (connection.last_error) {
      await prisma.googleCalendarConnection.update({
        where: { id: connection.id },
        data: { last_error: null },
      });
      await prisma.practicePlanningSource.updateMany({
        where: { id: connection.source_id, practice_id: practiceId },
        data: { connection_status: "CONNECTED", last_error: null },
      });
    }
    return tokens.access_token;
  } catch (error) {
    const needsReauthorization = error instanceof GoogleOAuthError && error.reauthorizationRequired;
    await prisma.googleCalendarConnection.update({
      where: { id: connection.id },
      data: {
        ...(needsReauthorization ? { status: GoogleCalendarConnectionStatus.REAUTH_REQUIRED } : {}),
        last_error: needsReauthorization
          ? "Die Google-Autorisierung ist abgelaufen."
          : "Google Kalender ist vorübergehend nicht erreichbar.",
      },
    });
    await prisma.practicePlanningSource.updateMany({
      where: { id: connection.source_id, practice_id: practiceId },
      data: {
        ...(needsReauthorization ? { connection_status: "REAUTH_REQUIRED" } : {}),
        last_error: needsReauthorization
          ? "Die Google-Autorisierung ist abgelaufen."
          : "Google Kalender ist vorübergehend nicht erreichbar.",
      },
    }).catch(() => undefined);
    throw new GoogleCalendarServiceError(
      needsReauthorization
        ? "Die Google-Autorisierung muss erneuert werden."
        : "Google Kalender ist vorübergehend nicht erreichbar.",
      needsReauthorization,
    );
  }
}