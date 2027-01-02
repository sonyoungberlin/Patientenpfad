import type { Metadata } from "next";
import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import OrganizationPlanTeamShare from "@/components/office/OrganizationPlanTeamShare";
import { toAppShellAccount } from "@/lib/appShellAccount";
import { prisma } from "@/lib/prisma";
import { requireOrganizationPlanAccessFromCookies } from "@/lib/office/planning/organizationPlanAccess";
import { buildOrganizationPlanTeamView } from "@/lib/office/planning/organizationPlanTeamView";
import { isOrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";

export const metadata: Metadata = { robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function OrganizationPlanTeamPage({ params }: { params: Promise<{ id: string }> }) {
  const account = await requireOrganizationPlanAccessFromCookies();
  if (!account?.current_practice) notFound();
  const { id } = await params;
  const practiceId = account.current_practice.id;
  const plan = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
  if (!plan || !isOrganizationPlanSnapshot(plan.snapshot) || !plan.snapshot.operationalPlan || plan.snapshot.operationalPlan.sourcePlanId === plan.id) notFound();
  const source = await prisma.practiceOrganizationPlan.findFirst({
    where: { id: plan.snapshot.operationalPlan.sourcePlanId, practice_id: practiceId },
  });
  const sourceSnapshot = source && isOrganizationPlanSnapshot(source.snapshot) ? source.snapshot : null;
  const view = buildOrganizationPlanTeamView({
    plan,
    snapshot: plan.snapshot,
    sourceSnapshot,
    sourceAvailable: sourceSnapshot !== null,
    timeZone: plan.time_zone,
  });

  return <>
    <AppShell account={toAppShellAccount(account)} />
    <OrganizationPlanTeamShare view={view} />
  </>;
}