import { PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  requirePracticeRole,
  requirePracticeRoleFromCookies,
  type RequireResult,
} from "@/lib/authz";
import type { SessionAccount } from "@/lib/auth";
import { isPracticeActive } from "@/lib/practice/lifecycle";

export async function requirePracticeOrganizationOwner(
  request: NextRequest,
): Promise<RequireResult> {
  const result = await requirePracticeRole(request, [PracticeRole.OWNER]);
  if (result.error) return result;
  if (!result.account.current_practice || !isPracticeActive(result.account.current_practice)) {
    return {
      account: null,
      error: NextResponse.json({ ok: false, error: "Praxis nicht verfügbar." }, { status: 403 }),
    };
  }
  return result;
}

export async function requirePracticeOrganizationOwnerFromCookies(): Promise<SessionAccount | null> {
  const account = await requirePracticeRoleFromCookies([PracticeRole.OWNER]);
  if (!account?.current_practice || !isPracticeActive(account.current_practice)) return null;
  return account;
}
