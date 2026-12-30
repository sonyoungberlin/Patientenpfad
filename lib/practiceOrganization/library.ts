import { prisma } from "@/lib/prisma";
import { readCaseProfilesById } from "@/lib/practiceProcesses/caseProfileLibrary";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import { collectTaskStandards, type TaskProfile } from "./taskProfile";
import { isPublishedPracticeWorkflowSnapshot, type PublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { contentKey, contentVersionKey, type OrganizationContentRef, type OrganizationTemplateStructure } from "./validation";

type Standard = {
  title: string;
  decision?: string;
  criteria: string[];
  implementation: string;
};

export type OrganizationLibraryItem = OrganizationContentRef & {
  title: string;
  description: string | null;
  version?: number;
  origin?: string;
  selectable: boolean;
  availableForPlan: boolean;
  notices: string[];
  categories?: string[];
  standards?: Standard[];
  steps?: { id: string; processId: string; title: string; version: number; standards: Standard[] }[];
};

function projectStandards(snapshot: PublishedPracticeWorkflowSnapshot): Standard[] {
  return snapshot.checkpoints.map(({ checkpointTitle, decision, definition }) => {
    const anchors = new Map((definition.checkpointAnchors ?? []).map(({ id, text }) => [id, text]));
    return {
      title: checkpointTitle,
      decision,
      criteria: definition.selectedAnchorIds.flatMap((id) => anchors.get(id) ?? []),
      implementation: definition.implementation,
    };
  });
}


export function templateContentRefs(structure: OrganizationTemplateStructure | null): OrganizationContentRef[] {
  return structure?.groups.flatMap((group) => [...group.additionalContent ?? [], ...group.omittedContent ?? []]) ?? [];
}

export async function readOrganizationLibrary(practiceId: string, refs: OrganizationContentRef[], browse = false): Promise<OrganizationLibraryItem[]> {
  const entryIds = [...new Set(refs.filter((ref) => ref.kind === "process").map((ref) => ref.id))];
  const entries = browse || entryIds.length ? await prisma.practiceCatalogEntry.findMany({
    where: { practice_id: practiceId, OR: [{ id: { in: entryIds } }, ...(browse ? [{ is_catalog_active: true, is_current_version: true, archived_at: null }] : [])] },
    select: { id: true, title: true, description: true, version: true, snapshot: true, is_catalog_active: true, is_current_version: true, catalog_case_id: true, source_case_profile_id: true, archived_at: true },
  }) : [];
  const items: OrganizationLibraryItem[] = [];
  const profiles = browse ? await readCaseProfilesById(entries.map((entry) => entry.source_case_profile_id)) : new Map();

  for (const entry of entries) {
    const snapshot = entry.snapshot;
    if (!isPublishedPracticeWorkflowSnapshot(snapshot) || !entry.source_case_profile_id || snapshot.caseProfileId !== entry.source_case_profile_id) continue;
    const notices = [
      ...(entry.archived_at ? ["Archiviert"] : []),
      ...(!entry.is_catalog_active ? ["Deaktiviert"] : []),
      ...(!entry.is_current_version ? ["Durch neuere Fassung ersetzt"] : []),
    ];
    items.push({ kind: "process", id: entry.id, title: entry.title, description: entry.description,
      version: entry.version, origin: "Prozessbibliothek", selectable: notices.length === 0, availableForPlan: notices.length === 0, notices, standards: projectStandards(snapshot),
      ...(browse ? { categories: processCategories(profiles.get(snapshot.caseProfileId)?.checkpointRefs ?? [], snapshot.checkpoints.map(({ checkpointId }) => checkpointId)) } : {}) });
  }

  return items.sort((left, right) => left.title.localeCompare(right.title, "de"));
}

export async function canAddOrganizationContent(practiceId: string, next: OrganizationContentRef[], previous: OrganizationContentRef[] = []): Promise<boolean> {
  const retained = new Set(previous.map(contentVersionKey));
  const added = next.filter((ref) => !retained.has(contentVersionKey(ref)));
  if (!added.length) return true;
  const selectable = new Set((await readOrganizationLibrary(practiceId, added)).filter((item) => item.selectable).map(contentVersionKey));
  return added.every((ref) => selectable.has(contentVersionKey(ref)));
}

export async function validatePackageProfile(practiceId: string, profile: TaskProfile) {
  if (profile.version !== 2) return false;
  const groups = profile.groupIds.length ? await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: profile.groupIds }, archived_at: null },
    select: { id: true, name: true, archived_at: true, content_refs: true },
  }) : [];
  if (groups.length !== profile.groupIds.length) return false;
  const standards = collectTaskStandards(profile, groups, []);
  return profile.excluded.every((ref) => standards.has(contentKey(ref))) &&
    profile.added.every((ref) => !standards.has(contentKey(ref))) &&
    await canAddOrganizationContent(practiceId, [...Array.from(standards.values(), ({ ref }) => ref), ...profile.added]);
}

export function validateTemplateContent(next: OrganizationTemplateStructure, previous: OrganizationTemplateStructure | null = null): boolean {
  const priorSlots = new Map([...(previous?.ungroupedFunctions ?? []), ...(previous?.groups.flatMap((group) => group.functions) ?? [])]
    .map((slot) => [slot.id, slot.blockIds]));
  if ([...next.ungroupedFunctions, ...next.groups.flatMap((group) => group.functions)]
    .some((slot) => slot.blockIds.some((id) => !priorSlots.get(slot.id)?.includes(id)))) return false;
  for (const group of next.groups) {
    const prior = previous?.groups.find((entry) => entry.groupId === group.groupId);
    if (group.sharedBlockIds.some((id) => !prior?.sharedBlockIds.includes(id))) return false;
    const priorAdditions = new Set((prior?.additionalContent ?? []).map(contentVersionKey));
    const priorOmissions = new Set((prior?.omittedContent ?? []).map(contentKey));
    if ((group.additionalContent ?? []).some((ref) => !priorAdditions.has(contentVersionKey(ref))) ||
      (group.omittedContent ?? []).some((ref) => !priorOmissions.has(contentKey(ref)))) return false;
  }
  return true;
}