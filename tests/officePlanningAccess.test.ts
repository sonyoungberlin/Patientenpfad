jest.mock("@/lib/auth", () => ({
  getSessionAccountFromCookies: jest.fn(),
}));

import type { SessionAccount } from "@/lib/auth";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { requireOfficePlanningAccessFromCookies } from "@/lib/authz";

const getSessionAccountMock = getSessionAccountFromCookies as jest.Mock;

function account(role: string, options: { enabled?: boolean; approved?: boolean; practice?: boolean } = {}) {
  const practiceId = options.practice === false ? null : "practice-1";
  return {
    id: "account-1",
    email: "person@example.test",
    is_approved: options.approved ?? true,
    is_admin: false,
    office_cases_enabled: options.enabled ?? true,
    current_practice: practiceId
      ? { id: practiceId, is_approved: options.approved ?? true, disabled_at: null, office_cases_enabled: true }
      : null,
    memberships: practiceId ? [{ practice_id: practiceId, role }] : [],
  } as unknown as SessionAccount;
}

describe("Office-Planung Zugriff", () => {
  beforeEach(() => getSessionAccountMock.mockReset());

  it.each(["OWNER", "ADMIN", "USER"])("erlaubt aktive Praxisrollen: %s", async (role) => {
    const activeAccount = account(role);
    getSessionAccountMock.mockResolvedValue(activeAccount);

    await expect(requireOfficePlanningAccessFromCookies()).resolves.toBe(activeAccount);
  });

  it.each(["INBOX_ONLY", "KIOSK"])("verweigert eingeschränkte Rollen: %s", async (role) => {
    getSessionAccountMock.mockResolvedValue(account(role));

    await expect(requireOfficePlanningAccessFromCookies()).resolves.toBeNull();
  });

  it("verweigert fehlende Praxis, deaktivierte Funktion und nicht freigeschalteten Account", async () => {
    for (const candidate of [
      account("USER", { practice: false }),
      account("USER", { enabled: false }),
      account("USER", { approved: false }),
    ]) {
      getSessionAccountMock.mockResolvedValue(candidate);
      await expect(requireOfficePlanningAccessFromCookies()).resolves.toBeNull();
    }
  });
});