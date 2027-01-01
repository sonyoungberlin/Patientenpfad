import { contentKey, type OrganizationRuleDefinition, type OrganizationRuleRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationPlanDraft, OrganizationPlanRuleSnapshot } from "./organizationPlanSnapshot";

const ruleRefKey = (ref: OrganizationRuleRef) => contentKey(ref);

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
  const relevant = (ref: OrganizationRuleRef) => referenceKeys.has(ruleRefKey(ref)) ||
    ("stepId" in ref && !!ref.stepId && referenceKeys.has(contentKey({ kind: "chain", id: ref.id })));
  return definition.type === "minimum_count"
    ? relevant(definition.trigger)
    : definition.scope === null || relevant(definition.scope);
}

export function selectOrganizationPlanRules(
  rules: readonly OrganizationPlanRuleSnapshot[] | undefined,
  draft: OrganizationPlanDraft,
): OrganizationPlanRuleSnapshot[] | undefined {
  if (rules === undefined) return undefined;
  const referenceKeys = organizationPlanRuleReferenceKeys(draft);
  return rules.filter(({ definition }) => organizationPlanRuleIsRelevant(definition, referenceKeys));
}
