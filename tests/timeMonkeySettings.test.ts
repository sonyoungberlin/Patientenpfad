jest.mock("@/lib/authz", () => ({ requirePracticeRole: jest.fn() }));
jest.mock("@/lib/prisma", () => {
  const db = {
    practicePlanningSource: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(), upsert: jest.fn() },
    timeMonkeyConnection: { upsert: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };
  return { prisma: { ...db, $transaction: jest.fn((callback) => callback(db)) } };
});

import { NextRequest, NextResponse } from "next/server";
import { requirePracticeRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/practice/time-monkey/settings/route";
import { encryptTimeMonkeyKey } from "@/lib/timeMonkey/secrets";

const source = jest.mocked(prisma.practicePlanningSource);
const credential = jest.mocked(prisma.timeMonkeyConnection);
const auth = jest.mocked(requirePracticeRole);
const previous = process.env.TIMEMONKEY_ENCRYPTION_KEY;

const post = (body: object) => POST(new NextRequest("https://example.test/api/practice/time-monkey/settings", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.TIMEMONKEY_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
  auth.mockResolvedValue({ account: { current_practice: { id: "practice" } }, error: null } as Awaited<ReturnType<typeof requirePracticeRole>>);
});
afterEach(() => {
  jest.restoreAllMocks();
  if (previous === undefined) delete process.env.TIMEMONKEY_ENCRYPTION_KEY;
  else process.env.TIMEMONKEY_ENCRYPTION_KEY = previous;
});

test("configures encrypted access without making TimeMonkey the leading source", async () => {
  source.findUnique.mockResolvedValue(null);
  source.upsert.mockResolvedValue({ id: "source", is_active: false } as never);
  const http = jest.spyOn(global, "fetch").mockResolvedValue(Response.json({ id: "location", name: "Location", timeZone: "Europe/Berlin" }));
  const response = await post({ action: "configure", apiKey: "test-key" });
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain("test-key");
  expect(http).toHaveBeenCalledTimes(1);
  expect(source.upsert.mock.calls[0][0].create).toEqual({ practice_id: "practice", provider: "TIMEMONKEY" });
  expect(credential.upsert.mock.calls[0][0].create.api_key_encrypted).toMatch(/^v1:/);
  expect(source.updateMany).not.toHaveBeenCalled();
});

test("requires ownership and a successful verification before activation", async () => {
  auth.mockResolvedValueOnce({ error: NextResponse.json({}, { status: 403 }) } as Awaited<ReturnType<typeof requirePracticeRole>>);
  expect((await post({ action: "activate" })).status).toBe(403);
  expect(auth.mock.calls[0][1]).toEqual(["OWNER"]);
  expect(prisma.$transaction).not.toHaveBeenCalled();
  source.findUnique.mockResolvedValue({ id: "source", connection_status: "CONNECTED", timemonkey_connection: { verified_at: null }, resources: [{ person_id: "person" }] } as never);
  expect((await post({ action: "activate" })).status).toBe(409);
  expect(source.updateMany).not.toHaveBeenCalled();
});

test("does not approve a read check after the configuration revision changed", async () => {
  source.findUnique.mockResolvedValue({ id: "source", resources: [{ external_resource_id: "employee", person_id: "person" }], timemonkey_connection: {
    company_id: "location", revision: "previous", api_key_encrypted: encryptTimeMonkeyKey("test-key", "practice", "source"),
  } } as never);
  credential.updateMany.mockResolvedValue({ count: 0 });
  jest.spyOn(global, "fetch").mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/company")) return Response.json({ id: "location", name: "Location", timeZone: "Europe/Berlin" });
    const data = path.endsWith("/employees") ? [{ id: "employee", name: "Last", prename: "First", status: "active" }]
      : path.endsWith("/shifts") ? [{ id: "shift", weekplanId: "weekplan", employeeIds: ["employee"], start: "2026-12-28T08:00:00Z", end: "2026-12-28T12:00:00Z", breaks: [] }] : [];
    return Response.json({ data, nextCursor: null });
  });
  expect((await post({ action: "verify", date: "2026-12-28", days: 1 })).status).toBe(409);
  const pending = credential.update.mock.calls[0][0];
  expect(pending.where).toEqual({ source_id: "source", practice_id: "practice", revision: "previous" });
  expect(pending.data).toMatchObject({ verified_at: null });
  expect(pending.data.revision).not.toBe("previous");
  expect(credential.updateMany).toHaveBeenCalledWith({ where: { ...pending.where, revision: pending.data.revision }, data: { verified_at: expect.any(Date) } });
  expect(source.updateMany).not.toHaveBeenCalled();
});

test.each([["activate", "TIMEMONKEY"], ["restoreGoogle", "GOOGLE_CALENDAR"]])("%s switches only the current practice within a transaction", async (action, provider) => {
  const http = jest.spyOn(global, "fetch");
  source.findUnique.mockResolvedValue({ id: "target", connection_status: "CONNECTED", timemonkey_connection: { verified_at: new Date() }, resources: [{ person_id: "person" }] } as never);
  expect((await post({ action })).status).toBe(200);
  expect(source.findUnique.mock.calls[0][0]?.where).toEqual({ practice_id_provider: { practice_id: "practice", provider } });
  expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(source.updateMany).toHaveBeenCalledWith({ where: { practice_id: "practice", leading_practice_id: "practice", id: { not: "target" } }, data: { is_active: false, leading_practice_id: null } });
  expect(source.update).toHaveBeenCalledWith({ where: { id_practice_id: { id: "target", practice_id: "practice" } }, data: { is_active: true, leading_practice_id: "practice" } });
  expect(http).not.toHaveBeenCalled();
});