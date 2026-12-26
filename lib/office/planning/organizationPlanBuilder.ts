import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";
import { contentKey, parseOrganizationRuleDefinition, parseReplacements, replacementActions, validateTemplateStructure, type OrganizationContentRef, type OrganizationReplacement, type OrganizationRuleRef } from "@/lib/practiceOrganization/validation";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import { readPlanTaskProfiles } from "./organizationPlanProfiles";
import {
  isOrganizationPlanSnapshot,
  type OrganizationPlanContentSnapshot,
  type OrganizationPlanDraft,
  type OrganizationPlanDraftFunctionInput,
  type OrganizationPlanFunction,
  type OrganizationPlanPersonSnapshot,
  type OrganizationPlanSnapshot,
  type OrganizationPlanTask,
  type OrganizationPlanTaskInput,
  type OrganizationPlanReplacement,
  type OrganizationPlanRuleSnapshot,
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
  sourceTemplateId?: string | null;
}): Promise<OrganizationPlanSnapshot | null> {
  if (!validDateKey(input.startDate) || !validDateKey(input.endDate) || input.endDate < input.startDate) return null;
  const dayCount = (Date.parse(`${input.endDate}T00:00:00Z`) - Date.parse(`${input.startDate}T00:00:00Z`)) / 86_400_000;
  if (!Number.isInteger(dayCount) || dayCount > 6 || input.draft.groups.some((group) => group.date < input.startDate || group.date > input.endDate)) return null;

  const previous = isOrganizationPlanSnapshot(input.previous) ? input.previous : null;
  const packages = [
    ...input.draft.groups, ...input.draft.groups.flatMap((group) => group.functions), ...input.draft.ungroupedFunctions,
  ];
  const priorPackages = [
    ...(previous?.groups ?? []), ...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? []),
  ];
  const priorPackageById = new Map(priorPackages.map((pkg) => [pkg.id, pkg]));
  const priorGroups = new Map((previous?.groups ?? []).map((group) => [group.id, group]));
  const priorPeople = new Map<string, OrganizationPlanPersonSnapshot>();
  for (const group of previous?.groups ?? []) {
    for (const person of group.people) priorPeople.set(person.id, person);
    if (group.packagePerson) priorPeople.set(group.packagePerson.id, group.packagePerson);
  }
  for (const fn of [...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? [])]) {
    if (fn.assignedPerson) priorPeople.set(fn.assignedPerson.id, fn.assignedPerson);
    if (fn.suggestedPerson) priorPeople.set(fn.suggestedPerson.id, fn.suggestedPerson);
  }
  const priorContent = new Map<string, OrganizationPlanContentSnapshot>();
  for (const content of (previous?.groups.flatMap((group) => group.content) ?? [])) priorContent.set(contentKey(content), content);
  for (const fn of [...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? [])]) {
    for (const content of fn.content) priorContent.set(contentKey(content), content);
  }
  for (const pkg of priorPackages) for (const task of pkg.tasks ?? []) {
    priorContent.set(contentKey(task.content), task.content);
    if (task.assignedPerson) priorPeople.set(task.assignedPerson.id, task.assignedPerson);
  }
  for (const pkg of priorPackages) for (const rule of pkg.replacements ?? []) if (rule.content) priorContent.set(contentKey(rule.content), rule.content);

  const groupsInput = input.draft.groups;
  const groupIds = [...new Set(groupsInput.flatMap((group) => group.sourceGroupId ? [group.sourceGroupId] : []))];
  const areaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds))];
  const priorAreaIdsByDraftGroup = new Map((previous?.groups ?? []).map((group) => [group.id, new Set(group.areaIds)]));
  const newlySelectedAreaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds.filter((id) => !priorAreaIdsByDraftGroup.get(group.id)?.has(id))))];
  const personIds = [...new Set(groupsInput.flatMap((group) => group.personIds).concat(
    groupsInput.flatMap((group) => group.packagePersonId ? [group.packagePersonId] : []),
    [...groupsInput.flatMap((group) => group.functions), ...input.draft.ungroupedFunctions]
      .flatMap((fn) => [fn.assignedPersonId, fn.suggestedPersonId].filter((id): id is string => Boolean(id))),
    packages.flatMap((pkg) => (pkg.tasks ?? []).flatMap((task) => task.assignedPersonId ? [task.assignedPersonId] : [])),
  ))];
  const refs = [...groupsInput.flatMap((group) => group.content),
    ...groupsInput.flatMap((group) => group.functions.flatMap((fn) => fn.content)),
    ...input.draft.ungroupedFunctions.flatMap((fn) => fn.content),
    ...packages.flatMap((pkg) => (pkg.tasks ?? []).map((task) => task.ref))];
  const [groups, areas, people, template, storedRules] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({
      where: { practice_id: input.practiceId, id: { in: groupIds } }, select: { id: true, archived_at: true, replacement_rules: true },
    }) : [],
    newlySelectedAreaIds.length ? prisma.practicePlanningArea.findMany({
      where: { practice_id: input.practiceId, id: { in: newlySelectedAreaIds }, archived_at: null }, select: { id: true, name: true },
    }) : [],
    personIds.length ? prisma.practicePlanningPerson.findMany({
      where: { practice_id: input.practiceId, id: { in: personIds } },
      select: { id: true, name: true, initials: true, color: true, task_profile: true },
    }) : [],
    !previous && input.sourceTemplateId ? prisma.practiceOrganizationTemplate.findFirst({
      where: { id: input.sourceTemplateId, practice_id: input.practiceId, archived_at: null }, select: { structure: true },
    }) : null,
    !previous ? prisma.practiceOrganizationRule.findMany({ where: { practice_id: input.practiceId, is_active: true }, select: { id: true, definition: true } }) : [],
  ]);
  const planRefKeys = new Set([
    ...refs.map(contentKey),
    ...groupIds.map((id) => `group:${id}`),
    ...areaIds.map((id) => `area:${id}`),
  ]);
  const relevantRules = storedRules.flatMap((rule) => {
    const definition = parseOrganizationRuleDefinition(rule.definition);
    if (!definition) return [];
    const relevant = definition.type === "minimum_count"
      ? planRefKeys.has(ruleRefKey(definition.trigger))
      : definition.scope === null || planRefKeys.has(ruleRefKey(definition.scope));
    return relevant ? [{ id: rule.id, definition }] : [];
  });
  const ruleRefs = relevantRules.flatMap(({ definition }) => definition.type === "minimum_count"
    ? [definition.trigger, definition.target]
    : definition.scope ? [definition.scope] : []);
  const ruleAreaIds = [...new Set(ruleRefs.flatMap((ref) => ref.kind === "area" ? [ref.id] : []))];
  const ruleGroupIds = [...new Set(ruleRefs.flatMap((ref) => ref.kind === "group" ? [ref.id] : []))];
  const ruleContentRefs = ruleRefs.filter((ref): ref is Extract<OrganizationRuleRef, { kind: "process" | "chain" | "block" }> =>
    ref.kind === "process" || ref.kind === "chain" || ref.kind === "block");
  const [ruleAreas, ruleGroups, ruleLibrary] = await Promise.all([
    ruleAreaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: input.practiceId, id: { in: ruleAreaIds } }, select: { id: true, name: true } }) : [],
    ruleGroupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: input.practiceId, id: { in: ruleGroupIds } }, select: { id: true, name: true } }) : [],
    ruleContentRefs.length ? readOrganizationLibrary(input.practiceId, ruleContentRefs, true) : [],
  ]);
  const ruleLabels = new Map<string, string>([
    ...ruleAreas.map(({ id, name }) => [`area:${id}`, name] as const),
    ...ruleGroups.map(({ id, name }) => [`group:${id}`, name] as const),
    ...ruleLibrary.map((item) => [`${item.kind}:${item.id}`, item.title] as const),
  ]);
  const organizationRules: OrganizationPlanRuleSnapshot[] = relevantRules.map(({ id, definition }) => ({
    id,
    definition,
    referenceLabels: definition.type === "minimum_count"
      ? { trigger: ruleLabels.get(ruleRefKey(definition.trigger)) ?? "Nicht mehr verfügbar", target: ruleLabels.get(ruleRefKey(definition.target)) ?? "Nicht mehr verfügbar" }
      : { scope: definition.scope ? ruleLabels.get(ruleRefKey(definition.scope)) ?? "Nicht mehr verfügbar" : null },
  }));
  const templateStructure = validateTemplateStructure(template?.structure);
  const slotRules = new Map<string, { rules: OrganizationReplacement[] | undefined; groupId: string | null }>([
    ...(templateStructure?.groups.flatMap((placement) => placement.functions.map((slot) => [slot.id, { rules: slot.replacements, groupId: placement.groupId }] as const)) ?? []),
    ...(templateStructure?.ungroupedFunctions.map((slot) => [slot.id, { rules: slot.replacements, groupId: null }] as const) ?? []),
  ]);
  const rulesByGroup = new Map(groups.map((group) => [group.id, parseReplacements(group.replacement_rules) ?? []]));
  const candidates = new Map<string, OrganizationReplacement[]>();
  function prepare(id: string, rules: OrganizationReplacement[] | undefined) {
    if (priorPackageById.has(id) || !rules?.length) return;
    candidates.set(id, rules);
  }
  function prepareSlot(fn: OrganizationPlanDraftFunctionInput, sourceGroupId: string | null) {
    const source = slotRules.get(fn.id);
    if (source?.groupId === sourceGroupId) prepare(fn.id, source.rules);
  }
  for (const group of groupsInput) {
    prepare(group.id, group.sourceGroupId ? rulesByGroup.get(group.sourceGroupId) : undefined);
    for (const fn of group.functions) prepareSlot(fn, group.sourceGroupId);
  }
  for (const fn of input.draft.ungroupedFunctions) prepareSlot(fn, null);
  const rules = [...candidates.values()].flat();
  const alternativeGroupIds = [...new Set(rules.flatMap(({ groupId }) => groupId ? [groupId] : []))];
  const alternativeAreaIds = [...new Set(rules.flatMap(({ areaId }) => areaId ? [areaId] : []))];
  const newRefs = [...refs, ...replacementActions(rules)].filter((ref) => !priorContent.has(contentKey(ref)));
  const [library, alternativeGroups, alternativeAreas] = await Promise.all([
    newRefs.length ? readOrganizationLibrary(input.practiceId, newRefs) : [],
    alternativeGroupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: input.practiceId, id: { in: alternativeGroupIds } }, select: { id: true, name: true } }) : [],
    alternativeAreaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: input.practiceId, id: { in: alternativeAreaIds } }, select: { id: true, name: true } }) : [],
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
    ...people.map(({ id, name, initials, color }) => [id, { id, name, initials, color }] as const),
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
    const replacements = snapshotReplacements(fn.id);
    const tasks = snapshotTasks(fn, replacements);
    if (!content || tasks === null) return null;
    return {
      id: fn.id,
      title: fn.title,
      sortOrder: fn.sortOrder,
      assignedPerson: fn.assignedPersonId ? peopleById.get(fn.assignedPersonId) ?? null : null,
      suggestedPerson: fn.suggestedPersonId ? peopleById.get(fn.suggestedPersonId) ?? null : null,
      note: fn.note,
      content,
      ...(tasks === undefined ? {} : { tasks }),
      ...(replacements === undefined ? {} : { replacements }),
    };
  }

  function snapshotReplacements(id: string): OrganizationPlanReplacement[] | undefined {
    const original = priorPackageById.get(id);
    if (original) return original.replacements;
    return candidates.get(id)?.map((rule) => ({ ...rule,
        content: rule.action ? snapshotContent([rule.action])?.[0] ?? null : null,
        groupName: alternativeGroups.find((group) => group.id === rule.groupId)?.name ?? null,
        areaName: alternativeAreas.find((area) => area.id === rule.areaId)?.name ?? null,
    }));
  }

  function snapshotTasks(pkg: { id: string; content: OrganizationContentRef[]; tasks?: OrganizationPlanTaskInput[] }, replacements: OrganizationPlanReplacement[] | undefined): OrganizationPlanTask[] | undefined | null {
    const old = priorPackageById.get(pkg.id);
    if (old && !old.tasks && !pkg.tasks) return undefined;
    const keys = new Set(pkg.content.map(contentKey));
    const entries = (pkg.tasks ?? old?.tasks?.map(({ content, assignedPerson, ...task }) => ({
      ...task, ref: content, assignedPersonId: assignedPerson?.id ?? null,
    })) ?? []).filter((task) => !task.fromPackage || keys.has(contentKey(task.ref)));
    const standardKeys = new Set(entries.filter((entry) => entry.fromPackage).map((entry) => contentKey(entry.ref)));
    if (standardKeys.size !== entries.filter((entry) => entry.fromPackage).length) return null;
    for (const ref of pkg.content) {
      if (standardKeys.has(contentKey(ref))) continue;
      const retained = old?.tasks?.find((task) => task.fromPackage && contentKey(task.content) === contentKey(ref));
      entries.push({ id: retained?.id ?? randomUUID(), ref, fromPackage: true, context: retained?.context ?? "",
        assignedPersonId: retained?.assignedPerson?.id ?? null, startMinuteOfDay: retained?.startMinuteOfDay ?? null, endMinuteOfDay: retained?.endMinuteOfDay ?? null });
    }
    const tasks: OrganizationPlanTask[] = [];
    const adopted = new Set<string>();
    for (const { ref, assignedPersonId, id, context, startMinuteOfDay, endMinuteOfDay, replacementId, replacesTaskId, fromPackage } of entries) {
      const original = old?.tasks?.find((task) => task.id === id);
      if (original && (contentKey(original.content) !== contentKey(ref) || original.replacementId !== replacementId ||
        original.replacesTaskId !== replacesTaskId || original.fromPackage !== fromPackage)) return null;
      const rule = replacementId ? replacements?.find((entry) => entry.id === replacementId) : undefined;
      if (replacementId) {
        if (!rule?.content || !rule.action || contentKey(rule.action) !== contentKey(ref)) return null;
        const target = entries.find((task) => task.id === replacesTaskId && !task.replacementId);
        if (!original && (rule.task ? !target || contentKey(target.ref) !== contentKey(rule.task) : replacesTaskId !== undefined)) return null;
        const adoptionKey = JSON.stringify([replacementId, replacesTaskId]);
        if (adopted.has(adoptionKey)) return null;
        adopted.add(adoptionKey);
      }
      const content = original?.content ?? rule?.content ?? snapshotContent([ref])?.[0];
      if (!content) return null;
      tasks.push({ id, context, startMinuteOfDay, endMinuteOfDay, content,
        assignedPerson: assignedPersonId ? peopleById.get(assignedPersonId)! : null,
        ...(replacementId === undefined ? {} : { replacementId }),
        ...(replacesTaskId === undefined ? {} : { replacesTaskId }),
        ...(fromPackage ? { fromPackage } : {}),
      });
    }
    return tasks;
  }

  const snapshotGroups = [];
  for (const group of groupsInput) {
    if (group.sourceGroupId && !groupIdSet.has(group.sourceGroupId)) return null;
    const content = snapshotContent(group.content);
    const replacements = snapshotReplacements(group.id);
    const tasks = snapshotTasks(group, replacements);
    const functions = group.functions.map(snapshotFunction);
    if (!content || tasks === null || functions.some((fn) => fn === null)) return null;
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
      ...(group.packagePersonId === undefined ? old?.packagePerson === undefined ? {} : { packagePerson: old.packagePerson }
        : { packagePerson: group.packagePersonId ? peopleById.get(group.packagePersonId)! : null }),
      note: group.note,
      content,
      ...(tasks === undefined ? {} : { tasks }),
      ...(replacements === undefined ? {} : { replacements }),
      functions: functions as OrganizationPlanFunction[],
    });
  }
  const ungroupedFunctions = input.draft.ungroupedFunctions.map(snapshotFunction);
  if (ungroupedFunctions.some((fn) => fn === null)) return null;
  const frozenProfiles = previous?.taskProfiles;
  const taskProfiles = previous && !frozenProfiles ? undefined : [
    ...(frozenProfiles ?? []),
    ...await readPlanTaskProfiles(input.practiceId, people.filter(({ id }) => !frozenProfiles?.some((entry) => entry.personId === id))),
  ];
  const frozenOrganizationRules = previous ? previous.organizationRules : organizationRules;
  const snapshot = {
    snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
    workloadBaseline: input.workloadBaseline,
    groups: snapshotGroups,
    ungroupedFunctions: ungroupedFunctions as OrganizationPlanFunction[],
    ...(taskProfiles === undefined ? {} : { taskProfiles }),
    ...(frozenOrganizationRules === undefined ? {} : { organizationRules: frozenOrganizationRules }),
  };
  return isOrganizationPlanSnapshot(snapshot) ? snapshot : null;
}

function ruleRefKey(ref: OrganizationRuleRef): string {
  return `${ref.kind}:${ref.id}`;
}
