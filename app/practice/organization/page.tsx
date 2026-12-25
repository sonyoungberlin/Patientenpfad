import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import OrganizationSettingsClient from "@/components/practice/OrganizationSettingsClient";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { requirePracticeOrganizationOwnerFromCookies } from "@/lib/practiceOrganization/access";

export default async function OrganizationSettingsPage() {
  const account = await requirePracticeOrganizationOwnerFromCookies();
  if (!account || !toAppShellAccount(account)) notFound();

  return (
    <>
      <AppShell account={toAppShellAccount(account)} />
      <main className="practice-page" style={{ maxWidth: "72rem", width: "100%", marginInline: "auto" }}>
        <h1>Organisationsgrundlagen</h1>
        <p className="text-muted">Planpersonen, Bereiche, Gruppen, Organisationsbausteine und Vorlagen Ihrer Praxis.</p>
        <OrganizationSettingsClient />
      </main>
    </>
  );
}
