import { Prisma, PracticeRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentPracticeRole } from "@/lib/authz";
import { requireOrganizationPlanAccess } from "@/lib/office/planning/organizationPlanAccess";
import { buildOrganizationPlanSnapshot } from "@/lib/office/planning/organizationPlanBuilder";
import { isOrganizationPlanSnapshot, parseOrganizationPlanDraft } from "@/lib/office/planning/organizationPlanSnapshot";
import { isOperationalPlanChange, parseBaselineAction, parseNote, parseRange, parseTitle, readOperationalAssignmentWork, readTemplate } from "@/lib/office/planning/organizationPlanApi";
import { captureOrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanBaseline";
import { regularStaffingAssignmentInput, validateRegularStaffingAssignments } from "@/lib/office/planning/regularStaffing";
import { findOrganizationPlanDependencies } from "@/lib/office/planning/organizationPlanDependencies";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOrganizationPlanAccess(request);
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const plan = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: auth.account.current_practice!.id } });
    if (!plan) return notFound();
    if (!isOrganizationPlanSnapshot(plan.snapshot)) return NextResponse.json({ ok: false, error: "Der gespeicherte Plan ist nicht lesbar." }, { status: 500 });
    return NextResponse.json({ ok: true, plan });
  } catch {
    return unavailable();
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOrganizationPlanAccess(request);
  if (auth.error) return auth.error;
  const role = getCurrentPracticeRole(auth.account);
  const { id } = await context.params;
  const practiceId = auth.account.current_practice!.id;
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || !Number.isInteger(body.version) || (body.version as number) < 1) return invalidInput();

  try {
    const current = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
    if (!current) return notFound();
    if (!isOrganizationPlanSnapshot(current.snapshot)) return NextResponse.json({ ok: false, error: "Der gespeicherte Plan ist nicht lesbar." }, { status: 500 });
    if (current.version !== body.version) return conflict(current.version);
    if (body.action !== undefined) {
      const action = body.action;
      const keys = action === "rename" ? ["action", "version", "title"] : ["action", "version"];
      if (role !== PracticeRole.OWNER || !["rename", "archive", "restore"].includes(String(action)) ||
        Object.keys(body).some((key) => !keys.includes(key))) {
        return NextResponse.json({ ok: false, error: "Diese Planaktion ist nur der Praxisleitung erlaubt." }, { status: 403 });
      }
      if (action === "archive" && current.archived_at || action === "restore" && !current.archived_at) {
        return NextResponse.json({ ok: true, plan: current });
      }
      const title = action === "rename" ? parseTitle(body.title) : undefined;
      if (action === "rename" && !title) return invalidInput();
      const changed = await prisma.practiceOrganizationPlan.updateMany({
        where: { id, practice_id: practiceId, version: current.version },
        data: {
          ...(action === "rename" ? { title: title! } : { archived_at: action === "archive" ? new Date() : null }),
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) {
        const latest = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId }, select: { version: true } });
        return latest ? conflict(latest.version) : notFound();
      }
      const plan = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
      return NextResponse.json({ ok: true, plan });
    }
    if (current.archived_at) return archivedPlan();
    if (current.snapshot.regularStaffing && body.regularStaffingAssignments === undefined) {
      return NextResponse.json({ ok: false, error: "Reguläre Personalbesetzungen können nur über ihre Funktionssegmente geändert werden." }, { status: 403 });
    }
    if (body.regularStaffingAssignments !== undefined) {
      if (role !== PracticeRole.OWNER || !current.snapshot.regularStaffing ||
        Object.keys(body).some((key) => !["version", "regularStaffingAssignments"].includes(key))) {
        return NextResponse.json({ ok: false, error: "Diese Personalbesetzung kann nur von der Praxisleitung separat geändert werden." }, { status: 403 });
      }
      let staffingError = "Die reguläre Besetzung konnte nicht geprüft werden.";
      const onInvalid = (message: string) => { staffingError = message; };
      const assignmentInput = regularStaffingAssignmentInput(body.regularStaffingAssignments, onInvalid);
      if (!assignmentInput) return invalidInput(staffingError);
      const functionIds = new Set([
        ...current.snapshot.groups.flatMap((group) => group.functions.map(({ id }) => id)),
        ...current.snapshot.ungroupedFunctions.map(({ id }) => id),
      ]);
      const assignments = validateRegularStaffingAssignments({
        period: current.snapshot.regularStaffing.source.period,
        shifts: current.snapshot.regularStaffing.shifts,
        assignments: assignmentInput,
        functionIds,
        plan: current.snapshot,
        onInvalid,
      });
      if (!assignments) return invalidInput(staffingError);
      const snapshot = { ...current.snapshot, regularStaffing: { ...current.snapshot.regularStaffing, assignments } };
      if (!isOrganizationPlanSnapshot(snapshot)) return invalidInput("Die Abschnitte ergeben mit der gespeicherten Referenz keinen speicherbaren Planstand.");
      const changed = await prisma.practiceOrganizationPlan.updateMany({
        where: { id, practice_id: practiceId, version: current.version },
        data: { snapshot: snapshot as Prisma.InputJsonValue, version: { increment: 1 } },
      });
      if (changed.count !== 1) {
        const latest = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId }, select: { version: true } });
        return latest ? conflict(latest.version) : notFound();
      }
      const plan = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
      return NextResponse.json({ ok: true, plan });
    }
    const title = parseTitle(body.title);
    const dates = parseRange(body.startDate, body.endDate);
    const note = parseNote(body.note);
    const draft = parseOrganizationPlanDraft(body.snapshot);
    const baselineAction = parseBaselineAction(body.workloadBaselineAction);
    if (!title || !dates || note === undefined || !draft || !baselineAction) return invalidInput();
    const sourceTemplateId = body.sourceTemplateId === undefined ? current.source_template_id :
      body.sourceTemplateId === null || body.sourceTemplateId === "" ? null :
        typeof body.sourceTemplateId === "string" && body.sourceTemplateId.length <= 191 ? body.sourceTemplateId : undefined;
    if (sourceTemplateId === undefined) return invalidInput();
    if (role === PracticeRole.USER) {
      const sourcePlanId = current.snapshot.operationalPlan?.sourcePlanId;
      if (!sourcePlanId || baselineAction !== "preserve") {
        return NextResponse.json({ ok: false, error: "Nur operative Pläne können vom Praxisteam weiterbearbeitet werden." }, { status: 403 });
      }
      if (sourcePlanId === current.id || dates.start.getTime() !== current.start_date.getTime() || dates.end.getTime() !== current.end_date.getTime() ||
        sourceTemplateId !== current.source_template_id || !isOperationalPlanChange(draft, current.snapshot)) {
        return NextResponse.json({ ok: false, error: "Die operative Änderung darf Zeitraum und vorgesehene Struktur nicht verändern." }, { status: 403 });
      }
    }
    const template = sourceTemplateId === current.source_template_id
      ? { id: current.source_template_id, title: current.source_template_title ?? "" }
      : await readTemplate(practiceId, sourceTemplateId);
    if (sourceTemplateId && !template) return invalidReferences(`Vorlage ${sourceTemplateId} ist in dieser Praxis nicht verfügbar.`);
    const baselineResult = baselineAction === "capture"
      ? await captureOrganizationPlanWorkloadBaseline(practiceId, body.startDate as string, body.endDate as string)
      : { baseline: null };
    const workloadBaseline = baselineAction === "capture"
      ? baselineResult.baseline ?? current.snapshot.workloadBaseline
      : baselineAction === "clear" ? null : current.snapshot.workloadBaseline;
    let referenceError: string | undefined;
    const snapshot = await buildOrganizationPlanSnapshot({
      onInvalidReference: (message) => { referenceError ??= message; },
      practiceId,
      startDate: body.startDate as string,
      endDate: body.endDate as string,
      timeZone: current.time_zone,
      ...(current.snapshot.operationalPlan ? { loadAssignmentWork: () => readOperationalAssignmentWork(practiceId, body.startDate as string, body.endDate as string, current.time_zone) } : {}),
      draft,
      workloadBaseline,
      previous: current.snapshot,
      strategicVariant: current.snapshot.strategicVariant,
    });
    if (!snapshot) return invalidReferences(referenceError);
    const changed = await prisma.practiceOrganizationPlan.updateMany({
      where: { id, practice_id: practiceId, version: current.version },
      data: {
        title,
        start_date: dates.start,
        end_date: dates.end,
        time_zone: current.time_zone,
        note,
        source_template_id: template?.id ?? null,
        source_template_title: template?.title ?? null,
        snapshot: snapshot as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
    if (changed.count !== 1) {
      const latest = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId }, select: { version: true } });
      return latest ? conflict(latest.version) : notFound();
    }
    const plan = await prisma.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
    const baselineWarning = baselineResult.warning && current.snapshot.workloadBaseline
      ? `${baselineResult.warning} Die vorherige Baseline bleibt erhalten.`
      : baselineResult.warning;
    return NextResponse.json({ ok: true, plan, ...(baselineWarning ? { baselineWarning } : {}) });
  } catch {
    return unavailable();
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOrganizationPlanAccess(request);
  if (auth.error) return auth.error;
  if (getCurrentPracticeRole(auth.account) !== PracticeRole.OWNER) {
    return NextResponse.json({ ok: false, error: "Nur Praxisinhaber können Organisationspläne löschen." }, { status: 403 });
  }
  const { id } = await context.params;
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body) || !Number.isInteger(body.version) || (body.version as number) < 1) return invalidInput();
  try {
    const practiceId = auth.account.current_practice!.id;
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.practiceOrganizationPlan.findFirst({ where: { id, practice_id: practiceId } });
      if (!current) return { kind: "missing" as const };
      if (current.version !== body.version) return { kind: "conflict" as const, version: current.version };
      const plans = await tx.practiceOrganizationPlan.findMany({
        where: { practice_id: practiceId, id: { not: id } },
        select: { id: true, title: true, archived_at: true, snapshot: true },
      });
      const dependencies = findOrganizationPlanDependencies(plans, id);
      if (dependencies.length) return { kind: "dependencies" as const, dependencies };
      const deleted = await tx.practiceOrganizationPlan.deleteMany({ where: { id, practice_id: practiceId, version: body.version as number } });
      return deleted.count === 1 ? { kind: "deleted" as const } : { kind: "conflict" as const, version: current.version };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (result.kind === "missing") return notFound();
    if (result.kind === "conflict") return conflict(result.version);
    if (result.kind === "dependencies") return NextResponse.json({ ok: false, code: "PLAN_HAS_DEPENDENCIES",
      error: "Der Plan wird noch von anderen Plänen verwendet und kann deshalb nicht gelöscht werden.", dependencies: result.dependencies }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch {
    return unavailable();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function invalidInput(error = "Eingaben sind ungültig oder unvollständig.") { return NextResponse.json({ ok: false, error }, { status: 422 }); }
function invalidReferences(error = "Eine Zuordnung gehört nicht zu dieser Praxis oder ist nicht mehr verfügbar.") { return NextResponse.json({ ok: false, error }, { status: 422 }); }
function notFound() { return NextResponse.json({ ok: false, error: "Der Plan wurde nicht gefunden." }, { status: 404 }); }
function conflict(version: number) { return NextResponse.json({ ok: false, code: "VERSION_CONFLICT", version, error: "Der Plan wurde zwischenzeitlich geändert. Bitte neu laden." }, { status: 409 }); }
function archivedPlan() { return NextResponse.json({ ok: false, code: "PLAN_ARCHIVED", error: "Der Plan ist archiviert. Stellen Sie ihn zuerst wieder her, bevor Sie ihn bearbeiten." }, { status: 409 }); }
function unavailable() { return NextResponse.json({ ok: false, error: "Organisationspläne konnten nicht geladen oder gespeichert werden." }, { status: 503 }); }
