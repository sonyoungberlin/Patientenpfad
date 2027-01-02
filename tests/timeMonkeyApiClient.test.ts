import { createTimeMonkeyClient } from "@/lib/timeMonkey/apiClient";
import { fetchTimeMonkeySchedule } from "@/lib/timeMonkey/shifts";
import { decryptTimeMonkeyKey, encryptTimeMonkeyKey } from "@/lib/timeMonkey/secrets";
import { localDateTimeToInstant } from "@/lib/office/planning/dates";
import { variantWorkFromSchedule } from "@/lib/office/planning/organizationPlanVariant";

const originalFetch = global.fetch;
const fetchMock = jest.fn();
beforeEach(() => { global.fetch = fetchMock; fetchMock.mockReset(); });
afterEach(() => { global.fetch = originalFetch; });

const page = (data: unknown[], nextCursor: string | null) => new Response(JSON.stringify({ data, nextCursor }));

test("requests every employee page without requesting or retaining contracts", async () => {
  fetchMock.mockResolvedValueOnce(page([{ id: "employee", prename: "A", name: "B", status: "active", contract: { salary: 5 } }], "next"))
    .mockResolvedValueOnce(page([], null));
  await expect(createTimeMonkeyClient("test-key").employees()).resolves.toEqual([{ id: "employee", prename: "A", name: "B", status: "active" }]);
  expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.time.monkeymed.de/api/v1/employees?status=all&limit=500");
  expect(String(fetchMock.mock.calls[1][0])).toContain("cursor=next");
  expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-key");
});

test("rejects a repeated cursor and does not retry throttled requests", async () => {
  fetchMock.mockResolvedValueOnce(page([], "repeat")).mockResolvedValueOnce(page([], "repeat"))
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "12" } }));
  await expect(createTimeMonkeyClient("test-key").employees()).rejects.toMatchObject({ kind: "incomplete" });
  await expect(createTimeMonkeyClient("test-key").employees()).rejects.toThrow("12 Sekunden");
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test("enforces the per-key request budget across client instances", async () => {
  fetchMock.mockImplementation(async () => Response.json({ id: "site", name: "Site", timeZone: "Europe/Berlin" }));
  await Promise.all(Array.from({ length: 60 }, () => createTimeMonkeyClient("rate-test-key").company()));
  await expect(createTimeMonkeyClient("rate-test-key").company()).rejects.toMatchObject({ kind: "incomplete" });
  expect(fetchMock).toHaveBeenCalledTimes(60);
});

const request = {
  practiceId: "practice", sourceId: "source", startDate: "2026-03-29", endDate: "2026-03-29",
  resources: ["alex", "sam"].map((personId) => ({ personId, externalResourceId: `employee-${personId}`, timeZone: "Europe/Berlin" })),
};
const overnight = {
  id: "shift", weekplanId: "weekplan", employeeIds: ["employee-alex", "employee-sam", "employee-sam", "unmapped"],
  start: "2026-03-28T22:00:00Z", end: "2026-03-29T04:00:00Z",
  breaks: [{ start: "2026-03-29T00:00:00Z", end: "2026-03-29T01:00:00Z" }, { start: "2026-03-29T00:30:00Z", end: "2026-03-29T01:30:00Z" }],
};

test("clips a shared overnight shift at Berlin midnight and subtracts overlapping breaks and approved absences", async () => {
  fetchMock.mockResolvedValueOnce(page([overnight], null)).mockResolvedValueOnce(page([
    { employeeId: "employee-alex", type: "Vacation", start: "2026-03-29T01:00:00Z", end: "2026-03-29T02:00:00Z", status: "approved", halfDays: [], name: "sensitive" },
    { employeeId: "employee-sam", status: "requested" },
  ], null));
  const result = await fetchTimeMonkeySchedule(createTimeMonkeyClient("test-key"), request);
  expect(String(fetchMock.mock.calls[0][0])).toContain("from=2026-03-28&to=2026-03-29");
  expect(result.shifts.map(({ personId, startAt, endAt }) => [personId, startAt, endAt])).toEqual([
    ["alex", "2026-03-28T23:00:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["alex", "2026-03-29T02:00:00.000Z", "2026-03-29T04:00:00.000Z"],
    ["sam", "2026-03-28T23:00:00.000Z", "2026-03-29T00:00:00.000Z"],
    ["sam", "2026-03-29T01:30:00.000Z", "2026-03-29T04:00:00.000Z"],
  ]);
  expect(JSON.stringify(result)).not.toContain("sensitive");
  expect(result.resources.every(({ status }) => status === "incomplete")).toBe(true);
});

test("keeps half-day shifts visible but excludes them from positive availability", async () => {
  fetchMock.mockResolvedValueOnce(page([overnight], null)).mockResolvedValueOnce(page([
    { employeeId: "employee-alex", type: "Vacation", start: "2026-03-28T23:00:00Z", end: "2026-03-29T22:00:00Z", status: "approved", halfDays: ["2026-03-29"] },
  ], null));
  const result = await fetchTimeMonkeySchedule(createTimeMonkeyClient("test-key"), request);
  expect(result.shifts.filter(({ availabilityUnclear }) => availabilityUnclear)).toHaveLength(2);
  const period = { startDate: request.startDate, endDate: request.endDate, timeZone: "Europe/Berlin" };
  const work = variantWorkFromSchedule({
    status: "incomplete", provider: "TIMEMONKEY", sourceId: "source", period, people: [],
    shifts: result.shifts.map((shift, index) => ({ ...shift, id: String(index), startDate: "", endDate: "", startTime: "", endTime: "" })),
  }, period);
  expect(work?.intervals.map(({ personId }) => personId)).toEqual(["sam", "sam"]);
  expect(work?.personCoverage ?? []).toHaveLength(0);
});

test.each([
  { scenario: "full days", halfDays: [] },
  { scenario: "a half day", halfDays: ["2027-01-04"] },
])("preserves published practice shifts despite professional school covering $scenario", async ({ halfDays }) => {
  const interval = (date: string, start: string, end: string) => ({
    start: localDateTimeToInstant(date, start), end: localDateTimeToInstant(date, end),
  });
  const shift = (personId: string, date: string, start: string, end: string, pause?: [string, string]) => ({
    id: `${personId}-${date}`, weekplanId: "weekplan", employeeIds: [`employee-${personId}`],
    ...interval(date, start, end), breaks: pause ? [interval(date, ...pause)] : [],
  });
  fetchMock.mockResolvedValueOnce(page([
    ...["2027-01-04", "2027-01-05", "2027-01-06"].map((date) => shift("apprentice-a", date, "08:00", "17:00", ["13:00", "14:00"])),
    shift("apprentice-b", "2027-01-04", "08:00", "10:30"),
    shift("apprentice-b", "2027-01-05", "08:00", "17:00", ["13:00", "14:00"]),
    shift("apprentice-b", "2027-01-07", "09:00", "18:00", ["13:00", "14:00"]),
    shift("apprentice-b", "2027-01-08", "08:00", "14:00", ["12:00", "12:30"]),
    shift("colleague", "2027-01-04", "08:00", "13:00"),
    shift("colleague", "2027-01-08", "08:00", "13:00"),
  ], null)).mockResolvedValueOnce(page(["apprentice-a", "apprentice-b", "no-shifts"].map((personId) => ({
    employeeId: `employee-${personId}`, type: "ProfessionalSchool", status: "approved", halfDays,
    start: localDateTimeToInstant("2027-01-04", "00:00"), end: localDateTimeToInstant("2027-01-10", "23:59"),
  })), null));

  const result = await fetchTimeMonkeySchedule(createTimeMonkeyClient("test-key"), {
    ...request, startDate: "2027-01-04", endDate: "2027-01-09",
    resources: ["apprentice-a", "apprentice-b", "colleague", "no-shifts"].map((personId) => ({
      personId, externalResourceId: `employee-${personId}`, timeZone: "Europe/Berlin",
    })),
  });
  const hoursByPerson: Record<string, number> = {};
  for (const { personId, startAt, endAt, availabilityUnclear } of result.shifts) {
    expect(availabilityUnclear).toBe(false);
    hoursByPerson[personId] = (hoursByPerson[personId] ?? 0) + (Date.parse(endAt) - Date.parse(startAt)) / 3_600_000;
  }
  expect(hoursByPerson).toEqual({ "apprentice-a": 24, "apprentice-b": 24, colleague: 10 });
  expect(result.shifts).toHaveLength(15);
});

test("does not confirm an empty period or promote shifts when absences were throttled", async () => {
  fetchMock.mockResolvedValueOnce(page([], null)).mockResolvedValueOnce(page([], null))
    .mockResolvedValueOnce(page([overnight], null)).mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "12" } }));
  await expect(fetchTimeMonkeySchedule(createTimeMonkeyClient("test-key"), request)).resolves.toMatchObject({ shifts: [], coverageUnproven: true });
  const partial = await fetchTimeMonkeySchedule(createTimeMonkeyClient("test-key"), request);
  expect(partial.shifts).toHaveLength(4);
  expect(partial.shifts.every(({ availabilityUnclear }) => availabilityUnclear)).toBe(true);
  expect(partial.coverageNotice).toContain("12 Sekunden");
});

test("encrypts the API key with authentication bound to practice and source", () => {
  const previous = process.env.TIMEMONKEY_ENCRYPTION_KEY;
  process.env.TIMEMONKEY_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  try {
    const encrypted = encryptTimeMonkeyKey("test-key", "practice", "source");
    expect(encrypted).not.toContain("test-key");
    expect(decryptTimeMonkeyKey(encrypted, "practice", "source")).toBe("test-key");
    expect(() => decryptTimeMonkeyKey(encrypted, "other-practice", "source")).toThrow();
    expect(() => decryptTimeMonkeyKey(encrypted, "practice", "other-source")).toThrow();
  } finally {
    if (previous === undefined) delete process.env.TIMEMONKEY_ENCRYPTION_KEY;
    else process.env.TIMEMONKEY_ENCRYPTION_KEY = previous;
  }
});