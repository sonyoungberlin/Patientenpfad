const mockGetPlanningData = jest.fn();
jest.mock("@/lib/office/planning/data", () => ({ getPlanningDataForRange: mockGetPlanningData }));

import { captureOrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanBaseline";

const completeData = {
  status: "complete",
  provider: "GOOGLE_CALENDAR",
  sourceId: "source-1",
  period: { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin" },
  coverage: { sourceKey: "a".repeat(64), people: [{ personId: "person-1", status: "complete", assignmentKey: "b".repeat(64),
    startAt: "2026-12-27T23:00:00.000Z", endAt: "2026-12-28T23:00:00.000Z" }] },
  people: [{ id: "person-1", name: "Dana Doe", initials: "DD", color: "#246b8e", position: 0, accountId: null }],
  shifts: [{ id: "shift-1", sourceId: "source-1", personId: "person-1", startAt: "2026-12-28T07:00:00.000Z",
    endAt: "2026-12-28T12:00:00.000Z", timeZone: "Europe/Berlin", label: null,
    startDate: "2026-12-28", startTime: "08:00", endDate: "2026-12-28", endTime: "13:00" }],
};

describe("Intervallbasierte Arbeitszeit-Baseline", () => {
  beforeEach(() => mockGetPlanningData.mockReset());

  it("speichert nur vollständige externe Intervalle mit Personen-, Quellen- und Zeitraumbezug", async () => {
    mockGetPlanningData.mockResolvedValue(completeData);
    const result = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    expect(result.warning).toBeUndefined();
    expect(result.baseline).toMatchObject({
      baselineVersion: 2,
      coverage: completeData.coverage,
      completeness: "complete",
      source: { provider: "GOOGLE_CALENDAR", id: "source-1" },
      period: { startDate: "2026-12-28", endDate: "2026-12-28", timeZone: "Europe/Berlin" },
      intervals: [{ personId: "person-1", personName: "Dana Doe", startAt: "2026-12-28T07:00:00.000Z", endAt: "2026-12-28T12:00:00.000Z", timeZone: "Europe/Berlin" }],
    });
    expect(result.baseline).not.toHaveProperty("hoursPerWeek");
    expect(mockGetPlanningData).toHaveBeenCalledWith("practice-1", "2026-12-28", "2026-12-28");
  });

  it("behält Intervallverschiebungen bei gleicher Dauer als unterschiedliche Zeitstände bei", async () => {
    mockGetPlanningData.mockResolvedValueOnce(completeData).mockResolvedValueOnce({
      ...completeData,
      shifts: [{ ...completeData.shifts[0], startAt: "2026-12-28T09:00:00.000Z", endAt: "2026-12-28T14:00:00.000Z", startTime: "10:00", endTime: "15:00" }],
    });
    const original = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    const moved = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    expect(Date.parse(original.baseline!.intervals[0].endAt) - Date.parse(original.baseline!.intervals[0].startAt))
      .toBe(Date.parse(moved.baseline!.intervals[0].endAt) - Date.parse(moved.baseline!.intervals[0].startAt));
    expect(original.baseline!.intervals[0].startAt).not.toBe(moved.baseline!.intervals[0].startAt);
  });

  it("nimmt einen erfolgreich bestätigten leeren Zeitraum als leere Baseline auf", async () => {
    mockGetPlanningData.mockResolvedValue({ ...completeData, status: "empty", shifts: [] });
    const result = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    expect(result.baseline?.intervals).toEqual([]);
    expect(result.baseline?.completeness).toBe("complete");
  });

  it("bestätigt einen leeren Abruf ohne Abdeckungsnachweis nicht", async () => {
    mockGetPlanningData.mockResolvedValue({ ...completeData, coverage: undefined, status: "empty", shifts: [] });
    expect((await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28")).baseline).toBeNull();
  });

  it.each(["demo", "incomplete", "error", "not_configured", "authorization_error"])("bestätigt %s-Daten nicht als Baseline", async (status) => {
    mockGetPlanningData.mockResolvedValue({ ...completeData, status, error: "Abruf nicht bestätigt" });
    const result = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    expect(result.baseline).toBeNull();
    expect(result.warning).toBeTruthy();
  });

  it("verwirft Intervalle ohne eindeutige Person oder passende Quelle", async () => {
    mockGetPlanningData.mockResolvedValue({ ...completeData, shifts: [{ ...completeData.shifts[0], personId: "unknown" }] });
    const result = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2026-12-28");
    expect(result.baseline).toBeNull();
    expect(result.warning).toContain("nicht vergleichbare Intervalle");
  });

  it("fragt ungültige oder längere Zeiträume nicht extern ab", async () => {
    const result = await captureOrganizationPlanWorkloadBaseline("practice-1", "2026-12-28", "2027-01-05");
    expect(result.baseline).toBeNull();
    expect(mockGetPlanningData).not.toHaveBeenCalled();
  });
});
