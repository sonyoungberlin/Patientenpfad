import { prisma } from "@/lib/prisma";
import { collectTaskStandards, emptyTaskProfile, parseTaskProfile, taskProfileStatus } from "@/lib/practiceOrganization/taskProfile";
import { contentKey, validateTemplateStructure, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationPlanTaskProfile } from "./organizationPlanSnapshot";

export async function readPlanTaskProfiles(practiceId: string, people: { id: string; task_profile: unknown }[]): Promise<OrganizationPlanTaskProfile[]> {
  const profiles = people.map((person) => ({ personId: person.id, data: parseTaskProfile(person.task_profile) ?? emptyTaskProfile() }));
  const templateIds = [...new Set(profiles.flatMap(({ data }) => data.templateIds))];
  const templates = templateIds.length ? await prisma.practiceOrganizationTemplate.findMany({
    where: { practice_id: practiceId, id: { in: templateIds }, archived_at: null },
    select: { id: true, title: true, archived_at: true, structure: true },
  }) : [];
  const groupIds = [...new Set([
    ...profiles.flatMap(({ data }) => data.groupIds),
    ...templates.flatMap(({ structure }) => validateTemplateStructure(structure)?.groups.map(({ groupId }) => groupId) ?? []),
  ])];
  const groups = groupIds.length ? await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: groupIds }, archived_at: null },
    select: { id: true, name: true, archived_at: true, content_refs: true },
  }) : [];
  return profiles.map(({ personId, data }) => {
    const included = new Map<string, OrganizationContentRef>();
    const additional = new Map(data.added.map((ref) => [contentKey(ref), ref]));
    const pending = new Map<string, OrganizationContentRef>();
    for (const standard of collectTaskStandards(data, groups, templates).values()) {
      const status = taskProfileStatus(data, standard);
      if (status === "confirmed") included.set(contentKey(standard.ref), standard.ref);
      else if (status === "unknown" || status === "added") pending.set(contentKey(standard.ref), standard.ref);
    }
    return { personId, included: [...included.values()], additional: [...additional.values()], excluded: data.excluded, pending: [...pending.values()] };
  });
}