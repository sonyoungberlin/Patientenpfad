import { prisma } from "@/lib/prisma";
import { parseChainDefinition, validateChainDefinition } from "@/lib/practiceChains/validate";
import type { PracticeCaseChainDefinition } from "@/lib/practiceChains/types";
import { projectOrganizationChain } from "./chainProjection";
import { readCaseProfilesById } from "@/lib/practiceProcesses/caseProfileLibrary";
import { processCategories } from "@/lib/practiceProcesses/processCategories";
import { collectTaskStandards, type TaskProfile } from "./taskProfile";
import { isPublishedPracticeWorkflowSnapshot, type PublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { contentKey, contentVersionKey, parseContentRefs, type OrganizationContentRef, type OrganizationTemplateStructure } from "./validation";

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
  catalogSeriesId?: string;
  origin?: string;
  selectable: boolean;
  availableForPlan: boolean;
  notices: string[];
  categories?: string[];
  standards?: Standard[];
  steps?: { id: string; processId: string; catalogSeriesId?: string; title: string; version: number; standards: Standard[]; required?: boolean }[];
  chainDefinition?: PracticeCaseChainDefinition;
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
  const chainIds = [...new Set(refs.filter((ref) => ref.kind === "chain").map(({ id }) => id))];
  const chains = chainIds.length || browse ? await prisma.practiceCaseChain.findMany({
    where: { practice_id: practiceId, OR: [{ id: { in: chainIds } }, ...(browse ? [{ status: "READY" }] : [])] },
    select: { id: true, name: true, status: true, version: true, definition: true },
  }) : [];
  const definitions = chains.flatMap((chain) => {
    const definition = parseChainDefinition(chain.definition);
    return definition ? [{ ...chain, definition }] : [];
  });
  const entryIds = [...new Set(refs.filter((ref) => ref.kind === "process").map((ref) => ref.id))];
  const pinnedIds = [...new Set([...entryIds, ...definitions.flatMap(({ definition }) => definition.steps.map(({ catalogEntryId }) => catalogEntryId))])];
  const entries = browse || pinnedIds.length ? await prisma.practiceCatalogEntry.findMany({
    where: { practice_id: practiceId, OR: [{ id: { in: pinnedIds } }, ...(browse ? [{ is_catalog_active: true, is_current_version: true, archived_at: null }] : [])] },
    select: { id: true, title: true, description: true, version: true, snapshot: true, is_catalog_active: true, is_current_version: true, catalog_case_id: true, source_case_profile_id: true, archived_at: true },
  }) : [];
  const items: OrganizationLibraryItem[] = [];
  const profiles = browse ? await readCaseProfilesById(entries.map((entry) => entry.source_case_profile_id)) : new Map();

  const processById = new Map<string, OrganizationLibraryItem>();
  const usablePins = new Set<string>();
  for (const entry of entries) {
    const snapshot = entry.snapshot;
    if (!isPublishedPracticeWorkflowSnapshot(snapshot) || !entry.source_case_profile_id || snapshot.caseProfileId !== entry.source_case_profile_id) continue;
    const notices = [
      ...(entry.archived_at ? ["Archiviert"] : []),
      ...(!entry.is_catalog_active ? ["Deaktiviert"] : []),
      ...(!entry.is_current_version ? ["Durch neuere Fassung ersetzt"] : []),
    ];
    const process: OrganizationLibraryItem = { kind: "process", id: entry.id, title: entry.title, description: entry.description,
      ...(entry.catalog_case_id ? { catalogSeriesId: entry.catalog_case_id } : {}),
      version: entry.version, origin: "Prozessbibliothek", selectable: notices.length === 0, availableForPlan: notices.length === 0, notices, standards: projectStandards(snapshot),
      ...(browse ? { categories: processCategories(profiles.get(snapshot.caseProfileId)?.checkpointRefs ?? [], snapshot.checkpoints.map(({ checkpointId }) => checkpointId)) } : {}) };
    processById.set(entry.id, process);
    if (!entry.archived_at && (entry.is_catalog_active || !entry.is_current_version)) usablePins.add(entry.id);
    if (entryIds.includes(entry.id) || (browse && process.selectable)) items.push(process);
  }

  for (const chain of definitions) {
    const projection = projectOrganizationChain(chain.definition);
    const steps = projection.steps.flatMap(({ id, catalogEntryId, required }) => {
      const process = processById.get(catalogEntryId);
      return process ? [{ id, processId: catalogEntryId, title: process.title, version: process.version!, standards: process.standards!, required,
        ...(process.catalogSeriesId ? { catalogSeriesId: process.catalogSeriesId } : {}) }] : [];
    });
    const complete = projection.canFinish && validateChainDefinition(chain.definition, usablePins).length === 0;
    const selectable = chain.status === "READY" && complete;
    items.push({ kind: "chain", id: chain.id, title: chain.name, description: null, version: chain.version,
      origin: "Prozessbibliothek", selectable, availableForPlan: selectable, steps, chainDefinition: chain.definition,
      notices: [...(chain.status === "READY" ? [] : [chain.status === "DRAFT" ? "Entwurf" : "Deaktiviert"]),
        ...(complete ? [] : ["Verknüpfte Arbeitsprozesse prüfen"])],
      categories: [...new Set(steps.flatMap(({ processId }) => processById.get(processId)?.categories ?? []))],
    });
    for (const step of steps) if (refs.some((ref) => ref.kind === "chain" && ref.id === chain.id && ref.stepId === step.id)) {
      items.push({ kind: "chain", id: chain.id, stepId: step.id, title: step.title, version: step.version, description: null,
        notices: [], standards: step.standards, selectable, availableForPlan: selectable });
    }
  }

  return items.sort((left, right) => left.title.localeCompare(right.title, "de"));
}

export async function readPackageTaskTargets(practiceId: string, content: OrganizationContentRef[]): Promise<OrganizationContentRef[]> {
  const chains = content.filter(({ kind, stepId }) => kind === "chain" && !stepId);
  const library = chains.length ? await readOrganizationLibrary(practiceId, chains) : [];
  return [...content, ...library.flatMap((item) => (item.steps ?? []).map(({ id: stepId }) => ({ kind: "chain" as const, id: item.id, stepId })))];
}

export async function canAddOrganizationContent(practiceId: string, next: OrganizationContentRef[], previous: OrganizationContentRef[] = []): Promise<boolean> {
  const retained = new Set(previous.map(contentVersionKey));
  const added = next.filter((ref) => !retained.has(contentVersionKey(ref)));
  if (!added.length) return true;
  const selectable = new Set((await readOrganizationLibrary(practiceId, added)).filter((item) => item.selectable).map(contentVersionKey));
  return added.every((ref) => selectable.has(contentVersionKey(ref)));
}

export async function validatePackageProfile(practiceId: string, profile: TaskProfile, previous?: TaskProfile | null) {
  if (profile.version !== 2) return false;
  const groups = profile.groupIds.length ? await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: profile.groupIds }, archived_at: null },
    select: { id: true, name: true, archived_at: true, content_refs: true },
  }) : [];
  if (groups.length !== profile.groupIds.length) return false;
  const standards = collectTaskStandards(profile, groups, []);
  const retainedChains = [...standards.values()].filter(({ ref, origins }) => ref.kind === "chain" && origins.every(({ id }) =>
    previous?.groupIds.some((groupId) => JSON.stringify(["group", groupId]) === id))).map(({ ref }) => ref);
  const chainExceptions = profile.chainExceptions ?? [];
  const chains = new Map((await readOrganizationLibrary(practiceId, chainExceptions.map(({ chain }) => chain))).map((item) => [item.id, item]));
  if (!chainExceptions.every(({ groupId, chain, stepIds, branchIds }) => {
    const group = groups.find(({ id }) => id === groupId);
    const definition = chains.get(chain.id)?.chainDefinition;
    if (!group || !definition || !(parseContentRefs(group.content_refs) ?? []).some((ref) => contentKey(ref) === contentKey(chain))) return false;
    const projection = projectOrganizationChain(definition);
    return stepIds.every((id) => projection.steps.some((step) => step.id === id)) && branchIds.every((id) => projection.branches.some((branch) => branch.id === id));
  })) return false;
  return profile.excluded.every((ref) => standards.has(contentKey(ref))) &&
    profile.added.every((ref) => !standards.has(contentKey(ref))) &&
    await canAddOrganizationContent(practiceId, [...Array.from(standards.values(), ({ ref }) => ref), ...profile.added], retainedChains);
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