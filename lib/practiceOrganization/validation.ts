export const ORGANIZATION_CONTENT_KINDS = ["process", "chain", "block", "case-profile", "delegated-task"] as const;
export type OrganizationContentRef = { kind: typeof ORGANIZATION_CONTENT_KINDS[number]; id: string; standardEntryId?: string; stepId?: string };

export type TaskTiming =
  | { mode: "point"; minute: number; minimum: number }
  | { mode: "period"; start: number; end: number; minimum: number }
  | { mode: "flexible"; start: number | null; end: number | null };
export type TaskTimingAssignment = { ref: OrganizationContentRef; timing: TaskTiming };

export function parseTaskTiming(value: unknown): TaskTiming | null {
  if (!isRecord(value)) return null;
  const minute = (input: unknown): input is number => typeof input === "number" && Number.isInteger(input) && input >= 0 && input < 1440;
  const { mode, start, end, minimum } = value;
  const window = minute(start) && minute(end) && start !== end;
  if (mode === "flexible") {
    if (start === null && end === null) return { mode, start, end };
    return window ? { mode, start, end } : null;
  }
  if (typeof minimum !== "number" || !Number.isInteger(minimum) || minimum < 1 || minimum > 100) return null;
  if (mode === "point" && minute(value.minute)) return { mode, minute: value.minute, minimum };
  return mode === "period" && window ? { mode, start, end, minimum } : null;
}

export function parseTaskTimingAssignments(value: unknown, content: OrganizationContentRef[]): TaskTimingAssignment[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const keys = new Map(content.map((ref) => [contentKey(ref), ref]));
  const result: TaskTimingAssignment[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) return null;
    const ref = parseContentRefs([entry.ref])?.[0];
    const timing = parseTaskTiming(entry.timing);
    const assigned = ref && keys.get(contentKey(ref));
    if (!assigned || !timing) return null;
    keys.delete(contentKey(assigned));
    result.push({ ref: assigned, timing });
  }
  return result;
}

export function isOrganizationContentKind(value: unknown): value is OrganizationContentRef["kind"] {
  return ORGANIZATION_CONTENT_KINDS.some((kind) => kind === value);
}

export type OrganizationRuleRef = OrganizationContentRef | { kind: "area" | "group"; id: string };

export function isOrganizationContentRef(ref: OrganizationRuleRef): ref is OrganizationContentRef {
  return isOrganizationContentKind(ref.kind);
}
export type OrganizationRuleDefinition =
  | {
      type: "minimum_count";
      trigger: OrganizationRuleRef;
      triggerCount: number;
      target: OrganizationRuleRef;
      requiredCount: number;
      startMinuteOfDay: number | null;
      endMinuteOfDay: number | null;
    }
  | { type: "prerequisite_check"; instruction: string; scope: OrganizationRuleRef | null };

export function parseOrganizationRuleDefinition(value: unknown): OrganizationRuleDefinition | null {
  if (!isRecord(value)) return null;
  if (value.type === "minimum_count") {
    const trigger = parseOrganizationRuleRef(value.trigger);
    const target = parseOrganizationRuleRef(value.target);
    const window = value.startMinuteOfDay !== undefined || value.endMinuteOfDay !== undefined
      ? parseMinuteWindow(value.startMinuteOfDay, value.endMinuteOfDay)
      : parseTimeWindow(value.startTime ?? null, value.endTime ?? null);
    if (!trigger || !target || !isPositiveCount(value.triggerCount) || !isPositiveCount(value.requiredCount) || window === undefined) return null;
    return {
      type: "minimum_count", trigger, triggerCount: value.triggerCount, target, requiredCount: value.requiredCount,
      startMinuteOfDay: window?.startMinuteOfDay ?? null, endMinuteOfDay: window?.endMinuteOfDay ?? null,
    };
  }
  if (value.type === "prerequisite_check") {
    const instruction = parseLabel(value.instruction, 500);
    const scope = value.scope === null || value.scope === undefined ? null : parseOrganizationRuleRef(value.scope);
    if (!instruction || (value.scope !== null && value.scope !== undefined && !scope)) return null;
    return { type: "prerequisite_check", instruction, scope };
  }
  return null;
}

export function parseOrganizationRuleRef(value: unknown): OrganizationRuleRef | null {
  if (!isRecord(value) || typeof value.id !== "string" || !parseIdList([value.id])) return null;
  if (value.kind === "area" || value.kind === "group") return { kind: value.kind, id: value.id };
  const content = parseContentRefs([value]);
  return content ? { kind: content[0].kind, id: content[0].id, ...(content[0].stepId ? { stepId: content[0].stepId } : {}) } : null;
}

function isPositiveCount(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value > 0 && value <= 1000;
}

function parseMinuteWindow(start: unknown, end: unknown): { startMinuteOfDay: number; endMinuteOfDay: number } | null | undefined {
  if (start === null && end === null) return null;
  if (typeof start !== "number" || typeof end !== "number" || !Number.isInteger(start) || !Number.isInteger(end) ||
    start < 0 || start >= 1440 || end < 0 || end >= 1440 || start === end) return undefined;
  return { startMinuteOfDay: start, endMinuteOfDay: end };
}

export function contentKey(ref: OrganizationRuleRef): string {
  if ("stepId" in ref && ref.stepId !== undefined) return `chain-step:${JSON.stringify([ref.id, ref.stepId])}`;
  return `${ref.kind}:${ref.id}`;
}

export function contentVersionKey(ref: OrganizationContentRef): string {
  return JSON.stringify([contentKey(ref), ref.standardEntryId ?? null]);
}

export function contentReference({ kind, id, standardEntryId, stepId }: OrganizationContentRef): OrganizationContentRef {
  return { kind, id, ...(standardEntryId === undefined ? {} : { standardEntryId }), ...(stepId === undefined ? {} : { stepId }) };
}

export function parseContentRefs(value: unknown, maximum = 100): OrganizationContentRef[] | null {
  if (!Array.isArray(value) || value.length > maximum) return null;
  const keys = new Set<string>();
  const refs: OrganizationContentRef[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !isOrganizationContentKind(entry.kind) ||
      typeof entry.id !== "string" || !entry.id.trim() || entry.id.length > 191) return null;
    const standardEntryId = entry.standardEntryId;
    if (standardEntryId !== undefined && (entry.kind !== "case-profile" ||
      typeof standardEntryId !== "string" || !parseIdList([standardEntryId]))) return null;
    const stepId = entry.stepId;
    if (stepId !== undefined && (entry.kind !== "chain" || typeof stepId !== "string" || !parseIdList([stepId]))) return null;
    const ref = contentReference({ kind: entry.kind, id: entry.id, standardEntryId, stepId });
    const key = contentKey(ref);
    if (keys.has(key)) return null;
    keys.add(key);
    refs.push(ref);
  }
  return refs;
}

export type OrganizationReplacement = {
  id: string;
  action: OrganizationContentRef | null;
  task: OrganizationContentRef | null;
  groupId: string | null;
  areaId: string | null;
  closure?: { areaId: string; startMinuteOfDay: number; endMinuteOfDay: number };
  absenceResponse?: { outcome: "omit" | "restrict" | "alternative"; note?: string };
};

export function parseReplacements(value: unknown): OrganizationReplacement[] | null {
  if (!Array.isArray(value) || value.length > 50) return null;
  const ids = new Set<string>();
  const result: OrganizationReplacement[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !parseIdList([entry.id]) || ids.has(entry.id)) return null;
    const action = entry.action === null ? null : parseContentRefs([entry.action])?.[0];
    const task = entry.task === null ? null : parseContentRefs([entry.task])?.[0];
    const groupId = entry.groupId;
    const areaId = entry.areaId;
    const closure = entry.closure === undefined ? undefined : parseAreaClosure(entry.closure);
    const absenceResponse = entry.absenceResponse === undefined ? undefined : parseAbsenceResponse(entry.absenceResponse);
    if (action === undefined || (entry.closure !== undefined && !closure) || task === undefined ||
      (entry.absenceResponse !== undefined && !absenceResponse) ||
      (groupId !== null && (typeof groupId !== "string" || !parseIdList([groupId]))) ||
      (areaId !== null && (typeof areaId !== "string" || !parseIdList([areaId])))) return null;
    if (absenceResponse?.outcome === "alternative" && !action ||
      (absenceResponse?.outcome === "omit" || absenceResponse?.outcome === "restrict") && (action || groupId || areaId || closure)) return null;
    if ((!action && !groupId && !areaId && !closure) && !absenceResponse) return null;
    ids.add(entry.id);
    result.push({ id: entry.id, action, task, groupId, areaId, ...(closure ? { closure } : {}), ...(absenceResponse ? { absenceResponse } : {}) });
  }
  return result;
}

function parseAbsenceResponse(value: unknown): OrganizationReplacement["absenceResponse"] | null {
  if (!isRecord(value) || !["omit", "restrict", "alternative"].includes(value.outcome as string)) return null;
  if (value.outcome === "restrict") {
    const note = parseLabel(value.note, 500);
    return note ? { outcome: "restrict", note } : null;
  }
  return value.note === undefined ? { outcome: value.outcome as "omit" | "alternative" } : null;
}

function parseAreaClosure(value: unknown): OrganizationReplacement["closure"] | null {
  if (!isRecord(value)) return null;
  const minute = (input: unknown) => typeof input === "number" && Number.isInteger(input) && input >= 0 && input < 1440;
  if (typeof value.areaId !== "string" || !parseIdList([value.areaId]) || !minute(value.startMinuteOfDay) ||
    !minute(value.endMinuteOfDay) || value.startMinuteOfDay === value.endMinuteOfDay) return null;
  return { areaId: value.areaId, startMinuteOfDay: value.startMinuteOfDay as number, endMinuteOfDay: value.endMinuteOfDay as number };
}

export function replacementActions(rules: OrganizationReplacement[]): OrganizationContentRef[] {
  return rules.flatMap(({ action }) => action ? [action] : []);
}

export type OrganizationStaffingRequirement = {
  count: number;
  startMinuteOfDay: number;
  endMinuteOfDay: number;
};

export type OrganizationFunctionSlot = {
  selectedContent?: OrganizationContentRef[];
  taskTimings?: TaskTimingAssignment[];
  staffingRequirement?: OrganizationStaffingRequirement;
  id: string;
  title: string;
  blockIds: string[];
  suggestedPersonId: string | null;
  assignedPersonId?: string | null;
  sortOrder: number;
  replacements?: OrganizationReplacement[];
};

export type OrganizationTemplateGroup = {
  groupId: string;
  sortOrder: number;
  sharedBlockIds: string[];
  additionalContent?: OrganizationContentRef[];
  omittedContent?: OrganizationContentRef[];
  functions: OrganizationFunctionSlot[];
};

export type OrganizationTemplateStructure = {
  version: 1 | 2 | 3;
  standardWeekdays?: number[];
  groups: OrganizationTemplateGroup[];
  ungroupedFunctions: OrganizationFunctionSlot[];
};

export function parseLabel(value: unknown, maxLength = 100): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= maxLength ? normalized : null;
}

export function parseSortOrder(value: unknown): number | null {
  return Number.isInteger(value) && typeof value === "number" && value >= 0 && value <= 100_000
    ? value
    : null;
}

export function parseIdList(value: unknown, maximum = 100): string[] | null {
  if (!Array.isArray(value) || value.length > maximum) return null;
  if (value.some((id) => typeof id !== "string" || id.length === 0 || id.length > 191)) return null;
  const ids = value as string[];
  return new Set(ids).size === ids.length ? ids : null;
}

export function parseTimeWindow(
  startValue: unknown,
  endValue: unknown,
): { startMinuteOfDay: number; endMinuteOfDay: number } | null | undefined {
  if ((startValue === null || startValue === "") && (endValue === null || endValue === "")) return null;
  if (typeof startValue !== "string" || typeof endValue !== "string") return undefined;
  const startMinuteOfDay = parseClockTime(startValue);
  const endMinuteOfDay = parseClockTime(endValue);
  if (startMinuteOfDay === null || endMinuteOfDay === null || startMinuteOfDay === endMinuteOfDay) return undefined;
  return { startMinuteOfDay, endMinuteOfDay };
}

function parseClockTime(value: string): number | null {
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function formatClockTime(value: number | null): string {
  if (value === null) return "";
  const hours = Math.floor(value / 60).toString().padStart(2, "0");
  const minutes = (value % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function validateTemplateStructure(value: unknown): OrganizationTemplateStructure | null {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2 && value.version !== 3) || !Array.isArray(value.groups) || !Array.isArray(value.ungroupedFunctions)) {
    return null;
  }
  if (value.groups.length > 50 || value.ungroupedFunctions.length > 100) return null;
  const standardWeekdays = value.version === 3 ? parseWeekdays(value.standardWeekdays ?? []) : undefined;
  if (value.version === 3 && !standardWeekdays) return null;

  const groupIds = new Set<string>();
  const functionIds = new Set<string>();
  const groups: OrganizationTemplateGroup[] = [];
  for (const entry of value.groups) {
    if (!isRecord(entry) || typeof entry.groupId !== "string" || !entry.groupId || entry.groupId.length > 191) return null;
    if (groupIds.has(entry.groupId)) return null;
    groupIds.add(entry.groupId);
    const sortOrder = parseSortOrder(entry.sortOrder);
    const sharedBlockIds = parseIdList(entry.sharedBlockIds, 100);
    const functions = validateFunctionSlots(entry.functions, functionIds, true);
    if (sortOrder === null || !sharedBlockIds || !functions) return null;
    const placement: OrganizationTemplateGroup = { groupId: entry.groupId, sortOrder, sharedBlockIds, functions };
    if (value.version >= 2) {
      const additionalContent = parseContentRefs(entry.additionalContent ?? []);
      const omittedContent = parseContentRefs(entry.omittedContent ?? []);
      if (!additionalContent || !omittedContent) return null;
      placement.additionalContent = additionalContent;
      placement.omittedContent = omittedContent;
    }
    groups.push(placement);
  }

  const ungroupedFunctions = validateFunctionSlots(value.ungroupedFunctions, functionIds);
  if (!ungroupedFunctions) return null;
  return { version: value.version, ...(standardWeekdays ? { standardWeekdays } : {}), groups, ungroupedFunctions };
}

function parseWeekdays(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length > 7 || value.some((day) => !Number.isInteger(day) || day < 0 || day > 6) || new Set(value).size !== value.length) return null;
  return value as number[];
}

export function resolveGroupContent(defaults: OrganizationContentRef[], placement: OrganizationTemplateGroup): OrganizationContentRef[] {
  const omitted = new Set((placement.omittedContent ?? []).map(contentKey));
  const selected = new Map<string, OrganizationContentRef>();
  for (const ref of [...defaults.filter((ref) => !omitted.has(contentKey(ref))),
    ...placement.sharedBlockIds.map((id): OrganizationContentRef => ({ kind: "block", id })),
    ...placement.additionalContent ?? []]) selected.set(contentKey(ref), ref);
  return [...selected.values()];
}

export function resolveSlotContent(slot: OrganizationFunctionSlot, packageContent: OrganizationContentRef[] = []): OrganizationContentRef[] {
  const available = new Set(packageContent.map(contentVersionKey));
  const content = new Map<string, OrganizationContentRef>(slot.blockIds.map((id) => [`block:${id}`, { kind: "block", id }]));
  for (const ref of slot.selectedContent ?? []) if (available.has(contentVersionKey(ref))) content.set(contentKey(ref), ref);
  return [...content.values()];
}

export function validateTemplateTaskSelections(structure: OrganizationTemplateStructure, groups: { id: string; content_refs: unknown }[]): boolean {
  return structure.groups.every((placement) => {
    const selected = placement.functions.flatMap((slot) => slot.selectedContent ?? []);
    if (!selected.length) return true;
    const group = groups.find(({ id }) => id === placement.groupId);
    if (!group) return false;
    const available = new Set(resolveGroupContent(parseContentRefs(group.content_refs) ?? [], placement).map(contentVersionKey));
    return selected.every((ref) => available.has(contentVersionKey(ref)));
  });
}

function validateFunctionSlots(
  value: unknown,
  usedIds: Set<string>,
  allowSelectedContent = false,
): OrganizationFunctionSlot[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const functions: OrganizationFunctionSlot[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !entry.id || entry.id.length > 191) return null;
    if (usedIds.has(entry.id)) return null;
    usedIds.add(entry.id);
    const title = parseLabel(entry.title);
    const blockIds = parseIdList(entry.blockIds, 100);
    const selectedContent = entry.selectedContent === undefined ? [] : allowSelectedContent ? parseContentRefs(entry.selectedContent) : null;
    const sortOrder = parseSortOrder(entry.sortOrder);
    const suggestedPersonId = entry.suggestedPersonId === null || entry.suggestedPersonId === undefined || entry.suggestedPersonId === ""
      ? null
      : typeof entry.suggestedPersonId === "string" && entry.suggestedPersonId.length <= 191
        ? entry.suggestedPersonId
        : undefined;
    const assignedPersonId = entry.assignedPersonId === null || entry.assignedPersonId === undefined || entry.assignedPersonId === ""
      ? null
      : typeof entry.assignedPersonId === "string" && entry.assignedPersonId.length <= 191
        ? entry.assignedPersonId
        : undefined;
    if (!title || !blockIds || !selectedContent || sortOrder === null || suggestedPersonId === undefined || assignedPersonId === undefined) return null;
    const replacements = entry.replacements === undefined ? undefined : parseReplacements(entry.replacements);
    if (replacements === null || replacements?.some(({ task }) => task && (task.kind !== "block" || !blockIds.includes(task.id)))) return null;
    const taskTimings = entry.taskTimings === undefined ? undefined : parseTaskTimingAssignments(entry.taskTimings, blockIds.map((id) => ({ kind: "block", id })));
    if (taskTimings === null) return null;
    const staffing = entry.staffingRequirement;
    let staffingRequirement: OrganizationStaffingRequirement | undefined;
    if (staffing !== undefined) {
      if (!isRecord(staffing) || typeof staffing.count !== "number" || !Number.isInteger(staffing.count) || staffing.count < 1 || staffing.count > 100 ||
        !validMinute(staffing.startMinuteOfDay) || !validMinute(staffing.endMinuteOfDay) || staffing.startMinuteOfDay === staffing.endMinuteOfDay) return null;
      staffingRequirement = { count: staffing.count, startMinuteOfDay: staffing.startMinuteOfDay, endMinuteOfDay: staffing.endMinuteOfDay };
    }
    functions.push({ id: entry.id, title, blockIds, ...(selectedContent.length ? { selectedContent } : {}), suggestedPersonId, ...(entry.assignedPersonId === undefined ? {} : { assignedPersonId }), sortOrder, ...(replacements ? { replacements } : {}), ...(taskTimings ? { taskTimings } : {}), ...(staffingRequirement ? { staffingRequirement } : {}) });
  }
  return functions;
}

export type OrganizationWorkWindow = { weekday: number; startMinuteOfDay: number; endMinuteOfDay: number };

export type OrganizationWorkTimeFrame = { weeklyMinutes: number | null; windows: OrganizationWorkWindow[] };

export function parseWorkTimeFrame(value: unknown): OrganizationWorkTimeFrame | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || !Array.isArray(value.windows) || value.windows.length > 35) return undefined;
  const { weeklyMinutes } = value;
  const week = 7 * 1440;
  if (weeklyMinutes !== null && (typeof weeklyMinutes !== "number" || !Number.isInteger(weeklyMinutes) || weeklyMinutes < 0 || weeklyMinutes > week)) return undefined;
  const windows: OrganizationWorkWindow[] = [];
  const intervals: { start: number; end: number }[] = [];
  for (const window of value.windows) {
    if (!isRecord(window)) return undefined;
    const { weekday, startMinuteOfDay, endMinuteOfDay } = window;
    if (typeof weekday !== "number" || !Number.isInteger(weekday) || weekday < 1 || weekday > 7 ||
      !validMinute(startMinuteOfDay) || !validMinute(endMinuteOfDay) || startMinuteOfDay === endMinuteOfDay) return undefined;
    windows.push({ weekday, startMinuteOfDay, endMinuteOfDay });
    const offset = (weekday - 1) * 1440;
    const end = offset + endMinuteOfDay + (endMinuteOfDay < startMinuteOfDay ? 1440 : 0);
    intervals.push({ start: offset + startMinuteOfDay, end: Math.min(end, week) });
    if (end > week) intervals.push({ start: 0, end: end - week });
  }
  intervals.sort((left, right) => left.start - right.start);
  if (intervals.some(({ start }, index) => index > 0 && start < intervals[index - 1].end)) return undefined;
  return weeklyMinutes === null && windows.length === 0 ? null : { weeklyMinutes, windows };
}

function validMinute(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 1440;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
