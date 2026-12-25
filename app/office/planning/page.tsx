import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { requireOfficePlanningAccessFromCookies } from "@/lib/authz";
import { getTodayDateInTimeZone, getWeekDateKeys } from "@/lib/office/planning/dates";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import PlanningClient from "./PlanningClient";

export default async function OfficePlanningPage() {
  const account = await requireOfficePlanningAccessFromCookies();
  if (!account) redirect("/");

  const today = getTodayDateInTimeZone();
  const weekDates = getWeekDateKeys(today);
  const initialData = await getPlanningDataForRange(
    account.current_practice!.id,
    weekDates[0],
    weekDates[6],
  );
  return (
    <>
      <AppShell account={toAppShellAccount(account)} />
      <PlanningClient initialDate={today} initialData={initialData} organizationPlanningEnabled={account.current_practice!.organization_planning_enabled === true} />
    </>
  );
}