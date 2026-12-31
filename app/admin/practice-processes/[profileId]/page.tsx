import { notFound, redirect } from "next/navigation";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { getCaseProfileFromLib, listCaseProfilesFromLib } from "@/lib/practiceProcesses/caseProfileLibrary";
import { listCheckpointsFromLib } from "@/lib/practiceProcesses/checkpointLibrary";
import { listCheckpointLabels } from "@/lib/checkpointLabels";
import CaseProfileDetailClient from "./CaseProfileDetailClient";

export default async function AdminPracticeProcessDetailPage({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const account = await getSessionAccountFromCookies();
  if (!account || !account.is_approved || !account.is_admin) {
    redirect("/");
  }

  const { profileId } = await params;
  const [profile, allCheckpoints, allProfiles, checkpointLabels] = await Promise.all([
    getCaseProfileFromLib(profileId),
    listCheckpointsFromLib(),
    listCaseProfilesFromLib(),
    listCheckpointLabels(),
  ]);

  if (!profile) {
    notFound();
  }

  const labelsByCheckpoint = new Map<string, string[]>();
  for (const label of checkpointLabels) {
    for (const checkpointId of label.checkpointIds) {
      labelsByCheckpoint.set(checkpointId, [...(labelsByCheckpoint.get(checkpointId) ?? []), label.name]);
    }
  }

  return (
    <CaseProfileDetailClient
      initialDraft={{
        title: profile.title,
        description: profile.description ?? "",
        checkpointRefs: profile.checkpointRefs.map((r) => ({
          checkpointId: r.checkpointId,
          group: r.group ?? "",
        })),
      }}
      fixedId={profile.id}
      availableCheckpoints={allCheckpoints.map((cp) => ({ id: cp.id, title: cp.title, labels: labelsByCheckpoint.get(cp.id) ?? [] }))}
      existingIds={allProfiles.map((p) => p.id)}
      existingTitles={allProfiles.map((p) => p.title)}
    />
  );
}
