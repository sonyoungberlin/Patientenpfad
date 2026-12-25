const mockState = { role: "OWNER" as string | null, active: true, denied: false };
const mockAccount = {
  id: "account-1",
  is_approved: true,
  office_cases_enabled: true,
  current_practice: { id: "practice-1", is_approved: true, disabled_at: null, office_cases_enabled: true, organization_planning_enabled: true },
  memberships: [{ practice_id: "practice-1", role: "OWNER" }],
};

jest.mock("@/lib/authz", () => ({
  requireOfficePlanningAccess: jest.fn(async () => {
    if (mockState.denied) {
      const { NextResponse } = await import("next/server");
      return { account: null, error: NextResponse.json({ ok: false }, { status: 403 }) };
    }
    return { account: mockAccount, error: null };
  }),
  getCurrentPracticeRole: jest.fn(() => mockState.role),
}));
jest.mock("@/lib/practice/lifecycle", () => ({ isPracticeActive: jest.fn(() => mockState.active) }));

import { NextRequest } from "next/server";
import { requireOrganizationPlanAccess } from "@/lib/office/planning/organizationPlanAccess";

const request = () => new NextRequest("https://patientenpfad.teamwork.contact/api/office/organization-plans");

describe("Organisationsplan-Zugriff", () => {
  beforeEach(() => {
    mockState.role = "OWNER";
    mockState.active = true;
    mockState.denied = false;
  });

  it.each(["OWNER", "USER"])("ermöglicht aktive %s-Mitglieder", async (role) => {
    mockState.role = role;
    await expect(requireOrganizationPlanAccess(request())).resolves.toMatchObject({ account: mockAccount, error: null });
  });

  it.each(["ADMIN", "INBOX_ONLY", "KIOSK", null])("weist %s für Organisationspläne ab", async (role) => {
    mockState.role = role;
    const result = await requireOrganizationPlanAccess(request());
    expect(result.account).toBeNull();
    expect(result.error?.status).toBe(403);
  });

  it("verweigert inaktive Praxen und erhält Ablehnungen des bestehenden Office-Gates", async () => {
    mockState.active = false;
    expect((await requireOrganizationPlanAccess(request())).error?.status).toBe(403);
    mockState.active = true;
    mockState.denied = true;
    expect((await requireOrganizationPlanAccess(request())).error?.status).toBe(403);
  });

  it("verweigert Plan-APIs, wenn die aktuelle Praxis nicht für den Pilot freigeschaltet ist", async () => {
    mockAccount.current_practice.organization_planning_enabled = false;
    const result = await requireOrganizationPlanAccess(request());
    expect(result.account).toBeNull();
    expect(result.error?.status).toBe(403);
  });
});
