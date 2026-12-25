import { PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentPracticeRole, requireOfficePlanningAccess, type RequireResult } from "@/lib/authz";
import { isPracticeActive } from "@/lib/practice/lifecycle";

export async function requireOrganizationPlanAccess(request: NextRequest): Promise<RequireResult> {
  const result = await requireOfficePlanningAccess(request);
  if (result.error) return result;
  const role = getCurrentPracticeRole(result.account);
  if ((role !== PracticeRole.OWNER && role !== PracticeRole.USER) ||
    !result.account.current_practice || !isPracticeActive(result.account.current_practice) ||
    result.account.current_practice.organization_planning_enabled !== true) {
    return {
      account: null,
      error: NextResponse.json({ ok: false, error: "Organisationspläne sind für diese Praxisrolle nicht verfügbar." }, { status: 403 }),
    };
  }
  return result;
}