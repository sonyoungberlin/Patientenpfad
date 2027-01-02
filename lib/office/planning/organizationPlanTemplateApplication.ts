import { contentKey, parseTaskTimingAssignments, resolveGroupContent, resolveSlotContent, type OrganizationContentRef, type OrganizationTemplateStructure } from "@/lib/practiceOrganization/validation";
import type { OrganizationPlanDraft, OrganizationPlanDraftFunctionInput, OrganizationPlanTaskInput } from "./organizationPlanSnapshot";

type Person = { id: string };
type Area = { id: string };
type Group = {
  id: string;
  name: string;
  startMinuteOfDay: number | null;
  endMinuteOfDay: number | null;
  content: OrganizationContentRef[];
  taskTimings?: unknown;
  areaIds: string[];
  personIds: string[];
};
export type StandardOrganizationTemplate = {
  id: string;
  title: string;
  description: string | null;
  structure: OrganizationTemplateStructure;
};

type Input = {
  startDate: string;
  endDate: string;
  templates: StandardOrganizationTemplate[];
  groups: Group[];
  areas: Area[];
  people: Person[];
  createId?: () => string;
};

const DAY_MS = 86_400_000;
const dateValue = (date: string) => Date.parse(`${date}T00:00:00Z`);
const createBrowserSafeId = () => globalThis.crypto.randomUUID();

export function materializeTaskTimings(value: unknown, source: OrganizationContentRef[], content: OrganizationContentRef[], createId: () => string): OrganizationPlanTaskInput[] | undefined {
  const stepRefs = Array.isArray(value) ? value.flatMap((entry) => {
    const ref = entry?.ref as OrganizationContentRef | undefined;
    return ref?.kind === "chain" && ref.stepId && source.some((parent) => parent.kind === "chain" && parent.id === ref.id && !parent.stepId) ? [ref] : [];
  }) : [];
  const allowed = [...source, ...stepRefs];
  const bindings = parseTaskTimingAssignments(value, allowed);
  if (!bindings?.length) return undefined;
  const timings = new Map(bindings.map(({ ref, timing }) => [contentKey(ref), timing]));
  return [...content, ...stepRefs.filter((step) => content.some((parent) => parent.kind === "chain" && parent.id === step.id && !parent.stepId))].flatMap((ref) => {
    const timing = timings.get(contentKey(ref));
    return timing ? [{ id: createId(), ref, timing, fromPackage: true, context: "", assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null }] : [];
  });
}

export function materializeStandardOrganization({ startDate, endDate, templates, groups, areas, people, createId = createBrowserSafeId }: Input): OrganizationPlanDraft | null {
  const start = dateValue(startDate);
  const end = dateValue(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || (end - start) / DAY_MS > 6) return null;

  const groupById = new Map(groups.map((group) => [group.id, group]));
  const areaIds = new Set(areas.map((area) => area.id));
  const personIds = new Set(people.map((person) => person.id));
  const planGroups: OrganizationPlanDraft["groups"] = [];
  const templateIds = new Set<string>();
  for (const template of templates) {
    if (templateIds.has(template.id)) continue;
    templateIds.add(template.id);
    const weekdays = template.structure.version === 3 ? template.structure.standardWeekdays ?? [] : [];
    if (!weekdays.length) continue;
    for (let day = start; day <= end; day += DAY_MS) {
      const date = new Date(day).toISOString().slice(0, 10);
      if (!weekdays.includes(new Date(day).getUTCDay())) continue;
      for (const placement of template.structure.groups) {
        const source = groupById.get(placement.groupId);
        if (!source) continue;
        const content = resolveGroupContent(source.content, placement);
        planGroups.push({
          id: createId(), sourceGroupId: source.id, date, name: source.name, sortOrder: planGroups.length,
          startMinuteOfDay: source.startMinuteOfDay, endMinuteOfDay: source.endMinuteOfDay,
          areaIds: source.areaIds.filter((id) => areaIds.has(id)), personIds: source.personIds.filter((id) => personIds.has(id)),
          note: "", content, tasks: materializeTaskTimings(source.taskTimings, source.content, content, createId),
          functions: placement.functions.map((slot) => materializeFunction(slot, template, personIds, createId, content)),
        });
      }
      if (template.structure.ungroupedFunctions.length) {
        planGroups.push({
          id: createId(), sourceGroupId: null, date, name: `${template.title} · Weitere Funktionen`.slice(0, 100), sortOrder: planGroups.length,
          startMinuteOfDay: null, endMinuteOfDay: null, areaIds: [], personIds: [], note: "", content: [],
          functions: template.structure.ungroupedFunctions.map((slot) => materializeFunction(slot, template, personIds, createId)),
        });
      }
    }
  }
  planGroups.sort((left, right) => left.date.localeCompare(right.date) || left.sortOrder - right.sortOrder);
  const ordersByDate = new Map<string, number>();
  for (const group of planGroups) {
    const order = ordersByDate.get(group.date) ?? 0;
    group.sortOrder = order;
    ordersByDate.set(group.date, order + 1);
  }
  return { snapshotVersion: 2, groups: planGroups, ungroupedFunctions: [] };
}

function materializeFunction(
  slot: OrganizationTemplateStructure["ungroupedFunctions"][number],
  template: StandardOrganizationTemplate,
  personIds: Set<string>,
  createId: () => string,
  packageContent?: OrganizationContentRef[],
): OrganizationPlanDraftFunctionInput {
  const content = resolveSlotContent(slot, packageContent);
  return {
    id: createId(), title: slot.title, sortOrder: slot.sortOrder,
    ...(slot.staffingRequirement ? { staffingRequirement: slot.staffingRequirement } : {}),
    assignedPersonId: slot.assignedPersonId && personIds.has(slot.assignedPersonId) ? slot.assignedPersonId : null,
    suggestedPersonId: slot.suggestedPersonId && personIds.has(slot.suggestedPersonId) ? slot.suggestedPersonId : null,
    note: "", content, tasks: materializeTaskTimings(slot.taskTimings, content, content, createId),
    originTemplate: { templateId: template.id, slotId: slot.id },
  };
}