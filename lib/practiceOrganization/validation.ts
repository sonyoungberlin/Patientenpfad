export type OrganizationContentRef = { kind: "process" | "chain" | "block"; id: string };

export function contentKey(ref: OrganizationContentRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function parseContentRefs(value: unknown, maximum = 100): OrganizationContentRef[] | null {
  if (!Array.isArray(value) || value.length > maximum) return null;
  const keys = new Set<string>();
  const refs: OrganizationContentRef[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || (entry.kind !== "process" && entry.kind !== "chain" && entry.kind !== "block") ||
      typeof entry.id !== "string" || !entry.id.trim() || entry.id.length > 191) return null;
    const ref: OrganizationContentRef = { kind: entry.kind, id: entry.id };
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
    if (action === undefined || (!action && !groupId && !areaId) || task === undefined || (groupId !== null && (typeof groupId !== "string" || !parseIdList([groupId]))) ||
      (areaId !== null && (typeof areaId !== "string" || !parseIdList([areaId])))) return null;
    ids.add(entry.id);
    result.push({ id: entry.id, action, task, groupId, areaId });
  }
  return result;
}

export function replacementActions(rules: OrganizationReplacement[]): OrganizationContentRef[] {
  return rules.flatMap(({ action }) => action ? [action] : []);
}

export type OrganizationFunctionSlot = {
  id: string;
  title: string;
  blockIds: string[];
  suggestedPersonId: string | null;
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
  version: 1 | 2;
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
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2) || !Array.isArray(value.groups) || !Array.isArray(value.ungroupedFunctions)) {
    return null;
  }
  if (value.groups.length > 50 || value.ungroupedFunctions.length > 100) return null;

  const groupIds = new Set<string>();
  const functionIds = new Set<string>();
  const groups: OrganizationTemplateGroup[] = [];
  for (const entry of value.groups) {
    if (!isRecord(entry) || typeof entry.groupId !== "string" || !entry.groupId || entry.groupId.length > 191) return null;
    if (groupIds.has(entry.groupId)) return null;
    groupIds.add(entry.groupId);
    const sortOrder = parseSortOrder(entry.sortOrder);
    const sharedBlockIds = parseIdList(entry.sharedBlockIds, 100);
    const functions = validateFunctionSlots(entry.functions, functionIds);
    if (sortOrder === null || !sharedBlockIds || !functions) return null;
    const placement: OrganizationTemplateGroup = { groupId: entry.groupId, sortOrder, sharedBlockIds, functions };
    if (value.version === 2) {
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
  return { version: value.version, groups, ungroupedFunctions };
}

export function resolveGroupContent(defaults: OrganizationContentRef[], placement: OrganizationTemplateGroup): OrganizationContentRef[] {
  const omitted = new Set((placement.omittedContent ?? []).map(contentKey));
  const selected = new Map<string, OrganizationContentRef>();
  for (const ref of [...defaults.filter((ref) => !omitted.has(contentKey(ref))),
    ...placement.sharedBlockIds.map((id): OrganizationContentRef => ({ kind: "block", id })),
    ...placement.additionalContent ?? []]) selected.set(contentKey(ref), ref);
  return [...selected.values()];
}

function validateFunctionSlots(
  value: unknown,
  usedIds: Set<string>,
): OrganizationFunctionSlot[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const functions: OrganizationFunctionSlot[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !entry.id || entry.id.length > 191) return null;
    if (usedIds.has(entry.id)) return null;
    usedIds.add(entry.id);
    const title = parseLabel(entry.title);
    const blockIds = parseIdList(entry.blockIds, 100);
    const sortOrder = parseSortOrder(entry.sortOrder);
    const suggestedPersonId = entry.suggestedPersonId === null || entry.suggestedPersonId === undefined || entry.suggestedPersonId === ""
      ? null
      : typeof entry.suggestedPersonId === "string" && entry.suggestedPersonId.length <= 191
        ? entry.suggestedPersonId
        : undefined;
    if (!title || !blockIds || sortOrder === null || suggestedPersonId === undefined) return null;
    const replacements = entry.replacements === undefined ? undefined : parseReplacements(entry.replacements);
    if (replacements === null || replacements?.some(({ task }) => task && (task.kind !== "block" || !blockIds.includes(task.id)))) return null;
    functions.push({ id: entry.id, title, blockIds, suggestedPersonId, sortOrder, ...(replacements ? { replacements } : {}) });
  }
  return functions;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
