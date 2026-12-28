jest.mock("@/lib/authz", () => ({
  requirePracticeRole: jest.fn(),
}));

jest.mock("@/lib/prisma", () => ({
  prisma: (() => {
    const mockPrisma: Record<string, unknown> = {};
    Object.assign(mockPrisma, {
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(mockPrisma)),
      practicePlanningSource: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      googleCalendarConnection: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
      },
      googleCalendarOAuthTransaction: {
        findUnique: jest.fn(),
        deleteMany: jest.fn(),
      },
    });
    return mockPrisma;
  })(),
}));

import { NextRequest } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { encryptGoogleCalendarSecret } from "@/lib/googleCalendar/secrets";
import { GOOGLE_CALENDAR_SCOPES } from "@/lib/googleCalendar/oauth";
import { hashOAuthState } from "@/lib/googleCalendar/planningData";
import { GET } from "@/app/api/practice/google-calendar/oauth/callback/route";

const mocks = prisma as unknown as {
  $transaction: jest.Mock;
  practicePlanningSource: { findUnique: jest.Mock; upsert: jest.Mock };
  googleCalendarOAuthTransaction: { findUnique: jest.Mock; deleteMany: jest.Mock };
  googleCalendarConnection: { findUnique: jest.Mock; upsert: jest.Mock };
};
const requirePracticeRoleMock = requirePracticeRole as jest.Mock;
const state = "a".repeat(64);
const secretKey = Buffer.alloc(32, 3).toString("base64");

function makeRequest(query: string): NextRequest {
  return new NextRequest(`https://patientenpfad.teamwork.contact/api/practice/google-calendar/oauth/callback${query}`);
}

function transaction(practiceId = "practice-1") {
  return {
    id: "transaction-1",
    state_hash: hashOAuthState(state),
    pkce_encrypted: encryptGoogleCalendarSecret("pkce-verifier", "pkce-verifier"),
    account_id: "account-1",
    practice_id: practiceId,
    expires_at: new Date(Date.now() + 60_000),
  };
}

describe("Google-Kalender OAuth Callback", () => {
  const previousEnv = {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    redirectUri: process.env.GOOGLE_OAUTH_REDIRECT_URI,
    encryptionKey: process.env.GOOGLE_OAUTH_ENCRYPTION_KEY,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.GOOGLE_OAUTH_CLIENT_ID = "test-client";
    process.env.GOOGLE_OAUTH_CLIENT_SECRET = "test-secret";
    process.env.GOOGLE_OAUTH_REDIRECT_URI = "https://patientenpfad.teamwork.contact/api/practice/google-calendar/oauth/callback";
    process.env.GOOGLE_OAUTH_ENCRYPTION_KEY = secretKey;
    requirePracticeRoleMock.mockResolvedValue({
      account: { id: "account-1", current_practice: { id: "practice-1" } },
      error: null,
    });
    mocks.googleCalendarOAuthTransaction.findUnique.mockResolvedValue(transaction());
    mocks.googleCalendarOAuthTransaction.deleteMany.mockResolvedValue({ count: 1 });
    mocks.practicePlanningSource.findUnique.mockResolvedValue(null);
    mocks.practicePlanningSource.upsert.mockResolvedValue({ id: "source-1" });
    mocks.googleCalendarConnection.findUnique.mockResolvedValue(null);
    mocks.googleCalendarConnection.upsert.mockResolvedValue({});
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(() => {
    restoreEnv("GOOGLE_OAUTH_CLIENT_ID", previousEnv.clientId);
    restoreEnv("GOOGLE_OAUTH_CLIENT_SECRET", previousEnv.clientSecret);
    restoreEnv("GOOGLE_OAUTH_REDIRECT_URI", previousEnv.redirectUri);
    restoreEnv("GOOGLE_OAUTH_ENCRYPTION_KEY", previousEnv.encryptionKey);
  });

  it("verweigert eine OAuth-Transaktion aus einer anderen Praxis", async () => {
    mocks.googleCalendarOAuthTransaction.findUnique.mockResolvedValue(transaction("other-practice"));

    const response = await GET(makeRequest(`?state=${state}&code=code`));

    expect(response.headers.get("location")).toContain("error=invalid_state");
    expect(mocks.googleCalendarOAuthTransaction.deleteMany).not.toHaveBeenCalled();
  });

  it("verbraucht State einmalig und persistiert nur das verschlüsselte Refresh-Token", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({
      access_token: "access-token",
      expires_in: 3600,
      refresh_token: "refresh-token-secret",
      token_type: "Bearer",
      scope: GOOGLE_CALENDAR_SCOPES.join(" "),
    }), { status: 200 }));

    const response = await GET(makeRequest(`?state=${state}&code=authorization-code`));

    expect(response.headers.get("location")).toContain("connected=connected");
    expect(mocks.googleCalendarOAuthTransaction.deleteMany).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const saved = mocks.googleCalendarConnection.upsert.mock.calls[0][0];
    expect(saved.create.refresh_token_encrypted).not.toContain("refresh-token-secret");
    expect(saved.create.refresh_token_encrypted).toMatch(/^v1:/);
    expect(saved.create.source_id).toBe("source-1");
    expect(mocks.practicePlanningSource.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        provider: "GOOGLE_CALENDAR",
        leading_practice_id: "practice-1",
        is_active: true,
      }),
    }));
  });

  it("autorisiert Google erneut, ohne die TimeMonkey-Führung zu verändern", async () => {
    mocks.practicePlanningSource.findUnique.mockResolvedValue({ provider: "TIMEMONKEY" });
    jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify({
      access_token: "access-token", expires_in: 3600, refresh_token: "refresh-token", token_type: "Bearer", scope: GOOGLE_CALENDAR_SCOPES.join(" "),
    })));
    const response = await GET(makeRequest(`?state=${state}&code=authorization-code`));
    expect(response.headers.get("location")).toContain("connected=connected");
    const { create, update } = mocks.practicePlanningSource.upsert.mock.calls[0][0];
    expect(create).toMatchObject({ is_active: false, leading_practice_id: null });
    expect(update).not.toHaveProperty("leading_practice_id");
  });

  it("verweigert einen bereits eingelösten State ohne Google-Aufruf", async () => {
    mocks.googleCalendarOAuthTransaction.deleteMany.mockResolvedValue({ count: 0 });
    const fetchMock = jest.spyOn(global, "fetch");

    const response = await GET(makeRequest(`?state=${state}&code=authorization-code`));

    expect(response.headers.get("location")).toContain("error=invalid_state");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.googleCalendarConnection.upsert).not.toHaveBeenCalled();
  });
});

function restoreEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}