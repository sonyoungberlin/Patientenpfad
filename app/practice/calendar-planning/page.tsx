import { notFound, redirect } from "next/navigation";
import { PracticeRole } from "@prisma/client";
import AppShell from "@/components/AppShell";
import GoogleCalendarPlanningSettings from "@/components/practice/GoogleCalendarPlanningSettings";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { requirePracticeRoleFromCookies } from "@/lib/authz";

type SearchParams = Promise<{
  connected?: string | string[];
  error?: string | string[];
}>;

export default async function GoogleCalendarPlanningSettingsPage({
  searchParams,
}: {
  searchParams?: SearchParams;
}) {
  const account = await requirePracticeRoleFromCookies([
    PracticeRole.OWNER,
    PracticeRole.ADMIN,
  ]);
  if (!account) notFound();
  if (!account.is_approved) redirect("/");

  const params = (await searchParams) ?? {};
  const connected = Array.isArray(params.connected) ? params.connected[0] : params.connected;
  const errorCode = Array.isArray(params.error) ? params.error[0] : params.error;

  return (
    <>
      <AppShell account={toAppShellAccount(account)} />
      <main className="practice-page" style={{ maxWidth: "72rem", width: "100%", marginInline: "auto" }}>
        <h1>Kalenderplanung</h1>
        <p className="text-muted">Praxisbezogene Google-Kalender für die Schichtübersicht.</p>
        <GoogleCalendarPlanningSettings connected={connected} errorCode={errorCode} />
      </main>
    </>
  );
}