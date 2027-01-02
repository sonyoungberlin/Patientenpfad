import { contentKey, contentReference, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import { dateTimeInTimeZone, formatPlanningDate, PLANNING_TIME_ZONE } from "./dates";
import { organizationPlanTaskKey, planTaskSuitability, type OrganizationPlanFunction, type OrganizationPlanGroupSnapshot, type OrganizationPlanPersonSnapshot, type OrganizationPlanSnapshot, type OrganizationPlanTask } from "./organizationPlanSnapshot";
import { actualRegularAssignments, compareFunctionStaffing, competingFunctionWindows, functionWorkCoverage, impactWorkFromBaseline, operationalStaffingSnapshot, planningTaskAssignmentWindow, planningTaskOverlapsAssignment, regularStaffingWork, snapshotFunctionWindow, snapshotPlanningTasks, type ActualFunctionAssignment } from "./impactAnalysis";

export type OrganizationPlanTeamTask = {
  id: string;
  title: string;
  processHref?: string;
  packageName: string;
  date: string;
  time: string;
  areas: string[];
  assignedTo: string[];
  sourceAssignees: string[];
  change: "unchanged" | "changed" | "additional" | "unknown";
  replacement: boolean;
  appliedAbsenceResponse?: { outcome: "omit" | "restrict" | "alternative"; note?: string };
  displayGroup?: number;
  coverageNote?: string;
  possible?: true;
  chainTitle?: string;
};

export type OrganizationPlanTeamAlternative = {
  id: string;
  title: string;
  target: string;
  status: "Aktiviert" | "Übernommen" | "Vorgesehen";
  groupName: string | null;
  areaName: string | null;
  closure: string | null;
  note?: string;
};

export type OrganizationPlanTeamView = {
  id: string;
  title: string;
  version: number;
  startDate: string;
  endDate: string;
  savedDate: string;
  sourceAvailable: boolean;
  members: { id: string; name: string; tasks: OrganizationPlanTeamTask[]; regularTasks: OrganizationPlanTeamTask[]; additionalTasks: OrganizationPlanTeamTask[] }[];
  unassigned: OrganizationPlanTeamTask[];
  alternatives: OrganizationPlanTeamAlternative[];
  openQuestions: string[];
  staffing: { date: string; functionName: string; person: string; time: string }[];
  gaps: { date: string; functionName: string; time: string; missing: number; unconfirmed: number }[];
  dutyStatus: string;
  unprovenWork: { date: string; person: string; time: string }[];
};

type PlanMeta = { id: string; title: string; version: number; start_date: Date | string; end_date: Date | string; updated_at: Date | string };

export function organizationPlanOptionLabel(plan: Pick<PlanMeta, "title" | "start_date" | "end_date" | "version" | "updated_at">): string {
  const saved = new Date(plan.updated_at);
  const savedLabel = Number.isFinite(saved.getTime()) ? ` · gespeichert ${new Intl.DateTimeFormat("de-DE", {
    dateStyle: "short", timeStyle: "medium", timeZone: PLANNING_TIME_ZONE,
  }).format(saved)}` : "";
  const versionLabel = Number.isInteger(plan.version) ? ` · Version ${plan.version}` : "";
  return `${plan.title} · ${formatPlanningDate(dateKey(plan.start_date))} – ${formatPlanningDate(dateKey(plan.end_date))}${savedLabel}${versionLabel}`;
}
type TaskLike = Omit<OrganizationPlanTask, "content"> & { content: OrganizationPlanTask["content"] };
type PackageLike = {
  id: string;
  content: OrganizationPlanSnapshot["groups"][number]["content"];
  tasks?: TaskLike[];
  replacements?: OrganizationPlanGroupSnapshot["replacements"];
  assignedPerson?: OrganizationPlanPersonSnapshot | null;
  assignments?: OrganizationPlanFunction["assignments"];
};
type FlatTask = OrganizationPlanTeamTask & { packageId: string; ref: OrganizationContentRef; taskId: string; replacementId?: string;
  context: string; profileCategory: "regular" | "additional"; assignedToIds?: OrganizationPlanPersonSnapshot[]; sourceGroupId?: string | null };

export function buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot, sourceAvailable, timeZone }: {
  plan: PlanMeta; snapshot: OrganizationPlanSnapshot; sourceSnapshot: OrganizationPlanSnapshot | null; sourceAvailable: boolean;
  timeZone?: string;
}): OrganizationPlanTeamView {
  const startDate = dateKey(plan.start_date);
  const endDate = dateKey(plan.end_date);
  const sourceAssignments = new Map<string, NonNullable<OrganizationPlanFunction["assignments"]>>();
  if (sourceSnapshot) {
    const projected = operationalStaffingSnapshot(sourceSnapshot, timeZone ?? sourceSnapshot.regularStaffing?.source.period.timeZone ?? PLANNING_TIME_ZONE);
    for (const fn of [...projected.groups.flatMap(({ functions }) => functions), ...projected.ungroupedFunctions]) {
      if (fn.assignments?.length) sourceAssignments.set(fn.id, fn.assignments);
    }
  }
  const currentTasks = flattenTasks(snapshot, startDate, sourceAssignments);
  const sourceTasks = sourceSnapshot ? flattenTasks(sourceSnapshot, startDate) : [];
  const original = new Map(sourceTasks.map((task) => [task.id, task]));
  const baseline = snapshot.operationalPlan?.assignmentBaseline;
  const baselineByTask = new Map<string, Map<string, string>>();
  for (const assignment of baseline?.assignments ?? []) {
    const people = baselineByTask.get(assignment.taskKey) ?? new Map<string, string>();
    people.set(assignment.personId, assignment.personName);
    baselineByTask.set(assignment.taskKey, people);
  }
  const comparisonAvailable = baseline !== undefined || sourceAvailable;
  const tasks = currentTasks.map((task) => {
    const prior = task.replacement ? undefined : original.get(task.id);
    const assignedTo = task.assignedTo;
    const originalPeople = baselineByTask.get(task.id);
    const sourceAssignees = originalPeople ? [...originalPeople.values()] : prior?.assignedTo ?? [];
    return { ...task, sourceAssignees, change: task.replacement ? "additional" as const : !comparisonAvailable ? "unknown" as const
      : !prior && !originalPeople?.size ? "additional" as const : samePeople(assignedTo, sourceAssignees) &&
        (baseline !== undefined || !prior || prior.time === task.time) ? "unchanged" as const : "changed" as const };
  });
  const displayGroups = new Map<string, number>();
  const publicTasks: OrganizationPlanTeamTask[] = tasks.map(({ id, ref, processHref, title, packageId, packageName, context, date, time, areas, assignedTo, sourceAssignees, change, replacement, appliedAbsenceResponse, coverageNote, possible, chainTitle }) => {
    const key = JSON.stringify([title, packageId, context, date, areas]);
    const displayGroup = displayGroups.get(key) ?? displayGroups.size;
    displayGroups.set(key, displayGroup);
    return { id, title, ...(processHref ? { processHref } : ref.kind === "process" ? { processHref: `/practice/catalog/${encodeURIComponent(ref.id)}` } : {}),
      displayGroup, packageName, date, time, areas, assignedTo, sourceAssignees, change, replacement,
      ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}), coverageNote, ...(possible ? { possible } : {}), chainTitle };
  });
  const people = new Map<string, { id: string; name: string; tasks: OrganizationPlanTeamTask[]; regularTasks: OrganizationPlanTeamTask[]; additionalTasks: OrganizationPlanTeamTask[] }>();
  const unassigned: OrganizationPlanTeamTask[] = [];
  for (const [index, task] of tasks.entries()) {
    const publicTask = publicTasks[index];
    if (!task.assignedTo.length) unassigned.push(publicTask);
    for (const person of task.assignedToIds ?? []) {
      const member = people.get(person.id) ?? { id: person.id, name: person.name, tasks: [], regularTasks: [], additionalTasks: [] };
      member.tasks.push(publicTask);
      const originalPeople = baselineByTask.get(task.id);
      const sourceTask = original.get(task.id);
      const isRegular = !task.replacement && (baseline ? originalPeople?.has(person.id) === true
        : sourceTask ? sourceTask.assignedToIds?.some(({ id }) => id === person.id) === true : !comparisonAvailable);
      if (!publicTask.possible) (isRegular ? member.regularTasks : member.additionalTasks).push(publicTask);
      people.set(person.id, member);
    }
  }
  const alternatives = collectAlternatives(snapshot);
  const openQuestions = collectOpenQuestions(snapshot, tasks, comparisonAvailable);
  const staffingView = buildStaffingView(snapshot, sourceSnapshot, startDate, endDate, timeZone);
  return {
    id: plan.id, title: plan.title, version: plan.version, startDate, endDate,
    savedDate: dateKey(plan.updated_at), sourceAvailable,
    members: [...people.values()].sort((left, right) => left.name.localeCompare(right.name, "de")),
    unassigned, alternatives, openQuestions, ...staffingView,
  };
}

function buildStaffingView(snapshot: OrganizationPlanSnapshot, source: OrganizationPlanSnapshot | null, startDate: string, endDate: string, zone?: string) {
  const regular = snapshot.regularStaffing ?? (snapshot.workloadBaseline ? undefined : source?.regularStaffing);
  const baseline = regular ? undefined : snapshot.workloadBaseline ?? source?.workloadBaseline;
  const evidence = regular?.source.period ?? baseline?.period;
  const timeZone = zone ?? evidence?.timeZone ?? PLANNING_TIME_ZONE;
  const coversPeriod = evidence && evidence.startDate <= startDate && evidence.endDate >= endDate && evidence.timeZone === timeZone;
  const work = regular ? regularStaffingWork(regular) : impactWorkFromBaseline(baseline ?? null);
  const provider = (regular?.source.provider ?? baseline?.source.provider) === "TIMEMONKEY" ? "TimeMonkey" : "Google Kalender";
  const confirmedAt = regular?.confirmedAt ?? baseline?.capturedAt;
  const periodNotice = !coversPeriod ? " Zeitraum oder Zeitzone stimmt nicht vollständig mit diesem Plan überein." : "";
  const regularPeople = new Set(regular?.people.map(({ id }) => id));
  const peopleWithConfirmedShifts = new Set(regular?.shifts.filter(({ personId, availabilityUnclear }) =>
    regularPeople.has(personId) && !availabilityUnclear).map(({ personId }) => personId));
  const dutyStatus = !confirmedAt ? "Kein bestätigter Dienstplanstand gespeichert."
    : regular?.source.coverageUnproven
      ? `${provider}: Bestätigte Schichtintervalle für ${peopleWithConfirmedShifts.size} von ${regularPeople.size} Personen gespeichert. Vollständigkeit des Wochenplans nicht nachgewiesen.${periodNotice}`
      : `${provider} · gespeichert bestätigt am ${formatPlanningDate(dateKey(confirmedAt))}.${periodNotice}`;
  const functions = [...snapshot.groups.flatMap((group) => group.functions.map((fn) => ({ fn, group }))),
    ...snapshot.ungroupedFunctions.map((fn) => ({ fn, group: undefined }))];
  const names = new Map(regular?.people.map(({ id, name }) => [id, name]));
  for (const interval of baseline?.intervals ?? []) names.set(interval.personId, interval.personName);
  const assignments: ActualFunctionAssignment[] = snapshot.regularStaffing ? actualRegularAssignments(snapshot.regularStaffing) : [];
  const staffing: OrganizationPlanTeamView["staffing"] = [];
  const dateTime = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone });
  const time = ({ start, end }: { start: number; end: number }) => `${dateTime.format(start)}–${dateTime.format(end)}`;
  for (const { fn, group } of functions) {
    const date = group?.date ?? startDate;
    const functionName = group ? `${group.name} · ${fn.title}` : fn.title;
    const saved = fn.assignments?.length ? fn.assignments.map((segment) => ({ person: segment.person, segment }))
      : fn.assignedPerson ? [{ person: fn.assignedPerson, segment: undefined }] : [];
    if (!snapshot.regularStaffing) for (const { person, segment } of saved) {
      names.set(person.id, person.name);
      const window = snapshotFunctionWindow(fn, group, startDate, timeZone, segment);
      if (window) assignments.push({ functionId: fn.id, personId: person.id, window });
      else staffing.push({ date, functionName, person: person.name, time: "Keine Funktionszeit hinterlegt" });
    }
    for (const entry of assignments.filter(({ functionId }) => functionId === fn.id)) {
      staffing.push({ date, functionName, person: names.get(entry.personId) ?? "Person nicht auflösbar", time: time(entry.window) });
    }
  }
  const taskDraft = ({ content, assignedPerson, ...task }: OrganizationPlanTask) => ({ ...task, ref: content, assignedPersonId: assignedPerson?.id ?? null });
  const functionDraft = (fn: OrganizationPlanFunction) => ({ ...fn, assignedPersonId: fn.assignedPerson?.id ?? null,
    suggestedPersonId: fn.suggestedPerson?.id ?? null, tasks: fn.tasks?.map(taskDraft), assignments: undefined });
  const plan = { snapshotVersion: 2 as const, groups: snapshot.groups.map((group) => ({ ...group, personIds: group.people.map(({ id }) => id),
    packagePersonId: group.packagePerson === undefined ? undefined : group.packagePerson?.id ?? null,
    tasks: group.tasks?.map(taskDraft), functions: group.functions.map(functionDraft) })), ungroupedFunctions: snapshot.ungroupedFunctions.map(functionDraft) };
  const chains = new Map(functions.flatMap(({ fn }) => fn.content).concat(snapshot.groups.flatMap(({ content }) => content))
    .filter(({ chainDefinition }) => chainDefinition).map((ref) => [contentKey(ref), ref]));
  const result = compareFunctionStaffing({ plan, people: [], work, taskProfiles: snapshot.taskProfiles, chainContents: chains }, { startDate, endDate, timeZone }, assignments);
  const gaps: OrganizationPlanTeamView["gaps"] = result.slots.flatMap(({ date, title, count, segments }) => {
    const parts: { start: number; end: number; missing: number; unconfirmed: number }[] = [];
    for (const segment of segments) {
      const unconfirmed = Math.min(segment.unknown.length, Math.max(0, count - segment.covered.length));
      const missing = Math.max(0, count - segment.covered.length - unconfirmed);
      if (!missing && !unconfirmed) continue;
      const previous = parts.at(-1);
      if (previous?.end === segment.start && previous.missing === missing && previous.unconfirmed === unconfirmed) previous.end = segment.end;
      else parts.push({ start: segment.start, end: segment.end, missing, unconfirmed });
    }
    return parts.map((part) => ({ date, functionName: title, time: time(part), missing: part.missing, unconfirmed: part.unconfirmed }));
  });
  const order = (left: { date: string; time: string; functionName: string }, right: typeof left) =>
    left.date.localeCompare(right.date) || left.time.localeCompare(right.time) || left.functionName.localeCompare(right.functionName, "de");
  const unprovenWork: OrganizationPlanTeamView["unprovenWork"] = [];
  const addUnproven = (personId: string, window: { start: number; end: number }) => {
    const from = dateTimeInTimeZone(new Date(window.start).toISOString(), timeZone);
    const until = dateTimeInTimeZone(new Date(window.end).toISOString(), timeZone);
    if (from.date < startDate || from.date > endDate) return;
    const person = names.get(personId);
    if (!person) return;
    unprovenWork.push({ date: from.date, person, time: `${from.time}–${until.date !== from.date ? `${formatPlanningDate(until.date)} ` : ""}${until.time}` });
  };
  const unclearShifts = (regular?.shifts ?? []).filter(({ availabilityUnclear }) => availabilityUnclear)
    .map(({ personId, startAt, endAt }) => ({ personId, window: { start: Date.parse(startAt), end: Date.parse(endAt) } }));
  if (work) for (const { personId, window } of [...assignments, ...unclearShifts]) {
    const { status, segments } = functionWorkCoverage(work, personId, window);
    if (status === "full" || status === "none") continue;
    let remainingStart = window.start;
    for (const segment of segments) {
      if (remainingStart < segment.start) {
        const missingPart = { start: remainingStart, end: segment.start };
        if (functionWorkCoverage(work, personId, missingPart).status === "unknown") addUnproven(personId, missingPart);
      }
      remainingStart = segment.end;
    }
    if (remainingStart < window.end) {
      const missingPart = { start: remainingStart, end: window.end };
      if (functionWorkCoverage(work, personId, missingPart).status === "unknown") addUnproven(personId, missingPart);
    }
  }
  const uniqueWork = [...new Map(unprovenWork.map((row) => [JSON.stringify(row), row])).values()];
  return { staffing: staffing.sort(order), gaps: gaps.sort(order), dutyStatus, unprovenWork: uniqueWork };
}

function flattenTasks(snapshot: OrganizationPlanSnapshot, fallbackDate: string,
  sourceAssignments?: ReadonlyMap<string, NonNullable<OrganizationPlanFunction["assignments"]>>): (FlatTask & { assignedToIds?: OrganizationPlanPersonSnapshot[] })[] {
  const tasks: (FlatTask & { assignedToIds?: OrganizationPlanPersonSnapshot[] })[] = [];
  const actual = snapshot.regularStaffing && actualRegularAssignments(snapshot.regularStaffing);
  const work = snapshot.regularStaffing && regularStaffingWork(snapshot.regularStaffing);
  const zone = snapshot.regularStaffing?.source.period.timeZone ?? PLANNING_TIME_ZONE;
  const actualPeople = new Map(snapshot.regularStaffing?.people.map((person) => [person.id, person]));
  const append = (pkg: OrganizationPlanFunction | OrganizationPlanGroupSnapshot, packageName: string, date: string, areas: string[], inherited: OrganizationPlanPersonSnapshot[],
    parent?: OrganizationPlanGroupSnapshot) => {
    const groupStart = parent?.startMinuteOfDay ?? null;
    const groupEnd = parent?.endMinuteOfDay ?? null;
    const sourceGroupId = parent?.sourceGroupId;
    const timing = { date, startMinuteOfDay: groupStart, endMinuteOfDay: groupEnd };
    const entries = snapshotPlanningTasks(pkg, parent);
    const assignments = "assignments" in pkg ? pkg.assignments : undefined;
    const possibleIds = new Set(entries.filter((task) => task.content.required === false && !task.chainScheduled).map(({ id }) => id));
    for (const task of entries) {
      const input = { ...task, ref: task.content, assignedPersonId: task.assignedPerson?.id ?? null };
      const shift = task.inheritedPackage && !("functions" in pkg) ? snapshotFunctionWindow(pkg, parent, date, zone) : null;
      if (shift && !planningTaskAssignmentWindow(input, shift, timing, zone)) continue;
      const actualCandidates = actual && !("functions" in pkg) ? actual.flatMap((assignment) => {
        const person = actualPeople.get(assignment.personId);
        const part = shift ? { start: Math.max(shift.start, assignment.window.start), end: Math.min(shift.end, assignment.window.end) } : assignment.window;
        const window = part.start < part.end && planningTaskAssignmentWindow(input, part, timing, zone);
        return person && assignment.functionId === pkg.id && window ? [{ person, window }] : [];
      }) : undefined;
      const candidates = actualCandidates ? actualCandidates.map(({ person }) => person)
        : assignments?.length ? assignments.filter((assignment) => planningTaskOverlapsAssignment(input, assignment, timing, zone)).map(({ person }) => person) : inherited;
      const assigned = task.assignedPerson ? [task.assignedPerson] : task.replacementId || task.needsReassignment ? []
        : [...new Map(candidates.map((person) => [person.id, person])).values()];
      const excluded = assigned.filter(({ id }) => planTaskSuitability(snapshot.taskProfiles, id, task.content, "regular", sourceGroupId) === "excluded");
      const people = assigned.filter(({ id }) => !task.excludedAssigneeIds?.includes(id) && !excluded.some((person) => person.id === id));
      const coverageUnconfirmed = actualCandidates && actual && people.filter(({ id }) => {
        const relevant = actualCandidates.filter(({ person }) => person.id === id);
        return !relevant.length || relevant.some(({ window }) => functionWorkCoverage(work, id, window,
          competingFunctionWindows(actual, pkg.id, id)).status !== "full");
      });
      const coverageNote = [excluded.length && `Persönlich ausgeschlossen: ${excluded.map(({ name }) => name).join(", ")}`,
        coverageUnconfirmed && coverageUnconfirmed.length && `Arbeitszeit oder konfliktfreie Abdeckung nicht bestätigt: ${coverageUnconfirmed.map(({ name }) => name).join(", ")}`,
        !task.assignedPerson && organizationTaskCoverageNote(task, assignments?.map(({ person, ...entry }) => ({ ...entry, personId: person.id })),
          sourceAssignments?.get(pkg.id)?.map(({ person, ...entry }) => ({ ...entry, personId: person.id })))].filter(Boolean).join(" · ");
      const ref = task.content;
      const identity = organizationPlanTaskKey(pkg.id, { ...task, ref });
      tasks.push({ id: identity, packageId: pkg.id, taskId: task.id, title: task.content.title, packageName, date, context: task.context, sourceGroupId,
        ...(task.content.processId ? { processHref: `/practice/catalog/${encodeURIComponent(task.content.processId)}` } : {}),
        ...(task.content.stepId ? { chainTitle: [...pkg.content, ...parent?.content ?? []].find((item) => item.kind === "chain" && item.id === task.content.id && !item.stepId)?.title } : {}),
        ...(task.content.required === false && !task.chainScheduled || task.replacesTaskId && possibleIds.has(task.replacesTaskId) ? { possible: true as const } : {}),
        profileCategory: task.fromPackage ? "regular" : "additional",
        coverageNote: coverageNote || undefined,
        time: formatOrganizationTaskTime(task, groupStart, groupEnd, assignments), areas, assignedTo: people.map(({ name }) => name), assignedToIds: people, sourceAssignees: [],
        change: "unchanged", replacement: Boolean(task.replacementId),
        ...(task.appliedAbsenceResponse ? { appliedAbsenceResponse: { outcome: task.appliedAbsenceResponse.outcome, ...(task.appliedAbsenceResponse.note ? { note: task.appliedAbsenceResponse.note } : {}) } } : {}),
        ...(task.replacementId ? { replacementId: task.replacementId } : {}), ref });
    }
  };

  for (const group of snapshot.groups) {
    const inherited = group.packagePerson === undefined ? group.functions.length ? [] : group.people : group.packagePerson ? [group.packagePerson] : [];
    append(group, group.name, group.date, group.areaNames, inherited, group);
    for (const fn of group.functions) append(fn, `${group.name} · ${fn.title}`, group.date, group.areaNames, functionPeople(fn), group);
  }
  for (const fn of snapshot.ungroupedFunctions) append(fn, fn.title, fallbackDate, [], functionPeople(fn));
  return tasks;
}

export function organizationTaskCoverageNote(task: Pick<TaskLike, "excludedAssigneeIds" | "needsReassignment"> &
  Partial<Pick<TaskLike, "startMinuteOfDay" | "endMinuteOfDay" | "timing" | "flexible">>,
  assignments?: readonly { personId: string; startMinuteOfDay: number; endMinuteOfDay: number }[], original = assignments): string | undefined {
  const excluded = task.excludedAssigneeIds;
  if (!excluded?.length || task.needsReassignment) return undefined;
  if (!original?.length) return undefined;
  const ranges = (start: number, end: number) => end > start ? [[start, end]] : end < start ? [[start, 1440], [0, end]] : [];
  if (task.timing?.mode === "point") return undefined;
  const start = task.timing ? task.timing.start : task.startMinuteOfDay;
  const end = task.timing ? task.timing.end : task.endMinuteOfDay;
  const taskRanges = start != null && end != null && !(task.timing ? task.timing.mode === "flexible" : task.flexible) ? ranges(start, end) : [[0, 1440]];
  const assignmentRanges = ({ startMinuteOfDay, endMinuteOfDay }: (typeof original)[number]) => ranges(startMinuteOfDay, endMinuteOfDay);
  const covered = (assignments ?? []).filter(({ personId }) => !excluded.includes(personId)).flatMap(assignmentRanges);
  const uncovered = original.filter(({ personId }) => excluded.includes(personId)).flatMap(assignmentRanges)
    .flatMap(([start, end]) => taskRanges.map(([low, high]) => [Math.max(start, low), Math.min(end, high)]).filter(([low, high]) => low < high))
    .reduce<number[][]>((result, range) => [...result, ...covered.reduce((gaps, [start, end]) => gaps.flatMap(([low, high]) =>
      start >= high || end <= low ? [[low, high]] : [[low, start], [end, high]].filter(([a, b]) => a < b)), [range])], []);
  const merged: number[][] = [];
  for (const [start, end] of uncovered.filter(([start, end]) => start < end).sort(([left], [right]) => left - right)) {
    const last = merged.at(-1);
    if (last && last[1] >= start) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.length ? `Aufgabenbesetzung offen: ${merged.map(([start, end]) => `${clock(start)}–${clock(end)}`).join(", ")}` : undefined;
}

function functionPeople(fn: OrganizationPlanFunction): OrganizationPlanPersonSnapshot[] {
  if (fn.assignedPerson) return [fn.assignedPerson];
  return fn.assignments?.map(({ person }) => person) ?? [];
}

function collectAlternatives(snapshot: OrganizationPlanSnapshot): OrganizationPlanTeamAlternative[] {
  const alternatives: OrganizationPlanTeamAlternative[] = [];
  const packages: PackageLike[] = [...snapshot.groups, ...snapshot.groups.flatMap((group) => group.functions), ...snapshot.ungroupedFunctions];
  for (const pkg of packages) for (const rule of pkg.replacements ?? []) {
    const adopted = (pkg.tasks ?? []).some((task) => task.replacementId === rule.id);
    const activated = (pkg.tasks ?? []).some((task) => task.appliedAbsenceResponse?.ruleId === rule.id);
    if (!adopted && !activated && !rule.closure) continue;
    const target = rule.task ? pkg.content.find((item) => contentKey(item) === contentKey(rule.task!))?.title ?? "Aufgabe" : "Aufgabenpaket";
    const closure = rule.closure
      ? `${rule.closureAreaName ?? rule.areaName ?? "Bereich"} · ${clock(rule.closure.startMinuteOfDay)}–${clock(rule.closure.endMinuteOfDay)}` : null;
    const title = rule.content?.title ?? (rule.absenceResponse?.outcome === "omit" ? "Aufgabenentfall"
      : rule.absenceResponse?.outcome === "restrict" ? "Versorgungseinschränkung" : adopted ? "Ersatzhandlung" : "Bereichsschließung");
    alternatives.push({ id: `${pkg.id}:${rule.id}`, title,
      target, status: activated ? "Aktiviert" : adopted ? "Übernommen" : "Vorgesehen", groupName: rule.groupName, areaName: rule.areaName, closure,
      ...(rule.absenceResponse?.note ? { note: rule.absenceResponse.note } : {}) });
  }
  return alternatives;
}

function collectOpenQuestions(snapshot: OrganizationPlanSnapshot, tasks: FlatTask[], sourceAvailable: boolean): string[] {
  const questions = new Set<string>();
  if (!sourceAvailable) questions.add("Der vorgesehene Ausgangsplan ist nicht verfügbar; Änderungen lassen sich nicht mit ihm vergleichen.");
  for (const task of tasks) {
    if (task.appliedAbsenceResponse?.outcome === "restrict") {
      questions.add(`Versorgung eingeschränkt${task.appliedAbsenceResponse.note ? `: ${task.appliedAbsenceResponse.note}` : "."}`);
    }
    for (const person of task.assignedToIds ?? []) {
      const suitability = planTaskSuitability(snapshot.taskProfiles, person.id, task.ref, task.profileCategory, task.sourceGroupId);
      if (suitability === "pending" || suitability === "unknown") questions.add(`Eignung noch zu prüfen: ${person.name} · ${task.title}.`);
      if (suitability === "excluded") questions.add(`Aufgabenprofil prüfen: ${person.name} ist für ${task.title} als ausgeschlossen hinterlegt.`);
    }
  }
  for (const rule of snapshot.organizationRules ?? []) if (rule.definition.type === "prerequisite_check") {
    const scope = rule.referenceLabels.scope ? ` (${rule.referenceLabels.scope})` : "";
    questions.add(`${rule.definition.instruction}${scope}`);
  }
  for (const pkg of [...snapshot.groups, ...snapshot.groups.flatMap((group) => group.functions), ...snapshot.ungroupedFunctions]) {
    for (const item of [...pkg.content, ...(pkg.tasks ?? []).map((task) => task.content)]) {
      for (const notice of item.notices) if (/^(Archiviert|Deaktiviert|Durch neuere .*ersetzt|Kettenschritte fehlen)/.test(notice)) {
        questions.add(`Planinhalt prüfen: ${item.title} · ${notice}`);
      }
    }
    for (const rule of pkg.replacements ?? []) if (rule.closure && !(pkg.tasks ?? []).some((task) => task.replacementId === rule.id)) {
      questions.add(`Bereichsschließung noch bestätigen: ${rule.closureAreaName ?? rule.areaName ?? "Bereich"} · ${clock(rule.closure.startMinuteOfDay)}–${clock(rule.closure.endMinuteOfDay)}.`);
    }
  }
  return [...questions].sort((left, right) => left.localeCompare(right, "de"));
}

export function formatOrganizationTaskTime(task: Pick<TaskLike, "timing" | "flexible" | "startMinuteOfDay" | "endMinuteOfDay">,
  groupStart?: number | null, groupEnd?: number | null,
  assignments?: readonly { startMinuteOfDay: number; endMinuteOfDay: number }[]): string {
  const timing = task.timing;
  if (timing?.mode === "point") return clock(timing.minute);
  if (timing?.mode === "period") return `${clock(timing.start)}–${clock(timing.end)}`;
  if (timing?.mode === "flexible" || task.flexible) {
    if (task.startMinuteOfDay === null) return "";
    return task.endMinuteOfDay === null ? clock(task.startMinuteOfDay) : `${clock(task.startMinuteOfDay)}–${clock(task.endMinuteOfDay)}`;
  }
  if (task.startMinuteOfDay === null && assignments?.length) return [...new Set(assignments.map((entry) =>
    `${clock(entry.startMinuteOfDay)}–${clock(entry.endMinuteOfDay)}`))].sort().join(", ");
  const start = task.startMinuteOfDay ?? groupStart;
  const end = task.endMinuteOfDay ?? groupEnd;
  if (start == null) return "";
  return end == null ? clock(start) : `${clock(start)}–${clock(end)}`;
}

function clock(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function dateKey(value: Date | string): string {
  return (value instanceof Date ? value : new Date(value)).toISOString().slice(0, 10);
}

function samePeople(left: string[], right: string[]): boolean {
  return JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
}