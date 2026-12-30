import { NextRequest, NextResponse } from "next/server";
import {
  GoogleCalendarConnectionStatus,
  PlanningProvider,
  PlanningSourceConnectionStatus,
  PracticeRole,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeRole } from "@/lib/authz";
import {
  fetchGoogleCalendarList,
  GoogleCalendarApiError,
  type GoogleCalendarListItem,
} from "@/lib/googleCalendar/apiClient";
import {
  getGoogleCalendarAccessToken,
  GoogleCalendarServiceError,
} from "@/lib/googleCalendar/planningData";
import { getGoogleOAuthConfig } from "@/lib/googleCalendar/oauth";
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
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }
  const membership = auth.account.memberships.find((entry) => entry.practice_id === practice.id);
  const maySeeCalendarNames = membership?.role === PracticeRole.OWNER;

  try {
    const [connection, source, people, mappings] = await Promise.all([
      prisma.googleCalendarConnection.findUnique({
        where: { practice_id: practice.id },
        select: { source_id: true, status: true, connected_at: true, last_error: true },
      }),
      prisma.practicePlanningSource.findUnique({
        where: {
          practice_id_provider: {
            practice_id: practice.id,
            provider: PlanningProvider.GOOGLE_CALENDAR,
          },
        },
        select: { id: true, is_active: true, connection_status: true, last_error: true },
      }),
      prisma.practicePlanningPerson.findMany({
        where: { practice_id: practice.id },
        orderBy: [{ position: "asc" }, { name: "asc" }],
        select: { id: true, name: true, initials: true, color: true, position: true, archived_at: true },
      }),
      prisma.practicePlanningResourceMapping.findMany({
        where: { practice_id: practice.id, source: { provider: PlanningProvider.GOOGLE_CALENDAR } },
        select: { external_resource_id: true, person_id: true },
      }),
    ]);

    const calendars: GoogleCalendarListItem[] = [];
    let status = source?.connection_status === PlanningSourceConnectionStatus.REAUTH_REQUIRED ||
      connection?.status === GoogleCalendarConnectionStatus.REAUTH_REQUIRED
      ? PlanningSourceConnectionStatus.REAUTH_REQUIRED
      : source?.connection_status ?? connection?.status ?? "NOT_CONNECTED";
    let error = source?.last_error ?? connection?.last_error ?? null;
    if (
      source?.connection_status === PlanningSourceConnectionStatus.CONNECTED &&
      connection?.status === GoogleCalendarConnectionStatus.CONNECTED
    ) {
      try {
        const accessToken = await getGoogleCalendarAccessToken(practice.id, connection.source_id);
        calendars.push(...await fetchGoogleCalendarList(accessToken, fetch, maySeeCalendarNames));
        error = null;
      } catch (caught) {
        const reauthorizationRequired = caught instanceof GoogleCalendarServiceError
          ? caught.reauthorizationRequired
          : caught instanceof GoogleCalendarApiError && caught.reauthorizationRequired;
        if (reauthorizationRequired) {
          status = GoogleCalendarConnectionStatus.REAUTH_REQUIRED;
          error = "Die Google-Autorisierung muss erneuert werden.";
          await prisma.googleCalendarConnection.update({
            where: { practice_id: practice.id },
            data: { status: GoogleCalendarConnectionStatus.REAUTH_REQUIRED, last_error: error },
          }).catch(() => undefined);
          await prisma.practicePlanningSource.updateMany({
            where: { id: source.id, practice_id: practice.id },
            data: {
              connection_status: PlanningSourceConnectionStatus.REAUTH_REQUIRED,
              last_error: error,
            },
          }).catch(() => undefined);
        } else {
          error = caught instanceof GoogleCalendarServiceError || caught instanceof GoogleCalendarApiError
            ? caught.message
            : "Google Kalender konnte nicht geladen werden.";
          await prisma.googleCalendarConnection.update({
            where: { practice_id: practice.id },
            data: { last_error: error },
          }).catch(() => undefined);
          await prisma.practicePlanningSource.updateMany({
            where: { id: source.id, practice_id: practice.id },
            data: { last_error: error },
          }).catch(() => undefined);
        }
      }
    }

    const selectionByCalendar = new Map(
      mappings.map((mapping) => [mapping.external_resource_id, mapping.person_id]),
    );
    const mappedPersonIds = new Set(mappings.flatMap(({ person_id }) => person_id ? [person_id] : []));
    return NextResponse.json({
      ok: true,
      configured: Boolean(getGoogleOAuthConfig() && isGoogleCalendarSecretConfigured()),
      connection: connection
        ? { status, connectedAt: connection.connected_at, lastError: error }
        : null,
      people: people.filter((person) => !person.archived_at || mappedPersonIds.has(person.id)),
      calendars: calendars.map((calendar, index) => ({
        key: encryptGoogleCalendarSecret(calendar.id, "resource-handle"),
        label: maySeeCalendarNames && calendar.summary?.trim() ? calendar.summary : `Google-Kalender ${index + 1}`,
        timeZone: calendar.timeZone,
        personId: selectionByCalendar.get(calendar.id) ?? "",
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Kalendereinstellungen konnten nicht geladen werden." },
      { status: 503 },
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requirePracticeRole(req, WRITE_ROLES);
  if (auth.error) return auth.error;
  const practice = auth.account.current_practice;
  if (!practice) {
    return NextResponse.json({ ok: false, error: "Kein Praxiszugriff." }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  if (!isRecord(body) || !Array.isArray(body.calendars) || body.calendars.length > 100) {
    return NextResponse.json({ ok: false, error: "Ungültige Kalenderauswahl." }, { status: 400 });
  }
  const submittedHandles = body.calendars.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.calendarKey !== "string" || typeof entry.personId !== "string") return [];
    return [{ calendarKey: entry.calendarKey, personId: entry.personId }];
  });
  if (submittedHandles.length !== body.calendars.length || new Set(submittedHandles.map((item) => item.calendarKey)).size !== submittedHandles.length) {
    return NextResponse.json({ ok: false, error: "Kalender müssen eindeutig zugeordnet werden." }, { status: 400 });
  }
  let submitted: { calendarId: string; personId: string }[];
  try {
    submitted = submittedHandles.map((item) => ({
      calendarId: decryptGoogleCalendarSecret(item.calendarKey, "resource-handle"),
      personId: item.personId,
    }));
  } catch {
    return NextResponse.json({ ok: false, error: "Ungültige Kalenderauswahl." }, { status: 400 });
  }
  if (new Set(submitted.map((item) => item.calendarId)).size !== submitted.length) {
    return NextResponse.json({ ok: false, error: "Kalender müssen eindeutig zugeordnet werden." }, { status: 400 });
  }

  try {
    const source = await prisma.practicePlanningSource.findUnique({
      where: {
        practice_id_provider: {
          practice_id: practice.id,
          provider: PlanningProvider.GOOGLE_CALENDAR,
        },
      },
      select: { id: true },
    });
    if (!source) {
      return NextResponse.json({ ok: false, error: "Google-Schichtplanquelle nicht gefunden." }, { status: 409 });
    }
    const accessToken = await getGoogleCalendarAccessToken(practice.id, source.id);
    const remoteCalendars = await fetchGoogleCalendarList(accessToken);
    const remoteById = new Map(remoteCalendars.map((calendar) => [calendar.id, calendar]));
    if (submitted.some((item) => !remoteById.has(item.calendarId))) {
      return NextResponse.json({ ok: false, error: "Ein Kalender gehört nicht zu dieser Google-Verbindung." }, { status: 422 });
    }

    const saveResult = await prisma.$transaction(async (tx) => {
      const [existingMappings, people] = await Promise.all([
        tx.practicePlanningResourceMapping.findMany({ where: { practice_id: practice.id, source_id: source.id }, select: { external_resource_id: true, person_id: true } }),
        tx.practicePlanningPerson.findMany({
          where: { practice_id: practice.id, id: { in: [...new Set(submitted.map((item) => item.personId))] } },
          select: { id: true, archived_at: true },
        }),
      ]);
      const personIds = [...new Set(submitted.map((item) => item.personId))];
      if (people.length !== personIds.length) return "invalid-person";
      const previousByCalendar = new Map(existingMappings.map(({ external_resource_id, person_id }) => [external_resource_id, person_id]));
      if (submitted.some((item) => people.find((person) => person.id === item.personId)?.archived_at &&
        previousByCalendar.get(item.calendarId) !== item.personId)) return "archived-person";
      await tx.practicePlanningResourceMapping.deleteMany({
        where: { practice_id: practice.id, source_id: source.id },
      });
      if (submitted.length > 0) {
        await tx.practicePlanningResourceMapping.createMany({
          data: submitted.map((selection) => {
            const calendar = remoteById.get(selection.calendarId)!;
            return {
              practice_id: practice.id,
              source_id: source.id,
              external_resource_id: calendar.id,
              display_name: "Google-Kalender",
              time_zone: calendar.timeZone,
              person_id: selection.personId,
            };
          }),
        });
      }
      const leading = await tx.practicePlanningSource.findUnique({
        where: { leading_practice_id: practice.id }, select: { provider: true },
      });
      await tx.practicePlanningSource.updateMany({
        where: { id: source.id, practice_id: practice.id },
        data: {
          ...(!leading || leading.provider === PlanningProvider.GOOGLE_CALENDAR ? { is_active: true, leading_practice_id: practice.id } : {}),
          connection_status: PlanningSourceConnectionStatus.CONNECTED,
          last_error: null,
        },
      });
      return "saved";
    }, { isolationLevel: "Serializable" });
    if (saveResult === "invalid-person") return NextResponse.json({ ok: false, error: "Eine Person gehört nicht zu dieser Praxis." }, { status: 422 });
    if (saveResult === "archived-person") return NextResponse.json({ ok: false, error: "Archivierte Planpersonen können nicht neu zugeordnet werden." }, { status: 422 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof GoogleCalendarServiceError || error instanceof GoogleCalendarApiError
      ? error.message
      : "Kalenderzuordnung konnte nicht gespeichert werden.";
    return NextResponse.json({ ok: false, error: message }, { status: 503 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}