import { notFound, redirect } from "next/navigation";
import { PracticeRole } from "@prisma/client";
import GoogleCalendarPlanningSettings from "@/components/practice/GoogleCalendarPlanningSettings";
import TimeMonkeyPlanningSettings from "@/components/practice/TimeMonkeyPlanningSettings";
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
    <main className="practice-page" style={{ maxWidth: "72rem", width: "100%", marginInline: "auto" }}>
      <h1>Dienstplananbindung</h1>
      <p className="text-muted">Externe Dienstplanquellen für den lesenden Organisationsabgleich.</p>
      <GoogleCalendarPlanningSettings connected={connected} errorCode={errorCode} />
      {account.memberships.some(({ practice_id, role }) => practice_id === account.current_practice?.id && role === PracticeRole.OWNER) && <TimeMonkeyPlanningSettings />}
    </main>
  );
}