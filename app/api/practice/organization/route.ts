import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePracticeOrganizationOwner } from "@/lib/practiceOrganization/access";
import { parseTaskProfile } from "@/lib/practiceOrganization/taskProfile";
import { templateReplacements, validateReplacementReferences } from "@/lib/practiceOrganization/replacements";
import { readPackageTaskTargets } from "@/lib/practiceOrganization/library";
import { contentKey, isOrganizationContentRef, parseOrganizationRuleDefinition, parseReplacements, parseTaskTimingAssignments, replacementActions } from "@/lib/practiceOrganization/validation";
import { canAddOrganizationContent, readOrganizationLibrary, templateContentRefs, validatePackageProfile, validateTemplateContent } from "@/lib/practiceOrganization/library";
import {
  parseContentRefs,
  parseIdList,
  parseLabel,
  parseSortOrder,
  parseTimeWindow,
  parseWorkTimeFrame,
  validateTemplateStructure,
  validateTemplateTaskSelections,
} from "@/lib/practiceOrganization/validation";

const PERSON_COLORS = ["#246b8e", "#28766d", "#a65351", "#66558a", "#8a641e", "#496f3a", "#a14f76", "#526779"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export async function GET(request: NextRequest) {
  const auth = await requirePracticeOrganizationOwner(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;

  try {
    const [people, areas, groups, templates, rules] = await Promise.all([
      prisma.practicePlanningPerson.findMany({
        where: { practice_id: practiceId },
        orderBy: [{ position: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          initials: true,
          color: true,
          position: true,
          archived_at: true,
          task_profile: true,
          work_time_frame: true,
          area_memberships: true,
          group_memberships: true,
        },
      }),
      prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId }, orderBy: [{ sort_order: "asc" }, { name: "asc" }] }),
      prisma.practiceOrganizationGroup.findMany({
        where: { practice_id: practiceId },
        orderBy: [{ sort_order: "asc" }, { name: "asc" }],
        include: { area_memberships: true, person_memberships: true },
      }),
      prisma.practiceOrganizationTemplate.findMany({
        where: { practice_id: practiceId },
        orderBy: [{ sort_order: "asc" }, { title: "asc" }],
        include: { groups: { orderBy: { sort_order: "asc" }, select: { group_id: true } } },
      }),
      prisma.practiceOrganizationRule.findMany({ where: { practice_id: practiceId }, orderBy: { created_at: "asc" } }),
    ]);

    const profiles = people.map((person) => parseTaskProfile(person.task_profile));
    const parsedRules = rules.map((rule) => ({ ...rule, definition: parseOrganizationRuleDefinition(rule.definition) }));
    const library = await readOrganizationLibrary(practiceId, [
      ...groups.flatMap((group) => parseContentRefs(group.content_refs) ?? []),
      ...groups.flatMap((group) => replacementActions(parseReplacements(group.replacement_rules) ?? [])),
      ...templates.flatMap((template) => replacementActions(templateReplacements(validateTemplateStructure(template.structure)))),
      ...templates.flatMap((template) => templateContentRefs(validateTemplateStructure(template.structure))),
      ...profiles.flatMap((profile) => profile ? [...profile.confirmed.map(({ ref }) => ref), ...profile.excluded, ...profile.added] : []),
      ...parsedRules.flatMap(({ definition }) => definition ? ruleContentRefs(definition) : []),
    ], true);
    return NextResponse.json({
      ok: true,
      library,
      people: people.map((person, index) => ({
        id: person.id,
        name: person.name,
        initials: person.initials,
        color: person.color,
        position: person.position,
        archived_at: person.archived_at,
        taskProfile: profiles[index],
        workTimeFrame: parseWorkTimeFrame(person.work_time_frame) ?? null,
        areaIds: person.area_memberships.map((membership) => membership.area_id),
        groupIds: person.group_memberships.map((membership) => membership.group_id),
      })),
      areas,
      groups: groups.map((group) => ({
        ...group,
        areaIds: group.area_memberships.map((membership) => membership.area_id),
        personIds: group.person_memberships.map((membership) => membership.person_id),
        area_memberships: undefined,
        person_memberships: undefined,
      })),
      templates: templates.map((template) => ({
        ...template,
        groupIds: template.groups.map((membership) => membership.group_id),
        groups: undefined,
      })),
      rules: parsedRules,
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Organisationsgrundlagen konnten nicht geladen werden." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requirePracticeOrganizationOwner(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || typeof body.kind !== "string") {
    return NextResponse.json({ ok: false, error: "Ungültige Organisationsdaten." }, { status: 400 });
  }

  try {
    switch (body.kind) {
      case "person": {
        const name = parseLabel(body.name, 80);
        const areaIds = parseIdList(body.areaIds ?? []);
        const groupIds = parseIdList(body.groupIds ?? []);
        const workTimeFrame = parseWorkTimeFrame(body.workTimeFrame ?? null);
        const profile = parseTaskProfile(body.taskProfile);
        if (!name || !areaIds || !groupIds || workTimeFrame === undefined) return invalidInput();
        if (body.taskProfile !== undefined && (!profile || !await validatePackageProfile(practiceId, profile))) return invalidReferences();
        if (!(await hasAreas(practiceId, areaIds)) || !(await hasGroups(practiceId, groupIds))) return invalidReferences();
        const position = await prisma.practicePlanningPerson.count({ where: { practice_id: practiceId } });
        const person = await prisma.$transaction(async (tx) => {
          const created = await tx.practicePlanningPerson.create({
            data: {
              practice_id: practiceId,
              name,
              initials: getInitials(name),
              color: PERSON_COLORS[position % PERSON_COLORS.length],
              position,
              ...(profile ? { task_profile: profile as Prisma.InputJsonValue } : {}),
              ...(workTimeFrame ? { work_time_frame: workTimeFrame } : {}),
            },
          });
          if (areaIds.length) await tx.practicePlanningPersonArea.createMany({ data: areaIds.map((area_id) => ({ practice_id: practiceId, person_id: created.id, area_id })) });
          if (groupIds.length) await tx.practicePlanningPersonGroup.createMany({ data: groupIds.map((group_id) => ({ practice_id: practiceId, person_id: created.id, group_id })) });
          return created;
        });
        return NextResponse.json({ ok: true, person }, { status: 201 });
      }
      case "area": {
        const name = parseLabel(body.name);
        const sortOrder = parseSortOrder(body.sortOrder ?? 0);
        if (!name || sortOrder === null) return invalidInput();
        const area = await prisma.practicePlanningArea.create({ data: { practice_id: practiceId, name, sort_order: sortOrder } });
        return NextResponse.json({ ok: true, area }, { status: 201 });
      }
      case "group": {
        const name = parseLabel(body.name);
        const sortOrder = parseSortOrder(body.sortOrder ?? 0);
        const areaIds = parseIdList(body.areaIds ?? []);
        const personIds = parseIdList(body.personIds ?? []);
        const content = parseContentRefs(body.content ?? []);
        const replacements = parseReplacements(body.replacements ?? []);
        const targets = content && (body.taskTimings !== undefined || replacements?.some(({ task }) => task?.stepId) ? await readPackageTaskTargets(practiceId, content) : content);
        const taskTimings = targets && parseTaskTimingAssignments(body.taskTimings ?? [], targets);
        const window = parseTimeWindow(body.startTime ?? null, body.endTime ?? null);
        if (!name || sortOrder === null || !areaIds || !personIds || !content || content.some((ref) => ref.stepId) || !targets || !replacements || !taskTimings || window === undefined ||
          replacements.some(({ task }) => task && !targets.some((ref) => contentKey(ref) === contentKey(task)))) return invalidInput();
        if (!(await validateReplacementReferences(practiceId, replacements))) return invalidReferences();
        if (!(await hasAreas(practiceId, areaIds)) || !(await hasPeople(practiceId, personIds)) || !(await canAddOrganizationContent(practiceId, content))) return invalidReferences();
        const group = await prisma.$transaction(async (tx) => {
          const created = await tx.practiceOrganizationGroup.create({
            data: {
              practice_id: practiceId,
              name,
              sort_order: sortOrder,
              start_minute_of_day: window?.startMinuteOfDay ?? null,
              end_minute_of_day: window?.endMinuteOfDay ?? null,
              content_refs: content,
              ...(taskTimings.length ? { task_timings: taskTimings } : {}),
              ...(replacements.length ? { replacement_rules: replacements } : {}),
            },
          });
          if (areaIds.length) await tx.practiceOrganizationGroupArea.createMany({ data: areaIds.map((area_id) => ({ practice_id: practiceId, group_id: created.id, area_id })) });
          if (personIds.length) await tx.practicePlanningPersonGroup.createMany({ data: personIds.map((person_id) => ({ practice_id: practiceId, group_id: created.id, person_id })) });
          return created;
        });
        return NextResponse.json({ ok: true, group }, { status: 201 });
      }
      case "template": {
        const title = parseLabel(body.title);
        const description = parseDescription(body.description);
        const sortOrder = parseSortOrder(body.sortOrder ?? 0);
        const structure = validateTemplateStructure(body.structure);
        if (!title || description === undefined || sortOrder === null || !structure) return invalidInput();
        if (!(await validateReplacementReferences(practiceId, templateReplacements(structure)))) return invalidReferences();
        if (!validateTemplateContent(structure) || !(await hasTemplateReferences(practiceId, structure))) return invalidReferences();
        const template = await prisma.$transaction(async (tx) => {
          const created = await tx.practiceOrganizationTemplate.create({
            data: { practice_id: practiceId, title, description, sort_order: sortOrder, structure: structure as Prisma.InputJsonValue },
          });
          if (structure.groups.length) {
            await tx.practiceOrganizationTemplateGroup.createMany({
              data: structure.groups.map((placement) => ({ practice_id: practiceId, template_id: created.id, group_id: placement.groupId, sort_order: placement.sortOrder })),
            });
          }
          return created;
        });
        return NextResponse.json({ ok: true, template }, { status: 201 });
      }
      case "rule": {
        const definition = parseOrganizationRuleDefinition(body.definition);
        const isActive = body.isActive === undefined ? true : body.isActive;
        if (!definition || typeof isActive !== "boolean") return invalidInput();
        if (!(await hasOrganizationRuleReferences(practiceId, definition))) return invalidReferences();
        const rule = await prisma.practiceOrganizationRule.create({
          data: { practice_id: practiceId, definition: definition as Prisma.InputJsonValue, is_active: isActive },
        });
        return NextResponse.json({ ok: true, rule }, { status: 201 });
      }
      default:
        return NextResponse.json({ ok: false, error: "Unbekannte Organisationsart." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ ok: false, error: "Organisationsdaten konnten nicht gespeichert werden." }, { status: 503 });
  }
}

async function hasAreas(practiceId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const found = await prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, id: { in: ids }, archived_at: null }, select: { id: true } });
  return found.length === ids.length;
}

async function hasGroups(practiceId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const found = await prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: ids }, archived_at: null }, select: { id: true } });
  return found.length === ids.length;
}

async function hasPeople(practiceId: string, ids: string[]): Promise<boolean> {
  if (!ids.length) return true;
  const found = await prisma.practicePlanningPerson.findMany({ where: { practice_id: practiceId, id: { in: ids }, archived_at: null }, select: { id: true } });
  return found.length === ids.length;
}

async function hasOrganizationRuleReferences(
  practiceId: string,
  definition: NonNullable<ReturnType<typeof parseOrganizationRuleDefinition>>,
): Promise<boolean> {
  const refs = definition.type === "minimum_count"
    ? [definition.trigger, definition.target]
    : definition.scope ? [definition.scope] : [];
  const areaIds = [...new Set(refs.flatMap((ref) => ref.kind === "area" ? [ref.id] : []))];
  const groupIds = [...new Set(refs.flatMap((ref) => ref.kind === "group" ? [ref.id] : []))];
  const contentRefs = refs.filter(isOrganizationContentRef);
  const [areas, groups, library] = await Promise.all([
    areaIds.length ? prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, id: { in: areaIds }, archived_at: null }, select: { id: true } }) : [],
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds }, archived_at: null }, select: { id: true } }) : [],
    contentRefs.length ? readOrganizationLibrary(practiceId, contentRefs, true) : [],
  ]);
  return areas.length === areaIds.length && groups.length === groupIds.length &&
    contentRefs.every((ref) => library.some((item) => contentKey(item) === contentKey(ref) && item.selectable));
}

function ruleContentRefs(definition: NonNullable<ReturnType<typeof parseOrganizationRuleDefinition>>) {
  const refs = definition.type === "minimum_count"
    ? [definition.trigger, definition.target]
    : definition.scope ? [definition.scope] : [];
  return refs.filter(isOrganizationContentRef);
}

async function hasTemplateReferences(practiceId: string, structure: NonNullable<ReturnType<typeof validateTemplateStructure>>): Promise<boolean> {
  const groupIds = structure.groups.map((group) => group.groupId);
  const blockIds = [...new Set(structure.groups.flatMap((group) => [
    ...group.sharedBlockIds,
    ...group.functions.flatMap((slot) => slot.blockIds),
  ]).concat(structure.ungroupedFunctions.flatMap((slot) => slot.blockIds)))];
  const personIds = [...new Set([...structure.groups.flatMap((group) => group.functions), ...structure.ungroupedFunctions]
    .flatMap((slot) => [slot.suggestedPersonId, slot.assignedPersonId].filter((id): id is string => Boolean(id))))];
  const [groups, blocks, people] = await Promise.all([
    groupIds.length ? prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId, id: { in: groupIds }, archived_at: null }, select: { id: true, content_refs: true } }) : [],
    blockIds.length ? prisma.practiceOrganizationBlock.findMany({ where: { practice_id: practiceId, id: { in: blockIds }, archived_at: null }, select: { id: true } }) : [],
    hasPeople(practiceId, personIds),
  ]);
  return groups.length === groupIds.length && blocks.length === blockIds.length && people && validateTemplateTaskSelections(structure, groups);
}

function parseDescription(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= 2000 ? value.trim() : undefined;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
