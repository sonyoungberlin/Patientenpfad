import {
  fetchGoogleCalendarList,
  fetchGoogleCalendarShifts,
} from "@/lib/googleCalendar/apiClient";
import {
  createGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  getGoogleOAuthConfig,
  GOOGLE_CALENDAR_SCOPES,
} from "@/lib/googleCalendar/oauth";

const config = {
  clientId: "client-id",
  clientSecret: "client-secret",
  redirectUri: "https://patientenpfad.teamwork.contact/api/practice/google-calendar/oauth/callback",
};
const testEnv = (values: Record<string, string>) => ({
  ...values,
  NODE_ENV: "test",
}) as NodeJS.ProcessEnv;

describe("Google-Kalender OAuth und Read-only-API", () => {
  it("fordert nur die beiden freigegebenen Read-only-Scopes und PKCE an", () => {
    const url = new URL(createGoogleAuthorizationUrl(config, "state", "challenge"));

    expect(url.searchParams.get("scope")?.split(" ")).toEqual(GOOGLE_CALENDAR_SCOPES);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
  });

  it("akzeptiert nur HTTPS-Redirects mit dem registrierten Callback-Pfad", () => {
    expect(getGoogleOAuthConfig(testEnv({
      GOOGLE_OAUTH_CLIENT_ID: "id",
      GOOGLE_OAUTH_CLIENT_SECRET: "secret",
      GOOGLE_OAUTH_REDIRECT_URI: config.redirectUri,
    }))).toEqual({
      clientId: "id",
      clientSecret: "secret",
      redirectUri: config.redirectUri,
    });
    expect(getGoogleOAuthConfig(testEnv({
      GOOGLE_OAUTH_CLIENT_ID: "id",
      GOOGLE_OAUTH_CLIENT_SECRET: "secret",
      GOOGLE_OAUTH_REDIRECT_URI: "https://example.test/callback",
    }))).toBeNull();
  });

  it("tauscht den Code mit Verifier aus und klassifiziert invalid_grant", async () => {
    const fetcher = jest.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      access_token: "access",
      expires_in: 3600,
      refresh_token: "refresh",
      token_type: "Bearer",
    }), { status: 200 }));
    await expect(exchangeGoogleAuthorizationCode(config, "code", "verifier", fetcher))
      .resolves.toMatchObject({ access_token: "access", refresh_token: "refresh" });
    expect(String(fetcher.mock.calls[0][1].body)).toContain("code_verifier=verifier");

    const rejected = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      error: "invalid_grant",
    }), { status: 400 }));
    await expect(exchangeGoogleAuthorizationCode(config, "code", "verifier", rejected))
      .rejects.toMatchObject({ reauthorizationRequired: true });
  });

  it("liest Kalenderlisten paginiert ohne Namen, sofern sie nicht ausdrücklich angefordert werden", async () => {
    const fetcher = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [{ id: "one", summary: "Patientenname: Anna Beispiel", timeZone: "Europe/Berlin" }],
        nextPageToken: "next",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [{ id: "two", summary: "Praxis" }],
      }), { status: 200 }));

    await expect(fetchGoogleCalendarList("access", fetcher)).resolves.toEqual([
      { id: "one", summary: null, timeZone: "Europe/Berlin" },
      { id: "two", summary: null, timeZone: null },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[1][0])).toContain("pageToken=next");
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get("fields"))
      .toBe("items(id,timeZone),nextPageToken");
  });

  it("fordert Kalendernamen nur bei expliziter OWNER-Vorschau an", async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [{ id: "one", summary: "Teamplan intern", timeZone: "Europe/Berlin" }],
    }), { status: 200 }));

    await expect(fetchGoogleCalendarList("access", fetcher, true)).resolves.toEqual([
      { id: "one", summary: "Teamplan intern", timeZone: "Europe/Berlin" },
    ]);
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get("fields"))
      .toBe("items(id,summary,timeZone),nextPageToken");
  });

  it("normalisiert DST, ganztägige und mehrseitige Ereignisse ohne Titel", async () => {
    const fetcher = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [
          {
            id: "dst",
            summary: "sensitive event title",
            description: "patient medical details",
            attendees: [{ email: "patient@example.test", displayName: "Patient Name" }],
            start: { dateTime: "2026-03-29T01:30:00Z" },
            end: { dateTime: "2026-03-29T02:30:00Z" },
          },
          {
            id: "cancelled",
            status: "cancelled",
            start: { dateTime: "2026-03-29T03:00:00+02:00" },
            end: { dateTime: "2026-03-29T04:00:00+02:00" },
          },
        ],
        nextPageToken: "next",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [{
          id: "all-day",
          summary: "also private",
          start: { date: "2026-03-30" },
          end: { date: "2026-03-31" },
        }],
      }), { status: 200 }));

    const shifts = await fetchGoogleCalendarShifts({
      accessToken: "access",
      practiceId: "practice-1",
      sourceId: "source-1",
      calendarId: "team@example.test",
      personId: "person-1",
      timeZone: "Europe/Berlin",
      startDate: "2026-03-29",
      endDate: "2026-03-30",
    }, fetcher);

    expect(shifts).toEqual([
      {
        practiceId: "practice-1",
        sourceId: "source-1",
        personId: "person-1",
        startAt: "2026-03-29T01:30:00.000Z",
        endAt: "2026-03-29T02:30:00.000Z",
        timeZone: "Europe/Berlin",
        label: null,
        externalRef: "dst",
        occurrenceKey: null,
      },
      {
        practiceId: "practice-1",
        sourceId: "source-1",
        personId: "person-1",
        startAt: "2026-03-29T22:00:00.000Z",
        endAt: "2026-03-30T22:00:00.000Z",
        timeZone: "Europe/Berlin",
        label: null,
        externalRef: "all-day",
        occurrenceKey: null,
      },
    ]);
    const firstUrl = new URL(String(fetcher.mock.calls[0][0]));
    const requestedFields = firstUrl.searchParams.get("fields") ?? "";
    expect(requestedFields).toContain("start(date,dateTime,timeZone)");
    expect(requestedFields).not.toMatch(/summary|description|attendees|location|organizer/);
    expect(firstUrl.searchParams.get("timeMin")).toBe("2026-03-28T23:00:00.000Z");
    expect(firstUrl.searchParams.get("timeMax")).toBe("2026-03-30T22:00:00.000Z");
    expect(JSON.stringify(shifts)).not.toContain("sensitive event title");
    expect(JSON.stringify(shifts)).not.toContain("patient medical details");
    expect(JSON.stringify(shifts)).not.toContain("patient@example.test");
    expect(shifts.every((shift) => shift.label === null)).toBe(true);
  });

  it("bewahrt Occurrence-Identität und UTC-Eindeutigkeit bei Zeitumstellungen", async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [
        {
          recurringEventId: "series-1",
          id: "series-1-first-instance",
          originalStartTime: { dateTime: "2026-10-25T02:30:00+02:00" },
          start: { dateTime: "2026-10-25T02:30:00+02:00" },
          end: { dateTime: "2026-10-25T03:00:00+01:00" },
        },
        {
          recurringEventId: "series-1",
          id: "series-1-second-instance",
          originalStartTime: { dateTime: "2026-10-25T02:30:00+01:00" },
          start: { dateTime: "2026-10-25T02:30:00+01:00" },
          end: { dateTime: "2026-10-25T03:00:00+01:00" },
        },
        {
          start: { dateTime: "2026-10-25T05:00:00+01:00" },
          end: { dateTime: "2026-10-25T06:00:00+01:00" },
        },
      ],
    }), { status: 200 }));

    const shifts = await fetchGoogleCalendarShifts({
      accessToken: "access",
      practiceId: "practice-1",
      sourceId: "source-1",
      calendarId: "team@example.test",
      personId: "person-1",
      timeZone: "Europe/Berlin",
      startDate: "2026-10-25",
      endDate: "2026-10-25",
    }, fetcher);

    expect(shifts.map(({ startAt, externalRef, occurrenceKey }) => ({ startAt, externalRef, occurrenceKey }))).toEqual([
      {
        startAt: "2026-10-25T00:30:00.000Z",
        externalRef: "series-1",
        occurrenceKey: "2026-10-25T02:30:00+02:00",
      },
      {
        startAt: "2026-10-25T01:30:00.000Z",
        externalRef: "series-1",
        occurrenceKey: "2026-10-25T02:30:00+01:00",
      },
      { startAt: "2026-10-25T04:00:00.000Z", externalRef: null, occurrenceKey: null },
    ]);
  });

  it("verwendet die Ereigniszeitzone für die Schicht und die Ressourcenzone für den Abfragebereich", async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [{
        id: "london-shift",
        start: { dateTime: "2026-06-01T08:00:00+01:00", timeZone: "Europe/London" },
        end: { dateTime: "2026-06-01T12:00:00+01:00", timeZone: "Europe/London" },
      }],
    }), { status: 200 }));

    const shifts = await fetchGoogleCalendarShifts({
      accessToken: "access",
      practiceId: "practice-1",
      sourceId: "source-1",
      calendarId: "team@example.test",
      personId: "person-1",
      timeZone: "Europe/Berlin",
      startDate: "2026-06-01",
      endDate: "2026-06-01",
    }, fetcher);

    expect(shifts[0]).toMatchObject({
      startAt: "2026-06-01T07:00:00.000Z",
      endAt: "2026-06-01T11:00:00.000Z",
      timeZone: "Europe/London",
    });
    expect(new URL(String(fetcher.mock.calls[0][0])).searchParams.get("timeMin"))
      .toBe("2026-05-31T22:00:00.000Z");
  });

  it("kennzeichnet wiederholte Seiten-Token als unvollständigen Abruf", async () => {
    const fetcher = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "repeat" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "repeat" }), { status: 200 }));

    await expect(fetchGoogleCalendarShifts({
      accessToken: "access",
      practiceId: "practice-1",
      sourceId: "source-1",
      calendarId: "team@example.test",
      personId: "person-1",
      timeZone: "Europe/Berlin",
      startDate: "2026-10-25",
      endDate: "2026-10-25",
    }, fetcher)).rejects.toMatchObject({ incomplete: true });
  });

  it.each([{ items: [] }, {}])("akzeptiert einen gültig leeren Abschluss mit optionaler Antwortstruktur %#", async (body) => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
    await expect(fetchGoogleCalendarShifts({
      accessToken: "access", practiceId: "practice-1", sourceId: "source-1", calendarId: "calendar-1",
      personId: "person-1", timeZone: "Europe/Berlin", startDate: "2026-10-25", endDate: "2026-10-25",
    }, fetcher)).resolves.toEqual([]);
  });

  it.each([42, null, "", "   ", {}, []])("rejects an invalid present page token: %p", async (nextPageToken) => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], nextPageToken }), { status: 200 }));
    await expect(fetchGoogleCalendarShifts({
      accessToken: "access", practiceId: "practice-1", sourceId: "source-1", calendarId: "calendar-1",
      personId: "person-1", timeZone: "Europe/Berlin", startDate: "2026-10-25", endDate: "2026-10-25",
    }, fetcher)).rejects.toMatchObject({ incomplete: true });
  });

  it.each([null, "invalid", 7])("rejects a malformed items field: %p", async (items) => {
    const fetcher = jest.fn().mockResolvedValue(new Response(JSON.stringify({ items }), { status: 200 }));
    await expect(fetchGoogleCalendarShifts({
      accessToken: "access", practiceId: "practice-1", sourceId: "source-1", calendarId: "calendar-1",
      personId: "person-1", timeZone: "Europe/Berlin", startDate: "2026-10-25", endDate: "2026-10-25",
    }, fetcher)).rejects.toMatchObject({ incomplete: true });
  });

  it("rejects invalid page structure and failed later-page requests", async () => {
    const request = { accessToken: "access", practiceId: "practice-1", sourceId: "source-1", calendarId: "calendar-1",
      personId: "person-1", timeZone: "Europe/Berlin", startDate: "2026-10-25", endDate: "2026-10-25" };
    const malformedPage = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "next" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: "not-an-array" }), { status: 200 }));
    await expect(fetchGoogleCalendarShifts(request, malformedPage)).rejects.toMatchObject({ incomplete: true });
    const failedPage = jest.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "next" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("{}", { status: 503 }));
    await expect(fetchGoogleCalendarShifts(request, failedPage)).rejects.toThrow("vorübergehend nicht verfügbar");
  });

  it("fordert bei nicht autorisierten API-Antworten eine neue Autorisierung", async () => {
    const fetcher = jest.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    await expect(fetchGoogleCalendarList("access", fetcher))
      .rejects.toMatchObject({ reauthorizationRequired: true });
  });

  it.each([429, 503])("behandelt Google-Status %s als vorübergehenden Fehler", async (status) => {
    const fetcher = jest.fn().mockResolvedValue(new Response("{}", { status }));
    await expect(fetchGoogleCalendarList("access", fetcher))
      .rejects.toThrow("vorübergehend nicht verfügbar");
  });
});