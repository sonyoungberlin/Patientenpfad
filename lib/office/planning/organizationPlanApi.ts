import { prisma } from "@/lib/prisma";
import { contentReference } from "@/lib/practiceOrganization/validation";
import { validDateKey, type OrganizationPlanBaselineAction, type OrganizationPlanDraft, type OrganizationPlanDraftFunctionInput, type OrganizationPlanFunction, type OrganizationPlanGroupSnapshot, type OrganizationPlanSnapshot, type OrganizationPlanTaskInput } from "./organizationPlanSnapshot";
import { getPlanningDataForRange } from "./data";
import { variantWorkFromSchedule } from "./organizationPlanVariant";

export async function readOperationalAssignmentWork(practiceId: string, startDate: string, endDate: string, timeZone: string) {
  return variantWorkFromSchedule(await getPlanningDataForRange(practiceId, startDate, endDate), { startDate, endDate, timeZone });
}

type PlanPackage = OrganizationPlanFunction | OrganizationPlanGroupSnapshot;
type DraftPackage = OrganizationPlanDraftFunctionInput | OrganizationPlanDraft["groups"][number];

export function isOperationalPlanChange(draft: OrganizationPlanDraft, saved: OrganizationPlanSnapshot): boolean {
  const sameFunctions = (next: OrganizationPlanDraftFunctionInput[], prior: OrganizationPlanFunction[]) =>
    next.length === prior.length && next.every((fn, index) => {
      const current = prior[index];
      return samePackage(fn, current) && fn.title === current.title && fn.suggestedPersonId === (current.suggestedPerson?.id ?? null) &&
        sameJson(fn.originTemplate, current.originTemplate);
    });
  return sameFunctions(draft.ungroupedFunctions, saved.ungroupedFunctions) && draft.groups.length === saved.groups.length &&
    draft.groups.every((group, index) => {
      const current = saved.groups[index];
      return samePackage(group, current) && group.name === current.name && group.date === current.date &&
        group.sourceGroupId === current.sourceGroupId && sameJson(group.areaIds, current.areaIds) &&
        group.startMinuteOfDay === current.startMinuteOfDay && group.endMinuteOfDay === current.endMinuteOfDay &&
        sameFunctions(group.functions, current.functions);
    });
}

function samePackage(next: DraftPackage, prior: PlanPackage): boolean {
  if (next.id !== prior.id || next.sortOrder !== prior.sortOrder || next.note !== prior.note ||
    !sameJson(next.content.map(contentReference), prior.content.map(contentReference))) return false;
  const tasks = next.tasks ?? [];
  const oldTasks = new Map((prior.tasks ?? []).map(({ content, assignedPerson, ...task }) => [task.id, { ...task, ref: contentReference(content) }]));
  const sameTask = (task: OrganizationPlanTaskInput, original: Omit<OrganizationPlanTaskInput, "assignedPersonId">) => {
    if (sameJson(taskShape(task), taskShape(original))) return true;
    return !original.appliedAbsenceResponse && !!task.appliedAbsenceResponse && sameJson(taskShape(task, false), taskShape(original, false)) &&
      matchesPreparedAbsenceResponse(task, prior);
  };
  if ([...oldTasks.values()].some((task) => !task.replacementId && !tasks.some((nextTask) => nextTask.id === task.id))) return false;
  const packageTasks = new Set([...oldTasks.values()].filter((task) => task.fromPackage).map((task) => JSON.stringify(task.ref)));
  const packageContent = new Set(prior.content.map((ref) => JSON.stringify(contentReference(ref))));
  return tasks.every((task) => {
    if (task.appliedAbsenceResponse && !matchesPreparedAbsenceResponse(task, prior)) return false;
    const original = oldTasks.get(task.id);
    if (original) return sameTask(task, original);
    if (task.replacementId) {
      const rule = prior.replacements?.find(({ id }) => id === task.replacementId);
      if (task.fromPackage || !rule) return false;
      if (!rule.task?.stepId) return true;
      const target = task.replacesTaskId ? oldTasks.get(task.replacesTaskId) : undefined;
      return !!target && !!rule.action && !target.replacementId && sameJson(contentReference(rule.task), target.ref) &&
        sameJson(contentReference(rule.action), contentReference(task.ref)) && !task.chainScheduled && !task.appliedAbsenceResponse &&
        task.context === target.context && task.flexible === target.flexible && sameJson(task.timing, target.timing) &&
        task.startMinuteOfDay === target.startMinuteOfDay && task.endMinuteOfDay === target.endMinuteOfDay;
    }
    const key = JSON.stringify(contentReference(task.ref));
    if (!task.fromPackage || packageTasks.has(key) || !packageContent.has(key) ||
      task.context !== "" || task.startMinuteOfDay !== null || task.endMinuteOfDay !== null || !task.flexible || task.timing || task.replacesTaskId) return false;
    packageTasks.add(key);
    return true;
  });
}

function matchesPreparedAbsenceResponse(task: OrganizationPlanTaskInput, prior: PlanPackage): boolean {
  const applied = task.appliedAbsenceResponse;
  if (!applied) return false;
  const rule = prior.replacements?.find(({ id }) => id === applied.ruleId);
  return !!rule?.absenceResponse && rule.absenceResponse.outcome === applied.outcome && rule.absenceResponse.note === applied.note &&
    (!rule.task || sameJson(contentReference(rule.task), contentReference(task.ref)));
}

function taskShape(task: Omit<OrganizationPlanTaskInput, "assignedPersonId">, includeAppliedAbsenceResponse = true) {
  return [contentReference(task.ref), task.context, task.startMinuteOfDay, task.endMinuteOfDay, task.flexible,
    task.timing, task.replacementId, task.replacesTaskId, task.fromPackage, task.chainScheduled,
    includeAppliedAbsenceResponse ? task.appliedAbsenceResponse : undefined];
}

function sameJson(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown) => JSON.stringify(value, (_key, entry) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.keys(entry).sort().map((key) => [key, entry[key]])) : entry);
  return canonical(left) === canonical(right);
}

export function parseBaselineAction(value: unknown): OrganizationPlanBaselineAction | null {
  return value === undefined || value === "preserve" || value === "capture" || value === "clear"
    ? value === undefined ? "preserve" : value
    : null;
}

export function parseTitle(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100 ? value.trim() : null;
}

export function parseNote(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= 2000 ? value.trim() : undefined;
}

export function parseRange(start: unknown, end: unknown): { start: Date; end: Date } | null {
  if (!validDateKey(start) || !validDateKey(end) || end < start) return null;
  const duration = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  return duration <= 6 ? { start: new Date(`${start}T00:00:00.000Z`), end: new Date(`${end}T00:00:00.000Z`) } : null;
}

export async function readTemplate(practiceId: string, id: string | null): Promise<{ id: string; title: string } | null> {
  if (!id) return null;
  return prisma.practiceOrganizationTemplate.findFirst({ where: { practice_id: practiceId, id, archived_at: null }, select: { id: true, title: true } });
}
