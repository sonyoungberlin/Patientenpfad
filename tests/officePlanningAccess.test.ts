jest.mock("@/lib/auth", () => ({
  getSessionAccount: jest.fn(),
  getSessionAccountFromCookies: jest.fn(),
}));

import { NextRequest } from "next/server";
import type { SessionAccount } from "@/lib/auth";
import { getSessionAccount, getSessionAccountFromCookies } from "@/lib/auth";
import {
  requireOfficePlanningAccess,
  requireOfficePlanningAccessFromCookies,
} from "@/lib/authz";

const getSessionAccountMock = getSessionAccountFromCookies as jest.Mock;
const getRequestSessionAccountMock = getSessionAccount as jest.Mock;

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
  beforeEach(() => {
    getSessionAccountMock.mockReset();
    getRequestSessionAccountMock.mockReset();
  });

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

  it.each(["OWNER", "ADMIN", "USER"])("erlaubt die Range-API für aktive Rollen: %s", async (role) => {
    const activeAccount = account(role);
    getRequestSessionAccountMock.mockResolvedValue(activeAccount);

    const result = await requireOfficePlanningAccess(
      new NextRequest("https://patientenpfad.teamwork.contact/api/office/planning"),
    );

    expect(result.account).toBe(activeAccount);
    expect(result.error).toBeNull();
  });

  it("verweigert API-Zugriff ohne Office-Freigabe oder gültige Praxisrolle", async () => {
    for (const candidate of [
      account("USER", { enabled: false }),
      account("INBOX_ONLY"),
      account("USER", { practice: false }),
    ]) {
      getRequestSessionAccountMock.mockResolvedValue(candidate);
      const result = await requireOfficePlanningAccess(
        new NextRequest("https://patientenpfad.teamwork.contact/api/office/planning"),
      );
      expect(result.account).toBeNull();
      expect(result.error).not.toBeNull();
    }
  });
});