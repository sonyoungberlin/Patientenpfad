import { prisma } from "@/lib/prisma";
import { parseChainDefinition, validateChainDefinition } from "@/lib/practiceChains/validate";
import { isPublishedPracticeWorkflowSnapshot, type PublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { listCaseProfilesFromLib } from "@/lib/practiceProcesses/caseProfileLibrary";
import { listCheckpointsFromLib } from "@/lib/practiceProcesses/checkpointLibrary";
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
  origin?: string;
  selectable: boolean;
  availableForPlan: boolean;
  notices: string[];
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
  const ids = (kind: OrganizationContentRef["kind"]) => [...new Set(refs.filter((ref) => ref.kind === kind).map((ref) => ref.id))];
  const chainIds = ids("chain");
  const blockIds = ids("block");
  const profileIds = ids("case-profile");
  const delegatedIds = new Set(ids("delegated-task"));
  const [chainRows, blocks, centralProfiles, centralCheckpoints] = await Promise.all([
    browse || chainIds.length ? prisma.practiceCaseChain.findMany({
      where: { practice_id: practiceId, OR: [{ id: { in: chainIds } }, ...(browse ? [{ status: "READY" }] : [])], status: { in: ["READY", "DEACTIVATED"] } },
      select: { id: true, name: true, status: true, version: true, definition: true,
        revisions: { where: { practice_id: practiceId, status: { in: ["READY", "DEACTIVATED"] } }, select: { id: true }, take: 1 } },
    }) : [],
    browse || blockIds.length ? prisma.practiceOrganizationBlock.findMany({
      where: { practice_id: practiceId, ...(browse ? {} : { id: { in: blockIds } }) },
      select: { id: true, title: true, description: true, archived_at: true },
    }) : [],
    browse || profileIds.length || delegatedIds.size ? listCaseProfilesFromLib() : [],
    browse || delegatedIds.size ? listCheckpointsFromLib() : [],
  ]);
  const chains = chainRows.map((chain) => ({ ...chain, parsed: parseChainDefinition(chain.definition) }));
  const processIds = ids("process");
  const entryIds = [...new Set([...processIds, ...refs.flatMap((ref) => ref.standardEntryId ?? []), ...chains.flatMap(({ parsed }) => parsed?.steps.map((step) => step.catalogEntryId) ?? [])])];
  const entries = browse || entryIds.length ? await prisma.practiceCatalogEntry.findMany({
    where: { practice_id: practiceId, OR: [{ id: { in: entryIds } }, ...(browse ? [{ is_catalog_active: true, is_current_version: true }] : [])] },
    select: { id: true, title: true, description: true, version: true, snapshot: true, is_catalog_active: true, is_current_version: true, catalog_case_id: true, source_case_profile_id: true },
  }) : [];
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const requestedProcesses = new Set(processIds);
  const items: OrganizationLibraryItem[] = blocks.map((block) => ({
    kind: "block", id: block.id, title: block.title, description: block.description,
    selectable: !block.archived_at, availableForPlan: !block.archived_at, notices: block.archived_at ? ["Archiviert"] : [],
  }));

  for (const entry of entries) {
    if (!requestedProcesses.has(entry.id) && !(browse && entry.is_catalog_active && entry.is_current_version)) continue;
    const snapshot = entry.snapshot;
    if (!isPublishedPracticeWorkflowSnapshot(snapshot)) continue;
    const notices = [
      ...(!entry.is_catalog_active ? ["Deaktiviert"] : []),
      ...(!entry.is_current_version ? ["Durch neuere Fassung ersetzt"] : []),
    ];
    items.push({ kind: "process", id: entry.id, title: entry.title, description: entry.description,
      version: entry.version, origin: `Praxiskatalog · Reihe ${entry.catalog_case_id}`, selectable: notices.length === 0, availableForPlan: entry.is_catalog_active, notices, standards: projectStandards(snapshot) });
  }

  const marked = new Map(centralCheckpoints.filter((checkpoint) => checkpoint.organizationallyDelegable).map((checkpoint) => [checkpoint.id, checkpoint]));
  const requestedVersions = new Set(refs.map(contentVersionKey));
  for (const profile of centralProfiles) {
    const base: OrganizationLibraryItem = { kind: "case-profile", id: profile.id, title: profile.title,
      description: profile.description ?? null, origin: "Zentrale Bibliothek", selectable: true, availableForPlan: true,
      notices: ["Kein veröffentlichter Praxisstandard verknüpft"] };
    if (browse || profileIds.includes(profile.id)) {
      items.push(base);
      for (const entry of entries) {
        if (entry.source_case_profile_id !== profile.id ||
          !isPublishedPracticeWorkflowSnapshot(entry.snapshot) || entry.snapshot.caseProfileId !== profile.id) continue;
        const linked = { ...base, standardEntryId: entry.id };
        const selectable = entry.is_catalog_active && entry.is_current_version;
        if (!requestedVersions.has(contentVersionKey(linked)) && !(browse && selectable)) continue;
        items.push({ ...linked, version: entry.version, selectable, availableForPlan: entry.is_catalog_active,
          origin: `Zentrale Bibliothek · Praxisstandard ${entry.title} · Reihe ${entry.catalog_case_id}`,
          notices: !entry.is_catalog_active ? ["Verknüpfte Standardfassung deaktiviert"] :
            entry.is_current_version ? ["Veröffentlichter Praxisstandard verknüpft"] : ["Ältere Standardfassung"],
          standards: projectStandards(entry.snapshot) });
      }
    }
    for (const { checkpointId } of profile.checkpointRefs) {
      const checkpoint = marked.get(checkpointId);
      const id = `${profile.id}:${checkpointId}`;
      if (!checkpoint || id.length > 191 || (!browse && !delegatedIds.has(id))) continue;
      items.push({ kind: "delegated-task", id, title: checkpoint.title, description: null,
        origin: `Zentrale Bibliothek · ${profile.title}`, selectable: true, availableForPlan: true,
        notices: [] });
    }
  }

  for (const chain of chains) {
    const steps = chain.parsed?.steps.flatMap((step) => {
      const entry = entryById.get(step.catalogEntryId);
      return entry && isPublishedPracticeWorkflowSnapshot(entry.snapshot) ? [{
        id: step.id, processId: entry.id, title: entry.title, version: entry.version,
        standards: projectStandards(entry.snapshot),
      }] : [];
    }) ?? [];
    const complete = chain.parsed && steps.length === chain.parsed.steps.length &&
      validateChainDefinition(chain.parsed, new Set(steps.map((step) => step.processId))).length === 0;
    const inactiveSteps = steps.some((step) => !entryById.get(step.processId)?.is_catalog_active);
    const notices = [
      ...(chain.status === "DEACTIVATED" ? ["Deaktiviert"] : []),
      ...(chain.revisions.length ? ["Durch neuere Kettenfassung ersetzt"] : []),
      ...(!complete ? ["Kettenschritte fehlen oder sind nicht veröffentlicht"] : []),
      ...(inactiveSteps ? ["Enthält deaktivierte Prozessfassungen"] : []),
    ];
    const selectable = chain.status === "READY" && notices.length === 0;
    const availableForPlan = chain.status === "READY" && Boolean(complete) && !inactiveSteps;
    if (steps.some((step) => !entryById.get(step.processId)?.is_current_version)) notices.push("Enthält ältere Prozessfassungen");
    items.push({ kind: "chain", id: chain.id, title: chain.name, description: null,
      version: chain.version, origin: `Praxisbibliothek · Kettenfassung ${chain.id}`, selectable, availableForPlan, notices, steps: complete ? steps : undefined });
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

export async function validateTemplateContent(practiceId: string, next: OrganizationTemplateStructure, previous: OrganizationTemplateStructure | null = null): Promise<boolean> {
  const additions: OrganizationContentRef[] = [];
  const omissions: { groupId: string; refs: OrganizationContentRef[] }[] = [];
  for (const group of next.groups) {
    const prior = previous?.groups.find((entry) => entry.groupId === group.groupId);
    const priorAdditions = new Set((prior?.additionalContent ?? []).map(contentVersionKey));
    const priorOmissions = new Set((prior?.omittedContent ?? []).map(contentKey));
    additions.push(...(group.additionalContent ?? []).filter((ref) => !priorAdditions.has(contentVersionKey(ref))));
    const refs = (group.omittedContent ?? []).filter((ref) => !priorOmissions.has(contentKey(ref)));
    if (refs.length) omissions.push({ groupId: group.groupId, refs });
  }
  if (!await canAddOrganizationContent(practiceId, additions)) return false;
  if (!omissions.length) return true;
  const groups = await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: omissions.map(({ groupId }) => groupId) } },
    select: { id: true, content_refs: true },
  });
  const defaults = new Map(groups.map((group) => [group.id, new Set((parseContentRefs(group.content_refs) ?? []).map(contentKey))]));
  return omissions.every(({ groupId, refs }) => refs.every((ref) => defaults.get(groupId)?.has(contentKey(ref))));
}