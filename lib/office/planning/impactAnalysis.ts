import { addDays, dateTimeInTimeZone, localDateTimeToInstant } from "./dates";
import type { OrganizationPlanTaskInput } from "./organizationPlanSnapshot";
import { contentKey, type OrganizationContentRef, type OrganizationRuleRef, type OrganizationWorkTimeFrame } from "@/lib/practiceOrganization/validation";
import { groupTaskOwner, organizationChainStepContents, packageSnapshotTasks, packageTaskInputs, planTaskSuitability, validDateKey, type OrganizationPlanDraft, type OrganizationPlanFunction, type OrganizationPlanGroupSnapshot, type OrganizationPlanPersonSnapshot, type OrganizationPlanReplacement, type OrganizationPlanSnapshot, type OrganizationPlanTask, type OrganizationPlanWorkloadBaseline } from "./organizationPlanSnapshot";

type Interval = { start: number; end: number };
type ImpactReplacement = Omit<OrganizationPlanReplacement, "content"> & { content?: OrganizationPlanReplacement["content"] };
export type ImpactWorkInterval = { personId: string; startAt: string; endAt: string };
export type ImpactWork = { intervals: readonly ImpactWorkInterval[]; completeFor?: { startAt: string; endAt: string; personIds?: readonly string[] };
  personCoverage?: readonly ImpactWorkInterval[]; assumedNotPlanned?: readonly ImpactWorkInterval[] };
type ImpactPerson = Pick<OrganizationPlanPersonSnapshot, "id" | "name"> & { workTimeFrame?: OrganizationWorkTimeFrame | null };
export type ImpactState = {
  plan: OrganizationPlanDraft;
  people: ImpactPerson[];
  work?: ImpactWork;
  actualAssignments?: ActualFunctionAssignment[];
  taskProfiles?: OrganizationPlanSnapshot["taskProfiles"];
  rules?: OrganizationPlanSnapshot["organizationRules"];
  replacements?: ReadonlyMap<string, readonly ImpactReplacement[]>;
  contentTitles?: ReadonlyMap<string, string>;
  chainContents?: ReadonlyMap<string, Parameters<typeof organizationChainStepContents>[0]>;
  unresolvedRuleRefs?: ReadonlySet<string>;
};

function instant(value: string): number {
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? Date.parse(value) : NaN;
}

function localInstant(date: string, minute: number, zone: string): number {
  const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  try {
    const result = Date.parse(localDateTimeToInstant(date, clock, zone));
    const offsetAt = (timestamp: number) => {
      const local = dateTimeInTimeZone(new Date(timestamp).toISOString(), zone);
      return Date.parse(`${local.date}T${local.time}:00Z`) - timestamp;
    };
    const offset = offsetAt(result);
    for (const neighbor of [result - 86_400_000, result + 86_400_000]) {
      const alternative = result + offset - offsetAt(neighbor);
      if (alternative !== result) {
        const local = dateTimeInTimeZone(new Date(alternative).toISOString(), zone);
        if (local.date === date && local.time === clock) return NaN;
      }
    }
    return result;
  } catch {
    return NaN;
  }
}

function windowFor(date: string, start: number | null, end: number | null, zone: string): Interval | null {
  if (start === null || end === null || start === end || start < 0 || end < 0 || start >= 1440 || end >= 1440) return null;
  const from = localInstant(date, start, zone);
  const until = localInstant(end < start ? addDays(date, 1) : date, end, zone);
  return from < until ? { start: from, end: until } : null;
}

function taskDate(group: FunctionTiming, taskStart: number | null): string {
  return group.startMinuteOfDay !== null && group.endMinuteOfDay !== null && group.endMinuteOfDay < group.startMinuteOfDay &&
    taskStart !== null && taskStart <= group.endMinuteOfDay ? addDays(group.date, 1) : group.date;
}

function isFlexible(task: OrganizationPlanTaskInput) {
  return task.timing ? task.timing.mode === "flexible" : task.flexible === true;
}

function taskStart(task: OrganizationPlanTaskInput) {
  return task.timing ? task.timing.mode === "point" ? task.timing.minute : task.timing.start : task.startMinuteOfDay;
}

function explicitTaskWindow(date: string, task: OrganizationPlanTaskInput, zone: string): Interval | null {
  if (task.timing?.mode === "point") {
    const start = localInstant(date, task.timing.minute, zone);
    return Number.isFinite(start) ? { start, end: start + 1 } : null;
  }
  return windowFor(date, taskStart(task), task.timing ? task.timing.end : task.endMinuteOfDay, zone);
}

function covers(outer: Interval, inner: Interval): boolean {
  return outer.start <= inner.start && outer.end >= inner.end;
}

function intersection(left: Interval, right: Interval): Interval | null {
  const start = Math.max(left.start, right.start);
  const end = Math.min(left.end, right.end);
  return start < end ? { start, end } : null;
}

type Period = { startDate: string; endDate: string };
export type ImpactInput = Period & { timeZone: string; before?: ImpactState; beforePeriod?: Period; after: ImpactState; changeBoundaries?: readonly string[] };

function periodIntervals(input: ImpactInput): Interval[] {
  const { startDate, endDate, timeZone } = input;
  if (!validDateKey(startDate) || !validDateKey(endDate) || endDate < startDate) return [];
  const start = localInstant(startDate, 0, timeZone);
  const end = localInstant(addDays(endDate, 1), 0, timeZone);
  if (!(start < end) || end - start > 8 * 86_400_000) return [];
  const windows: Interval[] = [];
  const workEdges: number[] = [];
  for (const state of [input.before, input.after]) {
    if (!state) continue;
    for (const entry of [...(state.work?.intervals ?? []), ...(state.work?.personCoverage ?? []), ...(state.work?.assumedNotPlanned ?? []), ...(state.work?.completeFor ? [state.work.completeFor] : [])]) {
      workEdges.push(instant(entry.startAt), instant(entry.endAt));
    }
    for (const { window } of state.actualAssignments ?? []) workEdges.push(window.start, window.end);
    const add = (date: string, from: number | null, until: number | null) => {
      const range = windowFor(date, from, until, timeZone);
      if (range) windows.push(range);
    };
    for (const group of state.plan.groups) {
      if (group.date < startDate || group.date > endDate) continue;
      add(group.date, group.startMinuteOfDay, group.endMinuteOfDay);
      for (const pkg of [group, ...group.functions]) {
        for (const task of pkg.tasks ?? []) {
          const range = explicitTaskWindow(taskDate(group, taskStart(task)), task, timeZone);
          if (range) windows.push(range);
        }
      }
      for (const fn of group.functions) for (const assignment of fn.assignments ?? []) {
        add(taskDate(group, assignment.startMinuteOfDay), assignment.startMinuteOfDay, assignment.endMinuteOfDay);
      }
      for (const fn of group.functions) if (fn.staffingRequirement) {
        add(group.date, fn.staffingRequirement.startMinuteOfDay, fn.staffingRequirement.endMinuteOfDay);
      }
    }
    for (const person of state.people) for (const window of person.workTimeFrame?.windows ?? []) {
      for (let date = addDays(startDate, -1); date <= endDate; date = addDays(date, 1)) {
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
        if (window.weekday === weekday) add(date, window.startMinuteOfDay, window.endMinuteOfDay);
      }
    }
    for (const fn of state.plan.ungroupedFunctions) if (fn.staffingRequirement) {
      add(startDate, fn.staffingRequirement.startMinuteOfDay, fn.staffingRequirement.endMinuteOfDay);
    }
    for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
      for (const task of state.plan.ungroupedFunctions.flatMap((fn) => fn.tasks ?? [])) {
        const range = startDate === endDate && explicitTaskWindow(date, task, timeZone);
        if (range) windows.push(range);
      }
      for (const rule of state.rules ?? []) {
        if (rule.definition.type === "minimum_count") add(date, rule.definition.startMinuteOfDay, rule.definition.endMinuteOfDay);
      }
    }
  }
  const horizon = windows.reduce((until, range) => Math.max(until, range.end), end);
  const edges = new Set([start, end, horizon]);
  const addEdge = (edge: number) => { if (edge > start && edge < horizon) edges.add(edge); };
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) addEdge(localInstant(date, 0, timeZone));
  for (const window of windows) { addEdge(window.start); addEdge(window.end); }
  for (const edge of [...workEdges, ...(input.changeBoundaries ?? []).map(instant)]) addEdge(edge);
  for (const state of [input.before, input.after]) {
    if (!state) continue;
    for (const person of state.people) {
      if (person.workTimeFrame?.weeklyMinutes == null) continue;
      const sourceRanges = (state.work?.intervals ?? []).filter(({ personId }) => personId === person.id)
        .map(({ startAt, endAt }) => ({ start: instant(startAt), end: instant(endAt) })).filter(({ start, end }) => start < end)
        .sort((left, right) => left.start - right.start);
      const ranges: Interval[] = [];
      for (const range of sourceRanges) {
        const last = ranges.at(-1);
        if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
        else ranges.push(range);
      }
      const weeks = new Set<string>();
      for (const range of ranges) for (const point of [range.start, range.end - 1]) {
        const date = dateTimeInTimeZone(new Date(point).toISOString(), timeZone).date;
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
        weeks.add(addDays(date, 1 - weekday));
      }
      for (const monday of weeks) {
        const weekStart = localInstant(monday, 0, timeZone);
        const weekEnd = localInstant(addDays(monday, 7), 0, timeZone);
        let accumulated = 0;
        for (const range of ranges.map((item) => ({ start: Math.max(item.start, weekStart), end: Math.min(item.end, weekEnd) }))
          .filter(({ start, end }) => start < end).sort((left, right) => left.start - right.start)) {
          const limit = person.workTimeFrame.weeklyMinutes * 60_000;
          if (accumulated < limit && accumulated + range.end - range.start > limit) addEdge(range.start + limit - accumulated);
          accumulated += range.end - range.start;
        }
      }
    }
  }
  const sorted = [...edges].sort((left, right) => left - right);
  return sorted.slice(1).map((boundary, index) => ({ start: sorted[index], end: boundary }));
}

function comparisonIntervals(input: ImpactInput) {
  if (!input.before || !input.beforePeriod) {
    const intervals = periodIntervals(input);
    return { intervals, afterRange: extent(intervals), beforeRange: extent(intervals) };
  }
  const after = periodIntervals({ ...input, before: undefined });
  const before = periodIntervals({ ...input, ...input.beforePeriod, after: input.before, before: undefined });
  const afterRange = extent(after);
  const beforeRange = extent(before);
  const edges = [...new Set([...after, ...before].flatMap(({ start, end }) => [start, end]))].sort((left, right) => left - right);
  const intervals = edges.slice(1).map((end, index) => ({ start: edges[index], end }))
    .filter((interval) => (afterRange && covers(afterRange, interval)) || (beforeRange && covers(beforeRange, interval)));
  return { intervals, afterRange, beforeRange };
}

function extent(intervals: Interval[]): Interval | undefined {
  return intervals.length ? { start: intervals[0].start, end: intervals[intervals.length - 1].end } : undefined;
}

export function impactIntervals(input: ImpactInput): Interval[] {
  return comparisonIntervals(input).intervals;
}

export function impactWorkFromBaseline(baseline: OrganizationPlanWorkloadBaseline | null): ImpactState["work"] {
  if (!baseline) return undefined;
  const start = localInstant(baseline.period.startDate, 0, baseline.period.timeZone);
  const end = localInstant(addDays(baseline.period.endDate, 1), 0, baseline.period.timeZone);
  const personCoverage = baseline.baselineVersion === 2 && start < end ? baseline.coverage.people.flatMap((person) => {
    if (person.status !== "complete") return [];
    const from = Math.max(start, instant(person.startAt));
    const until = Math.min(end, instant(person.endAt));
    return from < until ? [{ personId: person.personId, startAt: new Date(from).toISOString(), endAt: new Date(until).toISOString() }] : [];
  }) : [];
  return { intervals: baseline.intervals, personCoverage };
}

type Availability = "planned" | "not_planned" | "unknown";
type FunctionGroup = OrganizationPlanDraft["groups"][number];
type FunctionDraft = FunctionGroup["functions"][number];
type FunctionPackage = Pick<FunctionDraft, "content" | "tasks"> & Partial<Pick<FunctionDraft, "id" | "staffingRequirement">>;
type FunctionTiming = Pick<FunctionGroup, "date" | "startMinuteOfDay" | "endMinuteOfDay">;
type TaskGroup = FunctionPackage & { functions?: FunctionPackage[]; packagePersonId?: string | null };
type FunctionRequirements = { fn: FunctionPackage; group?: TaskGroup; chains?: ImpactState["chainContents"] };

type ProjectedTask = OrganizationPlanTaskInput & { inheritedPackage?: true };

export function projectPlanningTasks(pkg: FunctionPackage, group?: TaskGroup, chains?: ImpactState["chainContents"]): ProjectedTask[] {
  const resolve = (ref: OrganizationContentRef) => chains?.get(contentKey(ref)) ?? ref;
  const read = (entry: FunctionPackage) => {
    const steps = new Map(entry.content.flatMap((ref) => organizationChainStepContents(resolve(ref)) ?? [])
      .map((step) => [contentKey(step), step.processId]));
    return packageTaskInputs(entry.content, entry.tasks, resolve).map((task) => {
      const processId = steps.get(contentKey(task.ref));
      return processId ? { ...task, ref: { ...task.ref, processId } } : task;
    });
  };
  const own = read(pkg);
  if (!group?.functions?.length || group.packagePersonId !== undefined) return own;
  const entries = new Map(group.functions.map((fn) => [fn, packageTaskInputs(fn.content, fn.tasks, resolve)]));
  const unscoped = group.functions.filter((fn) => !fn.content.length && !fn.tasks?.length);
  const shiftRanges = (fn: FunctionPackage) => {
    const slot = fn.staffingRequirement;
    if (!slot || slot.startMinuteOfDay === slot.endMinuteOfDay) return [];
    const { startMinuteOfDay: start, endMinuteOfDay: end } = slot;
    return end > start ? [{ start, end }] : [{ start, end: 1440 }, { start: 0, end }];
  };
  const disjoint = unscoped.every((fn, index) => shiftRanges(fn).length && unscoped.slice(index + 1).every((other) =>
    !shiftRanges(fn).some((range) => shiftRanges(other).some((part) => intersection(range, part)))));
  const packageShifts = disjoint ? unscoped : [];
  const shareable = (task: OrganizationPlanTaskInput) => task.fromPackage && !task.assignedPersonId && !task.needsReassignment &&
    !task.replacementId && !task.replacesTaskId && !task.appliedAbsenceResponse;
  const claims = (fn: FunctionPackage, key: string) => entries.get(fn)!.some((item) => item.fromPackage && contentKey(item.ref) === key);
  const owner = (task: OrganizationPlanTaskInput) => shareable(task) && groupTaskOwner(task.ref, group.functions!, claims);
  const shared = (task: OrganizationPlanTaskInput) => shareable(task) && packageShifts.length > 0 &&
    !group.functions!.some((fn) => claims(fn, contentKey(task.ref)));
  if (pkg.id === group.id) return own.filter((task) => !owner(task) && !shared(task));
  const groupTasks = read(group);
  if (packageShifts.some(({ id }) => id === pkg.id)) return groupTasks.filter(shared).map((task) => ({ ...task, inheritedPackage: true }));
  const inherited = new Map(groupTasks.flatMap((task) => {
    const target = owner(task);
    return target && target.id === pkg.id ? [[contentKey(task.ref), task] as const] : [];
  }));
  return own.map((task) => {
    const source = task.fromPackage && inherited.get(contentKey(task.ref));
    if (!source) return task;
    const ownTime = task.timing || task.startMinuteOfDay !== null || task.endMinuteOfDay !== null;
    return { ...task, ...(ownTime ? {} : { timing: source.timing, startMinuteOfDay: source.startMinuteOfDay,
      endMinuteOfDay: source.endMinuteOfDay, flexible: source.flexible }), context: task.context || source.context,
      chainScheduled: task.chainScheduled || source.chainScheduled,
      excludedAssigneeIds: [...new Set([...(source.excludedAssigneeIds ?? []), ...(task.excludedAssigneeIds ?? [])])] };
  });
}

function functionTasks({ fn, group, chains }: FunctionRequirements) {
  const tasks = projectPlanningTasks(fn, group, chains);
  const replaced = new Set(tasks.flatMap(({ replacesTaskId }) => replacesTaskId ? [replacesTaskId] : []));
  const optional = optionalPackageSteps(fn, chains);
  const inheritedOptional = group && optionalPackageSteps(group, chains);
  const open = tasks.filter((task) => (task.inheritedPackage ? inheritedOptional : optional)?.has(contentKey(task.ref)) && !task.chainScheduled);
  return tasks.filter((task) => !open.includes(task) && !(task.replacesTaskId && open.some(({ id }) => id === task.replacesTaskId)) &&
    !(task.id && replaced.has(task.id)) && task.appliedAbsenceResponse?.outcome !== "omit" && task.appliedAbsenceResponse?.outcome !== "alternative");
}

function optionalPackageSteps(pkg: FunctionPackage, chains: ImpactState["chainContents"]) {
  return new Map(pkg.content.flatMap((ref) => organizationChainStepContents(chains?.get(contentKey(ref)) ?? ref) ?? [])
    .filter((step) => step.required === false).map((step) => [contentKey(step), step]));
}

export function functionSuitabilityDetails(fn: FunctionPackage, group: (TaskGroup & { sourceGroupId: string | null } & Partial<FunctionTiming>) | undefined,
  personId: string, profiles: ImpactState["taskProfiles"], chains: ImpactState["chainContents"], window?: Interval, date?: string, zone?: string) {
  const slot = fn.staffingRequirement;
  const timing = date && { date, startMinuteOfDay: group?.startMinuteOfDay ?? null, endMinuteOfDay: group?.endMinuteOfDay ?? null };
  const shift = timing && zone && slot && windowFor(taskDate(timing, slot.startMinuteOfDay), slot.startMinuteOfDay, slot.endMinuteOfDay, zone);
  const tasks = functionTasks({ fn, group, chains }).filter((task) => {
    if (!window || !date || !zone) return true;
    if (task.inheritedPackage && (!shift || !covers(shift, window))) return false;
    const taskWindow = explicitTaskWindow(group?.startMinuteOfDay != null && group.endMinuteOfDay != null
      ? taskDate({ date, startMinuteOfDay: group.startMinuteOfDay, endMinuteOfDay: group.endMinuteOfDay }, taskStart(task)) : date, task, zone);
    return !taskWindow || Boolean(intersection(taskWindow, window));
  }).map((task) => {
    const regular = planTaskSuitability(profiles, personId, task.ref, "regular", group?.sourceGroupId);
    const status = task.excludedAssigneeIds?.includes(personId) ? "excluded" : regular === "unknown"
      ? planTaskSuitability(profiles, personId, task.ref, "additional", group?.sourceGroupId) : regular;
    return { ref: task.ref, status } as const;
  });
  const excluded = tasks.filter(({ status }) => status === "excluded").map(({ ref }) => ref);
  const excludedKeys = new Set(excluded.map(contentKey));
  const remaining = tasks.filter(({ ref }) => !excludedKeys.has(contentKey(ref)));
  const status = remaining.some((task) => task.status === "pending") ? "pending"
    : !tasks.length || remaining.some((task) => task.status === "unknown") ? "unknown"
    : remaining.some((task) => task.status === "included") ? "included" : "excluded";
  return { status, excluded, tasks } as const;
}

export function functionSuitability(...args: Parameters<typeof functionSuitabilityDetails>) {
  return functionSuitabilityDetails(...args).status;
}

export function functionAssignmentWindow(group: FunctionTiming, zone: string, segment?: Pick<NonNullable<FunctionDraft["assignments"]>[number], "startMinuteOfDay" | "endMinuteOfDay">,
  requirements?: FunctionRequirements) {
  if (segment) return windowFor(taskDate(group, segment.startMinuteOfDay), segment.startMinuteOfDay, segment.endMinuteOfDay, zone);
  const required = requirements?.fn.staffingRequirement;
  if (required) return windowFor(taskDate(group, required.startMinuteOfDay), required.startMinuteOfDay, required.endMinuteOfDay, zone);
  if (group.startMinuteOfDay !== null || group.endMinuteOfDay !== null) return windowFor(group.date, group.startMinuteOfDay, group.endMinuteOfDay, zone);
  const windows = requirements && functionTasks(requirements).map((task) => explicitTaskWindow(group.date, task, zone));
  if (!windows?.length || !windows.every((window): window is Interval => window !== null)) return null;
  return { start: Math.min(...windows.map(({ start }) => start)), end: Math.ceil(Math.max(...windows.map(({ end }) => end)) / 60_000) * 60_000 };
}

export function timedFunctionAssignments(plan: OrganizationPlanDraft, zone: string, startDate: string, chains?: ImpactState["chainContents"]) {
  return [...plan.groups, { date: startDate, startMinuteOfDay: null, endMinuteOfDay: null, functions: plan.ungroupedFunctions }].flatMap((group) => group.functions.flatMap((fn) => {
    const parts = fn.assignments?.length ? fn.assignments : fn.assignedPersonId ? [{ id: "", personId: fn.assignedPersonId }] : [];
    return parts.flatMap((part) => {
      const window = functionAssignmentWindow(group, zone, "startMinuteOfDay" in part ? part : undefined, { fn, group: "content" in group ? group : undefined, chains });
      return part.personId && window ? [{ functionId: fn.id, personId: part.personId, segmentId: part.id, window }] : [];
    });
  }));
}

export function functionAssignmentConflicts(plan: OrganizationPlanDraft, zone: string, startDate: string, chains?: ImpactState["chainContents"]) {
  const entries = timedFunctionAssignments(plan, zone, startDate, chains);
  return entries.flatMap((left, index) => entries.slice(index + 1).flatMap((right) =>
    left.functionId !== right.functionId && left.personId === right.personId && intersection(left.window, right.window) ? [{ left, right }] : []));
}

export type ActualFunctionAssignment = { functionId: string; personId: string; window: Interval };

export function actualRegularAssignments(staffing: OrganizationPlanSnapshot["regularStaffing"]): ActualFunctionAssignment[] {
  return staffing?.assignments.map(({ functionId, personId, startAt, endAt }) => ({ functionId, personId,
    window: { start: instant(startAt), end: instant(endAt) } })) ?? [];
}

export function regularStaffingWork(staffing: NonNullable<OrganizationPlanSnapshot["regularStaffing"]>): ImpactWork {
  return { intervals: staffing.shifts.filter(({ availabilityUnclear }) => !availabilityUnclear) };
}

export function operationalStaffingSnapshot(snapshot: OrganizationPlanSnapshot, zone: string): OrganizationPlanSnapshot {
  if (!snapshot.regularStaffing) return snapshot;
  const { regularStaffing, ...base } = snapshot;
  const people = new Map(regularStaffing.people.map((person) => [person.id, person]));
  const minute = (instant: string) => {
    const [hour, minute] = dateTimeInTimeZone(instant, zone).time.split(":").map(Number);
    return hour * 60 + minute;
  };
  const project = (fn: OrganizationPlanFunction): OrganizationPlanFunction => ({ ...fn, assignedPerson: null,
    assignments: regularStaffing.assignments.filter(({ functionId }) => functionId === fn.id).flatMap(({ id, personId, startAt, endAt }) => {
      const person = people.get(personId);
      return person ? [{ id, person, startMinuteOfDay: minute(startAt), endMinuteOfDay: minute(endAt) }] : [];
    }),
  });
  return { ...base, groups: base.groups.map((group) => {
    const remaining = new Set(snapshotPlanningTasks(group, group).map(({ content }) => contentKey(content)));
    const inheritedKeys = new Set<string>();
    const functions = group.functions.map((fn) => {
      const timing = snapshotFunctionWindow(fn, group, group.date, zone);
      const inherited = snapshotPlanningTasks(fn, group).filter((task) => task.inheritedPackage && timing &&
        planningTaskOverlapsWindow({ ...task, ref: task.content, assignedPersonId: null }, timing, group, zone));
      if (!inherited.length) return project(fn);
      const tasks = inherited.map(({ inheritedPackage, ...task }, index) => {
        inheritedKeys.add(contentKey(task.content));
        return { ...task, id: `${fn.id.slice(0, 155)}:package:${index}` };
      });
      return { ...project(fn), content: [...fn.content, ...tasks.map(({ content }) => content)], tasks: [...fn.tasks ?? [], ...tasks] };
    });
    if (!inheritedKeys.size) return { ...group, functions };
    const transferred = (ref: OrganizationContentRef) => inheritedKeys.has(contentKey(ref)) && !remaining.has(contentKey(ref));
    return { ...group, functions,
      content: group.content.filter((ref) => !(organizationChainStepContents(ref) ?? [ref]).every(transferred)),
      tasks: group.tasks?.filter(({ content, fromPackage }) => !fromPackage || !transferred(content)),
    };
  }),
    ungroupedFunctions: base.ungroupedFunctions.map(project) };
}

export function competingFunctionWindows(assignments: ActualFunctionAssignment[], functionId: string, personId: string) {
  return assignments.filter((entry) => entry.personId === personId && entry.functionId !== functionId).map(({ window }) => window);
}

export function compareFunctionStaffing(state: ImpactState, period: Period & { timeZone: string }, assignments: ActualFunctionAssignment[]) {
  const { startDate, endDate, timeZone } = period;
  const requirements = [...state.plan.groups, { date: startDate, startMinuteOfDay: null, endMinuteOfDay: null,
    functions: state.plan.ungroupedFunctions }].flatMap((timing) => timing.date < startDate || timing.date > endDate ? [] : timing.functions.flatMap((fn) => {
    if (!fn.staffingRequirement) return [];
    const group = "content" in timing ? timing : undefined;
    const window = functionAssignmentWindow(timing, timeZone, undefined, { fn, group, chains: state.chainContents });
    return [{ fn, timing, group, window, count: fn.staffingRequirement.count }];
  }));
  const coverageEdges = [...(state.work?.intervals ?? []), ...(state.work?.personCoverage ?? []),
    ...(state.work?.assumedNotPlanned ?? []), ...(state.work?.completeFor ? [state.work.completeFor] : [])]
    .flatMap(({ startAt, endAt }) => [instant(startAt), instant(endAt)]);
  const assignmentEdges = assignments.flatMap(({ window }) => [window.start, window.end]);
  const slots = requirements.map(({ fn, timing, group, window, count }) => {
    const taskEdges = functionTasks({ fn, group, chains: state.chainContents }).flatMap((task) => {
      const frame = explicitTaskWindow(taskDate(timing, taskStart(task)), task, timeZone);
      return frame ? [frame.start, frame.end] : [];
    });
    const parts = window ? splitWindow(window, [...coverageEdges, ...assignmentEdges, ...taskEdges]) : [];
    const segments = parts.map((part) => {
      const active = assignments.filter((entry) => covers(entry.window, part));
      const people = [...new Set(active.filter((entry) => entry.functionId === fn.id).map(({ personId }) => personId))];
      const conflicts = people.filter((id) => competingFunctionWindows(assignments, fn.id, id).some((window) => intersection(window, part)));
      const unknown: string[] = [];
      const covered: string[] = [];
      const notCovered: string[] = [];
      for (const id of people) {
        if (conflicts.includes(id)) continue;
        const work = functionWorkCoverage(state.work, id, part).status;
          const fits = active.filter((entry) => entry.functionId === fn.id && entry.personId === id)
            .map((entry) => functionSuitability(fn, group, id, state.taskProfiles, state.chainContents, entry.window, timing.date, timeZone));
          const fit = fits.includes("included") ? "included" : fits.every((status) => status === "excluded") ? "excluded" : "unknown";
        if (work === "none" || fit === "excluded") notCovered.push(id);
        else if (work === "full" && fit === "included") covered.push(id);
        else unknown.push(id);
      }
      return { ...part, covered, unknown, conflicts, notCovered, unassigned: Math.max(0, count - people.length) };
    });
    return { id: fn.id, title: group ? `${group.name} · ${fn.title}` : fn.title, date: timing.date, count, segments };
  });
  const range = windowForPeriod(startDate, endDate, timeZone);
  const free = range ? [...new Set(state.work?.intervals.map(({ personId }) => personId) ?? [])].flatMap((personId) =>
    functionWorkCoverage(state.work, personId, range, assignments.filter((entry) => entry.personId === personId).map(({ window }) => window))
      .segments.map((part) => ({ ...part, personId }))) : [];
  return { slots, free };
}

function splitWindow(window: Interval, boundaries: number[]) {
  const edges = [...new Set([window.start, ...boundaries.filter((edge) => edge > window.start && edge < window.end), window.end])].sort((a, b) => a - b);
  return edges.slice(1).map((end, index) => ({ start: edges[index], end }));
}

function windowForPeriod(startDate: string, endDate: string, zone: string) {
  const start = localInstant(startDate, 0, zone);
  const end = localInstant(addDays(endDate, 1), 0, zone);
  return start < end ? { start, end } : null;
}

function snapshotFunctionPackage(pkg: OrganizationPlanFunction | OrganizationPlanGroupSnapshot): FunctionPackage {
  return { id: pkg.id, ...("staffingRequirement" in pkg ? { staffingRequirement: pkg.staffingRequirement } : {}), content: pkg.content,
    tasks: pkg.tasks?.map(({ content, assignedPerson, ...task }) => ({ ...task, ref: content, assignedPersonId: assignedPerson?.id ?? null })) };
}

function snapshotTaskGroup(group: OrganizationPlanGroupSnapshot) {
  return { ...snapshotFunctionPackage(group), functions: group.functions.map(snapshotFunctionPackage),
    packagePersonId: group.packagePerson === undefined ? undefined : group.packagePerson?.id ?? null,
    sourceGroupId: group.sourceGroupId, startMinuteOfDay: group.startMinuteOfDay, endMinuteOfDay: group.endMinuteOfDay };
}

export function snapshotPlanningTasks(pkg: OrganizationPlanFunction | OrganizationPlanGroupSnapshot, group?: OrganizationPlanGroupSnapshot): (OrganizationPlanTask & { inheritedPackage?: true })[] {
  const index = (entry: typeof pkg) => new Map(packageSnapshotTasks(entry).map((task) => [task.id || contentKey(task.content), task]));
  const source = index(pkg);
  const inherited = group && index(group);
  return projectPlanningTasks(snapshotFunctionPackage(pkg), group && snapshotTaskGroup(group)).flatMap(({ ref, assignedPersonId, ...task }) => {
    const original = (task.inheritedPackage ? inherited : source)?.get(task.id || contentKey(ref));
    return original ? [{ ...original, ...task }] : [];
  });
}

export function planningTaskOverlapsAssignment(task: OrganizationPlanTaskInput, assignment: Pick<NonNullable<FunctionDraft["assignments"]>[number], "startMinuteOfDay" | "endMinuteOfDay">,
  timing: FunctionTiming, zone: string) {
  const segment = functionAssignmentWindow(timing, zone, assignment);
  return Boolean(segment && planningTaskOverlapsWindow(task, segment, timing, zone));
}

export function planningTaskOverlapsWindow(task: OrganizationPlanTaskInput, segment: Interval, timing: FunctionTiming, zone: string) {
  return Boolean(planningTaskAssignmentWindow(task, segment, timing, zone));
}

export function planningTaskAssignmentWindow(task: OrganizationPlanTaskInput, segment: Interval, timing: FunctionTiming, zone: string) {
  const explicit = explicitTaskWindow(taskDate(timing, taskStart(task)), task, zone);
  return explicit ? intersection(segment, explicit) : taskStart(task) === null ? segment : null;
}

export function snapshotFunctionWindow(fn: OrganizationPlanFunction, group: OrganizationPlanGroupSnapshot | undefined, startDate: string, zone: string,
  segment?: NonNullable<OrganizationPlanFunction["assignments"]>[number]) {
  return functionAssignmentWindow(group ?? { date: startDate, startMinuteOfDay: null, endMinuteOfDay: null }, zone, segment,
    { fn: snapshotFunctionPackage(fn), group: group && snapshotTaskGroup(group) });
}

export function snapshotFunctionSuitabilityDetails(snapshot: Pick<OrganizationPlanSnapshot, "taskProfiles">, fn: OrganizationPlanFunction,
  group: OrganizationPlanGroupSnapshot | undefined, personId: string, window?: Interval, date?: string, zone?: string) {
  const parent = group && snapshotTaskGroup(group);
  return functionSuitabilityDetails(snapshotFunctionPackage(fn), parent, personId, snapshot.taskProfiles, undefined, window, date, zone);
}

export function snapshotFunctionSuitability(...args: Parameters<typeof snapshotFunctionSuitabilityDetails>) {
  return snapshotFunctionSuitabilityDetails(...args).status;
}

export function functionWorkCoverage(work: ImpactWork | undefined, personId: string, window: Interval | null, occupied: Interval[] = []) {
  if (!window) return { status: "unknown" as const, segments: [] };
  const ranges = (work?.intervals ?? []).filter((entry) => entry.personId === personId)
    .flatMap(({ startAt, endAt }) => intersection({ start: instant(startAt), end: instant(endAt) }, window) ?? []);
  const segments: Interval[] = [];
  const edges = [...new Set([...ranges, ...occupied].flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b);
  for (let index = 1; index < edges.length; index++) {
    const part = { start: edges[index - 1], end: edges[index] };
    if (!ranges.some((range) => covers(range, part)) || occupied.some((range) => covers(range, part))) continue;
    const previous = segments.at(-1);
    if (previous?.end === part.start) previous.end = part.end;
    else segments.push(part);
  }
  const known = [...work?.personCoverage ?? [], ...work?.assumedNotPlanned ?? []].some((entry) => entry.personId === personId && covers({ start: instant(entry.startAt), end: instant(entry.endAt) }, window)) ||
    work?.completeFor && (!work.completeFor.personIds || work.completeFor.personIds.includes(personId)) &&
    covers({ start: instant(work.completeFor.startAt), end: instant(work.completeFor.endAt) }, window);
  return { segments, status: segments.some((part) => covers(part, window)) ? "full" as const : segments.length ? "partial" as const :
    known ? "none" as const : "unknown" as const };
}
type Candidate = { id: string; name: string; suitability: ReturnType<typeof planTaskSuitability>; availability: Availability; otherAssignments: string[] };
type Status = "gap" | "unknown" | "ok";
export type ImpactCause = "missing_task_profile" | "pending_task_profile" | "work_coverage_unknown" | "overlapping_assignment" |
  "ambiguous_area" | "unresolved_rule_reference" | "unclear_rule_time" | "trigger_coverage_unknown" | "work_time_frame_exceeded" | "weekly_work_limit_exceeded" |
  "care_restricted" | "other_uncertainty";
type Entry = {
  key: string; title: string; context?: string; date?: string; window: Interval | null; people: string[];
  refs: string[]; groupId?: string; sourceGroupId?: string | null; ref?: OrganizationContentRef; packageId: string; task?: boolean;
  profileCategory?: "regular" | "additional";
  excludedAssigneeIds?: string[];
  flexible?: boolean;
  minimum?: number;
  point?: boolean;
  requiredWindow?: boolean;
  explicitTaskTime?: boolean;
  staffing?: { people: string[]; window: Interval | null }[];
  staffingRequirement?: boolean;
  appliedAbsenceResponse?: { outcome: "omit" | "restrict" | "alternative"; note?: string };
  replacements: readonly ImpactReplacement[];
};
type Assessment = {
  status: Status; title: string; context?: string; reason: string; required?: number; planned?: number; possible?: number;
  triggerRequired?: number; triggerPlanned?: number; triggerPossible?: number; people?: string[]; candidates?: Candidate[];
  replacements?: readonly ImpactReplacement[]; prerequisites?: string[]; causes?: ImpactCause[];
  untimed?: boolean; groupId?: string; packageId?: string; point?: boolean;
};
type ContractViolation = { key: string; title: string; context: string; window: Interval; reason: string; cause: ImpactCause };
export type ImpactFinding = Assessment & { key: string; date?: string; interval?: Interval; change: "existing" | "new" | "continuing" | "closed" | "uncertain" | "changed" | "movable"; previousPlanned?: number; previousPeople?: string[] };

function peopleDuring(entry: Entry, interval: Interval) {
  return entry.staffing ? [...new Set(entry.staffing.flatMap((segment) => segment.window && covers(segment.window, interval) ? segment.people : []))] : entry.people;
}

function taskSuitability(state: ImpactState, entry: Entry, personId: string) {
  if (entry.excludedAssigneeIds?.includes(personId)) return "excluded";
  if (!entry.ref) return "included";
  const fit = planTaskSuitability(state.taskProfiles, personId, entry.ref, entry.profileCategory, entry.sourceGroupId);
  return fit === "unknown" ? planTaskSuitability(state.taskProfiles, personId, entry.ref, "additional", entry.sourceGroupId) : fit;
}

function refKey(ref: OrganizationRuleRef): string { return contentKey(ref); }

function prepare(state: ImpactState, input: ImpactInput) {
  const entries: Entry[] = [];
  const names = new Map(state.people.map(({ id, name }) => [id, name]));
  const display = (ids: string[]) => ids.map((id) => names.get(id) ?? "Nicht auflösbare Planperson");
  const work = new Map<string, Interval[]>();
  const coveredPeople = state.work?.completeFor?.personIds && new Set(state.work.completeFor.personIds);
  const coverage = new Map(state.work?.personCoverage?.map(({ personId, startAt, endAt }) => [personId, { start: instant(startAt), end: instant(endAt) }]));
  const assumedAbsent = new Map<string, Interval[]>();
  for (const { personId, startAt, endAt } of state.work?.assumedNotPlanned ?? []) {
    const ranges = assumedAbsent.get(personId) ?? [];
    ranges.push({ start: instant(startAt), end: instant(endAt) });
    assumedAbsent.set(personId, ranges);
  }
  let complete = state.work?.completeFor ? { start: instant(state.work.completeFor.startAt), end: instant(state.work.completeFor.endAt) } : null;
  for (const interval of state.work?.intervals ?? []) {
    const range = { start: instant(interval.startAt), end: instant(interval.endAt) };
    if (!(range.start < range.end)) { complete = null; continue; }
    if (!work.has(interval.personId)) work.set(interval.personId, []);
    work.get(interval.personId)!.push(range);
  }
  for (const [id, ranges] of work) {
    const merged: Interval[] = [];
    for (const range of ranges.sort((left, right) => left.start - right.start)) {
      const last = merged.at(-1);
      if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
      else merged.push(range);
    }
    work.set(id, merged);
  }
  const contractViolations: ContractViolation[] = [];
  for (const person of state.people) {
    const frame = person.workTimeFrame;
    const ranges = work.get(person.id) ?? [];
    if (!frame || !ranges.length) continue;
    const title = `Arbeitszeitrahmen · ${person.name}`;
    if (frame.windows.length) for (const range of ranges) {
      const startDate = dateTimeInTimeZone(new Date(range.start).toISOString(), input.timeZone).date;
      const endDate = dateTimeInTimeZone(new Date(range.end - 1).toISOString(), input.timeZone).date;
      const allowed: Interval[] = [];
      for (let date = addDays(startDate, -1); date <= endDate; date = addDays(date, 1)) {
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
        for (const window of frame.windows) if (window.weekday === weekday) {
          const interval = windowFor(date, window.startMinuteOfDay, window.endMinuteOfDay, input.timeZone);
          if (interval) allowed.push(interval);
        }
      }
      const edges = [...new Set([range.start, range.end, ...allowed.flatMap(({ start, end }) => [start, end])
        .filter((edge) => edge > range.start && edge < range.end)])].sort((left, right) => left - right);
      for (let index = 1; index < edges.length; index++) {
        const window = { start: edges[index - 1], end: edges[index] };
        if (!allowed.some((candidate) => covers(candidate, window))) {
          const date = dateTimeInTimeZone(new Date(window.start).toISOString(), input.timeZone).date;
          contractViolations.push({ key: `contract-window:${person.id}:${date}`, title,
            context: "Geplante Zeit außerhalb hinterlegter Wochenfenster", window,
            reason: "Geplante Arbeitszeit liegt außerhalb des hinterlegten vertraglichen Zeitfensters.", cause: "work_time_frame_exceeded" });
        }
      }
    }
    if (frame.weeklyMinutes !== null) {
      const weeks = new Set<string>();
      for (const range of ranges) for (const point of [range.start, range.end - 1]) {
        const date = dateTimeInTimeZone(new Date(point).toISOString(), input.timeZone).date;
        const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
        weeks.add(addDays(date, 1 - weekday));
      }
      for (const monday of weeks) {
        const weekStart = localInstant(monday, 0, input.timeZone);
        const weekEnd = localInstant(addDays(monday, 7), 0, input.timeZone);
        const parts = ranges.map((range) => ({ start: Math.max(range.start, weekStart), end: Math.min(range.end, weekEnd) }))
          .filter(({ start, end }) => start < end).sort((left, right) => left.start - right.start);
        const limit = frame.weeklyMinutes * 60_000;
        const total = parts.reduce((sum, part) => sum + part.end - part.start, 0);
        if (total <= limit) continue;
        let accumulated = 0;
        for (const part of parts) {
          const start = Math.max(part.start, weekStart + limit - accumulated);
          if (start < part.end) contractViolations.push({ key: `contract-week:${person.id}:${monday}`, title,
            context: "Geplante Zeit über dem Wochenrahmen", window: { start, end: part.end },
            reason: `Die nachgewiesenen Planintervalle überschreiten den hinterlegten Wochenrahmen um ${Math.ceil((total - limit) / 60_000)} Minuten.`,
            cause: "weekly_work_limit_exceeded" });
          accumulated += part.end - part.start;
        }
      }
    }
  }
  const availability = (id: string, interval?: Interval): Availability => {
    if (!interval || !names.has(id)) return "unknown";
    if (work.get(id)?.some((range) => covers(range, interval))) return "planned";
    if (assumedAbsent.get(id)?.some((range) => covers(range, interval))) return "not_planned";
    const personRange = coverage.get(id);
    return (personRange && covers(personRange, interval)) || (complete && (!coveredPeople || coveredPeople.has(id)) && covers(complete, interval)) ? "not_planned" : "unknown";
  };
  const potentialGaps: { key: string; title: string; context: string; date?: string }[] = [];
  function addPackage(pkg: Pick<OrganizationPlanDraft["groups"][number], "id" | "content" | "tasks">, context: string, people: string[], refs: string[], window: Interval | null, date?: string, group?: OrganizationPlanDraft["groups"][number], assignments?: OrganizationPlanDraft["groups"][number]["functions"][number]["assignments"]) {
    const replacements = state.replacements?.get(pkg.id) ?? [];
    const groupId = group?.id;
    const actual = state.actualAssignments && group?.id !== pkg.id;
    const segments = actual ? state.actualAssignments!.filter(({ functionId }) => functionId === pkg.id).map((assignment, index) => ({
      key: `assignment:${index}`, people: [assignment.personId], window: window ? intersection(assignment.window, window) : assignment.window,
    })) : assignments?.map((assignment, index) => ({
      key: `assignment:${index}`,
      people: [assignment.personId],
      window: (() => {
        const assigned = windowFor(group ? taskDate(group, assignment.startMinuteOfDay) : date ?? input.startDate, assignment.startMinuteOfDay, assignment.endMinuteOfDay, input.timeZone);
        return assigned && window ? intersection(assigned, window) : assigned ?? window;
      })(),
    }));
    if (actual) people = [];
    const packageEntries = actual ? [{ key: "", people: [...new Set(segments?.flatMap((segment) => segment.people) ?? [])], window, staffing: segments }]
      : segments?.length ? segments : [{ key: "", people, window }];
    const optional = optionalPackageSteps(pkg, state.chainContents);
    const inheritedOptional = group && optionalPackageSteps(group, state.chainContents);
    const optionalStep = (task: ProjectedTask) => (task.inheritedPackage ? inheritedOptional : optional)?.get(contentKey(task.ref));
    const resolvedTasks = projectPlanningTasks(pkg, group, state.chainContents).map((task) =>
      !task.inheritedPackage && !task.id && !task.ref.stepId ? { ...task, flexible: undefined } : task);
    const skipped = new Set(resolvedTasks.filter((task) => task.appliedAbsenceResponse?.outcome === "omit" ||
      task.appliedAbsenceResponse?.outcome === "alternative").map((task) => contentKey(task.ref)));
    const replacedIds = new Set(resolvedTasks.flatMap((task) => task.replacesTaskId ? [task.replacesTaskId] : []));
    const open = resolvedTasks.filter((task) => optionalStep(task) && !task.chainScheduled);
    for (const task of open) {
      if (skipped.has(contentKey(task.ref)) || replacedIds.has(task.id)) continue;
      const step = optionalStep(task)!;
      const day = group ? taskDate(group, taskStart(task)) : date ?? input.startDate;
      const explicit = explicitTaskWindow(day, task, input.timeZone);
      const frame = task.inheritedPackage && explicit && window ? intersection(explicit, window) : explicit ?? window ?? windowFor(day, 0, 1439, input.timeZone);
      if (task.inheritedPackage && !frame) continue;
      const covered = state.people.some(({ id }) => !task.excludedAssigneeIds?.includes(id) &&
        planTaskSuitability(state.taskProfiles, id, task.ref, "regular", group?.sourceGroupId) === "included" &&
        frame && work.get(id)?.some((range) => intersection(range, frame)));
      if (!covered) potentialGaps.push({ key: `${pkg.id}:${contentKey(task.ref)}`, title: step.title, context, date });
    }
    const tasks = resolvedTasks.filter((task) => !open.includes(task) && !skipped.has(contentKey(task.ref)) && !(task.ref.stepId && replacedIds.has(task.id)) &&
      !(task.replacesTaskId && open.some((original) => original.id === task.replacesTaskId)));
    const rosterOnly = group?.id === pkg.id && group.functions.length > 0 && group.packagePersonId === undefined;
    const omissionOnly = !tasks.length && (open.length > 0 || (skipped.size > 0 && resolvedTasks.every((task) => skipped.has(contentKey(task.ref)))));
    if (!omissionOnly && (actual || segments?.length || (!tasks.length && !rosterOnly) || tasks.some((task) => !task.timing && !isFlexible(task) && task.startMinuteOfDay === null))) {
      for (const segment of packageEntries) entries.push({ key: `package:${pkg.id}${segment.key ? `:${segment.key}` : ""}`, title: context,
        date, window: segment.window, people: segment.people, staffing: "staffing" in segment ? segments : undefined,
        refs, packageId: pkg.id, groupId, replacements: replacements.filter((rule) => !rule.task) });
    }
    for (const task of tasks) {
      const key = contentKey(task.ref);
      const day = group ? taskDate(group, taskStart(task)) : date;
      const explicit = day ? explicitTaskWindow(day, task, input.timeZone) : null;
      const explicitWindow = task.inheritedPackage && explicit && window ? intersection(explicit, window) : explicit;
      if (task.inheritedPackage && explicit && !explicitWindow) continue;
      const currentPeople = (ids: string[]) => ids.filter((id) => !task.excludedAssigneeIds?.includes(id));
      const currentSegments = segments?.map((segment) => ({ ...segment, people: currentPeople(segment.people) }));
      const taskSegments = task.assignedPersonId ? [{ key: "", people: [task.assignedPersonId], window: null }] : task.replacementId || task.needsReassignment ? [{ key: "", people: [], window: null }] :
        currentSegments?.length ? currentSegments : [{ key: "", people: currentPeople(people), window }];
      const taskWindow = (segment: typeof taskSegments[number]) => segment.key && segments?.length
        ? explicitWindow ? segment.window ? intersection(explicitWindow, segment.window) : null : segment.window
        : explicitWindow ?? segment.window ?? window;
      if (task.timing || isFlexible(task) || actual) {
        const flexible = isFlexible(task);
        const requiredWindow = Boolean(task.inheritedPackage) || !flexible || taskStart(task) !== null;
        entries.push({ key: `task:${pkg.id}:${task.fromPackage ? key : task.id}`, task: true, ref: task.ref, refs: [...refs, key],
          title: state.contentTitles?.get(key) ?? "Bibliotheksaufgabe", context: task.context ? `${context}: ${task.context}` : context,
          date: day, window: requiredWindow ? explicitWindow ?? (taskStart(task) === null ? window : null) : task.timing ? null : window,
          profileCategory: task.fromPackage ? "regular" : "additional",
          appliedAbsenceResponse: task.appliedAbsenceResponse,
          excludedAssigneeIds: task.excludedAssigneeIds,
          staffing: !task.assignedPersonId && !task.replacementId && !task.needsReassignment && currentSegments?.length ? currentSegments : undefined,
          people: [...new Set(taskSegments.flatMap((segment) => segment.people))], groupId, sourceGroupId: group?.sourceGroupId, packageId: pkg.id, flexible, requiredWindow,
          minimum: task.timing && task.timing.mode !== "flexible" ? task.timing.minimum : undefined, point: task.timing?.mode === "point",
          explicitTaskTime: Boolean(explicit),
          replacements: replacements.filter((rule) => !rule.task || contentKey(rule.task) === key),
        });
        continue;
      }
      for (const segment of taskSegments) entries.push({
        key: `task:${pkg.id}:${task.fromPackage ? key : task.id}${segment.key ? `:${segment.key}` : ""}`,
        task: true, ref: task.ref, refs: [...refs, key],
        title: state.contentTitles?.get(key) ?? "Bibliotheksaufgabe", context: task.context ? `${context}: ${task.context}` : context,
        date: day, window: taskWindow(segment),
        profileCategory: task.fromPackage ? "regular" : "additional",
        appliedAbsenceResponse: task.appliedAbsenceResponse,
        excludedAssigneeIds: task.excludedAssigneeIds,
        groupId, sourceGroupId: group?.sourceGroupId, packageId: pkg.id, flexible: task.flexible ?? false,
        people: segment.people, explicitTaskTime: Boolean(explicitWindow), replacements: replacements.filter((rule) => !rule.task || contentKey(rule.task) === key),
      });
    }
  }
  for (const group of state.plan.groups) {
    if (group.date < input.startDate || group.date > input.endDate) continue;
    const refs = [...group.areaIds.map((id) => `area:${id}`), ...(group.sourceGroupId ? [`group:${group.sourceGroupId}`] : [])];
    const window = windowFor(group.date, group.startMinuteOfDay, group.endMinuteOfDay, input.timeZone);
    const label = group.name;
    const inherited = group.packagePersonId === undefined ? group.functions.length ? [] : group.personIds : group.packagePersonId ? [group.packagePersonId] : [];
    addPackage(group, label, inherited, refs, window, group.date, group);
    entries.push({ key: `roster:${group.id}`, title: label, date: group.date, window, refs, people: group.personIds, packageId: group.id, groupId: group.id, replacements: [] });
    for (const fn of group.functions) {
      addPackage(fn, `${label} / ${fn.title}`, fn.assignedPersonId ? [fn.assignedPersonId] : [], refs,
        functionAssignmentWindow(group, input.timeZone, undefined, { fn, group, chains: state.chainContents }) ?? window, group.date, group, fn.assignments);
      if (fn.staffingRequirement && !state.actualAssignments) {
        const requiredWindow = windowFor(group.date, fn.staffingRequirement.startMinuteOfDay, fn.staffingRequirement.endMinuteOfDay, input.timeZone);
        const slotWindow = window && requiredWindow ? intersection(window, requiredWindow) : requiredWindow;
        const staffing = fn.assignments?.length ? fn.assignments.map((assignment) => {
          const assigned = windowFor(taskDate(group, assignment.startMinuteOfDay), assignment.startMinuteOfDay, assignment.endMinuteOfDay, input.timeZone);
          return { people: [assignment.personId], window: assigned && slotWindow ? intersection(assigned, slotWindow) : null };
        }) : fn.assignedPersonId ? [{ people: [fn.assignedPersonId], window: slotWindow }] : undefined;
        entries.push({ key: `staffing:${fn.id}`, title: `Sollbesetzung · ${label} / ${fn.title}`,
          context: "Gleichzeitig erforderliche Funktionsplätze", date: group.date, window: slotWindow,
          people: fn.assignedPersonId ? [fn.assignedPersonId] : (fn.assignments ?? []).map(({ personId }) => personId),
          staffing, staffingRequirement: true, minimum: fn.staffingRequirement.count,
          groupId: group.id, packageId: fn.id, refs, replacements: [] });
      }
    }
  }
  for (const fn of state.plan.ungroupedFunctions) {
    const window = state.actualAssignments ? functionAssignmentWindow({ date: input.startDate, startMinuteOfDay: null, endMinuteOfDay: null },
      input.timeZone, undefined, { fn, chains: state.chainContents }) : null;
    addPackage(fn, fn.title, fn.assignedPersonId ? [fn.assignedPersonId] : [], [], window,
      state.actualAssignments || input.startDate === input.endDate ? input.startDate : undefined, undefined, fn.assignments);
  }
  const functionStaffing = state.actualAssignments && compareFunctionStaffing(state, input, state.actualAssignments).slots;
  for (const slot of functionStaffing ?? []) {
    if (!slot.segments.length) continue;
    const group = state.plan.groups.find(({ functions }) => functions.some(({ id }) => id === slot.id));
    const staffing = state.actualAssignments!.filter(({ functionId }) => functionId === slot.id)
      .map(({ personId, window }) => ({ people: [personId], window }));
    entries.push({ key: `staffing:${slot.id}`, title: `Sollbesetzung · ${slot.title}`, date: slot.date,
      context: "Gleichzeitig erforderliche Funktionsplätze", window: { start: slot.segments[0].start, end: slot.segments.at(-1)!.end },
      people: [...new Set(staffing.flatMap(({ people }) => people))], staffing, staffingRequirement: true, minimum: slot.count,
      packageId: slot.id, groupId: group?.id, refs: [], replacements: [] });
  }
  const byRef = new Map<string, Entry[]>();
  const byPerson = new Map<string, Entry[]>();
  for (const entry of entries) for (const key of entry.refs) {
    if (!byRef.has(key)) byRef.set(key, []);
    byRef.get(key)!.push(entry);
  }
  for (const entry of entries) for (const id of entry.people) {
    if (!byPerson.has(id)) byPerson.set(id, []);
    byPerson.get(id)!.push(entry);
  }
  const minimumWindows = new Map<string, { windows: Interval[]; unknownDates: Set<string> }>();
  for (const rule of state.rules ?? []) {
    const definition = rule.definition;
    if (definition.type !== "minimum_count") continue;
    const windows: Interval[] = [];
    const unknownDates = new Set<string>();
    for (let date = input.startDate; date <= input.endDate; date = addDays(date, 1)) {
      const window = windowFor(date, definition.startMinuteOfDay, definition.endMinuteOfDay, input.timeZone);
      if (window) windows.push(window);
      else {
        unknownDates.add(date);
        if (definition.startMinuteOfDay !== null && definition.endMinuteOfDay !== null && definition.endMinuteOfDay < definition.startMinuteOfDay) unknownDates.add(addDays(date, 1));
      }
    }
    minimumWindows.set(rule.id, { windows, unknownDates });
  }
  const prerequisites = (refs: string[]) => (state.rules ?? []).flatMap(({ definition }) =>
    definition.type === "prerequisite_check" && (!definition.scope || refs.includes(refKey(definition.scope))) ? [definition.instruction] : []);
  return { entries, byRef, byPerson, availability, display, prerequisites, minimumWindows, contractViolations, potentialGaps, functionStaffing };
}

function fixedDuring(entries: Entry[], interval: Interval) {
  return entries.filter((entry) => !entry.flexible && !entry.key.startsWith("roster:") && entry.window && covers(entry.window, interval));
}

function assess(state: ImpactState, prepared: ReturnType<typeof prepare>, interval: Interval, date: string) {
  const result = new Map<string, Assessment>();
  const { entries, availability, display, byRef, byPerson, minimumWindows, prerequisites } = prepared;
  const active = fixedDuring(entries, interval);
  const groupsByPerson = new Map<string, Set<string>>();
  const confirmedGroupsByPerson = new Map<string, Set<string>>();
  const staffingSlotsByPerson = new Map<string, Set<string>>();
  for (const entry of active) {
    for (const id of peopleDuring(entry, interval)) {
      if (entry.staffingRequirement) {
        if (!staffingSlotsByPerson.has(id)) staffingSlotsByPerson.set(id, new Set());
        staffingSlotsByPerson.get(id)!.add(entry.key);
      }
      if (!entry.groupId) continue;
      if (!groupsByPerson.has(id)) groupsByPerson.set(id, new Set());
      groupsByPerson.get(id)!.add(entry.groupId);
      if (availability(id, interval) === "planned" &&
        taskSuitability(state, entry, id) === "included") {
        if (!confirmedGroupsByPerson.has(id)) confirmedGroupsByPerson.set(id, new Set());
        confirmedGroupsByPerson.get(id)!.add(entry.groupId);
      }
    }
  }
  const conflict = (id: string) => (groupsByPerson.get(id)?.size ?? 0) > 1;
  const confirmedConflict = (id: string) => (confirmedGroupsByPerson.get(id)?.size ?? 0) > 1;
  const staffingConflict = (id: string) => (staffingSlotsByPerson.get(id)?.size ?? 0) > 1;
  const candidates = (entry: Entry): Candidate[] => !entry.ref ? [] : state.people.filter(({ id }) => !entry.people.includes(id) &&
    !entry.excludedAssigneeIds?.includes(id)).map(({ id, name }) => ({
    id, name, suitability: taskSuitability(state, entry, id), availability: availability(id, entry.window ? interval : undefined),
    otherAssignments: [...new Set((byPerson.get(id) ?? []).filter((other) => other.key !== entry.key &&
      (other.window ? covers(other.window, interval) : other.date === undefined || other.date === date) &&
      (other.task || other.packageId !== entry.packageId)).map((other) => other.context ? `${other.title} (${other.context})` : other.title))],
  }));
  const count = (ref: OrganizationRuleRef, excludeConflicted: boolean) => {
    const relevant = (byRef.get(refKey(ref)) ?? []).filter((entry) => !entry.flexible && (!entry.task || (ref.kind !== "group" && ref.kind !== "area") || entry.window !== null));
    const possible = new Set<string>();
    const definite = new Set<string>();
    const causes = new Set<ImpactCause>();
    for (const entry of relevant) {
      const timed = entry.window ? covers(entry.window, interval) : false;
      if (!timed && (entry.window || (entry.date !== undefined && entry.date !== date))) continue;
      if (!timed) causes.add("work_coverage_unknown");
      for (const id of peopleDuring(entry, interval)) {
        if (entry.appliedAbsenceResponse?.outcome === "restrict") {
          causes.add("care_restricted");
          continue;
        }
        const suitability = taskSuitability(state, entry, id);
        if (suitability === "excluded") continue;
        const available = availability(id, interval);
        if (suitability === "pending") causes.add("pending_task_profile");
        if (suitability === "unknown") causes.add("missing_task_profile");
        if (available === "unknown") causes.add("work_coverage_unknown");
        if (conflict(id)) causes.add("overlapping_assignment");
        if (available === "not_planned" || (excludeConflicted && (confirmedConflict(id) || staffingConflict(id)))) continue;
        possible.add(id);
        const ambiguousArea = ref.kind === "area" && entry.refs.filter((key) => key.startsWith("area:")).length > 1;
        if (ambiguousArea) causes.add("ambiguous_area");
        if (suitability === "included" && timed && available === "planned" && !conflict(id) && !ambiguousArea) definite.add(id);
      }
    }
    return { planned: definite.size, possible: possible.size, people: display([...possible]), entries: relevant, causes: [...causes].sort() };
  };
  for (const rule of state.rules ?? []) {
    const definition = rule.definition;
    if (definition.type !== "minimum_count") continue;
    const trigger = count(definition.trigger, false);
    const target = count(definition.target, true);
    const key = `rule:${rule.id}`;
    const title = `${rule.referenceLabels.trigger ?? "Unbekannter Auslöser"}: ${rule.referenceLabels.target ?? "Unbekanntes Ziel"}`;
    const timing = minimumWindows.get(rule.id);
    const unresolved = [rule.referenceLabels.trigger, rule.referenceLabels.target].some((label) => !label || label === "Nicht mehr verfügbar") ||
      [definition.trigger, definition.target].some((ref) => state.unresolvedRuleRefs?.has(refKey(ref)));
    const inWindow = timing?.windows.some((window) => covers(window, interval));
    const unresolvedTime = !inWindow && timing?.unknownDates.has(date);
    if (!inWindow && !unresolvedTime) continue;
    if (trigger.possible < definition.triggerCount && (!unresolved || trigger.entries.length === 0 && target.entries.length === 0)) continue;
    const details = { title, triggerRequired: definition.triggerCount, triggerPlanned: trigger.planned, triggerPossible: trigger.possible,
      required: definition.requiredCount, planned: target.planned, possible: target.possible, people: target.people,
      groupId: target.entries.find((entry) => entry.groupId)?.groupId, packageId: target.entries.find((entry) => entry.groupId)?.packageId,
      replacements: [...new Set(target.entries.flatMap((entry) => entry.replacements))], prerequisites: prerequisites([refKey(definition.trigger), refKey(definition.target)]) };
    if (unresolvedTime) {
      result.set(key, { title, status: "unknown", untimed: true, reason: "Zeitliche Geltung der Regel nicht eindeutig.", triggerRequired: definition.triggerCount, required: definition.requiredCount, causes: ["unclear_rule_time"] });
    } else if (unresolved || trigger.planned < definition.triggerCount) {
      result.set(key, { ...details, status: "unknown", reason: unresolved ? "Regelbezug nicht auflösbar."
        : "Auslöseschwelle wegen fehlender Arbeitszeiten, Zeitfenster oder mehrdeutiger Zuordnungen nicht sicher prüfbar.",
      causes: unresolved ? ["unresolved_rule_reference"] : trigger.causes.length ? trigger.causes : ["trigger_coverage_unknown"] });
    } else if (target.possible < definition.requiredCount) {
      result.set(key, { ...details, status: "gap", reason: "Die geplante Besetzung unterschreitet die Mindestbesetzung." });
    } else if (target.planned < definition.requiredCount) {
      result.set(key, { ...details, status: "unknown", reason: "Zielbesetzung wegen fehlender Arbeitszeiten, Zeitfenster oder mehrdeutiger Zuordnungen nicht sicher prüfbar.",
        causes: target.causes.length ? target.causes : ["other_uncertainty"] });
    } else result.set(key, { ...details, status: "ok", reason: "Mindestbesetzung erreicht." });
  }
  for (const entry of active) {
    const restricted = entry.appliedAbsenceResponse?.outcome === "restrict";
    const people = peopleDuring(entry, interval);
    const risks = people.map((id) => ({ id, time: availability(id, interval), overlap: conflict(id) || (!!entry.staffingRequirement && staffingConflict(id)),
      suitability: taskSuitability(state, entry, id) }));
    const capable = risks.filter(({ suitability }) => suitability !== "excluded");
    const slot = entry.staffingRequirement && prepared.functionStaffing?.find(({ id }) => id === entry.packageId);
    const part = slot && slot.segments.find((segment) => covers(segment, interval));
    const planned = part ? part.covered.length : capable.filter(({ suitability, overlap, time }) => suitability === "included" && !overlap && time === "planned").length;
    const possible = part ? planned + part.unknown.length : capable.filter(({ id, time }) => time !== "not_planned" && (!entry.minimum || (!confirmedConflict(id) && !staffingConflict(id)))).length;
    const required = entry.minimum ?? 1;
    const confirmed = planned >= required && !restricted;
    const uncertain = restricted || !confirmed && (possible >= required || !entry.minimum && entry.task &&
      capable.some(({ suitability, overlap }) => suitability === "pending" || suitability === "unknown" || overlap));
    const allExcluded = entry.task && risks.length > 0 && capable.length === 0;
    const causes: ImpactCause[] = [...new Set([
      ...(uncertain ? [
      ...(risks.some(({ suitability }) => suitability === "pending") ? ["pending_task_profile" as const] : []),
      ...(risks.some(({ suitability }) => suitability === "unknown") ? ["missing_task_profile" as const] : []),
      ...(part && part.unknown.length || risks.some(({ time }) => time === "unknown") ? ["work_coverage_unknown" as const] : []),
      ] : []),
      ...(risks.some(({ overlap }) => overlap) ? ["overlapping_assignment" as const] : []),
      ...(restricted ? ["care_restricted" as const] : []),
      ...(uncertain && !restricted && !risks.some(({ suitability, time, overlap }) => suitability === "pending" || suitability === "unknown" || time === "unknown" || overlap)
        ? ["other_uncertainty" as const] : []),
    ])].sort();
    const reason = restricted ? `Versorgungseinschränkung aktiviert${entry.appliedAbsenceResponse?.note ? `: ${entry.appliedAbsenceResponse.note}` : "."}`
      : confirmed
      ? "Zuständigkeit zeitlich abgedeckt."
      : allExcluded ? "Die zugewiesene Person hat diese Aufgabe ausdrücklich ausgeschlossen; sie bleibt offen."
        : uncertain ? entry.task && capable.some(({ suitability }) => suitability === "pending") ? "Fähigkeit zu prüfen; eine bestätigte Abdeckung liegt nicht vor."
          : entry.task && capable.some(({ suitability }) => suitability === "unknown") ? "Profilinformation zur Fähigkeit fehlt; eine bestätigte Abdeckung liegt nicht vor."
            : "Geplante Arbeitszeit oder überlappende Zuständigkeit nicht eindeutig."
          : entry.staffingRequirement && risks.some(({ overlap }) => overlap) ? "Eine Person ist mehreren gleichzeitig erforderlichen Funktionen zugeordnet und wird nur einmal gezählt."
            : entry.minimum ? "Die zeitgebundene Aufgabe unterschreitet die Mindestbesetzung." : people.length ? "Keine zugeordnete Person ist in diesem Zeitraum eingeplant." : "Keine konkrete Zuständigkeit zugeordnet.";
    result.set(entry.key, {
      title: entry.title, context: entry.context, status: confirmed ? "ok" : uncertain ? "unknown" : "gap",
      reason, causes: causes.length ? causes : undefined,
      ...(entry.minimum ? { planned, possible, required, point: entry.point } : {}),
      people: display(people), candidates: confirmed ? undefined : candidates(entry), replacements: entry.replacements, prerequisites: prerequisites(entry.refs),
      groupId: entry.groupId, packageId: entry.packageId,
    });
  }
  for (const violation of prepared.contractViolations) if (covers(violation.window, interval)) {
    result.set(violation.key, { title: violation.title, context: violation.context, status: "gap", reason: violation.reason, causes: [violation.cause] });
  }
  return result;
}

export function analyzeOrganizationImpact(input: ImpactInput): { findings: ImpactFinding[]; potentialGaps?: { key: string; title: string; context: string; date?: string }[]; manualChecks: { id: string; instruction: string; scope?: string; unresolved: boolean }[]; missing: string[] } {
  const { intervals, beforeRange, afterRange } = comparisonIntervals(input);
  const missing: string[] = [];
  if (!afterRange) return { findings: [], manualChecks: [], missing: ["Der Planungszeitraum ist nicht eindeutig bestimmbar."] };
  const after = prepare(input.after, input);
  const before = beforeRange && input.before && prepare(input.before, { ...input, ...input.beforePeriod });
  if (input.after.rules === undefined || (input.before && input.before.rules === undefined)) missing.push("Für mindestens einen Planungsstand sind keine Organisationsregeln gespeichert.");
  if (input.after.taskProfiles === undefined || (input.before && input.before.taskProfiles === undefined)) missing.push("Für mindestens einen Planungsstand sind keine Aufgabenprofile gespeichert.");
  const incomplete = (work: ImpactState["work"], range?: Interval) => !work || !range ||
    ![...(work.personCoverage ?? []), ...(work.completeFor ? [work.completeFor] : [])].some(({ startAt, endAt }) => covers({ start: instant(startAt), end: instant(endAt) }, range)) ||
    work.intervals.some((entry) => !(instant(entry.startAt) < instant(entry.endAt)));
  if (incomplete(input.after.work, afterRange) || (input.before && incomplete(input.before.work, beforeRange))) missing.push("Geplante Arbeitszeiten fehlen oder decken den Zeitraum nicht vollständig ab.");
  if ([input.after, ...(input.before ? [input.before] : [])].some(({ people, work }) => {
    const covered = work?.personCoverage?.map(({ personId }) => personId) ?? work?.completeFor?.personIds;
    return covered && people.some(({ id }) => !covered.includes(id));
  })) missing.push("Für einzelne Planpersonen ist keine vollständige Arbeitszeitabdeckung belegt.");
  const assignedPeople = new Set([...after.entries, ...(before?.entries ?? [])].flatMap(({ people }) => people));
  if ([...new Set([input.after, ...(input.before ? [input.before] : [])])].some(({ people }) => people.some(({ id, workTimeFrame }) => assignedPeople.has(id) && !workTimeFrame))) {
    missing.push("Für einzelne Planpersonen fehlt der optionale Arbeitszeitrahmen. Die Aufgabenplanung bleibt möglich; vertragliche Arbeitszeitgrenzen werden für diese Personen nicht geprüft.");
  }
  const manualChecks = (input.after.rules ?? []).flatMap(({ id, definition, referenceLabels }) => {
    if (definition.type !== "prerequisite_check") return [];
    const unresolved = !!definition.scope && (!referenceLabels.scope || referenceLabels.scope === "Nicht mehr verfügbar" || !!input.after.unresolvedRuleRefs?.has(refKey(definition.scope)));
    return !definition.scope || unresolved || after.byRef.has(refKey(definition.scope))
      ? [{ id, instruction: definition.instruction, scope: referenceLabels.scope ?? undefined, unresolved }] : [];
  });
  const findings: ImpactFinding[] = [];
  const priorEntries = new Map(before?.entries.map((entry) => [entry.key, entry]));
  const currentEntries = new Map(after.entries.map((entry) => [entry.key, entry]));
  const lastByKey = new Map<string, ImpactFinding>();
  const untimedKeys = new Set<string>();
  function record(key: string, assessment: Assessment, change: ImpactFinding["change"], interval?: Interval, previousPlanned?: number, previousPeople?: string[]) {
    const next = { ...assessment, key, change, date: (currentEntries.get(key) ?? priorEntries.get(key))?.date,
      interval: interval && { ...interval }, previousPlanned, previousPeople };
    if (!interval && assessment.untimed) {
      if (untimedKeys.has(key)) return;
      untimedKeys.add(key);
    }
    const last = lastByKey.get(key);
    if (last?.interval && interval && last.interval.end === interval.start &&
      JSON.stringify({ ...last, interval: undefined }) === JSON.stringify({ ...next, interval: undefined })) last.interval.end = interval.end;
    else { findings.push(next); lastByKey.set(key, next); }
  }
  for (const interval of intervals) {
    const date = dateTimeInTimeZone(new Date(interval.start).toISOString(), input.timeZone).date;
    const inAfter = covers(afterRange, interval);
    const inBefore = !!beforeRange && covers(beforeRange, interval);
    const current = inAfter ? assess(input.after, after, interval, date) : new Map<string, Assessment>();
    const previous = inBefore && before && input.before ? assess(input.before, before, interval, date) : new Map<string, Assessment>();
    for (const key of new Set([...current.keys(), ...previous.keys()])) {
      if (currentEntries.get(key)?.flexible) continue;
      const next = current.get(key);
      const old = previous.get(key);
      if (input.before && (!inAfter || !inBefore)) {
        const only = next ?? old;
        if (only && only.status !== "ok") record(key, { title: only.title, context: only.context, status: "unknown",
          reason: `Nur im ${inAfter ? "Entwurfszeitraum" : "gespeicherten Zeitraum"} beurteilbar. ${only.reason}` }, "uncertain", interval);
        continue;
      }
      const unknownRuleHistory = key.startsWith("rule:") && input.before && (input.before.rules === undefined || input.after.rules === undefined);
      const priorUntimed = priorEntries.has(key) && !priorEntries.get(key)?.window;
      const nextUntimed = currentEntries.has(key) && !currentEntries.get(key)?.window;
      if (next?.status === "gap") record(key, next, !before ? "existing" : old?.status === "gap" ? "continuing" : old?.status === "unknown" || unknownRuleHistory || priorUntimed ? "uncertain" : "new", interval, old?.planned);
      else if (next?.status === "unknown") record(key, next, "uncertain", next.untimed ? undefined : interval, next.untimed ? undefined : old?.planned);
      else if (old?.status === "gap") record(key, next ?? { title: old.title, context: old.context, status: nextUntimed || unknownRuleHistory ? "unknown" : "ok",
        reason: unknownRuleHistory ? "Regelstand im Entwurf nicht bekannt." : nextUntimed ? "Zeitliche Abdeckung im Entwurf nicht bestimmbar." : "Bedarf oder Aufgabe gilt in diesem Zeitraum im Entwurf nicht mehr." }, unknownRuleHistory || nextUntimed ? "uncertain" : "closed", interval, old.planned);
      else if (next?.status === "ok" && old && (next.planned !== old.planned || JSON.stringify(next.people) !== JSON.stringify(old.people))) record(key, next, "changed", interval, old.planned);
    }
  }
  const flexibleRoom = (state: ImpactState, prepared: typeof after, period: Period, range?: Interval) => {
    const flexible = prepared.entries.filter((entry) => entry.flexible);
    const room = new Set<string>();
    if (!flexible.length) return room;
    for (const interval of intervals) {
      if (room.size === flexible.length) break;
      if (!range || !covers(range, interval)) continue;
      const date = dateTimeInTimeZone(new Date(interval.start).toISOString(), input.timeZone).date;
      const fixed = fixedDuring(prepared.entries, interval);
      for (const entry of flexible) {
        if (room.has(entry.key) || (entry.window ? !covers(entry.window, interval) : entry.requiredWindow || (entry.date ? entry.date !== date : date < period.startDate || date > period.endDate))) continue;
        if (peopleDuring(entry, interval).some((id) => prepared.availability(id, interval) === "planned" && taskSuitability(state, entry, id) === "included" &&
          !fixed.some((other) => (other.packageId !== entry.packageId || other.explicitTaskTime) && peopleDuring(other, interval).includes(id) &&
            taskSuitability(state, other, id) !== "excluded"))) room.add(entry.key);
      }
    }
    return room;
  };
  const room = flexibleRoom(input.after, after, input, afterRange);
  const oldRoom = before && input.before ? flexibleRoom(input.before, before, input.beforePeriod ?? input, beforeRange) : new Set<string>();
  const flexibleAssessment = (entry: Entry, state: ImpactState, prepared: typeof after, hasRoom: boolean): Assessment => {
    const suitable = entry.people.map((id) => taskSuitability(state, entry, id));
    const gap = !suitable.length || suitable.every((value) => value === "excluded");
    const causes: ImpactCause[] = [
      ...(suitable.includes("pending") ? ["pending_task_profile" as const] : []),
      ...(suitable.includes("unknown") ? ["missing_task_profile" as const] : []),
      ...(!suitable.includes("included") ? [] : ["work_coverage_unknown" as const]),
    ];
    return { title: entry.title, context: entry.context, groupId: entry.groupId, packageId: entry.packageId,
      people: prepared.display(entry.people), replacements: entry.replacements, prerequisites: prepared.prerequisites(entry.refs),
      candidates: !hasRoom ? state.people.filter(({ id }) => !entry.people.includes(id) && taskSuitability(state, entry, id) !== "excluded").map(({ id, name }) => ({
        id, name, suitability: taskSuitability(state, entry, id),
        availability: prepared.availability(id, entry.window ?? undefined),
        otherAssignments: [...new Set((prepared.byPerson.get(id) ?? []).filter((other) => other.key !== entry.key &&
          (other.task || other.packageId !== entry.packageId) &&
          (!entry.date || !other.date || entry.date === other.date)).map((other) => other.title))],
      })) : undefined,
      status: gap ? "gap" : hasRoom ? "ok" : "unknown",
      causes: !gap && !hasRoom ? causes.length ? [...new Set(causes)].sort() : ["other_uncertainty"] : undefined,
      reason: gap ? suitable.length ? "Die zugewiesene Person hat diese Aufgabe ausdrücklich ausgeschlossen; sie bleibt offen." : "Für die flexible Aufgabe fehlt eine geeignete Zuständigkeit."
        : hasRoom ? "Zeitlich verschiebbar: Ein freier Arbeitsabschnitt ist belegt. Ob er für die Erledigung ausreicht, bleibt offen."
          : !suitable.includes("included") ? suitable.includes("pending") ? "Fähigkeit zu prüfen; eine bestätigte Abdeckung liegt nicht vor."
            : "Profilinformation zur Fähigkeit fehlt; eine bestätigte Abdeckung liegt nicht vor."
            : "Kein freier Arbeitsabschnitt im Erledigungsrahmen belegt; Kapazität bleibt unklar.",
    };
  };
  for (const entry of after.entries.filter((item) => item.flexible)) {
    const next = flexibleAssessment(entry, input.after, after, room.has(entry.key));
    const prior = priorEntries.get(entry.key);
    const old = prior?.flexible && before && input.before ? flexibleAssessment(prior, input.before, before, oldRoom.has(entry.key)) : undefined;
    record(entry.key, next, next.status === "gap" ? !before ? "existing" : old?.status === "gap" ? "continuing" : old?.status === "unknown" ? "uncertain" : "new"
      : next.status === "unknown" ? "uncertain" : "movable", entry.window ?? undefined, undefined, old?.people);
  }
  for (const entry of [...after.entries, ...(before?.entries.filter((item) => !currentEntries.has(item.key)) ?? [])]) {
    if (entry.flexible && currentEntries.has(entry.key)) continue;
    if (entry.key.startsWith("roster:") && !before) continue;
    const prior = priorEntries.get(entry.key);
    const removed = !currentEntries.has(entry.key);
    const changed = before && (removed || !prior || JSON.stringify([prior.people, prior.refs, prior.window, prior.date]) !== JSON.stringify([entry.people, entry.refs, entry.window, entry.date]));
    if (entry.task && entry.window && !removed) continue;
    if (!changed && entry.window) continue;
    if (!changed && !entry.task && !entry.people.length && !entry.replacements.length) continue;
    const state = removed ? input.before! : input.after;
    const prepared = removed ? before! : after;
    record(`${entry.key}:assignment`, {
      title: entry.title, context: entry.context, status: entry.window ? "ok" : "unknown",
      reason: removed ? "Zuordnung im Entwurf entfernt." : !entry.window ? (changed ? "Zuordnung geändert; zeitliche Abdeckung nicht bestimmbar." : "Kein eindeutig bestimmbares Zeitfenster; zeitliche Abdeckung offen.") : "Konkrete Zuordnung oder Planzeit geändert.",
      causes: !entry.window && !removed ? ["work_coverage_unknown"] : undefined,
      groupId: entry.groupId, packageId: entry.packageId,
      people: removed ? [] : prepared.display(entry.people), replacements: entry.replacements, prerequisites: prepared.prerequisites(entry.refs),
      candidates: entry.ref && !entry.window && !removed ? state.people.filter(({ id }) => !entry.people.includes(id)).map(({ id, name }) => ({
        id, name, suitability: taskSuitability(state, entry, id), availability: "unknown",
        otherAssignments: [...new Set(prepared.entries.filter((other) => other.key !== entry.key && other.packageId !== entry.packageId && other.people.includes(id)).map((other) => other.title))],
      })) : undefined,
    }, changed ? "changed" : "uncertain", entry.window ?? undefined, undefined, changed && prior ? before?.display(prior.people) : undefined);
  }
  return { findings, manualChecks, missing, ...(after.potentialGaps.length ? { potentialGaps: after.potentialGaps } : {}) };
}