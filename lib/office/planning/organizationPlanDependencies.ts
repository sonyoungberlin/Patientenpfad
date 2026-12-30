type PlanReference = {
  id: string;
  title: string;
  archived_at: Date | null;
  snapshot: unknown;
};

export type OrganizationPlanDependency = {
  id: string;
  title: string;
  kind: "operational" | "staffing";
  archived: boolean;
};

export function findOrganizationPlanDependencies(plans: PlanReference[], sourcePlanId: string): OrganizationPlanDependency[] {
  return plans.flatMap((plan) => {
    if (!isRecord(plan.snapshot)) return [];
    const references: OrganizationPlanDependency["kind"][] = [];
    if (isRecord(plan.snapshot.operationalPlan) && plan.snapshot.operationalPlan.sourcePlanId === sourcePlanId) references.push("operational");
    if (isRecord(plan.snapshot.regularStaffing) && plan.snapshot.regularStaffing.sourceWishPlanId === sourcePlanId) references.push("staffing");
    return references.map((kind) => ({ id: plan.id, title: plan.title, kind, archived: plan.archived_at !== null }));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}