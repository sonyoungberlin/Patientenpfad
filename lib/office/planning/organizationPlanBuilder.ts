import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";
import { contentKey, contentReference, contentVersionKey, parseReplacements, replacementActions, validateTemplateStructure, type OrganizationContentRef, type OrganizationReplacement } from "@/lib/practiceOrganization/validation";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import { readPlanTaskProfiles } from "./organizationPlanProfiles";
import { organizationPlanRuleReferenceKeys } from "./organizationPlanRuleSelection";
import { readOrganizationPlanRuleSnapshots } from "./organizationPlanRuleResolution";
import {
  isOrganizationPlanSnapshot,
  type OrganizationPlanContentSnapshot,
  type OrganizationPlanDraft,
  type OrganizationPlanDraftFunctionInput,
  type OrganizationPlanFunction,
  type OrganizationPlanPersonSnapshot,
  type OrganizationPlanStrategicVariant,
  type OrganizationPlanSnapshot,
  type OrganizationPlanTask,
  type OrganizationPlanTaskInput,
  type OrganizationPlanReplacement,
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
  strategicVariant?: OrganizationPlanStrategicVariant;
  operationalPlan?: OrganizationPlanSnapshot["operationalPlan"];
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
  for (const content of (previous?.groups.flatMap((group) => group.content) ?? [])) priorContent.set(contentVersionKey(content), content);
  for (const fn of [...(previous?.groups.flatMap((group) => group.functions) ?? []), ...(previous?.ungroupedFunctions ?? [])]) {
    for (const content of fn.content) priorContent.set(contentVersionKey(content), content);
  }
  for (const pkg of priorPackages) for (const task of pkg.tasks ?? []) {
    priorContent.set(contentVersionKey(task.content), task.content);
    if (task.assignedPerson) priorPeople.set(task.assignedPerson.id, task.assignedPerson);
  }
  for (const pkg of priorPackages) for (const rule of pkg.replacements ?? []) if (rule.content) priorContent.set(contentVersionKey(rule.content), rule.content);
  const retainedPersonSelections = new Set<string>();
  const retainPerson = (slot: string, personId: string | undefined) => {
    if (personId) retainedPersonSelections.add(`${slot}:${personId}`);
  };
  for (const group of previous?.groups ?? []) {
    for (const person of group.people) retainPerson(`group-member:${group.id}`, person.id);
    if (group.packagePerson) retainPerson(`group-package:${group.id}`, group.packagePerson.id);
    for (const fn of group.functions) {
      if (fn.assignedPerson) retainPerson(`function-assigned:${fn.id}`, fn.assignedPerson.id);
      if (fn.suggestedPerson) retainPerson(`function-suggested:${fn.id}`, fn.suggestedPerson.id);
      for (const assignment of fn.assignments ?? []) retainPerson(`function-assignment:${fn.id}:${assignment.id}`, assignment.person.id);
    }
  }
  for (const fn of previous?.ungroupedFunctions ?? []) {
    if (fn.assignedPerson) retainPerson(`function-assigned:${fn.id}`, fn.assignedPerson.id);
    if (fn.suggestedPerson) retainPerson(`function-suggested:${fn.id}`, fn.suggestedPerson.id);
    for (const assignment of fn.assignments ?? []) retainPerson(`function-assignment:${fn.id}:${assignment.id}`, assignment.person.id);
  }
  for (const pkg of priorPackages) for (const task of pkg.tasks ?? []) {
    if (task.assignedPerson) retainPerson(`task:${pkg.id}:${task.id}`, task.assignedPerson.id);
  }

  const groupsInput = input.draft.groups;
  const groupIds = [...new Set(groupsInput.flatMap((group) => group.sourceGroupId ? [group.sourceGroupId] : []))];
  const areaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds))];
  const priorAreaIdsByDraftGroup = new Map((previous?.groups ?? []).map((group) => [group.id, new Set(group.areaIds)]));
  const newlySelectedAreaIds = [...new Set(groupsInput.flatMap((group) => group.areaIds.filter((id) => !priorAreaIdsByDraftGroup.get(group.id)?.has(id))))];
  const personIds = [...new Set(groupsInput.flatMap((group) => group.personIds).concat(
    groupsInput.flatMap((group) => group.packagePersonId ? [group.packagePersonId] : []),
    [...groupsInput.flatMap((group) => group.functions), ...input.draft.ungroupedFunctions]
      .flatMap((fn) => [fn.assignedPersonId, fn.suggestedPersonId, ...(fn.assignments ?? []).map(({ personId }) => personId)]
        .filter((id): id is string => Boolean(id))),
    packages.flatMap((pkg) => (pkg.tasks ?? []).flatMap((task) => task.assignedPersonId ? [task.assignedPersonId] : [])),
  ))];
  const hypotheticalIds = new Set(input.strategicVariant?.people.map(({ id }) => id) ?? []);
  const templateIds = [...new Set([input.sourceTemplateId, ...[
    ...groupsInput.flatMap((group) => group.functions), ...input.draft.ungroupedFunctions,
  ].flatMap((fn) => fn.originTemplate?.templateId ?? [])].filter((id): id is string => Boolean(id)))];
  const refs = [...groupsInput.flatMap((group) => group.content),
    ...groupsInput.flatMap((group) => group.functions.flatMap((fn) => fn.content)),
    ...input.draft.ungroupedFunctions.flatMap((fn) => fn.content),
    ...packages.flatMap((pkg) => (pkg.tasks ?? []).map((task) => task.ref))];
  const [groups, areas, people, templates] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({
      where: { practice_id: input.practiceId, id: { in: groupIds } }, select: { id: true, archived_at: true, replacement_rules: true },
    }) : [],
    newlySelectedAreaIds.length ? prisma.practicePlanningArea.findMany({
      where: { practice_id: input.practiceId, id: { in: newlySelectedAreaIds }, archived_at: null }, select: { id: true, name: true },
    }) : [],
    personIds.some((id) => !hypotheticalIds.has(id)) ? prisma.practicePlanningPerson.findMany({
      where: { practice_id: input.practiceId, id: { in: personIds.filter((id) => !hypotheticalIds.has(id)) } },
      select: { id: true, name: true, initials: true, color: true, task_profile: true, archived_at: true },
    }) : [],
    !previous && templateIds.length > 0
      ? templateIds.length > 1 || templateIds[0] !== input.sourceTemplateId
        ? prisma.practiceOrganizationTemplate.findMany({
          where: { id: { in: templateIds }, practice_id: input.practiceId, archived_at: null }, select: { id: true, structure: true },
        })
        : prisma.practiceOrganizationTemplate.findFirst({
          where: { id: input.sourceTemplateId, practice_id: input.practiceId, archived_at: null }, select: { id: true, structure: true },
        }).then((template) => template ? [template] : [])
      : [],
  ]);
  const planRefKeys = organizationPlanRuleReferenceKeys(input.draft);
  const organizationRules = previous ? undefined : await readOrganizationPlanRuleSnapshots(input.practiceId, planRefKeys);
  const slotRules = new Map<string, { rules: OrganizationReplacement[] | undefined; groupId: string | null }>();
  for (const template of templates) {
    const structure = validateTemplateStructure(template.structure);
    const prefix = `${template.id}:`;
    for (const placement of structure?.groups ?? []) {
      for (const slot of placement.functions) slotRules.set(`${prefix}${slot.id}`, { rules: slot.replacements, groupId: placement.groupId });
    }
    for (const slot of structure?.ungroupedFunctions ?? []) slotRules.set(`${prefix}${slot.id}`, { rules: slot.replacements, groupId: null });
  }
  const rulesByGroup = new Map(groups.map((group) => [group.id, parseReplacements(group.replacement_rules) ?? []]));
  const candidates = new Map<string, OrganizationReplacement[]>();
  function prepare(id: string, rules: OrganizationReplacement[] | undefined) {
    if (priorPackageById.has(id) || !rules?.length) return;
    candidates.set(id, rules);
  }
  function prepareSlot(fn: OrganizationPlanDraftFunctionInput, sourceGroupId: string | null) {
    const source = slotRules.get(`${fn.originTemplate?.templateId ?? input.sourceTemplateId ?? ""}:${fn.originTemplate?.slotId ?? fn.id}`);
    if (source?.groupId === sourceGroupId) prepare(fn.id, source.rules);
  }
  for (const group of groupsInput) {
    prepare(group.id, group.sourceGroupId ? rulesByGroup.get(group.sourceGroupId) : undefined);
    for (const fn of group.functions) prepareSlot(fn, group.sourceGroupId);
  }
  for (const fn of input.draft.ungroupedFunctions) prepareSlot(fn, null);
  const rules = [...candidates.values()].flat();
  const alternativeGroupIds = [...new Set(rules.flatMap(({ groupId }) => groupId ? [groupId] : []))];
  const alternativeAreaIds = [...new Set(rules.flatMap(({ areaId, closure }) => [areaId, closure?.areaId].filter((id): id is string => Boolean(id))))];
  const newRefs = [...refs, ...replacementActions(rules)].filter((ref) => !priorContent.has(contentVersionKey(ref)));
  const [library, alternativeGroups, alternativeAreas] = await Promise.all([
    newRefs.length ? readOrganizationLibrary(input.practiceId, newRefs) : [],
    alternativeGroupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: input.practiceId, id: { in: alternativeGroupIds } }, select: { id: true, name: true } }) : [],
    alternativeAreaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: input.practiceId, id: { in: alternativeAreaIds } }, select: { id: true, name: true } }) : [],
  ]);
  const archivedPersonIds = new Set(people.filter((person) => person.archived_at).map((person) => person.id));
  const archivedSelectionIsRetained = (slot: string, personId: string | null | undefined) =>
    !personId || !archivedPersonIds.has(personId) || retainedPersonSelections.has(`${slot}:${personId}`);
  const hasOnlyRetainedArchivedPeople = groupsInput.every((group) =>
    group.personIds.every((personId) => archivedSelectionIsRetained(`group-member:${group.id}`, personId)) &&
    archivedSelectionIsRetained(`group-package:${group.id}`, group.packagePersonId) &&
    [...group.functions, ...input.draft.ungroupedFunctions].every((fn) =>
      archivedSelectionIsRetained(`function-assigned:${fn.id}`, fn.assignedPersonId) &&
      archivedSelectionIsRetained(`function-suggested:${fn.id}`, fn.suggestedPersonId) &&
      (fn.assignments ?? []).every(({ id, personId }) => archivedSelectionIsRetained(`function-assignment:${fn.id}:${id}`, personId))) &&
    (group.tasks ?? []).every(({ id, assignedPersonId }) => archivedSelectionIsRetained(`task:${group.id}:${id}`, assignedPersonId))) &&
    input.draft.ungroupedFunctions.every((fn) =>
      archivedSelectionIsRetained(`function-assigned:${fn.id}`, fn.assignedPersonId) &&
      archivedSelectionIsRetained(`function-suggested:${fn.id}`, fn.suggestedPersonId) &&
      (fn.assignments ?? []).every(({ id, personId }) => archivedSelectionIsRetained(`function-assignment:${fn.id}:${id}`, personId)) &&
      (fn.tasks ?? []).every(({ id, assignedPersonId }) => archivedSelectionIsRetained(`task:${fn.id}:${id}`, assignedPersonId)));
  const retainedSourceGroupIds = new Set(groupsInput.flatMap((group) => {
    const previousGroup = priorGroups.get(group.id);
    return previousGroup?.sourceGroupId === group.sourceGroupId && group.sourceGroupId ? [group.sourceGroupId] : [];
  }));
  if (groups.length !== groupIds.length || areas.length !== newlySelectedAreaIds.length || !hasOnlyRetainedArchivedPeople ||
    groups.some((group) => group.archived_at && !retainedSourceGroupIds.has(group.id))) return null;
  const groupIdSet = new Set(groups.map((group) => group.id));
  const areaById = new Map(areas.map((area) => [area.id, area.name]));
  const peopleById = new Map<string, OrganizationPlanPersonSnapshot>([
    ...people.filter(({ archived_at }) => !archived_at).map(({ id, name, initials, color }) => [id, { id, name, initials, color }] as const),
    ...priorPeople,
    ...(input.strategicVariant?.people.map(({ profile: _profile, areaIds: _areaIds, ...person }) => [person.id, person] as const) ?? []),
  ]);
  if (personIds.some((id) => !peopleById.has(id))) return null;
  const libraryByKey = new Map(library.map((item) => [contentVersionKey(item), item]));

  function snapshotContent(contentRefs: OrganizationContentRef[]): OrganizationPlanContentSnapshot[] | null {
    const result: OrganizationPlanContentSnapshot[] = [];
    for (const ref of contentRefs) {
      const existing = priorContent.get(contentVersionKey(ref));
      if (existing) {
        result.push(existing);
        continue;
      }
      const item = libraryByKey.get(contentVersionKey(ref));
      if (!item || !item.availableForPlan) return null;
      result.push({
        ...contentReference(item),
        ...(item.origin ? { origin: item.origin } : {}),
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
      ...(fn.staffingRequirement ? { staffingRequirement: fn.staffingRequirement } : {}),
      ...(fn.originTemplate ? { originTemplate: fn.originTemplate } : {}),
      title: fn.title,
      sortOrder: fn.sortOrder,
      assignedPerson: fn.assignedPersonId ? peopleById.get(fn.assignedPersonId) ?? null : null,
      suggestedPerson: fn.suggestedPersonId ? peopleById.get(fn.suggestedPersonId) ?? null : null,
      ...(fn.assignments === undefined ? {} : { assignments: fn.assignments.map(({ personId, ...assignment }) => ({
        ...assignment, person: peopleById.get(personId)!,
      })) }),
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
        ...(rule.closure ? { closureAreaName: alternativeAreas.find((area) => area.id === rule.closure!.areaId)?.name ?? null } : {}),
    }));
  }

  function snapshotTasks(pkg: { id: string; content: OrganizationContentRef[]; tasks?: OrganizationPlanTaskInput[] }, replacements: OrganizationPlanReplacement[] | undefined): OrganizationPlanTask[] | undefined | null {
    const old = priorPackageById.get(pkg.id);
    if (old && !old.tasks && !pkg.tasks) return undefined;
    const keys = new Set(pkg.content.map(contentKey));
    const packageRefs = new Map(pkg.content.map((ref) => [contentKey(ref), ref]));
    const entries = (pkg.tasks ?? old?.tasks?.map(({ content, assignedPerson, ...task }) => ({
      ...task, ref: content, assignedPersonId: assignedPerson?.id ?? null,
    })) ?? []).filter((task) => !task.fromPackage || keys.has(contentKey(task.ref)))
      .map((task) => task.fromPackage ? { ...task, ref: packageRefs.get(contentKey(task.ref))! } : task);
    const standardKeys = new Set(entries.filter((entry) => entry.fromPackage).map((entry) => contentKey(entry.ref)));
    if (standardKeys.size !== entries.filter((entry) => entry.fromPackage).length) return null;
    for (const ref of pkg.content) {
      if (standardKeys.has(contentKey(ref))) continue;
      const retained = old?.tasks?.find((task) => task.fromPackage && contentKey(task.content) === contentKey(ref));
      entries.push({ id: retained?.id ?? randomUUID(), ref, fromPackage: true, context: retained?.context ?? "", flexible: retained?.flexible ?? true,
        ...(retained?.timing ? { timing: retained.timing } : {}),
        assignedPersonId: retained?.assignedPerson?.id ?? null, startMinuteOfDay: retained?.startMinuteOfDay ?? null, endMinuteOfDay: retained?.endMinuteOfDay ?? null,
        ...(retained?.needsReassignment ? { needsReassignment: true as const } : {}),
        ...(retained?.excludedAssigneeIds ? { excludedAssigneeIds: retained.excludedAssigneeIds } : {}) });
    }
    const tasks: OrganizationPlanTask[] = [];
    const adopted = new Set<string>();
    const delegated = new Set<string>();
    for (const { ref, assignedPersonId, id, context, startMinuteOfDay, endMinuteOfDay, flexible, timing, replacementId, replacesTaskId,
      fromPackage, needsReassignment, excludedAssigneeIds, appliedAbsenceResponse } of entries) {
      const original = old?.tasks?.find((task) => task.id === id);
      if (original && (contentKey(original.content) !== contentKey(ref) || original.replacementId !== replacementId ||
        original.replacesTaskId !== replacesTaskId || original.fromPackage !== fromPackage)) return null;
      const rule = replacementId ? replacements?.find((entry) => entry.id === replacementId) : undefined;
      if (replacementId) {
        if (!rule?.content || !rule.action || contentVersionKey(rule.action) !== contentVersionKey(ref)) return null;
        const target = entries.find((task) => task.id === replacesTaskId && !task.replacementId);
        if (!original && (rule.task ? !target || contentKey(target.ref) !== contentKey(rule.task) : replacesTaskId !== undefined)) return null;
        const adoptionKey = JSON.stringify([replacementId, replacesTaskId]);
        if (adopted.has(adoptionKey)) return null;
        adopted.add(adoptionKey);
      }
      if (ref.kind === "delegated-task") {
        if (delegated.has(ref.id)) return null;
        delegated.add(ref.id);
      }
      const content = original && contentVersionKey(original.content) === contentVersionKey(ref)
        ? original.content : rule?.content ?? snapshotContent([ref])?.[0];
      if (!content) return null;
      tasks.push({ id, context, startMinuteOfDay, endMinuteOfDay, ...(flexible === undefined ? {} : { flexible }), ...(timing ? { timing } : {}), content,
        assignedPerson: assignedPersonId ? peopleById.get(assignedPersonId)! : null,
        ...(replacementId === undefined ? {} : { replacementId }),
        ...(replacesTaskId === undefined ? {} : { replacesTaskId }),
        ...(fromPackage ? { fromPackage } : {}),
        ...(needsReassignment ? { needsReassignment } : {}),
        ...(excludedAssigneeIds?.length ? { excludedAssigneeIds } : {}),
        ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}),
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
    ...(input.strategicVariant?.people.flatMap(({ profile }) => (frozenProfiles ?? []).some(({ personId }) => personId === profile.personId) ? [] : [profile]) ?? []),
  ];
  const frozenOrganizationRules = previous ? previous.organizationRules : organizationRules;
  const snapshot = {
    snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
    workloadBaseline: input.workloadBaseline,
    groups: snapshotGroups,
    ungroupedFunctions: ungroupedFunctions as OrganizationPlanFunction[],
    ...(taskProfiles === undefined ? {} : { taskProfiles }),
    ...(frozenOrganizationRules === undefined ? {} : { organizationRules: frozenOrganizationRules }),
    ...(input.strategicVariant ? { strategicVariant: input.strategicVariant } : {}),
    ...(input.operationalPlan ?? previous?.operationalPlan ? { operationalPlan: input.operationalPlan ?? previous?.operationalPlan } : {}),
    ...(previous?.regularStaffing ? { regularStaffing: previous.regularStaffing } : {}),
  };
  return isOrganizationPlanSnapshot(snapshot) ? snapshot : null;
}
