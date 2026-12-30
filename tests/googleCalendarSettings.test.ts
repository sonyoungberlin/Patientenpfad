jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));

jest.mock("@/lib/prisma", () => {
  const store: Record<string, unknown> = {};
  Object.assign(store, {
    $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(store)),
    practicePlanningSource: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    practicePlanningPerson: { findMany: jest.fn() },
    googleCalendarConnection: { findUnique: jest.fn() },
    practicePlanningResourceMapping: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
  });
  return { prisma: store };
});

jest.mock("@/lib/googleCalendar/planningData", () => ({
  getGoogleCalendarAccessToken: jest.fn(),
  GoogleCalendarServiceError: class GoogleCalendarServiceError extends Error {},
}));

jest.mock("@/lib/googleCalendar/apiClient", () => ({
  fetchGoogleCalendarList: jest.fn(),
  GoogleCalendarApiError: class GoogleCalendarApiError extends Error {},
}));

import { NextRequest } from "next/server";
import { PracticeRole } from "@prisma/client";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fetchGoogleCalendarList } from "@/lib/googleCalendar/apiClient";
import { getGoogleCalendarAccessToken } from "@/lib/googleCalendar/planningData";
import { encryptGoogleCalendarSecret } from "@/lib/googleCalendar/secrets";
import { GET, PUT } from "@/app/api/practice/google-calendar/settings/route";

const authMock = requirePracticeRole as jest.Mock;
const tokenMock = getGoogleCalendarAccessToken as jest.Mock;
const calendarsMock = fetchGoogleCalendarList as jest.Mock;
const db = prisma as unknown as {
  $transaction: jest.Mock;
  practicePlanningSource: { findUnique: jest.Mock; updateMany: jest.Mock };
  practicePlanningPerson: { findMany: jest.Mock };
  googleCalendarConnection: { findUnique: jest.Mock };
  practicePlanningResourceMapping: { findMany: jest.Mock; deleteMany: jest.Mock; createMany: jest.Mock };
};
const originalEncryptionKey = process.env.GOOGLE_OAUTH_ENCRYPTION_KEY;

function request(body: unknown): NextRequest {
  return new NextRequest("https://patientenpfad.teamwork.contact/api/practice/google-calendar/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Google-Kalender-Einstellungen mit generischen Ressourcenmappings", () => {
  beforeAll(() => {
    process.env.GOOGLE_OAUTH_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  });

  afterAll(() => {
    if (originalEncryptionKey === undefined) delete process.env.GOOGLE_OAUTH_ENCRYPTION_KEY;
    else process.env.GOOGLE_OAUTH_ENCRYPTION_KEY = originalEncryptionKey;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    authMock.mockResolvedValue({
      account: { current_practice: { id: "practice-1" }, memberships: [{ practice_id: "practice-1", role: PracticeRole.OWNER }] },
      error: null,
    });
    tokenMock.mockResolvedValue("access-token");
    calendarsMock.mockResolvedValue([{
      id: "calendar-1",
      summary: "Patientenname: Anna Beispiel",
      timeZone: "Europe/Berlin",
    }]);
    db.practicePlanningSource.findUnique.mockReset().mockImplementation(({ where }) => Promise.resolve(where.leading_practice_id ? null : { id: "source-1" }));
    db.practicePlanningSource.updateMany.mockResolvedValue({ count: 1 });
    db.practicePlanningResourceMapping.deleteMany.mockResolvedValue({ count: 0 });
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.createMany.mockResolvedValue({ count: 1 });
  });

  it("weist eine Planperson aus einer anderen Praxis vor dem Speichern ab", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([]);

    const response = await PUT(request({
      calendars: [{
        calendarKey: encryptGoogleCalendarSecret("calendar-1", "resource-handle"),
        personId: "person-from-other-practice",
      }],
    }));

    expect(response.status).toBe(422);
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  });

  it("speichert eine gültige Zuordnung als generische praxisgebundene Ressource", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1", archived_at: null }]);

    const response = await PUT(request({
      calendars: [{
        calendarKey: encryptGoogleCalendarSecret("calendar-1", "resource-handle"),
        personId: "person-1",
      }],
    }));

    expect(response.status).toBe(200);
    expect(tokenMock).toHaveBeenCalledWith("practice-1", "source-1");
    expect(db.practicePlanningResourceMapping.createMany).toHaveBeenCalledWith({
      data: [{
        practice_id: "practice-1",
        source_id: "source-1",
        external_resource_id: "calendar-1",
        display_name: "Google-Kalender",
        time_zone: "Europe/Berlin",
        person_id: "person-1",
      }],
    });
    expect(db.practicePlanningSource.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "source-1", practice_id: "practice-1" },
      data: expect.objectContaining({ leading_practice_id: "practice-1", is_active: true }),
    }));
  });

  it("weist neue Zuordnungen zu archivierten Planpersonen zurück", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-archived", archived_at: new Date() }]);
    const response = await PUT(request({ calendars: [{ calendarKey: encryptGoogleCalendarSecret("calendar-1", "resource-handle"), personId: "person-archived" }] }));
    expect(response.status).toBe(422);
    expect(db.practicePlanningResourceMapping.deleteMany).not.toHaveBeenCalled();
    expect(db.practicePlanningResourceMapping.createMany).not.toHaveBeenCalled();
  });

  it("behält eine bestehende Zuordnung zu einer inzwischen archivierten Planperson bei", async () => {
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-archived", archived_at: new Date() }]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([{ external_resource_id: "calendar-1", person_id: "person-archived" }]);
    const response = await PUT(request({ calendars: [{ calendarKey: encryptGoogleCalendarSecret("calendar-1", "resource-handle"), personId: "person-archived" }] }));
    expect(response.status).toBe(200);
    expect(db.practicePlanningResourceMapping.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({
      external_resource_id: "calendar-1", person_id: "person-archived",
    })] });
  });

  it("speichert Google-Zuordnungen, ohne TimeMonkey als führende Quelle abzulösen", async () => {
    db.practicePlanningSource.findUnique.mockResolvedValueOnce({ id: "source-1" }).mockResolvedValueOnce({ provider: "TIMEMONKEY" });
    db.practicePlanningPerson.findMany.mockResolvedValue([{ id: "person-1", archived_at: null }]);
    const response = await PUT(request({ calendars: [{ calendarKey: encryptGoogleCalendarSecret("calendar-1", "resource-handle"), personId: "person-1" }] }));
    expect(response.status).toBe(200);
    expect(db.practicePlanningResourceMapping.createMany).toHaveBeenCalled();
    expect(db.practicePlanningSource.updateMany).toHaveBeenCalledTimes(1);
    expect(db.practicePlanningSource.updateMany.mock.calls[0][0].data).not.toHaveProperty("leading_practice_id");
  });

  it("zeigt dem OWNER den Kalendernamen nur vorübergehend und liefert einen verschlüsselten Schlüssel", async () => {
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      source_id: "source-1",
      status: "CONNECTED",
      connected_at: new Date("2026-12-25T00:00:00.000Z"),
      last_error: null,
    });
    db.practicePlanningSource.findUnique.mockResolvedValue({
      id: "source-1",
      is_active: true,
      connection_status: "CONNECTED",
      last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([]);

    const response = await GET(new NextRequest(
      "https://patientenpfad.teamwork.contact/api/practice/google-calendar/settings",
    ));
    const payload = await response.json();

    expect(payload.calendars[0]).toMatchObject({
      label: "Patientenname: Anna Beispiel",
      timeZone: "Europe/Berlin",
      personId: "",
    });
    expect(payload.calendars[0].key).not.toContain("calendar-1");
    expect(payload.calendars[0]).not.toHaveProperty("summary");
    expect(db.practicePlanningResourceMapping.createMany).not.toHaveBeenCalled();
    expect(calendarsMock).toHaveBeenCalledWith("access-token", fetch, true);
  });

  it("liefert ADMINs weiterhin ausschließlich neutrale Kalenderlabels", async () => {
    authMock.mockResolvedValueOnce({
      account: { current_practice: { id: "practice-1" }, memberships: [{ practice_id: "practice-1", role: PracticeRole.ADMIN }] },
      error: null,
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      source_id: "source-1", status: "CONNECTED", connected_at: new Date(), last_error: null,
    });
    db.practicePlanningSource.findUnique.mockResolvedValue({
      id: "source-1", is_active: true, connection_status: "CONNECTED", last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([]);

    const response = await GET(new NextRequest("https://patientenpfad.teamwork.contact/api/practice/google-calendar/settings"));
    const payload = await response.json();

    expect(payload.calendars[0].label).toBe("Google-Kalender 1");
    expect(JSON.stringify(payload)).not.toContain("Patientenname: Anna Beispiel");
    expect(calendarsMock).toHaveBeenCalledWith("access-token", fetch, false);
  });

  it("zeigt Reautorisierung an, wenn Credential und Quellenstatus voneinander abweichen", async () => {
    db.googleCalendarConnection.findUnique.mockResolvedValue({
      source_id: "source-1",
      status: "REAUTH_REQUIRED",
      connected_at: new Date("2026-12-25T00:00:00.000Z"),
      last_error: "Die Google-Autorisierung ist abgelaufen.",
    });
    db.practicePlanningSource.findUnique.mockResolvedValue({
      id: "source-1",
      is_active: true,
      connection_status: "CONNECTED",
      last_error: null,
    });
    db.practicePlanningPerson.findMany.mockResolvedValue([]);
    db.practicePlanningResourceMapping.findMany.mockResolvedValue([]);

    const response = await GET(new NextRequest(
      "https://patientenpfad.teamwork.contact/api/practice/google-calendar/settings",
    ));
    const payload = await response.json();

    expect(payload.connection.status).toBe("REAUTH_REQUIRED");
  });
});