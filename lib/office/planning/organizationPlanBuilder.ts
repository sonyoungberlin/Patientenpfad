import { prisma } from "@/lib/prisma";
import { contentKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import {
  isOrganizationPlanSnapshot,
  type OrganizationPlanContentSnapshot,
  type OrganizationPlanDraft,
  type OrganizationPlanDraftFunctionInput,
  type OrganizationPlanFunction,
  type OrganizationPlanPersonSnapshot,
  type OrganizationPlanSnapshot,
  type OrganizationPlanWorkloadBaseline,
  ORGANIZATION_PLAN_SNAPSHOT_VERSION,
  validDateKey,
} from "./organizationPlanSnapshot";

export async function buildOrganizationPlanSnapshot(input: {
  practiceId: string;
  startDate: string;
  endDate: string;
  draft: OrganizationPlanDraft;
  workloadBaseline: OrganizationPlanWorkloadBaseline | null;
  previous?: unknown;
}): Promise<OrganizationPlanSnapshot | null> {
  if (!validDateKey(input.startDate) || !validDateKey(input.endDate) || input.endDate < input.startDate) return null;
  const dayCount = (Date.parse(`${input.endDate}T00:00:00Z`) - Date.parse(`${input.startDate}T00:00:00Z`)) / 86_400_000;
  if (!Number.isInteger(dayCount) || dayCount > 6 || input.draft.groups.some((group) => group.date < input.startDate || group.date > input.endDate)) return null;

  const previous = isOrganizationPlanSnapshot(input.previous) ? input.previous : null;
  const priorGroups = new Map((previous?.groups ?? []).map((group) => [group.id, group]));
  const priorPeople = new Map<string, OrganizationPlanPersonSnapshot>();
  for (const group of previous?.groups ?? []) for (const person of group.people) priorPeople.set(person.id, person);
  for (const fn of [...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? [])]) {
    if (fn.assignedPerson) priorPeople.set(fn.assignedPerson.id, fn.assignedPerson);
    if (fn.suggestedPerson) priorPeople.set(fn.suggestedPerson.id, fn.suggestedPerson);
  }
  const priorContent = new Map<string, OrganizationPlanContentSnapshot>();
  for (const content of (previous?.groups.flatMap((group) => group.content) ?? [])) priorContent.set(contentKey(content), content);
  for (const fn of [...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? [])]) {
    for (const content of fn.content) priorContent.set(contentKey(content), content);
  }

  const groupsInput = input.draft.groups;
  const groupIds = [...new Set(groupsInput.flatMap((group) => group.sourceGroupId ? [group.sourceGroupId] : []))];
  const areaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds))];
  const priorAreaIdsByDraftGroup = new Map((previous?.groups ?? []).map((group) => [group.id, new Set(group.areaIds)]));
  const newlySelectedAreaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds.filter((id) => !priorAreaIdsByDraftGroup.get(group.id)?.has(id))))];
  const personIds = [...new Set(groupsInput.flatMap((group) => group.personIds).concat(
    [...groupsInput.flatMap((group) => group.functions), ...input.draft.ungroupedFunctions]
      .flatMap((fn) => [fn.assignedPersonId, fn.suggestedPersonId].filter((id): id is string => Boolean(id))),
  ))];
  const refs = [...groupsInput.flatMap((group) => group.content),
    ...groupsInput.flatMap((group) => group.functions.flatMap((fn) => fn.content)),
    ...input.draft.ungroupedFunctions.flatMap((fn) => fn.content)];
  const newRefs = refs.filter((ref) => !priorContent.has(contentKey(ref)));
  const [groups, areas, people, library] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({
      where: { practice_id: input.practiceId, id: { in: groupIds } }, select: { id: true, archived_at: true },
    }) : [],
    newlySelectedAreaIds.length ? prisma.practicePlanningArea.findMany({
      where: { practice_id: input.practiceId, id: { in: newlySelectedAreaIds }, archived_at: null }, select: { id: true, name: true },
    }) : [],
    personIds.length ? prisma.practicePlanningPerson.findMany({
      where: { practice_id: input.practiceId, id: { in: personIds } },
      select: { id: true, name: true, initials: true, color: true },
    }) : [],
    newRefs.length ? readOrganizationLibrary(input.practiceId, newRefs) : [],
  ]);
  const retainedSourceGroupIds = new Set(groupsInput.flatMap((group) => {
    const previousGroup = priorGroups.get(group.id);
    return previousGroup?.sourceGroupId === group.sourceGroupId && group.sourceGroupId ? [group.sourceGroupId] : [];
  }));
  if (groups.length !== groupIds.length || areas.length !== newlySelectedAreaIds.length ||
    groups.some((group) => group.archived_at && !retainedSourceGroupIds.has(group.id))) return null;
  const groupIdSet = new Set(groups.map((group) => group.id));
  const areaById = new Map(areas.map((area) => [area.id, area.name]));
  const peopleById = new Map<string, OrganizationPlanPersonSnapshot>([
    ...people.map((person) => [person.id, person] as const),
    ...priorPeople,
  ]);
  if (personIds.some((id) => !peopleById.has(id))) return null;
  const libraryByKey = new Map(library.map((item) => [contentKey(item), item]));

  function snapshotContent(contentRefs: OrganizationContentRef[]): OrganizationPlanContentSnapshot[] | null {
    const result: OrganizationPlanContentSnapshot[] = [];
    for (const ref of contentRefs) {
      const existing = priorContent.get(contentKey(ref));
      if (existing) {
        result.push(existing);
        continue;
      }
      const item = libraryByKey.get(contentKey(ref));
      if (!item || !item.availableForPlan) return null;
      result.push({
        kind: item.kind,
        id: item.id,
        title: item.title,
        description: item.description,
        version: item.version ?? null,
        notices: item.notices,
        ...(item.standards ? { standards: item.standards } : {}),
        ...(item.steps ? { steps: item.steps } : {}),
      });
    }
    return result;
  }

  function snapshotFunction(fn: OrganizationPlanDraftFunctionInput): OrganizationPlanFunction | null {
    const content = snapshotContent(fn.content);
    if (!content) return null;
    return {
      id: fn.id,
      title: fn.title,
      sortOrder: fn.sortOrder,
      assignedPerson: fn.assignedPersonId ? peopleById.get(fn.assignedPersonId) ?? null : null,
      suggestedPerson: fn.suggestedPersonId ? peopleById.get(fn.suggestedPersonId) ?? null : null,
      note: fn.note,
      content,
    };
  }

  const snapshotGroups = [];
  for (const group of groupsInput) {
    if (group.sourceGroupId && !groupIdSet.has(group.sourceGroupId)) return null;
    const content = snapshotContent(group.content);
    const functions = group.functions.map(snapshotFunction);
    if (!content || functions.some((fn) => fn === null)) return null;
    const old = priorGroups.get(group.id);
    const oldAreaNames = new Map((old?.areaIds ?? []).map((id, index) => [id, old?.areaNames[index] ?? ""]));
    const areaNames = group.areaIds.map((id) => areaById.get(id) ?? oldAreaNames.get(id));
    if (areaNames.some((name) => name === undefined)) return null;
    snapshotGroups.push({
      id: group.id,
      sourceGroupId: group.sourceGroupId,
      date: group.date,
      name: group.name,
      sortOrder: group.sortOrder,
      startMinuteOfDay: group.startMinuteOfDay,
      endMinuteOfDay: group.endMinuteOfDay,
      areaIds: group.areaIds,
      areaNames: areaNames as string[],
      people: group.personIds.map((id) => peopleById.get(id)!),
      note: group.note,
      content,
      functions: functions as OrganizationPlanFunction[],
    });
  }
  const ungroupedFunctions = input.draft.ungroupedFunctions.map(snapshotFunction);
  if (ungroupedFunctions.some((fn) => fn === null)) return null;
  const snapshot = {
    snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
    workloadBaseline: input.workloadBaseline,
    groups: snapshotGroups,
    ungroupedFunctions: ungroupedFunctions as OrganizationPlanFunction[],
  };
  return isOrganizationPlanSnapshot(snapshot) ? snapshot : null;
}
