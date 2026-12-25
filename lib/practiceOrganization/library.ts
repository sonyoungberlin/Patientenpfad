import { prisma } from "@/lib/prisma";
import { parseChainDefinition, validateChainDefinition } from "@/lib/practiceChains/validate";
import { isPublishedPracticeWorkflowSnapshot, type PublishedPracticeWorkflowSnapshot } from "@/lib/practiceProcesses/workflowSnapshot";
import { contentKey, parseContentRefs, type OrganizationContentRef, type OrganizationTemplateStructure } from "./validation";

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
  const [chainRows, blocks] = await Promise.all([
    browse || chainIds.length ? prisma.practiceCaseChain.findMany({
      where: { practice_id: practiceId, OR: [{ id: { in: chainIds } }, ...(browse ? [{ status: "READY" }] : [])], status: { in: ["READY", "DEACTIVATED"] } },
      select: { id: true, name: true, status: true, version: true, definition: true,
        revisions: { where: { practice_id: practiceId, status: { in: ["READY", "DEACTIVATED"] } }, select: { id: true }, take: 1 } },
    }) : [],
    browse || blockIds.length ? prisma.practiceOrganizationBlock.findMany({
      where: { practice_id: practiceId, ...(browse ? {} : { id: { in: blockIds } }) },
      select: { id: true, title: true, description: true, archived_at: true },
    }) : [],
  ]);
  const chains = chainRows.map((chain) => ({ ...chain, parsed: parseChainDefinition(chain.definition) }));
  const processIds = ids("process");
  const entryIds = [...new Set([...processIds, ...chains.flatMap(({ parsed }) => parsed?.steps.map((step) => step.catalogEntryId) ?? [])])];
  const entries = browse || entryIds.length ? await prisma.practiceCatalogEntry.findMany({
    where: { practice_id: practiceId, OR: [{ id: { in: entryIds } }, ...(browse ? [{ is_catalog_active: true, is_current_version: true }] : [])] },
    select: { id: true, title: true, description: true, version: true, snapshot: true, is_catalog_active: true, is_current_version: true },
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
      version: entry.version, selectable: notices.length === 0, availableForPlan: entry.is_catalog_active, notices, standards: projectStandards(snapshot) });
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
      version: chain.version, selectable, availableForPlan, notices, steps: complete ? steps : undefined });
  }

  return items.sort((left, right) => left.title.localeCompare(right.title, "de"));
}

export async function canAddOrganizationContent(practiceId: string, next: OrganizationContentRef[], previous: OrganizationContentRef[] = []): Promise<boolean> {
  const retained = new Set(previous.map(contentKey));
  const added = next.filter((ref) => !retained.has(contentKey(ref)));
  if (!added.length) return true;
  const selectable = new Set((await readOrganizationLibrary(practiceId, added)).filter((item) => item.selectable).map(contentKey));
  return added.every((ref) => selectable.has(contentKey(ref)));
}

export async function validateTemplateContent(practiceId: string, next: OrganizationTemplateStructure, previous: OrganizationTemplateStructure | null = null): Promise<boolean> {
  const additions: OrganizationContentRef[] = [];
  const omissions: { groupId: string; refs: OrganizationContentRef[] }[] = [];
  for (const group of next.groups) {
    const prior = previous?.groups.find((entry) => entry.groupId === group.groupId);
    const priorAdditions = new Set((prior?.additionalContent ?? []).map(contentKey));
    const priorOmissions = new Set((prior?.omittedContent ?? []).map(contentKey));
    additions.push(...(group.additionalContent ?? []).filter((ref) => !priorAdditions.has(contentKey(ref))));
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