import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";
import { contentKey, contentReference, contentVersionKey, parseReplacements, replacementActions, validateTemplateStructure, type OrganizationContentRef, type OrganizationReplacement } from "@/lib/practiceOrganization/validation";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import { projectOrganizationChain } from "@/lib/practiceOrganization/chainProjection";
import { readPlanTaskProfiles } from "./organizationPlanProfiles";
import { organizationPlanRuleReferenceKeys } from "./organizationPlanRuleSelection";
import { readOrganizationPlanRuleSnapshots } from "./organizationPlanRuleResolution";
import { functionAssignmentConflicts, functionWorkCoverage, snapshotFunctionSuitability, snapshotFunctionWindow, type ImpactWork } from "./impactAnalysis";
import { PLANNING_TIME_ZONE } from "./dates";
import {
  isOrganizationPlanSnapshot,
  projectPackageContent,
  packageTaskInputs,
  planTaskSuitability,
  type OrganizationPlanContentSnapshot,
  type OrganizationPlanDraft,
  type OrganizationPlanDraftFunctionInput,
  type OrganizationPlanFunction,
  type OrganizationPlanGroupSnapshot,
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
  timeZone?: string;
  draft: OrganizationPlanDraft;
  workloadBaseline: OrganizationPlanWorkloadBaseline | null;
  previous?: unknown;
  sourceTemplateId?: string | null;
  strategicVariant?: OrganizationPlanStrategicVariant;
  operationalPlan?: OrganizationPlanSnapshot["operationalPlan"];
  loadAssignmentWork?: () => Promise<ImpactWork | undefined>;
  onBuildError?: (message: string) => void;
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
  const priorPackageContent = new Map(priorPackages.map((pkg) => [pkg.id,
    new Map(pkg.content.map((ref) => [contentVersionKey(ref), ref])),
  ]));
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
  for (const pkg of priorPackages) for (const task of pkg.tasks ?? []) {
    if (task.assignedPerson) priorPeople.set(task.assignedPerson.id, task.assignedPerson);
  }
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
  const newRefs = [...packages.flatMap((pkg) => [
    ...pkg.content.filter((ref) => !priorPackageContent.get(pkg.id)?.has(contentVersionKey(ref))),
    ...(pkg.tasks ?? []).filter((task) => !task.fromPackage && !task.replacementId && !priorPackageById.get(pkg.id)?.tasks?.some((old) =>
      old.id === task.id && contentVersionKey(old.content) === contentVersionKey(task.ref))).map((task) => task.ref),
  ]), ...replacementActions(rules)];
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
  const unavailableGroup = groupIds.find((id) => !groups.some((group) => group.id === id && (!group.archived_at || retainedSourceGroupIds.has(id))));
  const unavailableArea = newlySelectedAreaIds.find((id) => !areas.some((area) => area.id === id));
  if (unavailableGroup || unavailableArea) {
    input.onBuildError?.(unavailableGroup ? `Quellgruppe ${unavailableGroup} ist in dieser Praxis nicht verfügbar.`
      : `Bereich ${unavailableArea} ist in dieser Praxis nicht verfügbar.`);
    return null;
  }
  if (!hasOnlyRetainedArchivedPeople) return null;
  const groupIdSet = new Set(groups.map((group) => group.id));
  const areaById = new Map(areas.map((area) => [area.id, area.name]));
  const peopleById = new Map<string, OrganizationPlanPersonSnapshot>([
    ...people.filter(({ archived_at }) => !archived_at).map(({ id, name, initials, color }) => [id, { id, name, initials, color }] as const),
    ...priorPeople,
    ...(input.strategicVariant?.people.map(({ profile: _profile, areaIds: _areaIds, ...person }) => [person.id, person] as const) ?? []),
  ]);
  if (personIds.some((id) => !peopleById.has(id))) return null;
  const libraryByKey = new Map(library.map((item) => [contentVersionKey(item), item]));

  function snapshotContent(contentRefs: OrganizationContentRef[], packageId?: string): OrganizationPlanContentSnapshot[] | null {
    const result: OrganizationPlanContentSnapshot[] = [];
    for (const ref of contentRefs) {
      const existing = packageId ? priorPackageContent.get(packageId)?.get(contentVersionKey(ref)) : undefined;
      if (existing) {
        result.push(existing);
        continue;
      }
      if (ref.stepId) return null;
      const item = libraryByKey.get(contentVersionKey(ref));
      if (!item || !item.availableForPlan) {
        if (packageId) input.onBuildError?.(`Bibliotheksreferenz ${ref.kind}:${ref.id} ist nicht planbar.`);
        return null;
      }
      result.push({
        ...contentReference(item),
        ...(item.origin ? { origin: item.origin } : {}),
        title: item.title,
        description: item.description,
        version: item.version ?? null,
        ...(item.catalogSeriesId ? { catalogSeriesId: item.catalogSeriesId } : {}),
        notices: item.notices,
        ...(item.standards ? { standards: item.standards } : {}),
        ...(item.steps ? { steps: item.steps } : {}),
        ...(item.chainDefinition ? { chainDefinition: item.chainDefinition } : {}),
      });
    }
    return result;
  }

  function snapshotFunction(fn: OrganizationPlanDraftFunctionInput): OrganizationPlanFunction | null {
    const content = snapshotContent(fn.content, fn.id);
    if (!content) return null;
    const replacements = snapshotReplacements(fn.id);
    const tasks = snapshotTasks(fn, content, replacements);
    if (tasks === null) return null;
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
    return candidates.get(id)?.flatMap((rule) => {
      if ((rule.task && rule.task.kind !== "process" && !rule.task.stepId) || (rule.action && rule.action.kind !== "process")) return [];
      const content = rule.action ? snapshotContent([rule.action])?.[0] ?? null : null;
      if (rule.action && !content) return [];
      return [{ ...rule, content,
        groupName: alternativeGroups.find((group) => group.id === rule.groupId)?.name ?? null,
        areaName: alternativeAreas.find((area) => area.id === rule.areaId)?.name ?? null,
        ...(rule.closure ? { closureAreaName: alternativeAreas.find((area) => area.id === rule.closure!.areaId)?.name ?? null } : {}),
      }];
    });
  }

  function snapshotTasks(pkg: { id: string; content: OrganizationContentRef[]; tasks?: OrganizationPlanTaskInput[] }, contentSnapshots: OrganizationPlanContentSnapshot[],
    replacements: OrganizationPlanReplacement[] | undefined): OrganizationPlanTask[] | undefined | null {
    const old = priorPackageById.get(pkg.id);
    if (old && !old.tasks && !pkg.tasks) return undefined;
    const expanded = projectPackageContent(contentSnapshots, (ref) => ref);
    const byKey = new Map(contentSnapshots.map((ref) => [contentVersionKey(ref), ref]));
    const packageRefs = new Map(expanded.map((ref) => [contentKey(ref), ref]));
    const previousInputs = old?.tasks?.map(({ content, assignedPerson, ...task }) => ({
      ...task, ref: content, assignedPersonId: assignedPerson?.id ?? null,
    }));
    const rawTasks = pkg.tasks ?? previousInputs;
    if (rawTasks?.some(({ ref, fromPackage }) => ref.stepId && (!fromPackage || !packageRefs.has(contentKey(ref))))) return null;
    if (contentSnapshots.some((ref) => ref.chainDefinition && !projectOrganizationChain(ref.chainDefinition).canScheduleTogether(
      (rawTasks ?? []).flatMap((task) => task.chainScheduled && task.ref.stepId && task.ref.id === ref.id ? [task.ref.stepId] : [])))) return null;
    if (contentSnapshots.some((ref) => ref.chainDefinition)) {
      const pinned = new Set<string>();
      const series = new Set<string>();
      for (const ref of expanded) {
        const processId = ref.kind === "process" ? ref.id : ref.processId;
        const context = ref.kind === "chain" ? ref.id : null;
        const pinKey = JSON.stringify([context, processId]);
        const seriesKey = JSON.stringify([context, ref.catalogSeriesId]);
        if (processId && pinned.has(pinKey)) return null;
        if (processId) pinned.add(pinKey);
        if (ref.catalogSeriesId && series.has(seriesKey)) return null;
        if (ref.catalogSeriesId) series.add(seriesKey);
      }
    }
    const entries = packageTaskInputs(pkg.content, rawTasks, (ref) => byKey.get(contentVersionKey(ref)))
      .map((task) => ({ ...task, id: task.id || previousInputs?.find((oldTask) => oldTask.fromPackage && contentKey(oldTask.ref) === contentKey(task.ref))?.id || randomUUID(),
        ref: task.fromPackage ? packageRefs.get(contentKey(task.ref))! : task.ref }));
    const standardKeys = new Set(entries.filter((entry) => entry.fromPackage).map((entry) => contentKey(entry.ref)));
    if (standardKeys.size !== entries.filter((entry) => entry.fromPackage).length) return null;
    const tasks: OrganizationPlanTask[] = [];
    const adopted = new Set<string>();
    const delegated = new Set<string>();
    for (const { ref, assignedPersonId, id, context, startMinuteOfDay, endMinuteOfDay, flexible, timing, replacementId, replacesTaskId,
      fromPackage, needsReassignment, excludedAssigneeIds, appliedAbsenceResponse, chainScheduled } of entries) {
      const original = old?.tasks?.find((task) => task.id === id);
      if (original && (contentKey(original.content) !== contentKey(ref) || original.replacementId !== replacementId ||
        original.replacesTaskId !== replacesTaskId || original.fromPackage !== fromPackage)) return null;
      const rule = replacementId ? replacements?.find((entry) => entry.id === replacementId) : undefined;
      if (!fromPackage && !original && ref.kind === "chain") return null;
      if (replacementId) {
        if (!rule?.content || !rule.action || (!original && ref.kind !== "process") || contentVersionKey(rule.action) !== contentVersionKey(ref)) return null;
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
        ? original.content : rule?.content ?? (fromPackage ? packageRefs.get(contentKey(ref)) : snapshotContent([ref])?.[0]);
      if (!content) return null;
      tasks.push({ id, context, startMinuteOfDay, endMinuteOfDay, ...(flexible === undefined ? {} : { flexible }), ...(timing ? { timing } : {}), content,
        assignedPerson: assignedPersonId ? peopleById.get(assignedPersonId)! : null,
        ...(replacementId === undefined ? {} : { replacementId }),
        ...(replacesTaskId === undefined ? {} : { replacesTaskId }),
        ...(fromPackage ? { fromPackage } : {}),
        ...(needsReassignment ? { needsReassignment } : {}),
        ...(excludedAssigneeIds?.length ? { excludedAssigneeIds } : {}),
        ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}),
        ...(chainScheduled ? { chainScheduled } : {}),
      });
    }
    return tasks;
  }

  const snapshotGroups = [];
  for (const group of groupsInput) {
    if (group.sourceGroupId && !groupIdSet.has(group.sourceGroupId)) return null;
    const content = snapshotContent(group.content, group.id);
    if (!content) return null;
    const replacements = snapshotReplacements(group.id);
    const tasks = snapshotTasks(group, content, replacements);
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
  const containsChains = [...snapshotGroups, ...snapshotGroups.flatMap((group) => group.functions), ...ungroupedFunctions].some((pkg) =>
    pkg?.content.some((ref) => !!ref.chainDefinition));
  const profilePeople = containsChains && !previous ? await prisma.practicePlanningPerson.findMany({
    where: { practice_id: input.practiceId, archived_at: null }, select: { id: true, task_profile: true },
  }) : people;
  const taskProfiles = previous && !frozenProfiles ? undefined : [
    ...(frozenProfiles ?? []),
    ...await readPlanTaskProfiles(input.practiceId, profilePeople.filter(({ id }) => !frozenProfiles?.some((entry) => entry.personId === id))),
    ...(input.strategicVariant?.people.flatMap(({ profile }) => (frozenProfiles ?? []).some(({ personId }) => personId === profile.personId) ? [] : [profile]) ?? []),
  ];
  function hasValidChainAssignments(pkg: { id: string; tasks?: OrganizationPlanTask[] }, sourceGroupId?: string | null) {
    return (pkg.tasks ?? []).every((task) => {
      const personId = task.assignedPerson?.id;
      if (!task.content.stepId || !personId) return true;
      const original = priorPackageById.get(pkg.id)?.tasks?.find(({ id }) => id === task.id);
      if (original?.assignedPerson?.id === personId) return true;
      return !task.excludedAssigneeIds?.includes(personId) && planTaskSuitability(taskProfiles, personId, task.content, "regular", sourceGroupId) === "included";
    });
  }
  if (snapshotGroups.some((group) => !hasValidChainAssignments(group, group.sourceGroupId) ||
    group.functions.some((fn) => !hasValidChainAssignments(fn, group.sourceGroupId))) ||
    ungroupedFunctions.some((fn) => fn && !hasValidChainAssignments(fn))) return null;
  const zone = input.timeZone ?? PLANNING_TIME_ZONE;
  const concrete = Boolean(input.strategicVariant || input.loadAssignmentWork);
  let currentWork: Promise<ImpactWork | undefined> | undefined;
  const priorFunctions = new Map<string, { fn: OrganizationPlanFunction; group?: OrganizationPlanGroupSnapshot }>([
    ...(previous?.groups.flatMap((group) => group.functions.map((fn) => [fn.id, { fn, group }] as const)) ?? []),
    ...(previous?.ungroupedFunctions.map((fn) => [fn.id, { fn, group: undefined }] as const) ?? []),
  ]);
  function assignmentRetained(fnId: string, personId: string, group: OrganizationPlanGroupSnapshot | undefined,
    segment?: { id: string; startMinuteOfDay: number; endMinuteOfDay: number }) {
    const prior = priorFunctions.get(fnId);
    if (!prior || prior.group?.id !== group?.id || prior.group?.date !== group?.date ||
      prior.group?.startMinuteOfDay !== group?.startMinuteOfDay || prior.group?.endMinuteOfDay !== group?.endMinuteOfDay) return false;
    return segment ? prior.fn.assignments?.some((entry) => entry.id === segment.id && entry.person.id === personId &&
      entry.startMinuteOfDay === segment.startMinuteOfDay && entry.endMinuteOfDay === segment.endMinuteOfDay) === true
      : prior.fn.assignedPerson?.id === personId;
  }
  const functions = [...snapshotGroups.flatMap((group) => group.functions.map((fn) => ({ fn, group }))),
    ...ungroupedFunctions.flatMap((fn) => fn ? [{ fn, group: undefined }] : [])];
  for (const { fn, group } of functions) {
    const valid = async (personId: string, segment?: NonNullable<OrganizationPlanFunction["assignments"]>[number]) => {
      if (assignmentRetained(fn.id, personId, group, segment)) return true;
      const window = concrete ? snapshotFunctionWindow(fn, group, input.startDate, zone, segment) : null;
      const suitability = snapshotFunctionSuitability({ taskProfiles }, fn, group, personId, window ?? undefined, group?.date ?? input.startDate, zone);
      if (!concrete) return suitability !== "excluded";
      if (suitability !== "included" || !window) return false;
      const roleWindow = segment && snapshotFunctionWindow(fn, group, input.startDate, zone);
      if (roleWindow && (window.start < roleWindow.start || window.end > roleWindow.end)) return false;
      const work = input.strategicVariant ? { intervals: input.strategicVariant.intervals } : await (currentWork ??= input.loadAssignmentWork?.());
      return functionWorkCoverage(work, personId, window).status === "full";
    };
    if (fn.assignedPerson && !await valid(fn.assignedPerson.id)) return null;
    for (const segment of fn.assignments ?? []) if (!await valid(segment.person.id, segment)) return null;
  }
  const chains = new Map([...snapshotGroups, ...functions.map(({ fn }) => fn)].flatMap(({ content }) =>
    content.filter(({ chainDefinition }) => chainDefinition).map((ref) => [contentKey(ref), ref] as const)));
  if (functionAssignmentConflicts(input.draft, zone, input.startDate, chains).some(({ left, right }) => [left, right].some((entry) => {
    const current = functions.find(({ fn }) => fn.id === entry.functionId);
    return !current || !assignmentRetained(entry.functionId, entry.personId, current.group,
      current.fn.assignments?.find(({ id }) => id === entry.segmentId));
  }))) return null;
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
  return isOrganizationPlanSnapshot(snapshot, () => {
    input.onBuildError?.("Der Organisationsplan ist zu umfangreich. Bitte speichere einen kürzeren Zeitraum oder reduziere die Inhalte.");
  }) ? snapshot : null;
}
