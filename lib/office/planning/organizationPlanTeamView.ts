import { contentKey, contentReference, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import { formatPlanningDate, PLANNING_TIME_ZONE } from "./dates";
import { organizationPlanTaskKey, planTaskSuitability, type OrganizationPlanFunction, type OrganizationPlanGroupSnapshot, type OrganizationPlanPersonSnapshot, type OrganizationPlanSnapshot, type OrganizationPlanTask } from "./organizationPlanSnapshot";
import { actualRegularAssignments, competingFunctionWindows, functionWorkCoverage, planningTaskAssignmentWindow, planningTaskOverlapsAssignment, regularStaffingWork, snapshotFunctionWindow, snapshotPlanningTasks } from "./impactAnalysis";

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

export function buildOrganizationPlanTeamView({ plan, snapshot, sourceSnapshot, sourceAvailable }: {
  plan: PlanMeta; snapshot: OrganizationPlanSnapshot; sourceSnapshot: OrganizationPlanSnapshot | null; sourceAvailable: boolean;
}): OrganizationPlanTeamView {
  const startDate = dateKey(plan.start_date);
  const endDate = dateKey(plan.end_date);
  const currentTasks = flattenTasks(snapshot, startDate);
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
  const publicTasks: OrganizationPlanTeamTask[] = tasks.map(({ id, ref, processHref, title, packageId, packageName, context, date, time, areas, assignedTo, sourceAssignees, change, replacement, appliedAbsenceResponse, coverageNote, possible }) => {
    const key = JSON.stringify([title, packageId, context, date, areas]);
    const displayGroup = displayGroups.get(key) ?? displayGroups.size;
    displayGroups.set(key, displayGroup);
    return { id, title, ...(processHref ? { processHref } : ref.kind === "process" ? { processHref: `/practice/catalog/${encodeURIComponent(ref.id)}` } : {}),
      displayGroup, packageName, date, time, areas, assignedTo, sourceAssignees, change, replacement,
      ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}), coverageNote, ...(possible ? { possible } : {}) };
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
  return {
    id: plan.id, title: plan.title, version: plan.version, startDate, endDate,
    savedDate: dateKey(plan.updated_at), sourceAvailable,
    members: [...people.values()].sort((left, right) => left.name.localeCompare(right.name, "de")),
    unassigned, alternatives, openQuestions,
  };
}

function flattenTasks(snapshot: OrganizationPlanSnapshot, fallbackDate: string): (FlatTask & { assignedToIds?: OrganizationPlanPersonSnapshot[] })[] {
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
        !task.assignedPerson && organizationTaskCoverageNote(task, assignments?.map(({ person, ...entry }) => ({ ...entry, personId: person.id })))].filter(Boolean).join(" · ");
      const ref = task.content;
      const identity = organizationPlanTaskKey(pkg.id, { ...task, ref });
      tasks.push({ id: identity, packageId: pkg.id, taskId: task.id, title: task.content.title, packageName, date, context: task.context, sourceGroupId,
        ...(task.content.processId ? { processHref: `/practice/catalog/${encodeURIComponent(task.content.processId)}` } : {}),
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

export function organizationTaskCoverageNote(task: Pick<TaskLike, "excludedAssigneeIds" | "needsReassignment">,
  assignments?: readonly { personId: string; startMinuteOfDay: number; endMinuteOfDay: number }[]): string | undefined {
  const excluded = task.excludedAssigneeIds;
  if (!excluded?.length || task.needsReassignment) return undefined;
  if (!assignments?.length) return "Mitbesetzung reduziert · Bedarf prüfen";
  const ranges = ({ startMinuteOfDay: start, endMinuteOfDay: end }: (typeof assignments)[number]) =>
    end > start ? [[start, end]] : [[start, 1440], [0, end]];
  const covered = assignments.filter(({ personId }) => !excluded.includes(personId)).flatMap(ranges);
  const uncovered = assignments.filter(({ personId }) => excluded.includes(personId)).flatMap(ranges)
    .reduce<number[][]>((result, range) => [...result, ...covered.reduce((gaps, [start, end]) => gaps.flatMap(([low, high]) =>
      start >= high || end <= low ? [[low, high]] : [[low, start], [end, high]].filter(([a, b]) => a < b)), [range])], []);
  const merged: number[][] = [];
  for (const [start, end] of uncovered.filter(([start, end]) => start < end).sort(([left], [right]) => left - right)) {
    const last = merged.at(-1);
    if (last && last[1] >= start) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged.length ? `Zeitlich offen: ${merged.map(([start, end]) => `${clock(start)}–${clock(end)}`).join(", ")}`
    : "Mitbesetzung reduziert · Zeitfenster weiterhin abgedeckt";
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
  if (!snapshot.workloadBaseline) questions.add("Für diesen Zeitraum ist kein bestätigter Dienstplanstand gespeichert.");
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