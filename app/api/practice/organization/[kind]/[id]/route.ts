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
  if (!definition || typeof body.isActive !== "boolean") return invalidInput();
  const existing = await prisma.practiceOrganizationRule.findFirst({
    where: { id, practice_id: practiceId }, select: { definition: true, is_active: true },
  });
  if (!existing) return notFound();
  const previousDefinition = parseOrganizationRuleDefinition(existing.definition);
  const requiresAllSelectable = !existing.is_active && body.isActive;
  if (!(await validateOrganizationRuleReferences(practiceId, definition, previousDefinition, requiresAllSelectable))) return invalidReferences();
  const result = await prisma.practiceOrganizationRule.updateMany({
    where: { id, practice_id: practiceId },
    data: { definition: definition as Prisma.InputJsonValue, is_active: body.isActive },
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
  if (kind === "group") return await deleteArchivedOrganizationGroup(practiceId, id);
  if (kind !== "person") {
    return NextResponse.json({ ok: false, error: "Stammdaten bitte archivieren statt löschen." }, { status: 409 });
  }

  try {
    const person = await prisma.practicePlanningPerson.findFirst({ where: { id, practice_id: practiceId }, select: { id: true } });
    if (!person) return notFound();
    const [resourceMappings, legacySelections, templates] = await Promise.all([
      prisma.practicePlanningResourceMapping.count({ where: { practice_id: practiceId, person_id: id } }),
      prisma.googleCalendarSelection.count({ where: { practice_id: practiceId, person_id: id } }),
      prisma.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
    ]);
    if (resourceMappings || legacySelections || templates.some((template) => templateSuggestsPerson(template.structure, id))) {
      return NextResponse.json({ ok: false, error: "Planperson wird noch in einer Kalenderzuordnung oder Vorlage verwendet." }, { status: 409 });
    }
    await prisma.practicePlanningPerson.deleteMany({ where: { id, practice_id: practiceId } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Planperson konnte nicht entfernt werden." }, { status: 503 });
  }
}

async function deleteArchivedOrganizationGroup(practiceId: string, id: string) {
  try {
    const result = await prisma.$transaction(async (tx) => {
      const group = await tx.practiceOrganizationGroup.findFirst({
        where: { id, practice_id: practiceId }, select: { id: true, archived_at: true },
      });
      if (!group) return { kind: "not-found" as const };
      if (!group.archived_at) return { kind: "not-archived" as const };

      const [personMemberships, areaMemberships, templatePlacements, templates, people, rules, otherGroups, plans] = await Promise.all([
        tx.practicePlanningPersonGroup.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationGroupArea.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationTemplateGroup.count({ where: { practice_id: practiceId, group_id: id } }),
        tx.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId }, select: { structure: true } }),
        tx.practicePlanningPerson.findMany({ where: { practice_id: practiceId }, select: { task_profile: true } }),
        tx.practiceOrganizationRule.findMany({ where: { practice_id: practiceId }, select: { definition: true } }),
        tx.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { not: id } }, select: { replacement_rules: true } }),
        tx.practiceOrganizationPlan.findMany({ where: { practice_id: practiceId }, select: { snapshot: true } }),
      ]);
      const dependencies = [
        personMemberships > 0 && "Planpersonen-Zuordnungen",
        areaMemberships > 0 && "Bereichszuordnungen",
        (templatePlacements > 0 || templates.some(({ structure }) => jsonReferencesGroup(structure, id))) && "Organisationsvorlagen",
        people.some(({ task_profile }) => jsonReferencesGroup(task_profile, id)) && "Aufgabenprofile",
        rules.some(({ definition }) => jsonReferencesGroup(definition, id)) && "Organisationsregeln",
        otherGroups.some(({ replacement_rules }) => jsonReferencesGroup(replacement_rules, id)) && "Ersatzregeln anderer Gruppen",
        plans.some(({ snapshot }) => jsonReferencesGroup(snapshot, id)) && "gespeicherte Organisationspläne",
      ].filter((dependency): dependency is string => Boolean(dependency));

      if (dependencies.length) return { kind: "blocked" as const, dependencies };
      const deleted = await tx.practiceOrganizationGroup.deleteMany({
        where: { id, practice_id: practiceId, archived_at: { not: null } },
      });
      return deleted.count ? { kind: "deleted" as const } : { kind: "not-archived" as const };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result.kind === "not-found") return notFound();
    if (result.kind === "not-archived") {
      return NextResponse.json({ ok: false, error: "Nur archivierte Organisationsgruppen können endgültig gelöscht werden." }, { status: 409 });
    }
    if (result.kind === "blocked") {
      return NextResponse.json({
        ok: false,
        error: `Die Gruppe wird noch verwendet (${result.dependencies.join(", ")}). Entfernen Sie zuerst diese Zuordnungen oder Verweise; gespeicherte Plansnapshots bleiben unverändert.`,
      }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "Organisationsgruppe konnte nicht endgültig gelöscht werden." }, { status: 503 });
  }
}

function jsonReferencesGroup(value: unknown, groupId: string): boolean {
  if (Array.isArray(value)) return value.some((entry) => jsonReferencesGroup(entry, groupId));
  if (!isRecord(value)) return false;
  if (value.groupId === groupId || value.sourceGroupId === groupId ||
    (Array.isArray(value.groupIds) && value.groupIds.includes(groupId)) ||
    (value.kind === "group" && value.id === groupId)) return true;
  return Object.values(value).some((entry) => jsonReferencesGroup(entry, groupId));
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
  if (profile.groupIds.some((groupId) => !groups.some((group) => group.id === groupId &&
    (!group.archived_at || previous.groupIds.includes(groupId)))) ||
    profile.templateIds.some((templateId) => !templates.some((template) => template.id === templateId &&
      (!template.archived_at || previous.templateIds.includes(templateId)) && validateTemplateStructure(template.structure)))) {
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
  if (!name || sortOrder === null || !color || !areaIds || !groupIds || workTimeFrame === undefined) return invalidInput();
  if (!(await hasAreas(practiceId, areaIds, true)) || !(await hasGroups(practiceId, groupIds, true))) return invalidReferences();
  const exists = await prisma.practicePlanningPerson.findFirst({ where: { id, practice_id: practiceId }, select: { id: true } });
  if (!exists) return notFound();

  await prisma.$transaction(async (tx) => {
    await tx.practicePlanningPerson.updateMany({
      where: { id, practice_id: practiceId },
      data: { name, initials: getInitials(name), color, position: sortOrder,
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
  if (!(await hasAreas(practiceId, areaIds, true)) || !(await hasPeople(practiceId, personIds))) return invalidReferences();
  const exists = await prisma.practiceOrganizationGroup.findFirst({ where: { id, practice_id: practiceId }, select: { content_refs: true, replacement_rules: true, task_timings: true } });
  if (!exists) return notFound();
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
  if (!(await hasTemplateReferences(practiceId, structure))) return invalidReferences();
  const exists = await prisma.practiceOrganizationTemplate.findFirst({ where: { id, practice_id: practiceId }, select: { structure: true } });
  if (!exists) return notFound();
  if (!(await validateReplacementReferences(practiceId, templateReplacements(structure),
    templateReplacements(validateTemplateStructure(exists.structure))))) return invalidReferences();
  if (!(await validateTemplateContent(practiceId, structure, validateTemplateStructure(exists.structure)))) return invalidReferences();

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

async function hasAreas(practiceId: string, ids: string[], includeArchived = false) {
  if (!ids.length) return true;
  const rows = await prisma.practicePlanningArea.findMany({
    where: { practice_id: practiceId, id: { in: ids }, ...(includeArchived ? {} : { archived_at: null }) },
    select: { id: true },
  });
  return rows.length === ids.length;
}

async function hasGroups(practiceId: string, ids: string[], includeArchived = false) {
  if (!ids.length) return true;
  const rows = await prisma.practiceOrganizationGroup.findMany({
    where: { practice_id: practiceId, id: { in: ids }, ...(includeArchived ? {} : { archived_at: null }) },
    select: { id: true },
  });
  return rows.length === ids.length;
}

async function hasPeople(practiceId: string, ids: string[]) {
  if (!ids.length) return true;
  const rows = await prisma.practicePlanningPerson.findMany({ where: { practice_id: practiceId, id: { in: ids } }, select: { id: true } });
  return rows.length === ids.length;
}

async function hasTemplateReferences(practiceId: string, structure: OrganizationTemplateStructure) {
  const groupIds = structure.groups.map((group) => group.groupId);
  const blockIds = [...new Set(structure.groups.flatMap((group) => [
    ...group.sharedBlockIds,
    ...group.functions.flatMap((slot) => slot.blockIds),
  ]).concat(structure.ungroupedFunctions.flatMap((slot) => slot.blockIds)))];
  const personIds = [...new Set([...structure.groups.flatMap((group) => group.functions), ...structure.ungroupedFunctions]
    .flatMap((slot) => [slot.suggestedPersonId, slot.assignedPersonId].filter((id): id is string => Boolean(id))))];
  const [groups, blocks, people] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds } }, select: { id: true } }) : [],
    blockIds.length ? prisma.practiceOrganizationBlock.findMany({ where: { practice_id: practiceId, id: { in: blockIds } }, select: { id: true } }) : [],
    hasPeople(practiceId, personIds),
  ]);
  return groups.length === groupIds.length && blocks.length === blockIds.length && people;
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
