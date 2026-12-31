import { redirect } from "next/navigation";
import { getSessionAccountFromCookies } from "@/lib/auth";
import { getCaseProfileFromLib, listCaseProfilesFromLib } from "@/lib/practiceProcesses/caseProfileLibrary";
import { listCheckpointsFromLib } from "@/lib/practiceProcesses/checkpointLibrary";
import { listCheckpointLabels } from "@/lib/checkpointLabels";
import CaseProfileDetailClient from "../[profileId]/CaseProfileDetailClient";

export default async function AdminNewCaseProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ copyFrom?: string }>;
}) {
  const account = await getSessionAccountFromCookies();
  if (!account || !account.is_approved || !account.is_admin) {
    redirect("/");
  }

  const { copyFrom } = await searchParams;
  const [source, allCheckpoints, allProfiles, checkpointLabels] = await Promise.all([
    copyFrom ? getCaseProfileFromLib(copyFrom) : Promise.resolve(null),
    listCheckpointsFromLib(),
    listCaseProfilesFromLib(),
    listCheckpointLabels(),
  ]);
  const labelsByCheckpoint = new Map<string, string[]>();
  for (const label of checkpointLabels) {
    for (const checkpointId of label.checkpointIds) {
      labelsByCheckpoint.set(checkpointId, [...(labelsByCheckpoint.get(checkpointId) ?? []), label.name]);
    }
  }

  const initialDraft = source
    ? {
        title: `${source.title} (Kopie)`,
        description: source.description ?? "",
        checkpointRefs: source.checkpointRefs.map((r) => ({
          checkpointId: r.checkpointId,
          group: r.group ?? "",
        })),
      }
    : { title: "", description: "", checkpointRefs: [] };

  return (
    <CaseProfileDetailClient
      initialDraft={initialDraft}
      availableCheckpoints={allCheckpoints.map((cp) => ({ id: cp.id, title: cp.title, labels: labelsByCheckpoint.get(cp.id) ?? [] }))}
      existingIds={allProfiles.map((p) => p.id)}
      existingTitles={allProfiles.map((p) => p.title)}
    />
  );
}
