import { createHash } from "crypto";
jest.mock("@/lib/prisma", () => ({
  prisma: {
    practicePlanningSource: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    googleCalendarConnection: {
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    practicePlanningPerson: { findMany: jest.fn() },
    practicePlanningResourceMapping: { findMany: jest.fn() },
  },
}));

import { GoogleCalendarConnectionStatus } from "@prisma/client";
import { prisma as mockedPrisma } from "@/lib/prisma";
import { encryptGoogleCalendarSecret } from "@/lib/googleCalendar/secrets";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import { SAMPLE_PEOPLE } from "@/lib/office/planning/sampleData";

const db = mockedPrisma as unknown as {
  practicePlanningSource: { findFirst: jest.Mock; updateMany: jest.Mock };
  googleCalendarConnection: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  practicePlanningPerson: { findMany: jest.Mock };
  practicePlanningResourceMapping: { findMany: jest.Mock };
};
const testKey = Buffer.alloc(32, 5).toString("base64");

describe("Google-Kalender Planungsdatenquelle", () => {
  const originalEnv = {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI,
    encryptionKey: process.env.GOOGLE_OAUTH_ENCRYPTION_KEY,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    db.practicePlanningSource.updateMany.mockResolvedValue({ count: 1 });
    process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
    process.env.GOOGLE_OAUTH_REDIRECT_URI = "https://patientenpfad.teamwork.contact/api/practice/google-calendar/oauth/callback";
    process.env.GOOGLE_OAUTH_ENCRYPTION_KEY = testKey;
    db.googleCalendarConnection.update.mockResolvedValue({});
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    restoreEnv("GOOGLE_OAUTH_CLIENT_ID", originalEnv.clientId);
    restoreEnv("GOOGLE_OAUTH_CLIENT_SECRET", originalEnv.clientSecret);
    restoreEnv("GOOGLE_OAUTH_REDIRECT_URI", originalEnv.redirectUri);
    restoreEnv("GOOGLE_OAUTH_ENCRYPTION_KEY", originalEnv.encryptionKey);
  });

  it("verwendet Beispieldaten nur solange keine Verbindung existiert", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue(null);

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("demo");
    expect(result.people).toEqual(SAMPLE_PEOPLE);
    expect(result.shifts.length).toBeGreaterThan(0);
  });

  it("liefert echte normalisierte Ereignisse nach erfolgreichem Refresh", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    const connection = {
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
      last_error: null,
    };
    db.googleCalendarConnection.findUnique.mockResolvedValue(connection);
    db.practicePlanningPerson.findMany.mockResolvedValue([{
      id: "person-1",
      name: "Praxis-Team",
      initials: "PT",
      color: "#246b8e",
      position: 0,
    }]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([{
      external_resource_id: "team@example.test",
      time_zone: "Europe/Berlin",
      person_id: "person-1",
    }]);
    const fetchMock = jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: "temporary-access-token",
        expires_in: 3600,
        token_type: "Bearer",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [{
          id: "shift-1",
          summary: "must not be forwarded",
          start: { dateTime: "2026-12-28T08:00:00+01:00" },
          end: { dateTime: "2026-12-28T12:00:00+01:00" },
        }],
      }), { status: 200 }));

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("complete");
    expect(result.provider).toBe("GOOGLE_CALENDAR");
    expect(result.people).toEqual([{
      id: "person-1",
      name: "Praxis-Team",
      initials: "PT",
      color: "#246b8e",
      position: 0,
      accountId: null,
    }]);
    expect(result.shifts).toEqual([{
      id: createHash("sha256").update("source-1:shift-1:").digest("hex"),
      sourceId: "source-1",
      personId: "person-1",
      startAt: "2026-12-28T07:00:00.000Z",
      endAt: "2026-12-28T11:00:00.000Z",
      timeZone: "Europe/Berlin",
      label: null,
      startDate: "2026-12-28",
      startTime: "08:00",
      endDate: "2026-12-28",
      endTime: "12:00",
    }]);
    expect(JSON.stringify(result)).not.toContain("must not be forwarded");
    expect(JSON.stringify(result)).not.toContain("shift-1");
    expect(JSON.stringify(result)).not.toContain("team@example.test");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("zeigt bei erforderlicher Reautorisierung einen Fehler und niemals Demo-Schichten", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      provider: "GOOGLE_CALENDAR",
      connection_status: "REAUTH_REQUIRED",
    });

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("authorization_error");
    expect(result.people).toHaveLength(1);
    expect(result.shifts).toEqual([]);
    expect(result.error).toMatch(/erneuert/);
  });

  it("synchronisiert einen Google-Reautorisierungsstatus in die generische Quelle", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.REAUTH_REQUIRED,
      last_error: "Die Google-Autorisierung ist abgelaufen.",
    });

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("authorization_error");
    expect(db.practicePlanningSource.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "source-1", practice_id: "practice-1" },
      data: expect.objectContaining({ connection_status: "REAUTH_REQUIRED" }),
    }));
  });

  it("unterscheidet einen erfolgreichen Abruf ohne Schichten von einem Fehler", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
      last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([{
      external_resource_id: "team@example.test",
      time_zone: "Europe/Berlin",
      person_id: "person-1",
    }]);
    jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access", expires_in: 3600, token_type: "Bearer" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status: 200 }));

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("empty");
    expect(result.shifts).toEqual([]);
  });

  it("liefert bei unvollständiger Google-Pagination keinen leeren Erfolgszustand", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
      last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([{
      external_resource_id: "team@example.test",
      time_zone: "Europe/Berlin",
      person_id: "person-1",
    }]);
    jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access", expires_in: 3600, token_type: "Bearer" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "repeat" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: "repeat" }), { status: 200 }));

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("incomplete");
    expect(result.shifts).toEqual([]);
    expect(result.error).toMatch(/unvollständig/);
  });

  it("meldet fehlende OAuth-Konfiguration getrennt von einem Abruffehler", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
      last_error: null,
    });
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("not_configured");
    expect(result.error).toMatch(/konfiguration/i);
  });

  it("markiert einen 401 vom Kalender-API-Client für Reautorisierung", async () => {
    db.practicePlanningSource.findFirst.mockResolvedValue({
      id: "source-1",
      practice_id: "practice-1",
      provider: "GOOGLE_CALENDAR",
      is_active: true,
      leading_practice_id: "practice-1",
      connection_status: "CONNECTED",
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1",
      practice_id: "practice-1",
      source_id: "source-1",
      status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
      last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([{
      external_resource_id: "team@example.test",
      time_zone: "Europe/Berlin",
      person_id: "person-1",
    }]);
    jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({
        access_token: "temporary-access-token",
        expires_in: 3600,
        token_type: "Bearer",
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response("{}", { status: 401 }));

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03");

    expect(result.status).toBe("authorization_error");
    expect(db.googleCalendarConnection.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: GoogleCalendarConnectionStatus.REAUTH_REQUIRED }),
    }));
  });
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}