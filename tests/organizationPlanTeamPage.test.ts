const mockFindFirst = jest.fn();
const mockBuildView = jest.fn();
const mockAccount = {
  id: "user-1", email: "member@example.test", is_approved: true, is_admin: false,
  inquiry_assistant_enabled: false, patient_communication_enabled: false, website_forms_enabled: false,
  office_cases_enabled: true, arbeitsprozesse_enabled: false, current_practice: { id: "practice-1" },
  memberships: [{ practice_id: "practice-1", role: "USER" }],
};
const mockNotFound = jest.fn(() => { throw new Error("NOT_FOUND"); });

jest.mock("@/lib/prisma", () => ({ prisma: { practiceOrganizationPlan: { findFirst: mockFindFirst } } }));
jest.mock("@/lib/office/planning/organizationPlanAccess", () => ({
  requireOrganizationPlanAccessFromCookies: jest.fn(async () => mockAccount),
}));
jest.mock("@/lib/office/planning/organizationPlanSnapshot", () => ({ isOrganizationPlanSnapshot: jest.fn(() => true) }));
jest.mock("@/lib/office/planning/organizationPlanTeamView", () => ({ buildOrganizationPlanTeamView: mockBuildView }));
jest.mock("@/components/AppShell", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/office/OrganizationPlanTeamShare", () => ({ __esModule: true, default: () => null }));
jest.mock("next/navigation", () => ({ notFound: mockNotFound }));

import OrganizationPlanTeamPage from "@/app/office/organization-plans/[id]/team/page";

it("lädt Plan und Ausgangsplan ausschließlich mit der aktuellen Praxis-ID", async () => {
  const snapshot = { operationalPlan: { sourcePlanId: "source-plan" } };
  mockFindFirst.mockReset().mockResolvedValueOnce({ id: "operational-plan", snapshot, version: 3 })
    .mockResolvedValueOnce({ id: "source-plan", snapshot: {} });
  mockBuildView.mockReset().mockReturnValue({ id: "operational-plan", version: 3 });

  await OrganizationPlanTeamPage({ params: Promise.resolve({ id: "operational-plan" }) });

  expect(mockFindFirst).toHaveBeenNthCalledWith(1, { where: { id: "operational-plan", practice_id: "practice-1" } });
  expect(mockFindFirst).toHaveBeenNthCalledWith(2, { where: { id: "source-plan", practice_id: "practice-1" } });
  expect(mockBuildView).toHaveBeenCalledWith(expect.objectContaining({ sourceAvailable: true }));
});

it("versteckt Pläne ohne operativen Marker", async () => {
  mockFindFirst.mockReset().mockResolvedValueOnce({ id: "ordinary-plan", snapshot: {}, version: 1 });
  await expect(OrganizationPlanTeamPage({ params: Promise.resolve({ id: "ordinary-plan" }) })).rejects.toThrow("NOT_FOUND");
  expect(mockFindFirst).toHaveBeenCalledTimes(1);
});