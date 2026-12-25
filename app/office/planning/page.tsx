import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { requireOfficePlanningAccessFromCookies } from "@/lib/authz";
import { getTodayDateInTimeZone } from "@/lib/office/planning/dates";
import PlanningClient from "./PlanningClient";

export default async function OfficePlanningPage() {
  const account = await requireOfficePlanningAccessFromCookies();
  if (!account) redirect("/");

  const today = getTodayDateInTimeZone();
  return (
    <>
      <AppShell account={toAppShellAccount(account)} />
      <PlanningClient initialDate={today} />
    </>
  );
}