jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));

jest.mock("@/lib/prisma", () => {
  const store: Record<string, unknown> = {};
  Object.assign(store, {
    $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(store)),
    googleCalendarConnection: {
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
    googleCalendarOAuthTransaction: { deleteMany: jest.fn() },
    practicePlanningSource: { updateMany: jest.fn() },
    practicePlanningResourceMapping: { deleteMany: jest.fn() },
  });
  return { prisma: store };
});

import { NextRequest } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { DELETE } from "@/app/api/practice/google-calendar/connection/route";

const authMock = requirePracticeRole as jest.Mock;
const db = prisma as unknown as {
  googleCalendarConnection: { findUnique: jest.Mock; deleteMany: jest.Mock };
  googleCalendarOAuthTransaction: { deleteMany: jest.Mock };
  practicePlanningSource: { updateMany: jest.Mock };
  practicePlanningResourceMapping: { deleteMany: jest.Mock };
};

describe("Google-Verbindung trennen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authMock.mockResolvedValue({
      account: { current_practice: { id: "practice-1" } },
      error: null,
    });
    db.googleCalendarConnection.findUnique.mockResolvedValue(null);
    db.googleCalendarConnection.deleteMany.mockResolvedValue({ count: 0 });
    db.googleCalendarOAuthTransaction.deleteMany.mockResolvedValue({ count: 0 });
    db.practicePlanningSource.updateMany.mockResolvedValue({ count: 1 });
  });

  it("löscht OAuth-Credentials, behält aber Source-Mappings und Planidentitäten", async () => {
    const response = await DELETE(new NextRequest(
      "https://patientenpfad.teamwork.contact/api/practice/google-calendar/connection",
      { method: "DELETE" },
    ));

    expect(response.status).toBe(200);
    expect(db.practicePlanningSource.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { practice_id: "practice-1", provider: "GOOGLE_CALENDAR" },
      data: expect.objectContaining({
        is_active: false,
        leading_practice_id: null,
        connection_status: "DISCONNECTED",
      }),
    }));
    expect(db.practicePlanningResourceMapping.deleteMany).not.toHaveBeenCalled();
  });
});