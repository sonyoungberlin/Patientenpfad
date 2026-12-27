import { createHash } from "crypto";
import { addDays, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";
import type { NormalizedPlanningShift } from "@/lib/office/planning/provider";

const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
const MAX_PAGES = 20;

export type GoogleCalendarListItem = {
  id: string;
  summary: string | null;
  timeZone: string | null;
};

export class GoogleCalendarApiError extends Error {
  constructor(
    message: string,
    readonly reauthorizationRequired = false,
    readonly incomplete = false,
  ) {
    super(message);
    this.name = "GoogleCalendarApiError";
  }
}

type GoogleCalendarEvent = {
  id?: string;
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string };
  status?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string };
  end?: { date?: string; dateTime?: string; timeZone?: string };
};

export type GoogleCalendarShiftRequest = {
  accessToken: string;
  practiceId: string;
  sourceId: string;
  calendarId: string;
  personId: string;
  timeZone: string | null;
  startDate: string;
  endDate: string;
};

export async function fetchGoogleCalendarList(
  accessToken: string,
  fetcher: typeof fetch = fetch,
  includeSummary = false,
): Promise<GoogleCalendarListItem[]> {
  const calendars: GoogleCalendarListItem[] = [];
  const pageTokens = new Set<string>();
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${CALENDAR_API}/users/me/calendarList`);
    url.searchParams.set("maxResults", "250");
    url.searchParams.set("showDeleted", "false");
    url.searchParams.set("fields", `items(id,${includeSummary ? "summary," : ""}timeZone),nextPageToken`);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await fetchGoogleJson(accessToken, url, fetcher);
    if (Array.isArray(data.items)) {
      for (const item of data.items) {
        if (!isRecord(item) || typeof item.id !== "string") continue;
        calendars.push({
          id: item.id,
          summary: includeSummary && typeof item.summary === "string" ? item.summary : null,
          timeZone: typeof item.timeZone === "string" ? item.timeZone : null,
        });
      }
    }
    if (typeof data.nextPageToken !== "string") return calendars;
    if (pageTokens.has(data.nextPageToken)) break;
    pageTokens.add(data.nextPageToken);
    pageToken = data.nextPageToken;
  }

  throw new GoogleCalendarApiError("Die Google-Kalenderliste ist zu umfangreich.");
}

export function googleCalendarQueryWindow(request: Pick<GoogleCalendarShiftRequest, "startDate" | "endDate" | "timeZone">) {
  const timeZone = getValidTimeZone(request.timeZone ?? PLANNING_TIME_ZONE);
  return { startAt: zonedDateToUtc(request.startDate, timeZone).toISOString(), endAt: zonedDateToUtc(addDays(request.endDate, 1), timeZone).toISOString() };
}

export async function fetchGoogleCalendarShifts(
  request: GoogleCalendarShiftRequest,
  fetcher: typeof fetch = fetch,
): Promise<NormalizedPlanningShift[]> {
  const timeZone = getValidTimeZone(request.timeZone ?? PLANNING_TIME_ZONE);
  const { startAt: timeMin, endAt: timeMax } = googleCalendarQueryWindow(request);
  const shifts: NormalizedPlanningShift[] = [];
  const pageTokens = new Set<string>();
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(`${CALENDAR_API}/calendars/${encodeURIComponent(request.calendarId)}/events`);
    url.searchParams.set("timeMin", timeMin);
    url.searchParams.set("timeMax", timeMax);
    url.searchParams.set("singleEvents", "true");
    url.searchParams.set("orderBy", "startTime");
    url.searchParams.set("maxResults", "2500");
    url.searchParams.set("timeZone", timeZone);
    url.searchParams.set(
      "fields",
      "items(id,recurringEventId,originalStartTime(date,dateTime),status,start(date,dateTime,timeZone),end(date,dateTime,timeZone)),nextPageToken",
    );
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const data = await fetchGoogleJson(request.accessToken, url, fetcher);

    if (data.items !== undefined && !Array.isArray(data.items)) {
      throw new GoogleCalendarApiError("Google Kalender lieferte keine auswertbare Ereignisliste.", false, true);
    }
    if (Array.isArray(data.items)) {
      for (const item of data.items) {
        if (!isRecord(item)) throw new GoogleCalendarApiError("Google Kalender lieferte einen ungültigen Eintrag.", false, true);
        const shift = toPlanningShift(item as GoogleCalendarEvent, request, timeZone);
        if (shift) shifts.push(shift);
      }
    }
    if (!Object.prototype.hasOwnProperty.call(data, "nextPageToken")) return shifts;
    if (typeof data.nextPageToken !== "string" || data.nextPageToken.trim().length === 0) {
      throw new GoogleCalendarApiError("Google Kalender lieferte ein ungültiges Seitentoken.", false, true);
    }
    if (pageTokens.has(data.nextPageToken)) {
      throw new GoogleCalendarApiError("Google Kalender lieferte eine unvollständige Seitenfolge.", false, true);
    }
    pageTokens.add(data.nextPageToken);
    pageToken = data.nextPageToken;
  }

  throw new GoogleCalendarApiError("Der Google-Kalender enthält zu viele Einträge im Zeitraum.", false, true);
}

async function fetchGoogleJson(
  accessToken: string,
  url: URL,
  fetcher: typeof fetch,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: { authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleCalendarApiError("Google Kalender ist vorübergehend nicht erreichbar.");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      throw new GoogleCalendarApiError(
        "Die Google-Autorisierung muss erneuert werden.",
        true,
      );
    }
    if (response.status === 429 || response.status >= 500) {
      throw new GoogleCalendarApiError("Google Kalender ist vorübergehend nicht verfügbar.");
    }
    throw new GoogleCalendarApiError("Google Kalender konnte nicht gelesen werden.");
  }
  if (!isRecord(payload)) {
    throw new GoogleCalendarApiError("Google Kalender hat eine ungültige Antwort geliefert.");
  }
  return payload;
}

function toPlanningShift(
  event: GoogleCalendarEvent,
  request: GoogleCalendarShiftRequest,
  timeZone: string,
): NormalizedPlanningShift | null {
  if (event.status === "cancelled") return null;
  if (!event.start || !event.end) {
    throw new GoogleCalendarApiError("Ein Kalendereintrag enthält keine vollständige Zeitangabe.", false, true);
  }
  const shiftTimeZone = event.start.timeZone
    ? getValidTimeZone(event.start.timeZone)
    : timeZone;
  const startAt = toInstant(event.start, shiftTimeZone);
  const endAt = toInstant(event.end, shiftTimeZone);
  if (!startAt || !endAt || Date.parse(startAt) >= Date.parse(endAt)) {
    throw new GoogleCalendarApiError("Ein Kalendereintrag enthält eine ungültige Zeitangabe.", false, true);
  }
  const recurring = typeof event.recurringEventId === "string";

  return {
    practiceId: request.practiceId,
    sourceId: request.sourceId,
    personId: request.personId,
    startAt,
    endAt,
    timeZone: shiftTimeZone,
    label: null,
    externalRef: event.recurringEventId ?? event.id ?? null,
    occurrenceKey: recurring
      ? event.originalStartTime?.dateTime ?? event.originalStartTime?.date ?? startAt
      : null,
  };
}

function toInstant(
  value: { date?: string; dateTime?: string },
  timeZone: string,
): string | null {
  if (value.date) {
    if (!isDateKey(value.date)) return null;
    return zonedDateToUtc(value.date, timeZone).toISOString();
  }
  if (!value.dateTime || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value.dateTime)) return null;
  const instant = new Date(value.dateTime);
  if (!Number.isFinite(instant.getTime())) return null;
  return instant.toISOString();
}

function zonedDateToUtc(dateKey: string, timeZone: string): Date {
  if (!isDateKey(dateKey)) {
    throw new GoogleCalendarApiError("Ungültiger Datumsbereich.");
  }
  const [year, month, day] = dateKey.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let guess = target;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const fields = Object.fromEntries(
      formatter.formatToParts(new Date(guess)).map(({ type, value }) => [type, value]),
    );
    const observed = Date.UTC(
      Number(fields.year),
      Number(fields.month) - 1,
      Number(fields.day),
      Number(fields.hour),
      Number(fields.minute),
      Number(fields.second),
    );
    const correction = target - observed;
    guess += correction;
    if (correction === 0) break;
  }
  return new Date(guess);
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getValidTimeZone(value: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    throw new GoogleCalendarApiError("Der Kalender enthält eine ungültige Zeitzone.");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}