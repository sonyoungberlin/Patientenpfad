import { contentKey, type OrganizationRuleDefinition, type OrganizationRuleRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationPlanDraft, OrganizationPlanRuleSnapshot } from "./organizationPlanSnapshot";

const ruleRefKey = (ref: OrganizationRuleRef) => `${ref.kind}:${ref.id}`;

export function organizationPlanRuleReferenceKeys(draft: OrganizationPlanDraft): Set<string> {
  const packages = [...draft.groups, ...draft.groups.flatMap((group) => group.functions), ...draft.ungroupedFunctions];
  return new Set([
    ...packages.flatMap((pkg) => [...pkg.content, ...(pkg.tasks ?? []).map((task) => task.ref)]).map(contentKey),
    ...draft.groups.flatMap((group) => [
      ...(group.sourceGroupId ? [`group:${group.sourceGroupId}`] : []),
      ...group.areaIds.map((id) => `area:${id}`),
    ]),
  ]);
}

export function organizationPlanRuleIsRelevant(definition: OrganizationRuleDefinition, referenceKeys: ReadonlySet<string>): boolean {
  return definition.type === "minimum_count"
    ? referenceKeys.has(ruleRefKey(definition.trigger))
    : definition.scope === null || referenceKeys.has(ruleRefKey(definition.scope));
}

export function selectOrganizationPlanRules(
  rules: readonly OrganizationPlanRuleSnapshot[] | undefined,
  draft: OrganizationPlanDraft,
): OrganizationPlanRuleSnapshot[] | undefined {
  if (rules === undefined) return undefined;
  const referenceKeys = organizationPlanRuleReferenceKeys(draft);
  return rules.filter(({ definition }) => organizationPlanRuleIsRelevant(definition, referenceKeys));
}
