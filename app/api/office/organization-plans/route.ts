import { Prisma, PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentPracticeRole } from "@/lib/authz";
import { addDays, getWeekDateKeys, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";
import { getPlanningDataForRange } from "@/lib/office/planning/data";
import { operationalStaffingSnapshot } from "@/lib/office/planning/impactAnalysis";
import { requireOrganizationPlanAccess } from "@/lib/office/planning/organizationPlanAccess";
import { isOperationalPlanChange, parseBaselineAction, parseNote, parseRange, parseTitle, readOperationalAssignmentWork, readTemplate } from "@/lib/office/planning/organizationPlanApi";
import { captureOrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanBaseline";
import { buildOrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanBuilder";
import { readPlanTaskProfiles } from "@/lib/office/planning/organizationPlanProfiles";
import { readOrganizationPlanRuleSnapshots } from "@/lib/office/planning/organizationPlanRuleResolution";
import { createOrganizationPlanAssignmentBaseline, isOrganizationPlanSnapshot, parseOrganizationPlanDraft, parseOrganizationPlanStrategicVariant, validDateKey, type OrganizationPlanDraft } from "@/lib/office/planning/organizationPlanSnapshot";
import { createRegularStaffingSnapshot, isUsableTimeMonkeyWeek, regularStaffingAssignmentInput, timeMonkeyWeekSignature } from "@/lib/office/planning/regularStaffing";
import { readOrganizationLibrary } from "@/lib/practiceOrganization/library";
import { hasLegacyPlanContent } from "@/lib/office/planning/organizationPlanSnapshot";
import { templateReplacements } from "@/lib/practiceOrganization/replacements";
import { contentKey, parseContentRefs, parseReplacements, parseWorkTimeFrame, replacementActions, resolveGroupContent, validateTemplateStructure, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";

export async function GET(request: NextRequest) {
  const auth = await requireOrganizationPlanAccess(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  try {
    if (request.nextUrl.searchParams.get("catalog") === "1") {
      const [people, areas, groups, templates, blocks] = await Promise.all([
        prisma.practicePlanningPerson.findMany({ where: { practice_id: practiceId, archived_at: null }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true, initials: true, color: true, task_profile: true, work_time_frame: true } }),
        prisma.practicePlanningArea.findMany({ where: { practice_id: practiceId, archived_at: null }, orderBy: [{ sort_order: "asc" }, { name: "asc" }], select: { id: true, name: true, sort_order: true } }),
        prisma.practiceOrganizationGroup.findMany({ where: { practice_id: practiceId }, orderBy: [{ sort_order: "asc" }, { name: "asc" }], include: { area_memberships: true, person_memberships: true } }),
        prisma.practiceOrganizationTemplate.findMany({ where: { practice_id: practiceId, archived_at: null }, orderBy: [{ sort_order: "asc" }, { title: "asc" }] }),
        prisma.practiceOrganizationBlock.findMany({ where: { practice_id: practiceId, archived_at: null }, orderBy: [{ sort_order: "asc" }, { title: "asc" }], select: { id: true, title: true, description: true } }),
      ]);
      const structures = templates.map((template) => ({ template, structure: validateTemplateStructure(template.structure) }));
      const refs = [
        ...groups.flatMap((group) => parseContentRefs(group.content_refs) ?? []),
        ...groups.flatMap((group) => replacementActions(parseReplacements(group.replacement_rules) ?? [])),
        ...structures.flatMap(({ structure }) => replacementActions(templateReplacements(structure))),
        ...structures.flatMap(({ structure }) => structure?.groups.flatMap((group) => [
          ...(group.additionalContent ?? []), ...(group.omittedContent ?? []),
          ...group.sharedBlockIds.map((id) => ({ kind: "block" as const, id })),
          ...group.functions.flatMap((fn) => fn.blockIds.map((id) => ({ kind: "block" as const, id }))),
        ]) ?? []),
        ...structures.flatMap(({ structure }) => structure?.ungroupedFunctions.flatMap((fn) => fn.blockIds.map((id) => ({ kind: "block" as const, id }))) ?? []),
      ];
      const library = await readOrganizationLibrary(practiceId, refs, true);
      const [taskProfiles, organizationRules] = await Promise.all([
        readPlanTaskProfiles(practiceId, people),
        readOrganizationPlanRuleSnapshots(practiceId),
      ]);
      const groupById = new Map(groups.map((group) => [group.id, group]));
      const libraryByKey = new Map(library.map((item) => [contentKey(item), item]));
      const templateOptions = structures.flatMap(({ template, structure }) => {
        if (!structure) return [];
        const notices = new Set<string>();
        let missingGroup = false;
        const selectedRefs: OrganizationContentRef[] = [];
        for (const placement of structure.groups) {
          const group = groupById.get(placement.groupId);
          if (!group) {
            missingGroup = true;
            notices.add("Eine zugeordnete Gruppe wurde entfernt und kann nicht übernommen werden.");
          } else {
            if (group.archived_at) notices.add(`Gruppe „${group.name}“ ist archiviert; vor dem Speichern als freie Gruppe übernehmen oder entfernen.`);
            selectedRefs.push(...resolveGroupContent(parseContentRefs(group.content_refs) ?? [], placement));
          }
          selectedRefs.push(...placement.functions.flatMap((fn) => fn.blockIds.map((id) => ({ kind: "block" as const, id }))));
        }
        selectedRefs.push(...structure.ungroupedFunctions.flatMap((fn) => fn.blockIds.map((id) => ({ kind: "block" as const, id }))));
        const hasLegacyContent = selectedRefs.some((ref) => ref.kind !== "process" && ref.kind !== "chain");
        if (hasLegacyContent) notices.add("Diese Vorlage enthält Altaufgaben. In der Organisationsplanung zuerst durch veröffentlichte Arbeitsprozesse ersetzen.");
        for (const ref of selectedRefs) {
          if (ref.kind !== "process" && ref.kind !== "chain") continue;
          const item = libraryByKey.get(contentKey(ref));
          if (!item) notices.add(`Inhalt „${ref.id}“ ist nicht mehr auflösbar; vor dem Speichern manuell entfernen.`);
          else {
            if (item.notices.length) notices.add(`${item.title}: ${item.notices.join("; ")}.`);
            if (!item.availableForPlan) notices.add(`${item.title} ist archiviert oder deaktiviert; vor dem Speichern manuell entfernen.`);
          }
        }
        return [{ id: template.id, title: template.title, description: template.description, structure, selectable: !missingGroup && !hasLegacyContent, notices: [...notices] }];
      });
      const isOwner = getCurrentPracticeRole(auth.account) === PracticeRole.OWNER;
      return NextResponse.json({
        ok: true,
        timeZone: PLANNING_TIME_ZONE,
        canDelete: isOwner,
        people: people.map(({ id, name, initials, color, work_time_frame }) => ({ id, name, initials, color,
          ...(isOwner ? { workTimeFrame: parseWorkTimeFrame(work_time_frame) ?? null } : {}) })),
        taskProfiles,
        organizationRules,
        areas,
        groups: groups.map((group) => ({ ...group, areaIds: group.area_memberships.map((item) => item.area_id), personIds: group.person_memberships.map((item) => item.person_id), area_memberships: undefined, person_memberships: undefined, content_refs: parseContentRefs(group.content_refs) ?? [] })),
        templates: templateOptions,
        unavailableTemplateCount: templates.length - templateOptions.filter((template) => template.selectable).length,
        blocks,
        library,
      });
    }

    const params = request.nextUrl.searchParams;
    const from = params.get("from");
    const until = params.get("until");
    const kind = params.get("kind");
    const archived = params.get("archived") === "true";
    const page = Number(params.get("page") ?? 1);
    const pageSize = Number(params.get("pageSize") ?? 30);
    const isOwner = getCurrentPracticeRole(auth.account) === PracticeRole.OWNER;
    if (kind && !["wish", "staffing", "operational", "variant"].includes(kind)) return invalidInput();
    if (archived && !isOwner) return NextResponse.json({ ok: false, error: "Archivierte Pläne können nur von der Praxisleitung angezeigt werden." }, { status: 403 });
    if (!Number.isInteger(page) || page < 1 || page > 10_000 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) return invalidInput();
    if ((from && !validDateKey(from)) || (until && !validDateKey(until)) || (from && until && until < from)) return invalidInput();
    const tagged = (key: string): Prisma.PracticeOrganizationPlanWhereInput => ({
      snapshot: { path: [key], not: Prisma.JsonNull },
    });
    const kindFilter: Prisma.PracticeOrganizationPlanWhereInput | undefined = kind === "staffing" ? tagged("regularStaffing")
      : kind === "operational" ? tagged("operationalPlan")
        : kind === "variant" ? tagged("strategicVariant")
          : kind === "wish" ? { NOT: [tagged("regularStaffing"), tagged("operationalPlan"), tagged("strategicVariant")] }
            : undefined;
    const rows = await prisma.practiceOrganizationPlan.findMany({
      where: {
        practice_id: practiceId,
        archived_at: archived ? { not: null } : null,
        ...(from ? { end_date: { gte: new Date(`${from}T00:00:00.000Z`) } } : {}),
        ...(until ? { start_date: { lte: new Date(`${until}T00:00:00.000Z`) } } : {}),
        ...(kindFilter ?? {}),
      },
      orderBy: [{ start_date: "desc" }, { updated_at: "desc" }],
      select: { id: true, title: true, start_date: true, end_date: true, source_template_title: true,
        updated_at: true, version: true, archived_at: true, snapshot: true },
      skip: (page - 1) * pageSize,
      take: pageSize + 1,
    });
    const hasMore = rows.length > pageSize;
    const plans = rows.slice(0, pageSize).map(({ snapshot, ...plan }) => ({ ...plan, kind: organizationPlanKind(snapshot) }));
    return NextResponse.json({ ok: true, plans, page, pageSize, hasMore, nextPage: hasMore ? page + 1 : null });
  } catch {
    return unavailable();
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOrganizationPlanAccess(request);
  if (auth.error) return auth.error;
  const practiceId = auth.account.current_practice!.id;
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) return invalidInput();
  if (body.regularStaffingFromId !== undefined) {
    if (getCurrentPracticeRole(auth.account) !== PracticeRole.OWNER) {
      return NextResponse.json({ ok: false, error: "Nur die Praxisleitung kann eine reguläre Personalbesetzung speichern." }, { status: 403 });
    }
    const sourceWishPlanId = typeof body.regularStaffingFromId === "string" ? body.regularStaffingFromId : "";
    const weekStart = typeof body.weekStart === "string" ? body.weekStart : "";
    const expectedSchedule = body.expectedSchedule as Parameters<typeof isUsableTimeMonkeyWeek>[0];
    let staffingError = "Die reguläre Besetzung konnte nicht geprüft werden.";
    const onInvalid = (message: string) => { staffingError = message; };
    if (!sourceWishPlanId) return invalidInput("Bitte wählen Sie zuerst eine gespeicherte Wunschorganisation.");
    if (body.confirmed !== true) return invalidInput("Bitte bestätigen Sie die geladene TimeMonkey-Referenzwoche.");
    if (!validDateKey(weekStart) || !isUsableTimeMonkeyWeek(expectedSchedule)) return invalidInput("Bitte laden Sie eine gültige TimeMonkey-Referenzwoche erneut.");
    const assignments = regularStaffingAssignmentInput(body.assignments, onInvalid);
    if (!assignments) return invalidInput(staffingError);
    const weekDates = getWeekDateKeys(weekStart);
    if (weekDates[0] !== weekStart || expectedSchedule.period.startDate !== weekStart || expectedSchedule.period.endDate !== weekDates[6]) return invalidInput("Die ausgewählte Woche stimmt nicht mit der geladenen TimeMonkey-Referenz überein.");

    try {
      const source = await prisma.practiceOrganizationPlan.findFirst({ where: { id: sourceWishPlanId, practice_id: practiceId } });
      if (!source || !isOrganizationPlanSnapshot(source.snapshot) || source.snapshot.regularStaffing ||
        source.snapshot.operationalPlan || source.snapshot.strategicVariant) return notFound();
      if (hasLegacyPlanContent(source.snapshot)) return legacyCopyNotAllowed();
      const currentSchedule = await getPlanningDataForRange(practiceId, weekStart, weekDates[6]);
      if (!isUsableTimeMonkeyWeek(currentSchedule) || timeMonkeyWeekSignature(currentSchedule) !== timeMonkeyWeekSignature(expectedSchedule)) {
        return NextResponse.json({ ok: false, code: "SCHEDULE_CHANGED", error: "Der TimeMonkey-Abruf hat sich seit der Bestätigung geändert. Bitte laden und prüfen Sie die Woche erneut." }, { status: 409 });
      }
      const functionIds = new Set([
        ...source.snapshot.groups.flatMap((group) => group.functions.map(({ id }) => id)),
        ...source.snapshot.ungroupedFunctions.map(({ id }) => id),
      ]);
      const regularStaffing = createRegularStaffingSnapshot({
        wishPlanId: source.id,
        wishPlanVersion: source.version,
        confirmedBy: auth.account.id,
        schedule: currentSchedule,
        assignments,
        functionIds,
        plan: source.snapshot,
        onInvalid,
      });
      if (!regularStaffing) return invalidInput(staffingError);
      const sourceStart = source.start_date.toISOString().slice(0, 10);
      const offset = (Date.parse(`${weekStart}T00:00:00Z`) - Date.parse(`${sourceStart}T00:00:00Z`)) / 86_400_000;
      const groups = source.snapshot.groups.map((group) => ({ ...group, date: addDays(group.date, offset) }));
      if (groups.some((group) => group.date < weekStart || group.date > weekDates[6])) return invalidInput("Die Wunschorganisation enthält Gruppen, die nicht in die gewählte Referenzwoche passen.");
      const snapshot = { ...source.snapshot, workloadBaseline: null, groups, regularStaffing };
      if (!isOrganizationPlanSnapshot(snapshot)) return invalidInput("Wunschorganisation und TimeMonkey-Referenz ergeben zusammen keinen speicherbaren Planstand.");
      const plan = await prisma.practiceOrganizationPlan.create({ data: {
        practice_id: practiceId,
        title: `Grundbesetzung · ${source.title}`.slice(0, 100),
        start_date: new Date(`${weekStart}T00:00:00.000Z`),
        end_date: new Date(`${weekDates[6]}T00:00:00.000Z`),
        time_zone: currentSchedule.period.timeZone,
        note: source.note,
        source_template_id: source.source_template_id,
        source_template_title: source.source_template_title,
        snapshot: snapshot as Prisma.InputJsonValue,
      } });
      return NextResponse.json({ ok: true, plan }, { status: 201 });
    } catch {
      return unavailable();
    }
  }
  const strategicVariant = body.strategicVariant === undefined ? undefined : parseOrganizationPlanStrategicVariant(body.strategicVariant) ?? undefined;
  if (body.strategicVariant !== undefined && getCurrentPracticeRole(auth.account) !== PracticeRole.OWNER) {
    return NextResponse.json({ ok: false, error: "Strategische Varianten können nur Praxisinhaber speichern." }, { status: 403 });
  }
  if (body.strategicVariant !== undefined && !strategicVariant) return invalidInput();

  try {
    if (body.operationalFromId !== undefined) {
      if (getCurrentPracticeRole(auth.account) !== PracticeRole.USER) {
        return NextResponse.json({ ok: false, error: "Operative Plan-Kopien sind für das Praxisteam vorgesehen." }, { status: 403 });
      }
      if (typeof body.operationalFromId !== "string" || !body.operationalFromId.trim()) return invalidInput();
      const source = await prisma.practiceOrganizationPlan.findFirst({
        where: { id: body.operationalFromId, practice_id: practiceId },
      });
      if (!source || !isOrganizationPlanSnapshot(source.snapshot)) return notFound();
      if (hasLegacyPlanContent(source.snapshot)) return legacyCopyNotAllowed();
      const title = parseTitle(body.title);
      const dates = parseRange(body.startDate, body.endDate);
      const note = parseNote(body.note);
      const draft = parseOrganizationPlanDraft(body.snapshot);
      if (!title || !dates || note === undefined || !draft) return invalidInput();
      const operationalSource = operationalStaffingSnapshot(source.snapshot, source.time_zone);
      if (dates.start.getTime() !== source.start_date.getTime() || dates.end.getTime() !== source.end_date.getTime() ||
        !isOperationalPlanChange(draft, operationalSource)) {
        return NextResponse.json({ ok: false, error: "Nur operative Zuteilungen und vorbereitete Ersatzhandlungen dürfen abweichend gespeichert werden." }, { status: 403 });
      }
      const template = source.source_template_id ? await readTemplate(practiceId, source.source_template_id) : null;
      if (source.source_template_id && !template) return invalidReferences();
      let assignmentBaseline = source.snapshot.operationalPlan?.assignmentBaseline;
      if (!assignmentBaseline && source.snapshot.operationalPlan?.sourcePlanId) {
        const origin = await prisma.practiceOrganizationPlan.findFirst({
          where: { id: source.snapshot.operationalPlan.sourcePlanId, practice_id: practiceId },
        });
        if (origin && isOrganizationPlanSnapshot(origin.snapshot)) assignmentBaseline = origin.snapshot.operationalPlan?.assignmentBaseline
          ?? createOrganizationPlanAssignmentBaseline(operationalStaffingSnapshot(origin.snapshot, origin.time_zone));
      }
      assignmentBaseline ??= createOrganizationPlanAssignmentBaseline(operationalSource);
      let buildError: string | undefined;
      const snapshot = await buildOrganizationPlanSnapshot({
        practiceId,
        onBuildError: (message) => { buildError ??= message; },
        startDate: source.start_date.toISOString().slice(0, 10),
        endDate: source.end_date.toISOString().slice(0, 10),
        timeZone: source.time_zone,
        loadAssignmentWork: () => readOperationalAssignmentWork(practiceId, body.startDate as string, body.endDate as string, source.time_zone),
        draft,
        workloadBaseline: source.snapshot.workloadBaseline,
        previous: operationalSource,
        sourceTemplateId: template?.id,
        operationalPlan: { sourcePlanId: source.snapshot.operationalPlan?.sourcePlanId ?? source.id, assignmentBaseline },
      });
      if (!snapshot) return invalidReferences(buildError);
      const plan = await prisma.practiceOrganizationPlan.create({ data: {
        practice_id: practiceId,
        title,
        start_date: source.start_date,
        end_date: source.end_date,
        time_zone: source.time_zone,
        note,
        source_template_id: source.source_template_id,
        source_template_title: source.source_template_title,
        snapshot: snapshot as Prisma.InputJsonValue,
      } });
      return NextResponse.json({ ok: true, plan }, { status: 201 });
    }

    if (typeof body.copyFromId === "string") {
      const source = await prisma.practiceOrganizationPlan.findFirst({ where: { id: body.copyFromId, practice_id: practiceId } });
      if (!source || !isOrganizationPlanSnapshot(source.snapshot)) return notFound();
      if (source.snapshot.regularStaffing && getCurrentPracticeRole(auth.account) !== PracticeRole.OWNER) {
        return NextResponse.json({ ok: false, error: "Nur die Praxisleitung kann reguläre Personalbesetzungen kopieren." }, { status: 403 });
      }
      if (hasLegacyPlanContent(source.snapshot)) return legacyCopyNotAllowed();
      const sourceStart = source.start_date.toISOString().slice(0, 10);
      const targetRange = body.startDate === undefined && body.endDate === undefined
        ? { start: source.start_date, end: source.end_date }
        : parseRange(body.startDate, body.endDate);
      if (!targetRange) return invalidInput();
      const targetStart = targetRange.start.toISOString().slice(0, 10);
      const targetEnd = targetRange.end.toISOString().slice(0, 10);
      const shift = (Date.parse(`${targetStart}T00:00:00Z`) - Date.parse(`${sourceStart}T00:00:00Z`)) / 86_400_000;
      const groups = source.snapshot.groups.map((group) => ({ ...group, date: addDays(group.date, shift) }));
      if (groups.some((group) => group.date < targetStart || group.date > targetEnd)) return invalidInput();
      const snapshot = { ...source.snapshot, workloadBaseline: null, groups };
      const title = parseTitle(body.title) ?? `${source.title} (Kopie)`;
      const created = await prisma.practiceOrganizationPlan.create({ data: {
        practice_id: practiceId,
        title,
        start_date: targetRange.start,
        end_date: targetRange.end,
        time_zone: source.time_zone,
        note: source.note,
        source_template_id: source.source_template_id,
        source_template_title: source.source_template_title,
        snapshot: snapshot as Prisma.InputJsonValue,
      } });
      return NextResponse.json({ ok: true, plan: created }, { status: 201 });
    }

    if (getCurrentPracticeRole(auth.account) === PracticeRole.USER) {
      return NextResponse.json({ ok: false, error: "Das Praxisteam kann nur Kopien oder operative Anpassungen gespeicherter Pläne anlegen." }, { status: 403 });
    }

    const title = parseTitle(body.title);
    const dates = parseRange(body.startDate, body.endDate);
    const note = parseNote(body.note);
    const draft = parseOrganizationPlanDraft(body.snapshot);
    const sourceTemplateId = parseNullableId(body.sourceTemplateId);
    const baselineAction = parseBaselineAction(body.workloadBaselineAction);
    if (!title || !dates || note === undefined || !draft || sourceTemplateId === undefined || !baselineAction) return invalidInput();
    const template = await readTemplate(practiceId, sourceTemplateId);
    if (sourceTemplateId && !template) return invalidReferences(`Vorlage ${sourceTemplateId} ist in dieser Praxis nicht verfügbar.`);
    const baselineResult = baselineAction === "capture"
      ? await captureOrganizationPlanWorkloadBaseline(practiceId, body.startDate as string, body.endDate as string)
      : { baseline: null };
    let buildError: string | undefined;
    const snapshot = await buildOrganizationPlanSnapshot({
      practiceId,
      startDate: body.startDate as string,
      endDate: body.endDate as string,
      draft,
      onBuildError: (message) => { buildError ??= message; },
      sourceTemplateId: template?.id,
      workloadBaseline: baselineResult.baseline,
      strategicVariant,
    });
    if (!snapshot) return invalidReferences(buildError);
    const plan = await prisma.practiceOrganizationPlan.create({ data: {
      practice_id: practiceId,
      title,
      start_date: dates.start,
      end_date: dates.end,
      time_zone: PLANNING_TIME_ZONE,
      note,
      source_template_id: template?.id ?? null,
      source_template_title: template?.title ?? null,
      snapshot: snapshot as Prisma.InputJsonValue,
    } });
    return NextResponse.json({ ok: true, plan, ...(baselineResult.warning ? { baselineWarning: baselineResult.warning } : {}) }, { status: 201 });
  } catch {
    return unavailable();
  }
}

function parseNullableId(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.length <= 191 ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function organizationPlanKind(snapshot: unknown): "wish" | "staffing" | "operational" | "variant" {
  if (!isRecord(snapshot)) return "wish";
  if (snapshot.regularStaffing !== undefined) return "staffing";
  if (snapshot.operationalPlan !== undefined) return "operational";
  if (snapshot.strategicVariant !== undefined) return "variant";
  return "wish";
}

function invalidInput(error = "Eingaben sind ungültig oder unvollständig.") { return NextResponse.json({ ok: false, error }, { status: 422 }); }
function invalidReferences(error = "Eine Zuordnung gehört nicht zu dieser Praxis oder ist nicht mehr verfügbar.") { return NextResponse.json({ ok: false, error }, { status: 422 }); }
function legacyCopyNotAllowed() {
  return NextResponse.json({ ok: false, error: "Dieser Plan enthält Altaufgaben und kann nicht kopiert werden. Der ursprüngliche Plan bleibt lesbar." }, { status: 422 });
}
function notFound() { return NextResponse.json({ ok: false, error: "Der Plan wurde nicht gefunden." }, { status: 404 }); }
function unavailable() { return NextResponse.json({ ok: false, error: "Organisationspläne konnten nicht geladen oder gespeichert werden." }, { status: 503 }); }
