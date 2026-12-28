import { PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentPracticeRole, requireOfficePlanningAccess, requireOfficePlanningAccessFromCookies, type RequireResult } from "@/lib/authz";
import type { SessionAccount } from "@/lib/auth";
import { isPracticeActive } from "@/lib/practice/lifecycle";

export function canAccessOrganizationPlans(account: SessionAccount): boolean {
  const role = getCurrentPracticeRole(account);
  return (role === PracticeRole.OWNER || role === PracticeRole.USER) &&
    Boolean(account.current_practice && isPracticeActive(account.current_practice) &&
      account.current_practice.organization_planning_enabled === true);
}

export async function requireOrganizationPlanAccessFromCookies(): Promise<SessionAccount | null> {
  const account = await requireOfficePlanningAccessFromCookies();
  return account && canAccessOrganizationPlans(account) ? account : null;
}

export async function requireOrganizationPlanAccess(request: NextRequest): Promise<RequireResult> {
  const result = await requireOfficePlanningAccess(request);
  if (result.error) return result;
  if (!canAccessOrganizationPlans(result.account)) {
    return {
      account: null,
      error: NextResponse.json({ ok: false, error: "Organisationspläne sind für diese Praxisrolle nicht verfügbar." }, { status: 403 }),
    };
  }
  return result;
}