import { parseChainDefinition } from "@/lib/practiceChains/validate";
import type { PracticeCaseChainDefinition } from "@/lib/practiceChains/types";
import { contentKey, contentReference, parseContentRefs, parseOrganizationRuleDefinition, parseReplacements, parseTaskTiming, type OrganizationContentRef, type OrganizationReplacement, type OrganizationRuleDefinition, type OrganizationStaffingRequirement, type TaskTiming } from "@/lib/practiceOrganization/validation";
import type { PlanningCoverage } from "./types";
import type { PlanningProviderId } from "./provider";

export const ORGANIZATION_PLAN_SNAPSHOT_VERSION = 2 as const;
export type OrganizationPlanBaselineAction = "preserve" | "capture" | "clear";

export type OrganizationPlanWorkloadBaseline = {
  completeness: "complete";
  capturedAt: string;
  source: { provider: PlanningProviderId; id: string };
  period: { startDate: string; endDate: string; timeZone: string };
  intervals: { personId: string; personName: string; startAt: string; endAt: string; timeZone: string }[];
} & ({ baselineVersion: 1 } | { baselineVersion: 2; coverage: PlanningCoverage });

export type OrganizationPlanRegularStaffing = {
  version: 1;
  sourceWishPlanId: string;
  sourceWishPlanVersion: number;
  confirmedBy: string;
  confirmedAt: string;
  source: {
    provider: "TIMEMONKEY";
    id: string;
    capturedAt: string;
    period: { startDate: string; endDate: string; timeZone: string };
    coverageUnproven: boolean;
    coverage?: PlanningCoverage;
  };
  people: OrganizationPlanPersonSnapshot[];
  shifts: { id: string; personId: string; startAt: string; endAt: string; timeZone: string; availabilityUnclear?: true }[];
  assignments: { id: string; sourceShiftId: string; functionId: string; personId: string; startAt: string; endAt: string; startMinuteOfWeek: number; endMinuteOfWeek: number }[];
};

export type OrganizationPlanContentSnapshot = OrganizationContentRef & {
  origin?: string;
  title: string;
  description: string | null;
  version: number | null;
  catalogSeriesId?: string;
  notices: string[];
  standards?: { title: string; decision?: string; criteria: string[]; implementation: string }[];
  steps?: { id: string; processId: string; catalogSeriesId?: string; title: string; version: number; required?: boolean; standards: { title: string; decision?: string; criteria: string[]; implementation: string }[] }[];
  chainDefinition?: PracticeCaseChainDefinition;
  processId?: string;
  required?: boolean;
};

export type OrganizationPlanTaskInput = {
  id: string;
  ref: OrganizationContentRef;
  context: string;
  startMinuteOfDay: number | null;
  endMinuteOfDay: number | null;
  flexible?: boolean;
  timing?: TaskTiming;
  assignedPersonId: string | null;
  needsReassignment?: true;
  excludedAssigneeIds?: string[];
  replacementId?: string;
  replacesTaskId?: string;
  appliedAbsenceResponse?: { ruleId: string; outcome: "omit" | "restrict" | "alternative"; note?: string };
  fromPackage?: true;
  chainScheduled?: true;
};

export type OrganizationPlanReplacement = OrganizationReplacement & {
  content: OrganizationPlanContentSnapshot | null;
  groupName: string | null;
  areaName: string | null;
  closureAreaName?: string | null;
};

export type OrganizationPlanFunctionAssignmentInput = {
  id: string;
  personId: string;
  startMinuteOfDay: number;
  endMinuteOfDay: number;
};

export type OrganizationPlanFunctionAssignment = Omit<OrganizationPlanFunctionAssignmentInput, "personId"> & {
  person: OrganizationPlanPersonSnapshot;
};

export type OrganizationPlanTask = Omit<OrganizationPlanTaskInput, "ref" | "assignedPersonId"> & {
  content: OrganizationPlanContentSnapshot;
  assignedPerson: OrganizationPlanPersonSnapshot | null;
};

export type OrganizationPlanFunction = {
  id: string;
  staffingRequirement?: OrganizationStaffingRequirement;
  originTemplate?: { templateId: string; slotId: string };
  title: string;
  sortOrder: number;
  assignedPerson: OrganizationPlanPersonSnapshot | null;
  suggestedPerson: OrganizationPlanPersonSnapshot | null;
  assignments?: OrganizationPlanFunctionAssignment[];
  note: string;
  content: OrganizationPlanContentSnapshot[];
  tasks?: OrganizationPlanTask[];
  replacements?: OrganizationPlanReplacement[];
};

export type OrganizationPlanPersonSnapshot = {
  id: string;
  name: string;
  initials: string;
  color: string;
  hypothetical?: true;
};

export type OrganizationPlanGroupSnapshot = {
  id: string;
  sourceGroupId: string | null;
  date: string;
  name: string;
  sortOrder: number;
  startMinuteOfDay: number | null;
  endMinuteOfDay: number | null;
  areaIds: string[];
  areaNames: string[];
  people: OrganizationPlanPersonSnapshot[];
  packagePerson?: OrganizationPlanPersonSnapshot | null;
  note: string;
  content: OrganizationPlanContentSnapshot[];
  functions: OrganizationPlanFunction[];
  tasks?: OrganizationPlanTask[];
  replacements?: OrganizationPlanReplacement[];
};

export type OrganizationPlanSnapshot = {
  snapshotVersion: typeof ORGANIZATION_PLAN_SNAPSHOT_VERSION;
  workloadBaseline: OrganizationPlanWorkloadBaseline | null;
  groups: OrganizationPlanGroupSnapshot[];
  ungroupedFunctions: OrganizationPlanFunction[];
  taskProfiles?: OrganizationPlanTaskProfile[];
  organizationRules?: OrganizationPlanRuleSnapshot[];
  strategicVariant?: OrganizationPlanStrategicVariant;
  operationalPlan?: { sourcePlanId: string; assignmentBaseline?: OrganizationPlanAssignmentBaseline };
  regularStaffing?: OrganizationPlanRegularStaffing;
};

export type OrganizationPlanAssignmentBaseline = {
  version: 1;
  assignments: { taskKey: string; personId: string; personName: string; startMinuteOfDay: number | null; endMinuteOfDay: number | null; ref?: OrganizationContentRef }[];
};

export type OrganizationPlanTaskProfile = {
  personId: string;
  included: OrganizationContentRef[];
  excluded: OrganizationContentRef[];
  pending?: OrganizationContentRef[];
  additional?: OrganizationContentRef[];
  chainExclusions?: { groupId: string; ref: OrganizationContentRef }[];
};

export type OrganizationPlanStrategicVariant = {
  source: string;
  sourceIntervals: { personId: string; startAt: string; endAt: string }[];
  intervals: { personId: string; startAt: string; endAt: string }[];
  people: (OrganizationPlanPersonSnapshot & { hypothetical: true; areaIds: string[]; profile: OrganizationPlanTaskProfile })[];
};

export type OrganizationPlanRuleSnapshot = {
  id: string;
  definition: OrganizationRuleDefinition;
  referenceLabels: { trigger?: string; target?: string; scope?: string | null };
};

export function hasLegacyPlanContent(snapshot: OrganizationPlanSnapshot): boolean {
  return [...snapshot.groups, ...snapshot.groups.flatMap((group) => group.functions), ...snapshot.ungroupedFunctions].some((entry) =>
    [...entry.content, ...(entry.tasks ?? []).map((task) => task.content)].some((ref) =>
      ref.kind !== "process" && !(ref.kind === "chain" && (ref.chainDefinition || ref.stepId))) ||
    (entry.replacements ?? []).some(({ action, task }) => (action && action.kind !== "process") || (task && task.kind !== "process" && !task.stepId)));
}

export function organizationChainStepContents<T extends OrganizationContentRef & Pick<OrganizationPlanContentSnapshot, "chainDefinition" | "steps">>(content: T) {
  if (content.kind !== "chain" || !content.chainDefinition) return undefined;
  return (content.steps ?? []).map(({ id, ...step }) => ({
    ...step, kind: "chain" as const, id: content.id, stepId: id, description: null, notices: [],
  }));
}

export function projectPackageContent<T extends OrganizationContentRef>(content: T[], resolve: (ref: T) => Parameters<typeof organizationChainStepContents>[0] | undefined) {
  return content.flatMap<T | NonNullable<ReturnType<typeof organizationChainStepContents>>[number]>((ref) =>
    organizationChainStepContents(resolve(ref) ?? ref) ?? [ref]);
}

export function packageTaskInputs(content: OrganizationContentRef[], inputs: OrganizationPlanTaskInput[] | undefined,
  resolve: (ref: OrganizationContentRef) => Parameters<typeof organizationChainStepContents>[0] | undefined) {
  const refs = new Map(projectPackageContent(content, resolve).map((ref) => [contentKey(ref), ref]));
  const explicit = (inputs ?? []).filter((task) => !task.fromPackage || refs.has(contentKey(task.ref)));
  const present = new Set(explicit.filter((task) => task.fromPackage).map((task) => contentKey(task.ref)));
  const frames = new Map((inputs ?? []).filter((task) => task.fromPackage && task.ref.kind === "chain" && !task.ref.stepId).map((task) => [task.ref.id, task]));
  return [...explicit, ...Array.from(refs, ([key, ref]): OrganizationPlanTaskInput[] => {
    if (present.has(key)) return [];
    const frame = ref.stepId && frames.get(ref.id);
    const timing = frame ? frame.timing : undefined;
    const inherited: TaskTiming | undefined = timing ? { mode: "flexible", start: timing.mode === "point" ? timing.minute : timing.start,
      end: timing.mode === "point" ? (timing.minute + 1) % 1440 : timing.end } : undefined;
    return [{ id: "", ref: contentReference(ref), context: "", flexible: true, assignedPersonId: null,
      startMinuteOfDay: null, endMinuteOfDay: null, fromPackage: true, ...(inherited ? { timing: inherited } : {}) }];
  }).flat()];
}

export function packageSnapshotTasks(pkg: { content: OrganizationPlanContentSnapshot[]; tasks?: OrganizationPlanTask[] }): OrganizationPlanTask[] {
  const contents = projectPackageContent(pkg.content, (ref) => ref);
  const keys = new Set(contents.map(contentKey));
  const explicit = (pkg.tasks ?? []).filter((task) => !task.fromPackage || keys.has(contentKey(task.content)));
  const present = new Set(explicit.filter((task) => task.fromPackage).map((task) => contentKey(task.content)));
  return [...explicit, ...contents.filter((ref) => !present.has(contentKey(ref))).map((content) => ({
    id: "", content, context: "", startMinuteOfDay: null, endMinuteOfDay: null, flexible: true, assignedPerson: null, fromPackage: true as const,
  }))];
}

export function groupTaskOwner<T>(ref: OrganizationContentRef, functions: readonly T[], hasTask: (fn: T, key: string) => boolean): T | undefined {
  const key = contentKey(ref);
  const owners = functions.filter((fn) => hasTask(fn, key));
  return owners.length === 1 ? owners[0] : undefined;
}

export function planTaskSuitability(profiles: OrganizationPlanTaskProfile[] | undefined, personId: string, ref: OrganizationContentRef & { processId?: string },
  category: "regular" | "additional" = "regular", sourceGroupId?: string | null) {
  const profile = profiles?.find((entry) => entry.personId === personId);
  if (ref.stepId && sourceGroupId && profile?.chainExclusions?.some((entry) => entry.groupId === sourceGroupId && contentKey(entry.ref) === contentKey(ref))) return "excluded";
  const keys = new Set([contentKey(ref.stepId ? { kind: "chain", id: ref.id } : ref)]);
  if (ref.kind === "chain" && ref.stepId && ref.processId) keys.add(contentKey({ kind: "process", id: ref.processId }));
  if (profile?.excluded.some((entry) => keys.has(contentKey(entry)))) return "excluded";
  const eligible = category === "additional" ? [...profile?.included ?? [], ...profile?.additional ?? []] : profile?.included;
  if (eligible?.some((entry) => keys.has(contentKey(entry)))) return "included";
  if (category === "regular" && profile?.pending?.some((entry) => keys.has(contentKey(entry)))) return "pending";
  return "unknown";
}

export function organizationPlanTaskKey(packageId: string, task: Pick<OrganizationPlanTask, "id" | "content" | "fromPackage" | "replacementId" | "replacesTaskId">
  | Pick<OrganizationPlanTaskInput, "id" | "ref" | "fromPackage" | "replacementId" | "replacesTaskId">): string {
  if (task.replacementId) return `${packageId}:replacement:${task.replacementId}:${task.replacesTaskId ?? task.id}`;
  const ref = "content" in task ? task.content : task.ref;
  return task.fromPackage ? `${packageId}:package:${contentKey(ref)}` : `${packageId}:task:${task.id}`;
}

export function createOrganizationPlanAssignmentBaseline(snapshot: OrganizationPlanSnapshot): OrganizationPlanAssignmentBaseline {
  const assignments: OrganizationPlanAssignmentBaseline["assignments"] = [];
  const seen = new Set<string>();
  const append = (pkg: { id: string; content: OrganizationPlanContentSnapshot[]; tasks?: OrganizationPlanTask[];
    assignedPerson?: OrganizationPlanPersonSnapshot | null; assignments?: OrganizationPlanFunction["assignments"];
    packagePerson?: OrganizationPlanPersonSnapshot | null; people?: OrganizationPlanPersonSnapshot[];
  }, inherited: OrganizationPlanPersonSnapshot[], sourceGroupId?: string | null) => {
    const projected = packageSnapshotTasks(pkg);
    const substituted = new Set(projected.flatMap(({ replacesTaskId }) => replacesTaskId ? [replacesTaskId] : []));
    const open = new Set(projected.filter((task) => task.content.required === false && !task.chainScheduled).map(({ id }) => id));
    const tasks = projected.filter((task) => !(task.replacesTaskId && open.has(task.replacesTaskId)) &&
      (!task.content.stepId || (!substituted.has(task.id) && task.appliedAbsenceResponse?.outcome !== "omit" &&
        task.appliedAbsenceResponse?.outcome !== "alternative" && !open.has(task.id))));
    for (const task of tasks) {
      const people = task.assignedPerson ? [task.assignedPerson] : task.replacementId || task.needsReassignment ? []
        : inherited.filter(({ id }) => !task.excludedAssigneeIds?.includes(id) && (!task.content.stepId ||
          planTaskSuitability(snapshot.taskProfiles, id, task.content, "regular", sourceGroupId) !== "excluded"));
      const taskKey = organizationPlanTaskKey(pkg.id, task);
      for (const person of people) {
        const key = JSON.stringify([taskKey, person.id, task.startMinuteOfDay, task.endMinuteOfDay]);
        if (seen.has(key)) continue;
        seen.add(key);
        assignments.push({ taskKey, personId: person.id, personName: person.name,
          ...(task.content.stepId ? { ref: contentReference(task.content) } : {}),
          startMinuteOfDay: task.startMinuteOfDay, endMinuteOfDay: task.endMinuteOfDay });
      }
    }
  };
  const functionPeople = (fn: OrganizationPlanFunction) => fn.assignedPerson ? [fn.assignedPerson]
    : fn.assignments?.map(({ person }) => person) ?? [];
  for (const group of snapshot.groups) {
    const inherited = group.packagePerson === undefined ? group.people : group.packagePerson ? [group.packagePerson] : [];
    append(group, inherited, group.sourceGroupId);
    for (const fn of group.functions) append(fn, functionPeople(fn), group.sourceGroupId);
  }
  for (const fn of snapshot.ungroupedFunctions) append(fn, functionPeople(fn));
  return { version: 1, assignments };
}

export type OrganizationPlanDraftFunction = Omit<OrganizationPlanFunction, "content" | "tasks" | "replacements" | "assignments"> & {
  content: OrganizationContentRef[];
  tasks?: OrganizationPlanTaskInput[];
  assignments?: OrganizationPlanFunctionAssignmentInput[];
};
export type OrganizationPlanDraftFunctionInput = Omit<OrganizationPlanDraftFunction, "assignedPerson" | "suggestedPerson"> & {
  assignedPersonId: string | null;
  suggestedPersonId: string | null;
  originTemplate?: { templateId: string; slotId: string };
};
export type OrganizationPlanDraftGroup = Omit<OrganizationPlanGroupSnapshot, "areaNames" | "people" | "packagePerson" | "content" | "functions" | "tasks" | "replacements"> & {
  areaIds: string[];
  personIds: string[];
  packagePersonId?: string | null;
  content: OrganizationContentRef[];
  functions: OrganizationPlanDraftFunctionInput[];
  tasks?: OrganizationPlanTaskInput[];
};
export type OrganizationPlanDraft = {
  snapshotVersion: typeof ORGANIZATION_PLAN_SNAPSHOT_VERSION;
  groups: OrganizationPlanDraftGroup[];
  ungroupedFunctions: OrganizationPlanDraftFunctionInput[];
};

export function parseOrganizationPlanDraft(value: unknown): OrganizationPlanDraft | null {
  if (!withinSizeLimit(value) || !isRecord(value) || value.snapshotVersion !== ORGANIZATION_PLAN_SNAPSHOT_VERSION ||
    !Array.isArray(value.groups) || value.groups.length > 100 ||
    !Array.isArray(value.ungroupedFunctions) || value.ungroupedFunctions.length > 200) return null;
  const ids = new Set<string>();
  const groups: OrganizationPlanDraftGroup[] = [];
  for (const raw of value.groups) {
    if (!isRecord(raw) || !validId(raw.id) || ids.has(raw.id) || !validDateKey(raw.date) ||
      !validNullableId(raw.sourceGroupId) || !validText(raw.name, 100, false) || !validOrder(raw.sortOrder) ||
      !validMinute(raw.startMinuteOfDay) || !validMinute(raw.endMinuteOfDay) ||
      ((raw.startMinuteOfDay === null) !== (raw.endMinuteOfDay === null)) ||
      (raw.startMinuteOfDay !== null && raw.startMinuteOfDay === raw.endMinuteOfDay) ||
      !validIdList(raw.areaIds, 100) || !validIdList(raw.personIds, 100) ||
      (raw.packagePersonId !== undefined && !validNullableId(raw.packagePersonId)) ||
      !validContentRefs(raw.content) || !validText(raw.note, 1000, true) || !Array.isArray(raw.functions) || raw.functions.length > 100) return null;
    ids.add(raw.id);
    if (!validTasks(raw.tasks, ids, false)) return null;
    const functions = parseFunctions(raw.functions, ids);
    if (!functions) return null;
    groups.push({
      id: raw.id, sourceGroupId: raw.sourceGroupId, date: raw.date, name: raw.name.trim(),
      sortOrder: raw.sortOrder, startMinuteOfDay: raw.startMinuteOfDay, endMinuteOfDay: raw.endMinuteOfDay,
      areaIds: raw.areaIds, personIds: raw.personIds, note: raw.note.trim(), content: raw.content, functions,
      ...(raw.packagePersonId === undefined ? {} : { packagePersonId: raw.packagePersonId }),
      ...(raw.tasks === undefined ? {} : { tasks: raw.tasks as OrganizationPlanTaskInput[] }),
    });
  }
  const ungroupedFunctions = parseFunctions(value.ungroupedFunctions, ids);
  return ungroupedFunctions ? { snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION, groups, ungroupedFunctions } : null;
}

export function isOrganizationPlanSnapshot(value: unknown, onSizeLimitExceeded?: () => void): value is OrganizationPlanSnapshot {
  if (!withinSizeLimit(value, 2_000_000)) {
    onSizeLimitExceeded?.();
    return false;
  }
  if (!isRecord(value) || value.snapshotVersion !== ORGANIZATION_PLAN_SNAPSHOT_VERSION ||
    !(value.workloadBaseline === null || isWorkloadBaseline(value.workloadBaseline)) ||
    !Array.isArray(value.groups) || value.groups.length > 100 || !Array.isArray(value.ungroupedFunctions) ||
    value.ungroupedFunctions.length > 200 || !validTaskProfiles(value.taskProfiles) || !validOrganizationRules(value.organizationRules) ||
    (value.strategicVariant !== undefined && !validStrategicVariant(value.strategicVariant))) return false;
  if (value.operationalPlan !== undefined && (!isRecord(value.operationalPlan) || !validId(value.operationalPlan.sourcePlanId) ||
    (value.operationalPlan.assignmentBaseline !== undefined && !validAssignmentBaseline(value.operationalPlan.assignmentBaseline)))) return false;
  if (value.regularStaffing !== undefined && !isRegularStaffing(value.regularStaffing)) return false;
  const ids = new Set<string>();
  for (const group of value.groups) {
    if (!isRecord(group) || !validId(group.id) || ids.has(group.id) || !validNullableId(group.sourceGroupId) ||
      !validDateKey(group.date) || !validText(group.name, 100, false) || !validOrder(group.sortOrder) ||
      !validMinute(group.startMinuteOfDay) || !validMinute(group.endMinuteOfDay) ||
      ((group.startMinuteOfDay === null) !== (group.endMinuteOfDay === null)) ||
      (group.startMinuteOfDay !== null && group.startMinuteOfDay === group.endMinuteOfDay) ||
      !validIdList(group.areaIds, 100) || !validStringList(group.areaNames, 100) || group.areaIds.length !== group.areaNames.length ||
      !Array.isArray(group.people) || group.people.length > 100 || !group.people.every(isPersonSnapshot) ||
      (group.packagePerson !== undefined && group.packagePerson !== null && !isPersonSnapshot(group.packagePerson)) ||
      !validText(group.note, 1000, true) || !validContentSnapshots(group.content) ||
      !Array.isArray(group.functions) || group.functions.length > 100) return false;
    ids.add(group.id);
    if (!validTasks(group.tasks, ids, true) || !validReplacements(group.replacements)) return false;
    if (!group.functions.every((fn) => isFunctionSnapshot(fn, ids))) return false;
  }
  if (!value.ungroupedFunctions.every((fn) => isFunctionSnapshot(fn, ids))) return false;
  if (value.regularStaffing && !validateRegularStaffingReferences(value.regularStaffing, value.groups, value.ungroupedFunctions)) return false;
  const hypotheticalIds = new Set<string>();
  const collectPerson = (person: unknown) => {
    if (isPersonSnapshot(person) && person.hypothetical) hypotheticalIds.add(person.id);
  };
  const collectTasks = (tasks: unknown) => {
    if (Array.isArray(tasks)) for (const task of tasks) if (isRecord(task)) collectPerson(task.assignedPerson);
  };
  const collectFunction = (fn: unknown) => {
    if (!isRecord(fn)) return;
    collectPerson(fn.assignedPerson);
    collectPerson(fn.suggestedPerson);
    if (Array.isArray(fn.assignments)) for (const assignment of fn.assignments) if (isRecord(assignment)) collectPerson(assignment.person);
    collectTasks(fn.tasks);
  };
  for (const group of value.groups) {
    for (const person of [...group.people, ...(group.packagePerson ? [group.packagePerson] : [])]) collectPerson(person);
    collectTasks(group.tasks);
    for (const fn of group.functions) collectFunction(fn);
  }
  for (const fn of value.ungroupedFunctions) collectFunction(fn);
  if (hypotheticalIds.size === 0) return true;
  if (!isRecord(value.strategicVariant) || !Array.isArray(value.strategicVariant.people)) return false;
  const variantPeople: unknown[] = value.strategicVariant.people;
  return [...hypotheticalIds].every((id) => variantPeople.some((person) => isRecord(person) && person.id === id));
}

export function parseOrganizationPlanStrategicVariant(value: unknown): OrganizationPlanStrategicVariant | null {
  return validStrategicVariant(value) ? value : null;
}

function validStrategicVariant(value: unknown): value is OrganizationPlanStrategicVariant {
  if (!isRecord(value) || !validText(value.source, 1000, false) || !validVariantIntervals(value.sourceIntervals) ||
    !validVariantIntervals(value.intervals) || !Array.isArray(value.people) || value.people.length > 100) return false;
  const ids = new Set<string>();
  return value.people.every((person) => isRecord(person) && person.hypothetical === true &&
    validId(person.id) && person.id.startsWith("variant:") && !ids.has(person.id) &&
    validText(person.name, 80, false) && validText(person.initials, 8, true) &&
    typeof person.color === "string" && /^#[0-9a-fA-F]{6}$/.test(person.color) &&
    validIdList(person.areaIds, 100) && isRecord(person.profile) && validTaskProfiles([person.profile]) &&
    person.profile.personId === person.id && isPersonSnapshot(person) && (ids.add(person.id), true));
}

function validVariantIntervals(value: unknown): value is OrganizationPlanStrategicVariant["intervals"] {
  return Array.isArray(value) && value.length <= 2000 && value.every((item) => isRecord(item) &&
    validId(item.personId) && validInstant(item.startAt) && validInstant(item.endAt) && Date.parse(item.startAt) < Date.parse(item.endAt));
}

function validInstant(value: unknown): value is string {
  return typeof value === "string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));
}

function validOrganizationRules(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > 500) return false;
  const ids = new Set<string>();
  return value.every((entry) => {
    if (!isRecord(entry) || !validId(entry.id) || ids.has(entry.id) || !isRecord(entry.referenceLabels)) return false;
    const definition = parseOrganizationRuleDefinition(entry.definition);
    if (!definition) return false;
    ids.add(entry.id);
    if (definition.type === "minimum_count") {
      return validText(entry.referenceLabels.trigger, 300, false) && validText(entry.referenceLabels.target, 300, false);
    }
    return definition.scope === null
      ? entry.referenceLabels.scope === null
      : validText(entry.referenceLabels.scope, 300, false);
  });
}

function isFunctionSnapshot(value: unknown, ids: Set<string>): value is OrganizationPlanFunction {
  if (!isRecord(value) || !validId(value.id) || ids.has(value.id) || !validText(value.title, 100, false) ||
    !validOrder(value.sortOrder) || !(value.assignedPerson === null || isPersonSnapshot(value.assignedPerson)) ||
    !(value.suggestedPerson === null || isPersonSnapshot(value.suggestedPerson)) || !validText(value.note, 1000, true) ||
    !validContentSnapshots(value.content) || !validFunctionAssignments(value.assignments, true) ||
    (value.originTemplate !== undefined && !isTemplateOrigin(value.originTemplate)) ||
    (value.staffingRequirement !== undefined && !isStaffingRequirement(value.staffingRequirement))) return false;
  ids.add(value.id);
  return validTasks(value.tasks, ids, true) && validReplacements(value.replacements);
}

function isStaffingRequirement(value: unknown): value is OrganizationStaffingRequirement {
  if (!isRecord(value) || !Number.isInteger(value.count) || (value.count as number) < 1 || (value.count as number) > 100 ||
    !validMinute(value.startMinuteOfDay) || !validMinute(value.endMinuteOfDay)) return false;
  return value.startMinuteOfDay !== value.endMinuteOfDay;
}

function validReplacements(value: unknown): boolean {
  if (value === undefined) return true;
  const rules = parseReplacements(value);
  return rules !== null && Array.isArray(value) && value.every((entry, index) => isRecord(entry) &&
    (entry.content === null || (validContentSnapshots([entry.content]) && isRecord(entry.content) &&
      entry.content.id === rules[index].action?.id && entry.content.kind === rules[index].action?.kind)) &&
    (entry.groupName === null || validText(entry.groupName, 100, false)) &&
    (entry.areaName === null || validText(entry.areaName, 100, false)) &&
    (entry.closureAreaName === undefined || entry.closureAreaName === null || validText(entry.closureAreaName, 100, false)));
}

function validTasks(value: unknown, ids: Set<string>, snapshot: boolean): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > 200) return false;
  for (const task of value) {
    if (!isRecord(task) || !validId(task.id) || ids.has(task.id) || !validText(task.context, 200, true) ||
      (task.fromPackage !== undefined && (task.fromPackage !== true || task.replacementId !== undefined)) ||
      (task.replacesTaskId !== undefined && (!validId(task.replacesTaskId) || task.replacementId === undefined || task.replacesTaskId === task.id)) ||
      !validMinute(task.startMinuteOfDay) || !validMinute(task.endMinuteOfDay) ||
      (task.timing !== undefined && !parseTaskTiming(task.timing)) ||
      (task.chainScheduled !== undefined && (task.chainScheduled !== true || !parseContentRefs([snapshot ? task.content : task.ref])?.[0]?.stepId)) ||
      (task.needsReassignment !== undefined && (task.needsReassignment !== true ||
        (snapshot ? task.assignedPerson !== null : task.assignedPersonId !== null))) ||
      (task.excludedAssigneeIds !== undefined && !validIdList(task.excludedAssigneeIds, 100)) ||
      (task.appliedAbsenceResponse !== undefined && !validAppliedAbsenceResponse(task.appliedAbsenceResponse)) ||
        (task.flexible !== undefined && typeof task.flexible !== "boolean") ||
      ((task.startMinuteOfDay === null) !== (task.endMinuteOfDay === null)) ||
      (task.startMinuteOfDay !== null && task.startMinuteOfDay === task.endMinuteOfDay) ||
      (task.replacementId !== undefined && !validId(task.replacementId))) return false;
    if (snapshot ? !validContentSnapshots([task.content]) || !(task.assignedPerson === null || isPersonSnapshot(task.assignedPerson))
      : !validContentRefs([task.ref]) || !validNullableId(task.assignedPersonId)) return false;
    ids.add(task.id);
  }
  return true;
}

function isPersonSnapshot(value: unknown): value is OrganizationPlanPersonSnapshot {
  return isRecord(value) && validId(value.id) && validText(value.name, 80, false) &&
    validText(value.initials, 8, true) && typeof value.color === "string" && /^#[0-9a-fA-F]{6}$/.test(value.color) &&
    (value.hypothetical === undefined || value.hypothetical === true);
}

function validContentSnapshots(value: unknown): value is OrganizationPlanContentSnapshot[] {
  return Array.isArray(value) && value.length <= 100 && value.every((item) => isRecord(item) &&
    parseContentRefs([item]) !== null && (item.origin === undefined || validText(item.origin, 1000, true)) &&
    validText(item.title, 200, false) && (item.description === null || validText(item.description, 2000, true)) &&
    (item.version === null || validOrder(item.version)) && validStringList(item.notices, 20) &&
    (item.catalogSeriesId === undefined || validId(item.catalogSeriesId)) &&
    (item.standards === undefined || validStandards(item.standards)) && (item.steps === undefined || validSteps(item.steps)) &&
    (item.required === undefined || (item.kind === "chain" && validId(item.stepId) && typeof item.required === "boolean")) &&
    (item.processId === undefined || (item.kind === "chain" && validId(item.stepId) && validId(item.processId))) &&
    (item.chainDefinition === undefined || (item.kind === "chain" && item.stepId === undefined && !!parseChainDefinition(item.chainDefinition))));
}

function validStandards(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 100 && value.every((item) => isRecord(item) &&
    validText(item.title, 200, false) && (item.decision === undefined || validText(item.decision, 200, true)) &&
    validStringList(item.criteria, 100) && validText(item.implementation, 4000, true));
}

function validSteps(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 100 && value.every((step) => isRecord(step) && validId(step.id) &&
    validId(step.processId) && validText(step.title, 200, false) && validOrder(step.version) && validStandards(step.standards) &&
    (step.catalogSeriesId === undefined || validId(step.catalogSeriesId)) &&
    (step.required === undefined || typeof step.required === "boolean"));
}

function isWorkloadBaseline(value: unknown): value is OrganizationPlanWorkloadBaseline {
  if (!isRecord(value) || (value.baselineVersion !== 1 && value.baselineVersion !== 2) || value.completeness !== "complete" ||
    !isCanonicalInstant(value.capturedAt) || !isRecord(value.source) ||
    (value.source.provider !== "GOOGLE_CALENDAR" && value.source.provider !== "TIMEMONKEY") ||
    !validId(value.source.id) || !isRecord(value.period) || !validDateKey(value.period.startDate) ||
    !validDateKey(value.period.endDate) || value.period.endDate < value.period.startDate ||
    !validTimeZone(value.period.timeZone) || !Array.isArray(value.intervals) || value.intervals.length > 2000) return false;
  const days = (Date.parse(`${value.period.endDate}T00:00:00Z`) - Date.parse(`${value.period.startDate}T00:00:00Z`)) / 86_400_000;
  return days <= 6 && (value.baselineVersion === 1 || isPlanningCoverage(value.coverage)) && value.intervals.every((interval) => isRecord(interval) && validId(interval.personId) &&
    validText(interval.personName, 80, false) && isCanonicalInstant(interval.startAt) && isCanonicalInstant(interval.endAt) &&
    interval.endAt > interval.startAt && validTimeZone(interval.timeZone));
}

function isRegularStaffing(value: unknown): value is OrganizationPlanRegularStaffing {
  if (!isRecord(value) || value.version !== 1 || !validId(value.sourceWishPlanId) || typeof value.sourceWishPlanVersion !== "number" ||
    !Number.isInteger(value.sourceWishPlanVersion) || value.sourceWishPlanVersion < 1 ||
    !validId(value.confirmedBy) || !isCanonicalInstant(value.confirmedAt) || !isRecord(value.source) ||
    value.source.provider !== "TIMEMONKEY" || !validId(value.source.id) || !isCanonicalInstant(value.source.capturedAt) ||
    !isRecord(value.source.period) || !validDateKey(value.source.period.startDate) || !validDateKey(value.source.period.endDate) ||
    value.source.period.endDate < value.source.period.startDate || !validTimeZone(value.source.period.timeZone) ||
    typeof value.source.coverageUnproven !== "boolean" || (value.source.coverage !== undefined && !isPlanningCoverage(value.source.coverage)) ||
    !Array.isArray(value.people) || value.people.length > 200 ||
    !value.people.every(isPersonSnapshot) || !Array.isArray(value.shifts) || value.shifts.length > 2000 ||
    !Array.isArray(value.assignments) || value.assignments.length > 20_000) return false;
  const days = (Date.parse(`${value.source.period.endDate}T00:00:00Z`) - Date.parse(`${value.source.period.startDate}T00:00:00Z`)) / 86_400_000;
  if (days !== 6) return false;
  const people = new Set(value.people.map(({ id }) => id));
  const shifts = new Map<string, { personId: string; startAt: string; endAt: string }>();
  for (const shift of value.shifts) {
    if (!isRecord(shift) || !validId(shift.id) || shifts.has(shift.id) || !validId(shift.personId) || !people.has(shift.personId) ||
      !isCanonicalInstant(shift.startAt) || !isCanonicalInstant(shift.endAt) || shift.endAt <= shift.startAt ||
      !validTimeZone(shift.timeZone) || (shift.availabilityUnclear !== undefined && shift.availabilityUnclear !== true)) return false;
    shifts.set(shift.id, shift as { personId: string; startAt: string; endAt: string });
  }
  const assignmentIds = new Set<string>();
  const byShift = new Map<string, { start: number; end: number }[]>();
  for (const assignment of value.assignments) {
    if (!isRecord(assignment) || !validId(assignment.id) || assignmentIds.has(assignment.id) ||
      !validId(assignment.sourceShiftId) || !shifts.has(assignment.sourceShiftId) || !validId(assignment.functionId) ||
      !validId(assignment.personId) || !people.has(assignment.personId) ||
      typeof assignment.startMinuteOfWeek !== "number" || !Number.isInteger(assignment.startMinuteOfWeek) || assignment.startMinuteOfWeek < 0 || assignment.startMinuteOfWeek >= 10_080 ||
      typeof assignment.endMinuteOfWeek !== "number" || !Number.isInteger(assignment.endMinuteOfWeek) || assignment.endMinuteOfWeek <= assignment.startMinuteOfWeek ||
      assignment.endMinuteOfWeek > 10_080 || !isCanonicalInstant(assignment.startAt) || !isCanonicalInstant(assignment.endAt) ||
      assignment.startAt >= assignment.endAt || assignment.startAt < shifts.get(assignment.sourceShiftId)!.startAt ||
      assignment.endAt > shifts.get(assignment.sourceShiftId)!.endAt || shifts.get(assignment.sourceShiftId)?.personId !== assignment.personId) return false;
    assignmentIds.add(assignment.id);
    const ranges = byShift.get(assignment.sourceShiftId) ?? [];
    ranges.push({ start: assignment.startMinuteOfWeek, end: assignment.endMinuteOfWeek });
    byShift.set(assignment.sourceShiftId, ranges);
  }
  return [...byShift.values()].every((ranges) => {
    ranges.sort((left, right) => left.start - right.start);
    return ranges.every((range, index) => index === 0 || ranges[index - 1].end <= range.start);
  });
}

function validateRegularStaffingReferences(
  staffing: OrganizationPlanRegularStaffing,
  groups: unknown[],
  ungroupedFunctions: unknown[],
): boolean {
  const functionIds = new Set<string>();
  for (const group of groups) if (isRecord(group) && Array.isArray(group.functions)) {
    for (const fn of group.functions) if (isRecord(fn) && validId(fn.id)) functionIds.add(fn.id);
  }
  for (const fn of ungroupedFunctions) if (isRecord(fn) && validId(fn.id)) functionIds.add(fn.id);
  return staffing.assignments.every(({ functionId }) => functionIds.has(functionId));
}

export function isPlanningCoverage(value: unknown): value is PlanningCoverage {
  const isKey = (key: unknown) => typeof key === "string" && /^[a-f0-9]{64}$/.test(key);
  if (!isRecord(value) || !isKey(value.sourceKey) || !Array.isArray(value.people) || value.people.length > 2000) return false;
  const ids = new Set<string>();
  return value.people.every((person) => {
    if (!isRecord(person) || !validId(person.personId) || ids.has(person.personId)) return false;
    ids.add(person.personId);
    return person.status === "unmapped" || person.status === "incomplete" || person.status === "unknown" ||
      (person.status === "complete" && isKey(person.assignmentKey) && isCanonicalInstant(person.startAt) &&
        isCanonicalInstant(person.endAt) && person.startAt < person.endAt);
  });
}

function isCanonicalInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function parseFunctions(value: unknown[], ids: Set<string>): OrganizationPlanDraftFunctionInput[] | null {
  const functions: OrganizationPlanDraftFunctionInput[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || !validId(raw.id) || ids.has(raw.id) || !validText(raw.title, 100, false) ||
      !validOrder(raw.sortOrder) || !validNullableId(raw.assignedPersonId) || !validNullableId(raw.suggestedPersonId) ||
      !validText(raw.note, 1000, true) || !validContentRefs(raw.content) || !validFunctionAssignments(raw.assignments, false) ||
      !validFunctionAssignments(raw.assignments, false) ||
      (raw.originTemplate !== undefined && !isTemplateOrigin(raw.originTemplate))) return null;
    ids.add(raw.id);
    if (!validTasks(raw.tasks, ids, false)) return null;
    functions.push({ ...raw, title: raw.title.trim(), note: raw.note.trim() } as OrganizationPlanDraftFunctionInput);
  }
  return functions;
}

function isTemplateOrigin(value: unknown): value is { templateId: string; slotId: string } {
  return isRecord(value) && validId(value.templateId) && validId(value.slotId);
}

function validFunctionAssignments(value: unknown, snapshot: boolean): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > 100) return false;
  const ids = new Set<string>();
  return value.every((entry) => {
    if (!isRecord(entry) || !validId(entry.id) || ids.has(entry.id) ||
      !validMinute(entry.startMinuteOfDay) || !validMinute(entry.endMinuteOfDay) ||
      typeof entry.startMinuteOfDay !== "number" || typeof entry.endMinuteOfDay !== "number" ||
      entry.startMinuteOfDay === entry.endMinuteOfDay ||
      (snapshot ? !isPersonSnapshot(entry.person) : !validId(entry.personId))) return false;
    ids.add(entry.id);
    return true;
  });
}

function validTaskProfiles(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  const ids = new Set<string>();
  for (const entry of value) {
    if (!isRecord(entry) || !validId(entry.personId) || ids.has(entry.personId) ||
      !validContentRefs(entry.included, 600) || !validContentRefs(entry.excluded, 500) ||
      (entry.pending !== undefined && !validContentRefs(entry.pending, 500)) ||
      (entry.chainExclusions !== undefined && (!Array.isArray(entry.chainExclusions) || entry.chainExclusions.length > 10000 ||
        entry.chainExclusions.some((item) => !isRecord(item) || !validId(item.groupId) || !parseContentRefs([item.ref])?.[0]?.stepId))) ||
      (entry.additional !== undefined && !validContentRefs(entry.additional, 500))) return false;
    ids.add(entry.personId);
  }
  return true;
}

function validAppliedAbsenceResponse(value: unknown): boolean {
  if (!isRecord(value) || !validId(value.ruleId) || !["omit", "restrict", "alternative"].includes(value.outcome as string)) return false;
  if (value.outcome === "restrict") return validText(value.note, 500, false);
  return value.note === undefined;
}

function validAssignmentBaseline(value: unknown): value is OrganizationPlanAssignmentBaseline {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.assignments) || value.assignments.length > 20_000) return false;
  const keys = new Set<string>();
  return value.assignments.every((entry) => {
    if (!isRecord(entry) || !validText(entry.taskKey, 1000, false) || !validId(entry.personId) || !validText(entry.personName, 80, false) ||
      (entry.ref !== undefined && !parseContentRefs([entry.ref])?.[0]?.stepId) ||
      !validMinute(entry.startMinuteOfDay) || !validMinute(entry.endMinuteOfDay) ||
      ((entry.startMinuteOfDay === null) !== (entry.endMinuteOfDay === null)) ||
      (entry.startMinuteOfDay !== null && entry.startMinuteOfDay === entry.endMinuteOfDay)) return false;
    const key = JSON.stringify([entry.taskKey, entry.personId, entry.startMinuteOfDay, entry.endMinuteOfDay]);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}

function validContentRefs(value: unknown, maximum = 100): value is OrganizationContentRef[] {
  return parseContentRefs(value, maximum) !== null;
}

function validIdList(value: unknown, maximum: number): value is string[] {
  return Array.isArray(value) && value.length <= maximum && value.every(validId) && new Set(value).size === value.length;
}

function validStringList(value: unknown, maximum: number): value is string[] {
  return Array.isArray(value) && value.length <= maximum && value.every((item) => typeof item === "string" && item.length <= 4000);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 191;
}

function validNullableId(value: unknown): value is string | null {
  return value === null || validId(value);
}

function validText(value: unknown, maximum: number, empty: boolean): value is string {
  return typeof value === "string" && value.length <= maximum && (empty || value.trim().length > 0);
}

function validOrder(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 0 && value <= 100_000;
}

function validMinute(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && typeof value === "number" && value >= 0 && value < 1440);
}

export function validDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withinSizeLimit(value: unknown, maximum = 750_000): boolean {
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === "string" && serialized.length <= maximum;
  } catch {
    return false;
  }
}