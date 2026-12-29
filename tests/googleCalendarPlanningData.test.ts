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
    practicePlanningArea: { findMany: jest.fn() },
    practicePlanningResourceMapping: { findMany: jest.fn() },
  },
}));

import { GoogleCalendarConnectionStatus } from "@prisma/client";
import { prisma as mockedPrisma } from "@/lib/prisma";
import { encryptGoogleCalendarSecret } from "@/lib/googleCalendar/secrets";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import { captureOrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanBaseline";
import { analyzeOrganizationImpact } from "@/lib/office/planning/impactAnalysis";
import { comparePlanningWorkload } from "@/lib/office/planning/workloadComparison";
import { SAMPLE_PEOPLE } from "@/lib/office/planning/sampleData";

const db = mockedPrisma as unknown as {
  practicePlanningSource: { findFirst: jest.Mock; updateMany: jest.Mock };
  googleCalendarConnection: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  practicePlanningPerson: { findMany: jest.Mock };
  practicePlanningArea: { findMany: jest.Mock };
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
      area_memberships: [{ area_id: "area-1" }, { area_id: "area-2" }],
    }]);
    db.practicePlanningArea.findMany.mockResolvedValue([{ id: "area-1", name: "Empfang" }, { id: "area-2", name: "Labor" }]);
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

    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2027-01-03", { includeAreas: true });

    expect(result.status).toBe("complete");
    expect(result.provider).toBe("GOOGLE_CALENDAR");
    expect(db.practicePlanningArea.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { practice_id: "practice-1" } }));
    expect(result.areas).toEqual([{ id: "area-1", name: "Empfang" }, { id: "area-2", name: "Labor" }]);
    expect(result.people).toEqual([{
      id: "person-1",
      name: "Praxis-Team",
      initials: "PT",
      color: "#246b8e",
      position: 0,
      accountId: null,
      areaIds: ["area-1", "area-2"],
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
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1" }]);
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
    expect(result.coverage?.people).toEqual([expect.objectContaining({ personId: "person-1", status: "complete", startAt: "2026-12-27T23:00:00.000Z", endAt: "2027-01-03T23:00:00.000Z" })]);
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
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1" }]);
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

  it.each([
    { withUnmapped: true, sharedPerson: false, statuses: [200, 200], expected: "empty", personStatus: "unknown" },
    { withUnmapped: false, sharedPerson: false, statuses: [200, 403], expected: "incomplete", personStatus: "complete" },
    { withUnmapped: false, sharedPerson: true, statuses: [200, 403], expected: "incomplete", personStatus: "incomplete" },
    { withUnmapped: false, sharedPerson: false, statuses: [403, 403], expected: "error", personStatus: "incomplete" },
  ])("prüft Abdeckung getrennt vom Gesamtabruf: $expected / $personStatus", async ({ withUnmapped, sharedPerson, statuses, expected, personStatus }) => {
    db.practicePlanningSource.findFirst.mockResolvedValue({ id: "source-1", provider: "GOOGLE_CALENDAR", connection_status: "CONNECTED" });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      id: "connection-1", practice_id: "practice-1", source_id: "source-1", status: GoogleCalendarConnectionStatus.CONNECTED,
      refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"),
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1" }, { id: "person-2" }, { id: "person-3" }]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([
      { external_resource_id: "one@example.test", time_zone: "Europe/Berlin", person_id: "person-1" },
      { external_resource_id: "two@example.test", time_zone: "Europe/Berlin", person_id: sharedPerson ? "person-1" : "person-2" },
      ...(withUnmapped ? [{ external_resource_id: "unassigned@example.test", time_zone: "Europe/Berlin", person_id: null }] : []),
    ]);
    const request = jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access", expires_in: 3600, token_type: "Bearer" }), { status: 200 }));
    for (const status of statuses) request.mockResolvedValueOnce(new Response(JSON.stringify({ items: [] }), { status }));
    const result = await getPlanningDataForRange("practice-1", "2026-12-28", "2026-12-28");
    expect(result.status).toBe(expected);
    expect(result.coverage?.people).toEqual([
      expect.objectContaining({ personId: "person-1", status: personStatus }),
      { personId: "person-2", status: sharedPerson ? "unmapped" : withUnmapped ? "unknown" : "incomplete" },
      { personId: "person-3", status: "unmapped" },
    ]);
    expect(request).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(result.coverage)).not.toContain("@example.test");
  });

  it("verhindert einen falschen Wegfall und eine neue Lücke bei numerischem Seitentoken", async () => {
    const day = "2026-12-28";
    const source = { id: "source-1", practice_id: "practice-1", provider: "GOOGLE_CALENDAR", is_active: true,
      leading_practice_id: "practice-1", connection_status: "CONNECTED", connected_at: new Date("2026-12-20T12:00:00.000Z") };
    db.practicePlanningSource.findFirst.mockResolvedValue(source);
    db.googleCalendarConnection.findUnique.mockResolvedValue({ id: "connection-1", practice_id: "practice-1", source_id: source.id,
      status: GoogleCalendarConnectionStatus.CONNECTED, refresh_token_encrypted: encryptGoogleCalendarSecret("refresh-token", "refresh-token"), last_error: null });
    db.practicePlanningPerson.findMany.mockResolvedValue([
      { id: "doctor", name: "Dana", initials: "D", color: "#224466", position: 0 },
      { id: "desk-person", name: "Alex", initials: "A", color: "#446622", position: 1 },
    ]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([
      { external_resource_id: "doctor-calendar", time_zone: "Europe/Berlin", person_id: "doctor" },
      { external_resource_id: "desk-calendar", time_zone: "Europe/Berlin", person_id: "desk-person" },
    ]);
    const event = (id: string) => ({ id, start: { dateTime: `${day}T08:00:00+01:00` }, end: { dateTime: `${day}T12:00:00+01:00` } });
    const fetcher = jest.spyOn(global, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access", expires_in: 3600, token_type: "Bearer" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [event("doctor-original")] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [event("desk-original")] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "access", expires_in: 3600, token_type: "Bearer" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [event("doctor-current")] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ items: [], nextPageToken: 42 }), { status: 200 }));

    const captured = await captureOrganizationPlanWorkloadBaseline("practice-1", day, day);
    expect(captured.baseline?.baselineVersion).toBe(2);
    const current = await getPlanningDataForRange("practice-1", day, day);
    expect(current.status).toBe("incomplete");
    expect(current.coverage?.people).toEqual([
      expect.objectContaining({ personId: "doctor", status: "complete" }),
      expect.objectContaining({ personId: "desk-person", status: "incomplete" }),
    ]);

    const comparison = comparePlanningWorkload(captured.baseline!, current, captured.baseline!.period, ["doctor", "desk-person"]);
    expect(comparison).toMatchObject({ removed: [], added: [], people: [{ personId: "desk-person", limitation: "incomplete" }] });
    expect(comparison.work?.before.intervals).toEqual([{ personId: "doctor", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T11:00:00.000Z" }]);
    expect(comparison.work?.after.intervals).toEqual(comparison.work?.before.intervals);

    const organization = {
      people: [{ id: "doctor", name: "Dana" }, { id: "desk-person", name: "Alex" }], rules: [{ id: "desk-rule",
        referenceLabels: { trigger: "Ärzteteam", target: "Anmeldung" }, definition: { type: "minimum_count" as const,
          trigger: { kind: "group" as const, id: "doctor-group" }, triggerCount: 1,
          target: { kind: "group" as const, id: "desk-group" }, requiredCount: 1, startMinuteOfDay: 480, endMinuteOfDay: 720 } }],
      taskProfiles: [], plan: { snapshotVersion: 2 as const, ungroupedFunctions: [], groups: [
        { id: "doctor-group", sourceGroupId: null, date: day, name: "Ärzteteam", sortOrder: 0, startMinuteOfDay: 480, endMinuteOfDay: 720,
          areaIds: [], personIds: ["doctor"], note: "", content: [], functions: [] },
        { id: "desk-group", sourceGroupId: null, date: day, name: "Anmeldung", sortOrder: 1, startMinuteOfDay: 480, endMinuteOfDay: 720,
          areaIds: [], personIds: ["desk-person"], note: "", content: [], functions: [] },
      ] },
    };
    const impact = analyzeOrganizationImpact({ startDate: day, endDate: day, timeZone: "Europe/Berlin",
      before: { ...organization, work: comparison.work!.before }, after: { ...organization, work: comparison.work!.after } });
    expect(impact.findings).not.toContainEqual(expect.objectContaining({ key: "rule:desk-rule", change: "new", status: "gap" }));
    expect(fetcher).toHaveBeenCalledTimes(6);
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
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1" }]);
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