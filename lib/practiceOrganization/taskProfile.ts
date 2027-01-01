import { contentKey, isRecord, parseContentRefs, parseIdList, resolveGroupContent, validateTemplateStructure, type OrganizationContentRef } from "./validation";

type TaskConfirmation = { ref: OrganizationContentRef; sourceIds: string[] };
export type TaskStandard = { ref: OrganizationContentRef; origins: { id: string; label: string }[] };

export type ChainProfileException = { groupId: string; chain: { kind: "chain"; id: string }; stepIds: string[]; branchIds: string[] };

export type TaskProfile = {
  version: 1 | 2;
  groupIds: string[];
  templateIds: string[];
  confirmed: TaskConfirmation[];
  excluded: OrganizationContentRef[];
  added: OrganizationContentRef[];
  chainExceptions?: ChainProfileException[];
};

export type TaskProfileGroup = { id: string; name: string; archived_at: unknown; content_refs: unknown };
export type TaskProfileTemplate = { id: string; title: string; archived_at: unknown; structure: unknown };

export function emptyTaskProfile(): TaskProfile {
  return { version: 1, groupIds: [], templateIds: [], confirmed: [], excluded: [], added: [] };
}

export function parseTaskProfile(value: unknown): TaskProfile | null {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2)) return null;
  const groupIds = parseIdList(value.groupIds);
  const templateIds = parseIdList(value.templateIds);
  const excluded = parseContentRefs(value.excluded, 500);
  const added = parseContentRefs(value.added, 100);
  const confirmed = parseConfirmations(value.confirmed);
  if (!groupIds || !templateIds || !confirmed || !excluded || !added) return null;
  const excludedKeys = new Set(excluded.map(contentKey));
  if ([...confirmed.map(({ ref }) => ref), ...added].some((ref) => excludedKeys.has(contentKey(ref)))) return null;
  if (value.version === 2 && (templateIds.length || confirmed.length || [...added, ...excluded].some((ref) => ref.kind !== "process"))) return null;
  const chainExceptions = value.chainExceptions === undefined ? undefined : parseChainExceptions(value.chainExceptions, groupIds);
  if (chainExceptions === null || (chainExceptions && value.version !== 2)) return null;
  return { version: value.version, groupIds, templateIds, confirmed, excluded, added, ...(chainExceptions?.length ? { chainExceptions } : {}) };
}

function parseChainExceptions(value: unknown, groupIds: string[]): ChainProfileException[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const entries: ChainProfileException[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.groupId !== "string" || !groupIds.includes(entry.groupId)) return null;
    const chain = parseContentRefs([entry.chain])?.[0];
    const stepIds = parseIdList(entry.stepIds);
    const branchIds: unknown = entry.branchIds;
    if (chain?.kind !== "chain" || !stepIds || !Array.isArray(branchIds) || branchIds.length > 500 ||
      branchIds.some((id) => typeof id !== "string" || !id || id.length > 800) || new Set(branchIds).size !== branchIds.length) return null;
    const key = JSON.stringify([entry.groupId, chain.id]);
    if (seen.has(key)) return null;
    seen.add(key);
    if (stepIds.length || branchIds.length) entries.push({ groupId: entry.groupId, chain: { kind: "chain", id: chain.id }, stepIds, branchIds });
  }
  return entries;
}

function parseConfirmations(value: unknown): TaskConfirmation[] | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const confirmations: TaskConfirmation[] = [];
  const keys = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry)) return null;
    const ref = parseContentRefs([entry.ref])?.[0];
    const ids: unknown = entry.sourceIds;
    if (!ref || keys.has(contentKey(ref)) || !Array.isArray(ids) || !ids.length || ids.length > 5200 ||
      new Set(ids).size !== ids.length || ids.some((id) => typeof id !== "string" || !id || id.length > 800)) return null;
    keys.add(contentKey(ref));
    confirmations.push({ ref, sourceIds: (ids as string[]).slice().sort() });
  }
  return confirmations;
}

export function collectTaskStandards(profile: Pick<TaskProfile, "groupIds" | "templateIds">, groups: TaskProfileGroup[], templates: TaskProfileTemplate[]) {
  const activeGroups = new Map(groups.filter((group) => !group.archived_at).map((group) => [group.id, group]));
  const standards = new Map<string, TaskStandard>();
  function include(refs: OrganizationContentRef[], source: string[], label: string) {
    const id = JSON.stringify(source);
    for (const ref of refs) {
      const key = contentKey(ref);
      const entry = standards.get(key) ?? { ref, origins: [] };
      if (!entry.origins.some((origin) => origin.id === id)) entry.origins.push({ id, label });
      standards.set(key, entry);
    }
  }
  for (const id of profile.groupIds) {
    const group = activeGroups.get(id);
    if (group) include(parseContentRefs(group.content_refs) ?? [], ["group", group.id], group.name);
  }
  for (const template of templates) {
    if (template.archived_at || !profile.templateIds.includes(template.id)) continue;
    const structure = validateTemplateStructure(template.structure);
    if (!structure) continue;
    const blockRefs = (ids: string[]) => ids.map((id): OrganizationContentRef => ({ kind: "block", id }));
    for (const placement of structure.groups) {
      const group = activeGroups.get(placement.groupId);
      if (!group) continue;
      include([
        ...resolveGroupContent(parseContentRefs(group.content_refs) ?? [], placement),
        ...blockRefs(placement.functions.flatMap((slot) => slot.blockIds)),
      ], ["template", template.id, group.id], `${template.title} / ${group.name}`);
    }
    include(blockRefs(structure.ungroupedFunctions.flatMap((slot) => slot.blockIds)), ["template", template.id], template.title);
  }
  return standards;
}

export function confirmTaskStandard(standard: TaskStandard): TaskConfirmation {
  return { ref: standard.ref, sourceIds: standard.origins.map((origin) => origin.id).sort() };
}

export function sameConfirmation(left: TaskConfirmation, right: TaskConfirmation) {
  return contentKey(left.ref) === contentKey(right.ref) && left.sourceIds.length === right.sourceIds.length &&
    left.sourceIds.every((id, index) => id === right.sourceIds[index]);
}

export function taskProfileStatus(profile: TaskProfile, standard: TaskStandard) {
  const key = contentKey(standard.ref);
  if (profile.excluded.some((entry) => contentKey(entry) === key)) return "excluded";
  if (profile.version === 2) return "confirmed";
  const confirmation = confirmTaskStandard(standard);
  if (profile.confirmed.some((entry) => sameConfirmation(entry, confirmation))) return "confirmed";
  if (profile.added.some((entry) => contentKey(entry) === key)) return "added";
  return "unknown";
}