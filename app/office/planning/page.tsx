import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { getCurrentPracticeRole, requireOfficePlanningAccessFromCookies } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getTodayDateInTimeZone, getWeekDateKeys } from "@/lib/office/planning/dates";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import PlanningClient from "./PlanningClient";

export default async function OfficePlanningPage() {
  const account = await requireOfficePlanningAccessFromCookies();
  if (!account) redirect("/");

  const today = getTodayDateInTimeZone();
  const weekDates = getWeekDateKeys(today);
  const practice = account.current_practice!;
  const [initialData, preferences] = await Promise.all([
    getPlanningDataForRange(practice.id, weekDates[0], weekDates[6], { includeAreas: true }),
    prisma.practice.findUnique({ where: { id: practice.id }, select: { planning_weekdays: true } }),
  ]);
  return (
    <>
      <AppShell account={toAppShellAccount(account)} />
      <PlanningClient initialDate={today} initialData={initialData} organizationPlanningEnabled={practice.organization_planning_enabled === true}
        initialWeekdays={preferences?.planning_weekdays} canSetWeekdays={getCurrentPracticeRole(account) === "OWNER"} />
    </>
  );
}