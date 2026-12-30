import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeOrganizationOwner } from "@/lib/practiceOrganization/access";
import { canAddOrganizationContent, readOrganizationLibrary, validateTemplateContent } from "@/lib/practiceOrganization/library";
import { collectTaskStandards, confirmTaskStandard, emptyTaskProfile, parseTaskProfile, sameConfirmation } from "@/lib/practiceOrganization/taskProfile";
import { templateReplacements, validateReplacementReferences } from "@/lib/practiceOrganization/replacements";
import {
  contentKey,
  parseContentRefs,
  parseOrganizationRuleDefinition,
  parseReplacements,
  parseTaskTimingAssignments,
  parseIdList,
  parseLabel,
  parseSortOrder,
  parseTimeWindow,
  parseWorkTimeFrame,
  validateTemplateStructure,
  type OrganizationFunctionSlot,
  type OrganizationRuleDefinition,
  type OrganizationRuleRef,
  type OrganizationTemplateStructure,
  contentVersionKey, isOrganizationContentRef,
} from "@/lib/practiceOrganization/validation";

type RouteContext = { params: Promise<{ kind: string; id: string }> };
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requirePracticeOrganizationOwner(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  const { kind, id } = await context.params;
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) return invalidInput();

  try {
    switch (kind) {
      case "person":
        return await updatePerson(practiceId, id, body);
      case "task-profile":
        return await updateTaskProfile(practiceId, id, body);
      case "area": {
        const name = parseLabel(body.name);
        const sortOrder = parseSortOrder(body.sortOrder);
        const archivedAt = parseArchivedAt(body.archived);
        if (!name || sortOrder === null || archivedAt === undefined) return invalidInput();
        const result = await prisma.practicePlanningArea.updateMany({
          where: { id, practice_id: practiceId },
          data: { name, sort_order: sortOrder, archived_at: archivedAt },
        });
        return result.count ? NextResponse.json({ ok: true }) : notFound();
      }
      case "group":
        return await updateGroup(practiceId, id, body);
      case "block": {
        const title = parseLabel(body.title);
        const description = parseDescription(body.description);
        const sortOrder = parseSortOrder(body.sortOrder);
        const archivedAt = parseArchivedAt(body.archived);
        if (!title || description === undefined || sortOrder === null || archivedAt === undefined) return invalidInput();
        const result = await prisma.practiceOrganizationBlock.updateMany({
          where: { id, practice_id: practiceId },
          data: { title, description, sort_order: sortOrder, archived_at: archivedAt },
        });
        return result.count ? NextResponse.json({ ok: true }) : notFound();
      }
      case "template":
        return await updateTemplate(practiceId, id, body);
      case "rule":
        return await updateOrganizationRule(practiceId, id, body);
      default:
        return NextResponse.json({ ok: false, error: "Unbekannte Organisationsart." }, { status: 404 });
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Organisationsdaten konnten nicht gespeichert werden." }, { status: 503 });
  }
}

async function updateOrganizationRule(practiceId: string, id: string, body: Record<string, unknown>) {
  const definition = parseOrganizationRuleDefinition(body.definition);
  const requestedArchivedAt = body.archived === undefined ? undefined : parseArchivedAt(body.archived);
  if (!definition || typeof body.isActive !== "boolean" || requestedArchivedAt === undefined && body.archived !== undefined) return invalidInput();
  const existing = await prisma.practiceOrganizationRule.findFirst({
    where: { id, practice_id: practiceId }, select: { definition: true, is_active: true, archived_at: true },
  });
  if (!existing) return notFound();
  const archivedAt = requestedArchivedAt === undefined ? existing.archived_at : requestedArchivedAt;
  const isActive = body.isActive;
  const previousDefinition = parseOrganizationRuleDefinition(existing.definition);
  const requiresAllSelectable = isActive && (!existing.is_active || Boolean(existing.archived_at)) && !archivedAt;
  if (!(await validateOrganizationRuleReferences(practiceId, definition, previousDefinition, requiresAllSelectable))) return invalidReferences();
  const result = await prisma.practiceOrganizationRule.updateMany({
    where: { id, practice_id: practiceId },
    data: { definition: definition as Prisma.InputJsonValue, is_active: isActive, archived_at: archivedAt },
  });
  return result.count ? NextResponse.json({ ok: true }) : notFound();
}

async function validateOrganizationRuleReferences(
  practiceId: string,
  definition: OrganizationRuleDefinition,
  previous: OrganizationRuleDefinition | null,
  requireAllSelectable: boolean,
): Promise<boolean> {
  const currentEntries = organizationRuleReferenceEntries(definition);
  const previousBySlot = new Map(organizationRuleReferenceEntries(previous).map(({ slot, ref }) => [slot, ref]));
  const areaIds = [...new Set(currentEntries.flatMap(({ ref }) => ref.kind === "area" ? [ref.id] : []))];
  const groupIds = [...new Set(currentEntries.flatMap(({ ref }) => ref.kind === "group" ? [ref.id] : []))];
  const contentRefs = currentEntries.map(({ ref }) => ref).filter(isOrganizationContentRef);
  const [areas, groups, library] = await Promise.all([
    areaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, id: { in: areaIds } }, select: { id: true, archived_at: true } }) : [],
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds } }, select: { id: true, archived_at: true } }) : [],
    contentRefs.length ? readOrganizationLibrary(practiceId, contentRefs, true) : [],
  ]);
  const areaById = new Map(areas.map((area) => [area.id, area]));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const libraryByKey = new Map(library.map((item) => [contentVersionKey(item), item]));
  return currentEntries.every(({ slot, ref }) => {
    const unchanged = previousBySlot.get(slot);
    const retained = unchanged?.kind === ref.kind && unchanged.id === ref.id;
    const mustBeSelectable = requireAllSelectable || !retained;
    if (ref.kind === "area") {
      const area = areaById.get(ref.id);
      return Boolean(area) && (!mustBeSelectable || area?.archived_at === null);
    }
    if (ref.kind === "group") {
      const group = groupById.get(ref.id);
      return Boolean(group) && (!mustBeSelectable || group?.archived_at === null);
    }
    const item = isOrganizationContentRef(ref) ? libraryByKey.get(contentVersionKey(ref)) : undefined;
    return Boolean(item) && (!mustBeSelectable || item?.selectable === true);
  });
}

function organizationRuleReferenceEntries(definition: OrganizationRuleDefinition | null): { slot: string; ref: OrganizationRuleRef }[] {
  if (!definition) return [];
  if (definition.type === "minimum_count") return [
    { slot: "trigger", ref: definition.trigger },
    { slot: "target", ref: definition.target },
  ];
  return definition.scope ? [{ slot: "scope", ref: definition.scope }] : [];
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requirePracticeOrganizationOwner(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  const { kind, id } = await context.params;
  if (kind !== "block" && kind !== "template") {
    return NextResponse.json({ ok: false, error: "Dieser Eintrag kann nicht dupliziert werden." }, { status: 400 });
  }

  try {
    if (kind === "block") {
      const original = await prisma.practiceOrganizationBlock.findFirst({ where: { id, practice_id: practiceId } });
      if (!original) return notFound();
      const block = await prisma.practiceOrganizationBlock.create({
        data: {
          practice_id: practiceId,
          title: copyName(original.title),
          description: original.description,
          sort_order: original.sort_order,
        },
      });
      return NextResponse.json({ ok: true, block }, { status: 201 });
    }

    const original = await prisma.practiceOrganizationTemplate.findFirst({
      where: { id, practice_id: practiceId },
      include: { groups: true },
    });
    if (!original) return notFound();
    const structure = validateTemplateStructure(original.structure);
    if (!structure) return NextResponse.json({ ok: false, error: "Vorlagenstruktur ist ungültig." }, { status: 409 });
    const clonedStructure = cloneTemplateStructure(structure);
    const template = await prisma.$transaction(async (tx) => {
      const created = await tx.practiceOrganizationTemplate.create({
        data: {
          practice_id: practiceId,
          title: copyName(original.title),
          description: original.description,
          sort_order: original.sort_order,
          structure: clonedStructure as Prisma.InputJsonValue,
        },
      });
      if (original.groups.length) {
        await tx.practiceOrganizationTemplateGroup.createMany({
          data: original.groups.map((group) => ({
            practice_id: practiceId,
            template_id: created.id,
            group_id: group.group_id,
            sort_order: group.sort_order,
          })),
        });
      }
      return created;
    });
    return NextResponse.json({ ok: true, template }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "Eintrag konnte nicht dupliziert werden." }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requirePracticeOrganizationOwner(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  const { kind, id } = await context.params;
  if (!isOrganizationFoundationKind(kind)) return NextResponse.json({ ok: false, error: "Unbekannte Organisationsart." }, { status: 404 });
  return await deleteArchivedOrganizationFoundation(practiceId, kind, id);
}

type OrganizationFoundationKind = "person" | "area" | "group" | "block" | "template" | "rule";

function isOrganizationFoundationKind(kind: string): kind is OrganizationFoundationKind {
  return ["person", "area", "group", "block", "template", "rule"].includes(kind);
}

async function deleteArchivedOrganizationFoundation(practiceId: string, kind: OrganizationFoundationKind, id: string) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const entity = await findOrganizationFoundation(tx, kind, practiceId, id);
      if (!entity) return { kind: "not-found" as const };
      if (!entity.archived_at) return { kind: "not-archived" as const };
      const dependencies = await organizationFoundationDependencies(tx, kind, practiceId, id);
      if (dependencies.length) return { kind: "blocked" as const, dependencies };
      const deleted = await deleteOrganizationFoundation(tx, kind, practiceId, id);
      return deleted.count ? { kind: "deleted" as const } : { kind: "not-archived" as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === "not-found") return notFound();
    if (result.kind === "not-archived") {
      return NextResponse.json({ ok: false, error: `Nur archivierte ${organizationFoundationName(kind)} können endgültig gelöscht werden.` }, { status: 409 });
    }
    if (result.kind === "blocked") {
      return NextResponse.json({
        ok: false,
        error: `${organizationFoundationName(kind)} wird noch verwendet (${result.dependencies.join(", ")}). Entfernen Sie zuerst diese Zuordnungen oder Verweise; gespeicherte Plansnapshots bleiben unverändert.`,
      }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: `${organizationFoundationName(kind)} konnte nicht endgültig gelöscht werden.` }, { status: 503 });
  }
}

function organizationFoundationName(kind: OrganizationFoundationKind): string {
  return ({ person: "Planperson", area: "Funktionsbereich", group: "Organisationsgruppe", block: "Organisationsbaustein", template: "Organisationsvorlage", rule: "Organisationsregel" })[kind];
}

async function findOrganizationFoundation(tx: Prisma.TransactionClient, kind: OrganizationFoundationKind, practiceId: string, id: string) {
  const where = { id, practice_id: practiceId };
  switch (kind) {
    case "person": return tx.practicePlanningPerson.findFirst({ where, select: { archived_at: true } });
    case "area": return tx.practicePlanningArea.findFirst({ where, select: { archived_at: true } });
    case "group": return tx.practiceOrganizationGroup.findFirst({ where, select: { archived_at: true } });
    case "block": return tx.practiceOrganizationBlock.findFirst({ where, select: { archived_at: true } });
    case "template": return tx.practiceOrganizationTemplate.findFirst({ where, select: { archived_at: true } });
    case "rule": return tx.practiceOrganizationRule.findFirst({ where, select: { archived_at: true } });
  }
}

async function organizationFoundationDependencies(tx: Prisma.TransactionClient, kind: OrganizationFoundationKind, practiceId: string, id: string): Promise<string[]> {
  const plans = () => tx.practiceOrganizationPlan.findMany({ where: { practice_id: practiceId }, select: { source_template_id: true, snapshot: true } });
  switch (kind) {
    case "person": {
      const [resourceMappings, calendarSelections, areaMemberships, groupMemberships, templates, storedPlans] = await Promise.all([
        tx.practicePlanningResourceMapping.count({ where: { practice_id: practiceId, person_id: id } }),
        tx.googleCalendarSelection.count({ where: { practice_id: practiceId, person_id: id } }),
        tx.practicePlanningPersonArea.count({ where: { practice_id: practiceId, person_id: id } }),
        tx.practicePlanningPersonGroup.count({ where: { practice_id: practiceId, person_id: id } }),
        tx.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
        plans(),
      ]);
      return [
        resourceMappings > 0 && "externe Kalender-/TimeMonkey-Zuordnungen",
        calendarSelections > 0 && "Google-Kalenderzuordnungen",
        areaMemberships > 0 && "Bereichszuordnungen",
        groupMemberships > 0 && "Gruppenzuordnungen",
        templates.some(({ structure }) => jsonReferencesOrganizationEntity(structure, "person", id)) && "Organisationsvorlagen",
        storedPlans.some(({ snapshot }) => jsonReferencesOrganizationEntity(snapshot, "person", id)) && "gespeicherte Organisationspläne",
      ].filter((value): value is string => Boolean(value));
    }
    case "area": {
      const [personMemberships, groupMemberships, groups, templates, rules, storedPlans] = await Promise.all([
        tx.practicePlanningPersonArea.count({ where: { practice_id: practiceId, area_id: id } }),
        tx.practiceOrganizationGroupArea.count({ where: { practice_id: practiceId, area_id: id } }),
        tx.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId }, select: { replacement_rules: true } }),
        tx.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
        tx.practiceOrganizationRule.findMany({ where: { practice_id: practiceId }, select: { definition: true } }),
        plans(),
      ]);
      return [
        personMemberships > 0 && "Planpersonen-Zuordnungen",
        groupMemberships > 0 && "Gruppenzuordnungen",
        groups.some(({ replacement_rules }) => jsonReferencesOrganizationEntity(replacement_rules, "area", id)) && "Ersatzregeln",
        templates.some(({ structure }) => jsonReferencesOrganizationEntity(structure, "area", id)) && "Organisationsvorlagen",
        rules.some(({ definition }) => jsonReferencesOrganizationEntity(definition, "area", id)) && "Organisationsregeln",
        storedPlans.some(({ snapshot }) => jsonReferencesOrganizationEntity(snapshot, "area", id)) && "gespeicherte Organisationspläne",
      ].filter((value): value is string => Boolean(value));
    }
    case "group": {
      const [personMemberships, areaMemberships, templatePlacements, templates, people, rules, otherGroups, storedPlans] = await Promise.all([
        tx.practicePlanningPersonGroup.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationGroupArea.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationTemplateGroup.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
        tx.practicePlanningPerson.findMany({ where: { practice_id: practiceId }, select: { task_profile: true } }),
        tx.practiceOrganizationRule.findMany({ where: { practice_id: practiceId }, select: { definition: true } }),
        tx.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { not: id } }, select: { replacement_rules: true } }),
        plans(),
      ]);
      return [
        personMemberships > 0 && "Planpersonen-Zuordnungen",
        areaMemberships > 0 && "Bereichszuordnungen",
        templatePlacements > 0 && "Organisationsvorlagen",
        templates.some(({ structure }) => jsonReferencesOrganizationEntity(structure, "group", id)) && "Organisationsvorlagen",
        people.some(({ task_profile }) => jsonReferencesOrganizationEntity(task_profile, "group", id)) && "Aufgabenprofile",
        rules.some(({ definition }) => jsonReferencesOrganizationEntity(definition, "group", id)) && "Organisationsregeln",
        otherGroups.some(({ replacement_rules }) => jsonReferencesOrganizationEntity(replacement_rules, "group", id)) && "Ersatzregeln anderer Gruppen",
        storedPlans.some(({ snapshot }) => jsonReferencesOrganizationEntity(snapshot, "group", id)) && "gespeicherte Organisationspläne",
      ].filter((value): value is string => Boolean(value));
    }
    case "block": {
      const [groups, templates, people, rules, storedPlans] = await Promise.all([
        tx.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId }, select: { content_refs: true, task_timings: true, replacement_rules: true } }),
        tx.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
        tx.practicePlanningPerson.findMany({ where: { practice_id: practiceId }, select: { task_profile: true } }),
        tx.practiceOrganizationRule.findMany({ where: { practice_id: practiceId }, select: { definition: true } }),
        plans(),
      ]);
      return [
        groups.some((group) => jsonReferencesOrganizationEntity(group, "block", id)) && "Gruppenstandards oder Ersatzregeln",
        templates.some(({ structure }) => jsonReferencesOrganizationEntity(structure, "block", id)) && "Organisationsvorlagen",
        people.some(({ task_profile }) => jsonReferencesOrganizationEntity(task_profile, "block", id)) && "Aufgabenprofile",
        rules.some(({ definition }) => jsonReferencesOrganizationEntity(definition, "block", id)) && "Organisationsregeln",
        storedPlans.some(({ snapshot }) => jsonReferencesOrganizationEntity(snapshot, "block", id)) && "gespeicherte Organisationspläne",
      ].filter((value): value is string => Boolean(value));
    }
    case "template": {
      const [templatePlacements, people, storedPlans] = await Promise.all([
        tx.practiceOrganizationTemplateGroup.count({ where: { practice_id: practiceId, template_id: id } }),
        tx.practicePlanningPerson.findMany({ where: { practice_id: practiceId }, select: { task_profile: true } }),
        plans(),
      ]);
      return [
        templatePlacements > 0 && "Gruppenplatzierungen in der Vorlage",
        people.some(({ task_profile }) => jsonReferencesOrganizationEntity(task_profile, "template", id)) && "Aufgabenprofile",
        storedPlans.some(({ source_template_id, snapshot }) => source_template_id === id || jsonReferencesOrganizationEntity(snapshot, "template", id)) && "gespeicherte Organisationspläne",
      ].filter((value): value is string => Boolean(value));
    }
    case "rule": {
      const storedPlans = await plans();
      return storedPlans.some(({ snapshot }) => jsonReferencesOrganizationEntity(snapshot, "rule", id)) ? ["gespeicherte Organisationspläne"] : [];
    }
  }
}

async function deleteOrganizationFoundation(tx: Prisma.TransactionClient, kind: OrganizationFoundationKind, practiceId: string, id: string) {
  const where = { id, practice_id: practiceId, archived_at: { not: null } };
  switch (kind) {
    case "person": return tx.practicePlanningPerson.deleteMany({ where });
    case "area": return tx.practicePlanningArea.deleteMany({ where });
    case "group": return tx.practiceOrganizationGroup.deleteMany({ where });
    case "block": return tx.practiceOrganizationBlock.deleteMany({ where });
    case "template": return tx.practiceOrganizationTemplate.deleteMany({ where });
    case "rule": return tx.practiceOrganizationRule.deleteMany({ where });
  }
}

function jsonReferencesOrganizationEntity(value: unknown, kind: OrganizationFoundationKind, id: string): boolean {
  if (Array.isArray(value)) return value.some((entry) => jsonReferencesOrganizationEntity(entry, kind, id));
  if (!isRecord(value)) return false;
  if (value.kind === kind && value.id === id) return true;
  const fields: Record<OrganizationFoundationKind, string[]> = {
    person: ["personId", "personIds", "assignedPersonId", "suggestedPersonId"],
    area: ["areaId", "areaIds"],
    group: ["groupId", "groupIds", "sourceGroupId"],
    block: ["blockId", "blockIds", "sharedBlockIds"],
    template: ["templateId", "templateIds", "sourceTemplateId"],
    rule: ["ruleId", "ruleIds"],
  };
  if (fields[kind].some((field) => value[field] === id || Array.isArray(value[field]) && value[field].includes(id))) return true;
  if (kind === "person" && value.id === id && typeof value.name === "string" &&
    (typeof value.initials === "string" || typeof value.color === "string")) return true;
  if (kind === "rule" && value.id === id && isRecord(value.definition) && isRecord(value.referenceLabels)) return true;
  return Object.values(value).some((entry) => jsonReferencesOrganizationEntity(entry, kind, id));
}

async function updateTaskProfile(practiceId: string, id: string, body: Record<string, unknown>) {
  const profile = parseTaskProfile(body);
  if (!profile) return invalidInput();
  const person = await prisma.practicePlanningPerson.findFirst({
    where: { id, practice_id: practiceId }, select: { task_profile: true },
  });
  if (!person) return notFound();
  const previous = parseTaskProfile(person.task_profile) ?? emptyTaskProfile();
  const templates = profile.templateIds.length ? await prisma.practiceOrganizationTemplate.findMany({
    where: { practice_id: practiceId, id: { in: profile.templateIds } },
    select: { id: true, title: true, archived_at: true, structure: true },
  }) : [];
  const basisGroupIds = [...new Set([...profile.groupIds, ...templates.flatMap((template) =>
    validateTemplateStructure(template.structure)?.groups.map((group) => group.groupId) ?? [])])];
  const groups = basisGroupIds.length ? await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: basisGroupIds } },
    select: { id: true, name: true, archived_at: true, content_refs: true },
  }) : [];
  const newlySelectedTemplates = templates.filter((template) => !previous.templateIds.includes(template.id));
  const newTemplateReferencesAreActive = (await Promise.all(newlySelectedTemplates.map(async (template) => {
    const structure = validateTemplateStructure(template.structure);
    return Boolean(structure && await hasTemplateReferences(practiceId, structure));
  }))).every(Boolean);
  if (profile.groupIds.some((groupId) => !groups.some((group) => group.id === groupId &&
    (!group.archived_at || previous.groupIds.includes(groupId)))) ||
    profile.templateIds.some((templateId) => !templates.some((template) => template.id === templateId &&
      (!template.archived_at || previous.templateIds.includes(templateId)) && validateTemplateStructure(template.structure))) || !newTemplateReferencesAreActive) {
    return invalidReferences();
  }

  const standards = collectTaskStandards(profile, groups, templates);
  const newConfirmed = profile.confirmed.filter((confirmation) => !previous.confirmed.some((entry) => sameConfirmation(entry, confirmation)));
  const newExcluded = profile.excluded.filter((ref) => !previous.excluded.some((entry) => contentKey(entry) === contentKey(ref)));
  const newAdded = profile.added.filter((ref) => !previous.added.some((entry) => contentKey(entry) === contentKey(ref)));
  for (const confirmation of newConfirmed) {
    const standard = standards.get(contentKey(confirmation.ref));
    if (!standard || !sameConfirmation(confirmation, confirmTaskStandard(standard))) {
      return NextResponse.json({ ok: false, error: "Die Standardgrundlagen haben sich geändert. Bitte die Seite neu laden und die Aufgaben erneut prüfen." }, { status: 409 });
    }
  }
  if (newExcluded.some((ref) => !standards.has(contentKey(ref)) &&
    !previous.confirmed.some((entry) => contentKey(entry.ref) === contentKey(ref)))) return invalidReferences();
  const newRefs = [...newConfirmed.map(({ ref }) => ref), ...newAdded];
  const items = new Map((newRefs.length ? await readOrganizationLibrary(practiceId, newRefs) : []).map((item) => [contentKey(item), item]));
  if (newRefs.some((ref) => !items.get(contentKey(ref))?.selectable)) {
    return invalidReferences();
  }
  const result = await prisma.practicePlanningPerson.updateMany({
    where: { id, practice_id: practiceId }, data: { task_profile: profile as Prisma.InputJsonValue },
  });
  return result.count ? NextResponse.json({ ok: true }) : notFound();
}

async function updatePerson(practiceId: string, id: string, body: Record<string, unknown>) {
  const name = parseLabel(body.name, 80);
  const sortOrder = parseSortOrder(body.position);
  const color = typeof body.color === "string" && HEX_COLOR.test(body.color) ? body.color : null;
  const areaIds = parseIdList(body.areaIds ?? []);
  const groupIds = parseIdList(body.groupIds ?? []);
  const workTimeFrame = parseWorkTimeFrame(body.workTimeFrame ?? null);
  const archivedAt = body.archived === undefined ? undefined : parseArchivedAt(body.archived);
  if (!name || sortOrder === null || !color || !areaIds || !groupIds || workTimeFrame === undefined ||
    archivedAt === undefined && body.archived !== undefined) return invalidInput();
  const exists = await prisma.practicePlanningPerson.findFirst({ where: { id, practice_id: practiceId }, select: {
    id: true, archived_at: true,
    area_memberships: { select: { area_id: true } }, group_memberships: { select: { group_id: true } },
  } });
  if (!exists) return notFound();
  const previousAreaIds = exists.area_memberships.map(({ area_id }) => area_id);
  const previousGroupIds = exists.group_memberships.map(({ group_id }) => group_id);
  if (exists.archived_at && (!sameIds(areaIds, previousAreaIds) || !sameIds(groupIds, previousGroupIds))) return invalidReferences();
  if (!(await hasAreas(practiceId, areaIds, previousAreaIds)) || !(await hasGroups(practiceId, groupIds, previousGroupIds))) return invalidReferences();

  await prisma.$transaction(async (tx) => {
    await tx.practicePlanningPerson.updateMany({
      where: { id, practice_id: practiceId },
      data: { name, initials: getInitials(name), color, position: sortOrder,
        ...(archivedAt === undefined ? {} : { archived_at: archivedAt }),
        ...(body.workTimeFrame === undefined ? {} : { work_time_frame: workTimeFrame ?? Prisma.DbNull }) },
    });
    await tx.practicePlanningPersonArea.deleteMany({ where: { practice_id: practiceId, person_id: id } });
    await tx.practicePlanningPersonGroup.deleteMany({ where: { practice_id: practiceId, person_id: id } });
    if (areaIds.length) await tx.practicePlanningPersonArea.createMany({ data: areaIds.map((area_id) => ({ practice_id: practiceId, person_id: id, area_id })) });
    if (groupIds.length) await tx.practicePlanningPersonGroup.createMany({ data: groupIds.map((group_id) => ({ practice_id: practiceId, person_id: id, group_id })) });
  });
  return NextResponse.json({ ok: true });
}

async function updateGroup(practiceId: string, id: string, body: Record<string, unknown>) {
  const name = parseLabel(body.name);
  const sortOrder = parseSortOrder(body.sortOrder);
  const areaIds = parseIdList(body.areaIds ?? []);
  const personIds = parseIdList(body.personIds ?? []);
  const window = parseTimeWindow(body.startTime ?? null, body.endTime ?? null);
  const archivedAt = parseArchivedAt(body.archived);
  if (!name || sortOrder === null || !areaIds || !personIds || window === undefined || archivedAt === undefined) return invalidInput();
  const exists = await prisma.practiceOrganizationGroup.findFirst({ where: { id, practice_id: practiceId }, select: {
    content_refs: true, replacement_rules: true, task_timings: true,
    area_memberships: { select: { area_id: true } }, person_memberships: { select: { person_id: true } },
  } });
  if (!exists) return notFound();
  const previousAreaIds = exists.area_memberships.map(({ area_id }) => area_id);
  const previousPersonIds = exists.person_memberships.map(({ person_id }) => person_id);
  if (!(await hasAreas(practiceId, areaIds, previousAreaIds)) || !(await hasPeople(practiceId, personIds, previousPersonIds))) return invalidReferences();
  const previousContent = parseContentRefs(exists.content_refs) ?? [];
  const content = body.content === undefined ? undefined : parseContentRefs(body.content);
  const previousReplacements = parseReplacements(exists.replacement_rules) ?? [];
  const replacements = body.replacements === undefined ? previousReplacements : parseReplacements(body.replacements);
  const retained = (parseTaskTimingAssignments(exists.task_timings, previousContent) ?? []).filter(({ ref }) => (content ?? previousContent).some((item) => contentKey(item) === contentKey(ref)));
  const taskTimings = parseTaskTimingAssignments(body.taskTimings === undefined ? retained : body.taskTimings, content ?? previousContent);
  if (content === null || !replacements || !taskTimings || replacements.some(({ task }) => task &&
    !(content ?? previousContent).some((ref) => contentKey(ref) === contentKey(task)))) return invalidInput();
  if (!(await validateReplacementReferences(practiceId, replacements, previousReplacements))) return invalidReferences();
  if (content && !(await canAddOrganizationContent(practiceId, content, previousContent))) return invalidReferences();

  await prisma.$transaction(async (tx) => {
    await tx.practiceOrganizationGroup.updateMany({
      where: { id, practice_id: practiceId },
      data: {
        name,
        sort_order: sortOrder,
        start_minute_of_day: window?.startMinuteOfDay ?? null,
        end_minute_of_day: window?.endMinuteOfDay ?? null,
        archived_at: archivedAt,
        ...(content ? { content_refs: content } : {}),
        ...(content || body.taskTimings !== undefined ? { task_timings: taskTimings } : {}),
        ...(body.replacements !== undefined ? { replacement_rules: replacements } : {}),
      },
    });
    await tx.practiceOrganizationGroupArea.deleteMany({ where: { practice_id: practiceId, group_id: id } });
    await tx.practicePlanningPersonGroup.deleteMany({ where: { practice_id: practiceId, group_id: id } });
    if (areaIds.length) await tx.practiceOrganizationGroupArea.createMany({ data: areaIds.map((area_id) => ({ practice_id: practiceId, group_id: id, area_id })) });
    if (personIds.length) await tx.practicePlanningPersonGroup.createMany({ data: personIds.map((person_id) => ({ practice_id: practiceId, group_id: id, person_id })) });
  });
  return NextResponse.json({ ok: true });
}

async function updateTemplate(practiceId: string, id: string, body: Record<string, unknown>) {
  const title = parseLabel(body.title);
  const description = parseDescription(body.description);
  const sortOrder = parseSortOrder(body.sortOrder);
  const structure = validateTemplateStructure(body.structure);
  const archivedAt = parseArchivedAt(body.archived);
  if (!title || description === undefined || sortOrder === null || !structure || archivedAt === undefined) return invalidInput();
  const exists = await prisma.practiceOrganizationTemplate.findFirst({ where: { id, practice_id: practiceId }, select: { structure: true } });
  if (!exists) return notFound();
  const previousStructure = validateTemplateStructure(exists.structure);
  if (!(await hasTemplateReferences(practiceId, structure, previousStructure))) return invalidReferences();
  if (!(await validateReplacementReferences(practiceId, templateReplacements(structure),
    templateReplacements(previousStructure)))) return invalidReferences();
  if (!(await validateTemplateContent(practiceId, structure, previousStructure))) return invalidReferences();

  await prisma.$transaction(async (tx) => {
    await tx.practiceOrganizationTemplate.updateMany({
      where: { id, practice_id: practiceId },
      data: { title, description, sort_order: sortOrder, structure: structure as Prisma.InputJsonValue, archived_at: archivedAt },
    });
    await tx.practiceOrganizationTemplateGroup.deleteMany({ where: { practice_id: practiceId, template_id: id } });
    if (structure.groups.length) {
      await tx.practiceOrganizationTemplateGroup.createMany({
        data: structure.groups.map((group) => ({ practice_id: practiceId, template_id: id, group_id: group.groupId, sort_order: group.sortOrder })),
      });
    }
  });
  return NextResponse.json({ ok: true });
}

async function hasAreas(practiceId: string, ids: string[], retainedIds: string[] = []) {
  if (!ids.length) return true;
  const rows = await prisma.practicePlanningArea.findMany({
    where: { practice_id: practiceId, id: { in: ids }, ...(retainedIds.length
      ? { OR: [{ archived_at: null }, { id: { in: retainedIds } }] }
      : { archived_at: null }) },
    select: { id: true, archived_at: true },
  });
  return rows.length === ids.length && rows.every((row) => !row.archived_at || retainedIds.includes(row.id));
}

async function hasGroups(practiceId: string, ids: string[], retainedIds: string[] = []) {
  if (!ids.length) return true;
  const rows = await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: ids }, ...(retainedIds.length
      ? { OR: [{ archived_at: null }, { id: { in: retainedIds } }] }
      : { archived_at: null }) },
    select: { id: true, archived_at: true },
  });
  return rows.length === ids.length && rows.every((row) => !row.archived_at || retainedIds.includes(row.id));
}

async function hasPeople(practiceId: string, ids: string[], retainedIds: string[] = []) {
  if (!ids.length) return true;
  const rows = await prisma.practicePlanningPerson.findMany({
    where: { practice_id: practiceId, id: { in: ids }, ...(retainedIds.length
      ? { OR: [{ archived_at: null }, { id: { in: retainedIds } }] }
      : { archived_at: null }) },
    select: { id: true, archived_at: true },
  });
  return rows.length === ids.length && rows.every((row) => !row.archived_at || retainedIds.includes(row.id));
}

async function hasTemplateReferences(practiceId: string, structure: OrganizationTemplateStructure, previous: OrganizationTemplateStructure | null = null) {
  const groupIds = structure.groups.map((group) => group.groupId);
  const blockIds = [...new Set(structure.groups.flatMap((group) => [
    ...group.sharedBlockIds,
    ...group.functions.flatMap((slot) => slot.blockIds),
  ]).concat(structure.ungroupedFunctions.flatMap((slot) => slot.blockIds)))];
  const personIds = [...new Set([...structure.groups.flatMap((group) => group.functions), ...structure.ungroupedFunctions]
    .flatMap((slot) => [slot.suggestedPersonId, slot.assignedPersonId].filter((id): id is string => Boolean(id))))];
  const retainedGroupIds = previous?.groups.map((group) => group.groupId) ?? [];
  const blockReferences = structure.groups.flatMap((group) => [
    ...group.sharedBlockIds.map((id) => ({ id, key: `shared:${group.groupId}:${id}` })),
    ...group.functions.flatMap((slot) => slot.blockIds.map((id) => ({ id, key: `function:${slot.id}:${id}` }))),
  ]).concat(structure.ungroupedFunctions.flatMap((slot) => slot.blockIds.map((id) => ({ id, key: `function:${slot.id}:${id}` }))));
  const personReferences = [...structure.groups.flatMap((group) => group.functions), ...structure.ungroupedFunctions]
    .flatMap((slot) => [
      ...(slot.suggestedPersonId ? [{ id: slot.suggestedPersonId, key: `suggested:${slot.id}:${slot.suggestedPersonId}` }] : []),
      ...(slot.assignedPersonId ? [{ id: slot.assignedPersonId, key: `assigned:${slot.id}:${slot.assignedPersonId}` }] : []),
    ]);
  const retainedBlockKeys = new Set(previous ? previous.groups.flatMap((group) => [
    ...group.sharedBlockIds.map((id) => `shared:${group.groupId}:${id}`),
    ...group.functions.flatMap((slot) => slot.blockIds.map((id) => `function:${slot.id}:${id}`)),
  ]).concat(previous.ungroupedFunctions.flatMap((slot) => slot.blockIds.map((id) => `function:${slot.id}:${id}`))) : []);
  const retainedPersonKeys = new Set(previous ? [...previous.groups.flatMap((group) => group.functions), ...previous.ungroupedFunctions]
    .flatMap((slot) => [
      ...(slot.suggestedPersonId ? [`suggested:${slot.id}:${slot.suggestedPersonId}`] : []),
      ...(slot.assignedPersonId ? [`assigned:${slot.id}:${slot.assignedPersonId}`] : []),
    ]) : []);
  const [groups, blocks, people] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds } }, select: { id: true, archived_at: true } }) : [],
    blockIds.length ? prisma.practiceOrganizationBlock.findMany({ where: { practice_id: practiceId, id: { in: blockIds } }, select: { id: true, archived_at: true } }) : [],
    personIds.length ? prisma.practicePlanningPerson.findMany({ where: { practice_id: practiceId, id: { in: personIds } }, select: { id: true, archived_at: true } }) : [],
  ]);
  return groups.length === groupIds.length && groups.every((group) => !group.archived_at || retainedGroupIds.includes(group.id)) &&
    blocks.length === blockIds.length && blocks.every((block) => !block.archived_at ||
      blockReferences.filter((reference) => reference.id === block.id).every((reference) => retainedBlockKeys.has(reference.key))) &&
    people.length === personIds.length && people.every((person) => !person.archived_at ||
      personReferences.filter((reference) => reference.id === person.id).every((reference) => retainedPersonKeys.has(reference.key)));
}

function sameIds(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function templateSuggestsPerson(value: unknown, personId: string): boolean {
  const structure = validateTemplateStructure(value);
  return Boolean(structure && [...structure.groups.flatMap((group) => group.functions), ...structure.ungroupedFunctions]
    .some((slot) => slot.suggestedPersonId === personId || slot.assignedPersonId === personId));
}

function cloneTemplateStructure(structure: OrganizationTemplateStructure): OrganizationTemplateStructure {
  const cloneFunctions = (functions: OrganizationFunctionSlot[]) => functions.map((slot) => ({ ...slot, id: randomUUID() }));
  return {
    version: structure.version,
    ...(structure.standardWeekdays ? { standardWeekdays: [...structure.standardWeekdays] } : {}),
    groups: structure.groups.map((group) => ({ ...group, functions: cloneFunctions(group.functions) })),
    ungroupedFunctions: cloneFunctions(structure.ungroupedFunctions),
  };
}

function parseDescription(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= 2000 ? value.trim() : undefined;
}

function parseArchivedAt(value: unknown): Date | null | undefined {
  if (value === undefined || value === null) return null;
  return value === true ? new Date() : value === false ? null : undefined;
}

function copyName(value: string): string {
  return `Kopie von ${value}`.slice(0, 100);
}

function getInitials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function invalidInput() {
  return NextResponse.json({ ok: false, error: "Eingaben sind ungültig oder unvollständig." }, { status: 422 });
}

function invalidReferences() {
  return NextResponse.json({ ok: false, error: "Eine Zuordnung gehört nicht zu dieser Praxis oder ist archiviert." }, { status: 422 });
}

function notFound() {
  return NextResponse.json({ ok: false, error: "Eintrag nicht gefunden." }, { status: 404 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
