import { prisma } from "@/lib/prisma";
import { parseOrganizationRuleDefinition, type OrganizationRuleRef } from "@/lib/practiceOrganization/validation";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import type { OrganizationPlanRuleSnapshot } from "./organizationPlanSnapshot";
import { organizationPlanRuleIsRelevant } from "./organizationPlanRuleSelection";

const ruleRefKey = (ref: OrganizationRuleRef) => `${ref.kind}:${ref.id}`;

export async function readOrganizationPlanRuleSnapshots(
  practiceId: string,
  referenceKeys?: ReadonlySet<string>,
): Promise<OrganizationPlanRuleSnapshot[]> {
  const storedRules = await prisma.practiceOrganizationRule.findMany({
    where: { practice_id: practiceId, is_active: true },
    select: { id: true, definition: true },
  });
  const relevantRules = storedRules.flatMap(({ id, definition: storedDefinition }) => {
    const definition = parseOrganizationRuleDefinition(storedDefinition);
    return definition && (!referenceKeys || organizationPlanRuleIsRelevant(definition, referenceKeys)) ? [{ id, definition }] : [];
  });
  const refs = relevantRules.flatMap(({ definition }) => definition.type === "minimum_count"
    ? [definition.trigger, definition.target]
    : definition.scope ? [definition.scope] : []);
  const areaIds = [...new Set(refs.flatMap((ref) => ref.kind === "area" ? [ref.id] : []))];
  const groupIds = [...new Set(refs.flatMap((ref) => ref.kind === "group" ? [ref.id] : []))];
  const contentRefs = refs.filter((ref): ref is Extract<OrganizationRuleRef, { kind: "process" | "chain" | "block" }> =>
    ref.kind === "process" || ref.kind === "chain" || ref.kind === "block");
  const [areas, groups, library] = await Promise.all([
    areaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, id: { in: areaIds } }, select: { id: true, name: true } }) : [],
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds } }, select: { id: true, name: true } }) : [],
    contentRefs.length ? readOrganizationLibrary(practiceId, contentRefs, true) : [],
  ]);
  const labels = new Map<string, string>([
    ...areas.map(({ id, name }) => [`area:${id}`, name] as const),
    ...groups.map(({ id, name }) => [`group:${id}`, name] as const),
    ...library.map((item) => [`${item.kind}:${item.id}`, item.title] as const),
  ]);
  return relevantRules.map(({ id, definition }) => ({
    id,
    definition,
    referenceLabels: definition.type === "minimum_count"
      ? { trigger: labels.get(ruleRefKey(definition.trigger)) ?? "Nicht mehr verfügbar", target: labels.get(ruleRefKey(definition.target)) ?? "Nicht mehr verfügbar" }
      : { scope: definition.scope ? labels.get(ruleRefKey(definition.scope)) ?? "Nicht mehr verfügbar" : null },
  }));
}
