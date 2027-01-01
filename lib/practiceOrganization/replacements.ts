import { prisma } from "@/lib/prisma";
import { canAddOrganizationContent } from "./library";
import { replacementActions, type OrganizationReplacement, type OrganizationTemplateStructure } from "./validation";

export function templateReplacements(structure: OrganizationTemplateStructure | null) {
  return [...(structure?.groups.flatMap((group) => group.functions) ?? []), ...(structure?.ungroupedFunctions ?? [])]
    .flatMap((slot) => slot.replacements ?? []);
}

export async function validateReplacementReferences(practiceId: string, rules: OrganizationReplacement[], previous: OrganizationReplacement[] = []) {
  const additions = rules.filter((rule) => !previous.some((old) => JSON.stringify(old) === JSON.stringify(rule)));
  if (!additions.length) return true;
  if (additions.some(({ action, task }) => action?.kind === "chain" || (task?.kind === "chain" && !task.stepId))) return false;
  const groups = [...new Set(additions.flatMap(({ groupId }) => groupId ? [groupId] : []))];
  const areas = [...new Set(additions.flatMap(({ areaId }) => areaId ? [areaId] : []))];
  const [validContent, existingGroups, existingAreas] = await Promise.all([
    canAddOrganizationContent(practiceId, [...replacementActions(additions), ...additions.flatMap(({ task }) => task ? [task] : [])]),
    groups.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, archived_at: null, id: { in: groups } }, select: { id: true } }) : [],
    areas.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, archived_at: null, id: { in: areas } }, select: { id: true } }) : [],
  ]);
  return validContent && groups.length === existingGroups.length && areas.length === existingAreas.length;
}