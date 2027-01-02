"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { addDays, dateTimeInTimeZone, formatPlanningDate, PLANNING_TIME_ZONE } from "@/lib/office/planning/dates";
import type { PlanningDataResult } from "@/lib/office/planning/types";
import { contentKey, contentReference, contentVersionKey, formatClockTime, parseReplacements, resolveGroupContent, resolveSlotContent, type OrganizationContentRef, type OrganizationTemplateStructure, type OrganizationWorkTimeFrame } from "@/lib/practiceOrganization/validation";
import { organizationContentLabel } from "@/components/practice/OrganizationContentPicker";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { createOrganizationPlanAssignmentBaseline, ORGANIZATION_PLAN_SNAPSHOT_VERSION, organizationChainStepContents, organizationPlanTaskKey, packageTaskInputs, planTaskSuitability, validDateKey, type OrganizationPlanBaselineAction, type OrganizationPlanDraft, type OrganizationPlanDraftFunctionInput, type OrganizationPlanSnapshot, type OrganizationPlanStrategicVariant, type OrganizationPlanTask, type OrganizationPlanTaskInput, type OrganizationPlanTaskProfile, type OrganizationPlanWorkloadBaseline } from "@/lib/office/planning/organizationPlanSnapshot";
import { projectOrganizationChain } from "@/lib/practiceOrganization/chainProjection";
import OrganizationPlanTasks, { type PlanReplacementOption } from "./OrganizationPlanTasks";
import OrganizationPlanImpact from "./OrganizationPlanImpact";
import OrganizationPlanWorkloadComparison from "./OrganizationPlanWorkloadComparison";
import { actualRegularAssignments, analyzeOrganizationImpact, compareFunctionStaffing, functionAssignmentWindow, functionSuitability, functionSuitabilityDetails, functionWorkCoverage, impactWorkFromBaseline, operationalStaffingSnapshot, planningTaskOverlapsAssignment, projectPlanningTasks, regularStaffingWork, timedFunctionAssignments, type ImpactInput, type ImpactState, type ImpactWorkInterval } from "@/lib/office/planning/impactAnalysis";
import { assumePersonAbsent, variantWork, variantWorkFromSchedule } from "@/lib/office/planning/organizationPlanVariant";
import { formatOrganizationTaskTime, organizationPlanOptionLabel, organizationTaskCoverageNote } from "@/lib/office/planning/organizationPlanTeamView";
import OrganizationPlanVariantControls, { type VariantPerson } from "./OrganizationPlanVariantControls";
import OrganizationPlanStaffingPanel from "./OrganizationPlanStaffingPanel";
import OrganizationPlanUserResponse, { type OperationalTask } from "./OrganizationPlanUserResponse";
import OrganizationPlanPicker, { type OrganizationPlanListItem } from "./OrganizationPlanPicker";
import { selectOrganizationPlanRules } from "@/lib/office/planning/organizationPlanRuleSelection";
import type { OrganizationPlanRuleSnapshot } from "@/lib/office/planning/organizationPlanSnapshot";
import { materializeStandardOrganization, materializeTaskTimings } from "@/lib/office/planning/organizationPlanTemplateApplication";

type Person = { id: string; name: string; initials: string; color: string; workTimeFrame?: OrganizationWorkTimeFrame | null };
type Area = { id: string; name: string };
type Group = {
  task_timings?: unknown;
  replacement_rules?: unknown;
  id: string; name: string; start_minute_of_day: number | null; end_minute_of_day: number | null;
  sort_order: number; archived_at: string | null; content_refs: OrganizationContentRef[]; areaIds: string[]; personIds: string[];
};
type LibraryItem = OrganizationLibraryItem;
type Template = { id: string; title: string; description: string | null; structure: OrganizationTemplateStructure; selectable: boolean; notices: string[] };
type FunctionDraft = OrganizationPlanDraftFunctionInput;

function withoutUnassignedSegments(plan: OrganizationPlanDraft): OrganizationPlanDraft {
  const clean = (fn: FunctionDraft) => fn.assignments?.some(({ personId }) => !personId)
    ? { ...fn, assignments: fn.assignments.filter(({ personId }) => personId) } : fn;
  return { ...plan, ungroupedFunctions: plan.ungroupedFunctions.map(clean),
    groups: plan.groups.map((group) => ({ ...group, functions: group.functions.map(clean) })) };
}
type GroupDraft = OrganizationPlanDraft["groups"][number];
type DraftPlan = { title: string; startDate: string; endDate: string; note: string; sourceTemplateId: string | null; workloadBaselineAction: OrganizationPlanBaselineAction; savedWorkloadBaseline: OrganizationPlanWorkloadBaseline | null; snapshot: OrganizationPlanDraft; baseSnapshot?: OrganizationPlanSnapshot; basePeriod?: OrganizationPlanWorkloadBaseline["period"] };
type PlanRecord = { id: string; title: string; start_date: string; end_date: string; time_zone: string; note: string | null; source_template_id: string | null; source_template_title: string | null; snapshot: OrganizationPlanSnapshot; version: number; updated_at: string };
type PlanListItem = Pick<PlanRecord, "id" | "title" | "start_date" | "end_date" | "source_template_title" | "version" | "updated_at">;
type Catalog = { people: Person[]; areas: Area[]; groups: Group[]; templates: Template[]; unavailableTemplateCount: number; library: LibraryItem[]; taskProfiles?: OrganizationPlanTaskProfile[]; organizationRules?: OrganizationPlanRuleSnapshot[]; canDelete: boolean; timeZone: string };
type Variant = { initial: DraftPlan; draft: DraftPlan; before: ImpactState; draftRules?: OrganizationPlanRuleSnapshot[]; intervals: readonly ImpactWorkInterval[]; people: VariantPerson[]; source: string; expandedGroups: string[] };
type StrategicStep = "wish" | "team" | "compare" | "variants";
type UserAbsence = { personId: string; startDate: string; endDate: string };

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const WEEKDAY_LABELS = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const newId = () => globalThis.crypto?.randomUUID?.() ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const copyPlanData = <Value,>(value: Value): Value => value === undefined ? value : JSON.parse(JSON.stringify(value));
function formatBaselineInstant(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
const emptyFunction = (order: number): FunctionDraft => ({ id: newId(), title: "Neue Funktion", sortOrder: order, assignedPersonId: null, suggestedPersonId: null, note: "", content: [] });
const emptyDraft = (date: string, endDate = date): DraftPlan => ({
  title: "Direkter Organisationsabgleich", startDate: date, endDate, note: "", sourceTemplateId: null,
  workloadBaselineAction: "preserve", savedWorkloadBaseline: null,
  snapshot: { snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION, groups: [], ungroupedFunctions: [] },
});

function planToDraft(plan: PlanRecord): DraftPlan {
  return {
    title: plan.title,
    startDate: plan.start_date.slice(0, 10),
    endDate: plan.end_date.slice(0, 10),
    note: plan.note ?? "",
    sourceTemplateId: plan.source_template_id,
    workloadBaselineAction: "preserve",
    savedWorkloadBaseline: plan.snapshot.workloadBaseline,
    baseSnapshot: plan.snapshot,
    basePeriod: { startDate: plan.start_date.slice(0, 10), endDate: plan.end_date.slice(0, 10), timeZone: plan.time_zone },
    snapshot: snapshotToDraft(plan.snapshot),
  };
}

function snapshotToDraft(snapshot: OrganizationPlanSnapshot): OrganizationPlanDraft {
  const taskDraft = ({ content, assignedPerson, ...task }: OrganizationPlanTask): OrganizationPlanTaskInput => ({
    ...task, ref: contentReference(content), assignedPersonId: assignedPerson?.id ?? null,
  });
  return {
      snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
      groups: snapshot.groups.map((group) => ({
        id: group.id, sourceGroupId: group.sourceGroupId, date: group.date, name: group.name,
        sortOrder: group.sortOrder, startMinuteOfDay: group.startMinuteOfDay, endMinuteOfDay: group.endMinuteOfDay,
        areaIds: group.areaIds, personIds: group.people.map((person) => person.id), note: group.note,
        packagePersonId: group.packagePerson === undefined ? undefined : group.packagePerson?.id ?? null,
        content: group.content.map(contentReference),
        tasks: group.tasks?.map(taskDraft),
        functions: group.functions.map((fn) => ({
          id: fn.id, title: fn.title, sortOrder: fn.sortOrder, staffingRequirement: fn.staffingRequirement, assignedPersonId: fn.assignedPerson?.id ?? null,
          suggestedPersonId: fn.suggestedPerson?.id ?? null, note: fn.note,
          assignments: fn.assignments?.map(({ person, ...assignment }) => ({ ...assignment, personId: person.id })),
          originTemplate: fn.originTemplate,
          content: fn.content.map(contentReference),
          tasks: fn.tasks?.map(taskDraft),
        })),
      })),
      ungroupedFunctions: snapshot.ungroupedFunctions.map((fn) => ({
        id: fn.id, title: fn.title, sortOrder: fn.sortOrder, staffingRequirement: fn.staffingRequirement, assignedPersonId: fn.assignedPerson?.id ?? null,
        suggestedPersonId: fn.suggestedPerson?.id ?? null, note: fn.note,
        assignments: fn.assignments?.map(({ person, ...assignment }) => ({ ...assignment, personId: person.id })),
        originTemplate: fn.originTemplate,
        content: fn.content.map(contentReference),
        tasks: fn.tasks?.map(taskDraft),
      })),
  };
}

function templateDraft(template: Template, catalog: Catalog, date: string): DraftPlan {
  const groups = template.structure.groups.flatMap((placement) => {
    const source = catalog.groups.find((group) => group.id === placement.groupId);
    if (!source) return [];
    const shared = resolveGroupContent(source.content_refs, placement);
    const functions = placement.functions.map((slot) => ({
      id: newId(), title: slot.title, sortOrder: slot.sortOrder,
      ...(slot.staffingRequirement ? { staffingRequirement: slot.staffingRequirement } : {}),
      assignedPersonId: slot.assignedPersonId && catalog.people.some((person) => person.id === slot.assignedPersonId) ? slot.assignedPersonId : null,
      suggestedPersonId: catalog.people.some((person) => person.id === slot.suggestedPersonId) ? slot.suggestedPersonId : null, note: "",
      content: resolveSlotContent(slot, shared),
      tasks: slotTimingTasks(slot),
      originTemplate: { templateId: template.id, slotId: slot.id },
    }));
    return [{
      id: newId(), sourceGroupId: source.id, date, name: source.name, sortOrder: placement.sortOrder,
      startMinuteOfDay: source.start_minute_of_day, endMinuteOfDay: source.end_minute_of_day,
      areaIds: source.areaIds.filter((id) => catalog.areas.some((area) => area.id === id)),
      personIds: source.personIds.filter((id) => catalog.people.some((person) => person.id === id)),
      note: "", content: shared, tasks: materializeTaskTimings(source.task_timings, source.content_refs, shared, newId), functions,
    }];
  });
  return {
    title: template.title,
    startDate: date,
    endDate: date,
    note: template.description ?? "",
    sourceTemplateId: template.id,
    workloadBaselineAction: "preserve",
    savedWorkloadBaseline: null,
    snapshot: {
      snapshotVersion: ORGANIZATION_PLAN_SNAPSHOT_VERSION,
      groups,
      ungroupedFunctions: template.structure.ungroupedFunctions.map((slot) => ({
        id: newId(), title: slot.title, sortOrder: slot.sortOrder,
        ...(slot.staffingRequirement ? { staffingRequirement: slot.staffingRequirement } : {}),
        assignedPersonId: slot.assignedPersonId && catalog.people.some((person) => person.id === slot.assignedPersonId) ? slot.assignedPersonId : null,
        suggestedPersonId: catalog.people.some((person) => person.id === slot.suggestedPersonId) ? slot.suggestedPersonId : null, note: "",
        content: slot.blockIds.map((id) => ({ kind: "block" as const, id })),
        tasks: slotTimingTasks(slot),
        originTemplate: { templateId: template.id, slotId: slot.id },
      })),
    },
  };
}

function slotTimingTasks(slot: OrganizationTemplateStructure["ungroupedFunctions"][number]) {
  const content = slot.blockIds.map((id) => ({ kind: "block" as const, id }));
  return materializeTaskTimings(slot.taskTimings, content, content, newId);
}

function applyAbsenceToDraft(draft: OrganizationPlanDraft, startDate: string, absence: UserAbsence, chains?: ImpactState["chainContents"], staffingZone?: string): OrganizationPlanDraft {
  const absentOn = (date: string) => date >= absence.startDate && date <= absence.endDate;
  const openTasks = (pkg: GroupDraft | FunctionDraft, peopleFor: (task: OrganizationPlanTaskInput) => string[]): OrganizationPlanTaskInput[] => {
    const tasks = packageTaskInputs(pkg.content, pkg.tasks, (ref) => chains?.get(contentKey(ref)));
    const apply = (task: OrganizationPlanTaskInput): OrganizationPlanTaskInput => {
      const inherited = peopleFor(task);
      const inheritsAbsent = inherited.includes(absence.personId);
      if (task.assignedPersonId === absence.personId) return { ...task, assignedPersonId: null, needsReassignment: true,
        excludedAssigneeIds: [...new Set([...(task.excludedAssigneeIds ?? []), absence.personId])] };
      if (task.assignedPersonId || task.replacementId || task.needsReassignment || !inheritsAbsent) return task;
      const excludedAssigneeIds = [...new Set([...(task.excludedAssigneeIds ?? []), absence.personId])];
      return inherited.some((id) => !excludedAssigneeIds.includes(id)) ? { ...task, excludedAssigneeIds }
        : { ...task, excludedAssigneeIds, needsReassignment: true };
    };
    return tasks.filter((task) => task.id || peopleFor(task).includes(absence.personId)).map((task) => apply({ ...task, id: task.id || newId() }));
  };
  const openFunction = (fn: FunctionDraft, timing: Pick<GroupDraft, "date" | "startMinuteOfDay" | "endMinuteOfDay">): FunctionDraft => ({ ...fn,
    ...(staffingZone ? { assignments: fn.assignments?.filter(({ personId }) => personId !== absence.personId) } : {}),
    tasks: openTasks(fn, (task) => fn.assignedPersonId ? [fn.assignedPersonId] : fn.assignments?.filter((assignment) =>
      !staffingZone || planningTaskOverlapsAssignment(task, assignment, timing, staffingZone)).map(({ personId }) => personId) ?? []),
  });
  return {
    ...draft,
    groups: draft.groups.map((group) => absentOn(group.date) ? {
      ...group,
      tasks: openTasks(group, () => group.packagePersonId === undefined ? group.personIds : group.packagePersonId ? [group.packagePersonId] : []),
      functions: group.functions.map((fn) => openFunction(fn, group)),
    } : group),
    ungroupedFunctions: absentOn(startDate) ? draft.ungroupedFunctions.map((fn) => openFunction(fn, { date: startDate, startMinuteOfDay: null, endMinuteOfDay: null })) : draft.ungroupedFunctions,
  };
}

export default function OrganizationPlansPanel({ initialStartDate = today(), initialEndDate = initialStartDate, active = true }: {
  initialStartDate?: string;
  initialEndDate?: string;
  active?: boolean;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [plans, setPlans] = useState<PlanListItem[]>([]);
  const [planListRevision, setPlanListRevision] = useState(0);
  const planRequest = useRef<AbortController | null>(null);
  const [pendingPlanId, setPendingPlanId] = useState<string | null>(null);
  const confirmationTrigger = useRef<HTMLElement | null>(null);
  const cancelConfirmation = useRef<HTMLButtonElement>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [failedPlan, setFailedPlan] = useState<{ id: string; message: string } | null>(null);
  const [listRetry, setListRetry] = useState(0);
  const [regularDraft, setDraft] = useState<DraftPlan>(() => emptyDraft(initialStartDate, initialEndDate));
  const [variant, setVariant] = useState<Variant | null>(null);
  const [variantReset, setVariantReset] = useState(0);
  const [strategicStep, setStrategicStep] = useState<StrategicStep>("wish");
  const [staffingMode, setStaffingMode] = useState(false);
  const [variantSavedMessage, setVariantSavedMessage] = useState("");
  const draft = variant?.draft ?? regularDraft;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadedPlanTitle, setLoadedPlanTitle] = useState<string | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [versionConflict, setVersionConflict] = useState(false);
  const [baselineFeedback, setBaselineFeedback] = useState("");
  const [copyTarget, setCopyTarget] = useState<{ startDate: string; endDate: string } | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [templateWarning, setTemplateWarning] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [schedule, setSchedule] = useState<PlanningDataResult | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleRefresh, setScheduleRefresh] = useState(0);
  const [userAbsence, setUserAbsence] = useState<UserAbsence | null>(null);
  const [userSavedMessage, setUserSavedMessage] = useState("");
  useLayoutEffect(() => {
    if (pendingPlanId) {
      cancelConfirmation.current?.focus();
    } else {
      confirmationTrigger.current?.focus();
      confirmationTrigger.current = null;
    }
  }, [pendingPlanId]);

  function currentStandardDraft(nextCatalog: Catalog, startDate: string, endDate: string): DraftPlan {
    const standard = materializeStandardOrganization({
      startDate, endDate,
      templates: nextCatalog.templates.filter((template) => template.selectable),
      groups: nextCatalog.groups.map((group) => ({ id: group.id, name: group.name,
        startMinuteOfDay: group.start_minute_of_day, endMinuteOfDay: group.end_minute_of_day,
        taskTimings: group.task_timings,
        content: group.content_refs, areaIds: group.areaIds, personIds: group.personIds })),
      areas: nextCatalog.areas,
      people: nextCatalog.people,
    });
    const next = emptyDraft(startDate, endDate);
    if (standard) next.snapshot = standard;
    return next;
  }

  async function loadPlans() {
    const response = await fetch("/api/office/organization-plans", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error ?? "Pläne konnten nicht geladen werden.");
    setPlans(result.plans as PlanListItem[]);
    setPlanListRevision((current) => current + 1);
  }

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch("/api/office/organization-plans?catalog=1", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error ?? "Organisationsdaten konnten nicht geladen werden.");
        return result as Catalog & { ok: true };
      }),
      fetch("/api/office/organization-plans", { cache: "no-store" }).then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error ?? "Pläne konnten nicht geladen werden.");
        return result.plans as PlanListItem[];
      }),
    ]).then(([nextCatalog, nextPlans]) => {
      if (!active) return;
      setCatalog(nextCatalog);
      setPlans(nextPlans);
      setDraft(currentStandardDraft(nextCatalog, initialStartDate, initialEndDate));
      setLoading(false);
    }).catch((reason: unknown) => {
      if (!active) return;
      setError(reason instanceof Error ? reason.message : "Organisationspläne konnten nicht geladen werden.");
      setLoading(false);
    });
    return () => { active = false; planRequest.current?.abort(); };
  }, [listRetry]);

  const shouldLoadSchedule = !catalog?.canDelete || strategicStep === "compare" || strategicStep === "variants";

  useEffect(() => {
    if (!active || !catalog || dirty || selectedId || variant) return;
    setDraft(currentStandardDraft(catalog, initialStartDate, initialEndDate));
  }, [active, catalog, dirty, initialEndDate, initialStartDate, selectedId, variant]);

  useEffect(() => {
    if (!dirty && !variant) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, Boolean(variant)]);

  useEffect(() => {
    const from = regularDraft.startDate;
    const end = regularDraft.endDate;
    const days = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
    if (!active || !catalog) return;
    if (!shouldLoadSchedule) {
      setSchedule(null);
      setScheduleLoading(false);
      return;
    }
    if (days < 0 || days > 6) { setSchedule(null); return; }
    let requestActive = true;
    setScheduleLoading(true);
    void fetch(`/api/office/planning?start=${from}&end=${end}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error ?? "Schichtkontext nicht verfügbar.");
        if (requestActive) setSchedule(result.data as PlanningDataResult);
      })
      .catch((reason: unknown) => {
        if (requestActive) setSchedule({ status: "error", provider: null, people: [], shifts: [], error: reason instanceof Error ? reason.message : "Schichtkontext nicht verfügbar." });
      })
      .finally(() => { if (requestActive) setScheduleLoading(false); });
    return () => { requestActive = false; };
  }, [active, catalog, shouldLoadSchedule, regularDraft.startDate, regularDraft.endDate, scheduleRefresh]);

  const savedPackages = useMemo(() => new Map([
    ...(draft.baseSnapshot?.groups ?? []), ...(draft.baseSnapshot?.groups.flatMap((group) => group.functions) ?? []),
    ...(draft.baseSnapshot?.ungroupedFunctions ?? []),
  ].map((pkg) => [pkg.id, pkg] as const)), [draft.baseSnapshot]);
  const frozenImpact = useMemo((): ImpactState | null => {
    const base = draft.baseSnapshot;
    if (!base) return null;
    const content = [...savedPackages.values()].flatMap((pkg) => [...pkg.content,
      ...(pkg.tasks ?? []).map((task) => task.content),
      ...(pkg.replacements ?? []).flatMap((rule) => rule.content ? [rule.content] : []),
    ]);
    const people = new Map(base.workloadBaseline?.intervals.map(({ personId, personName }) => [personId, { id: personId, name: personName }]));
    for (const pkg of savedPackages.values()) {
      const assigned = "people" in pkg ? [...pkg.people, pkg.packagePerson] : [pkg.assignedPerson];
      for (const person of [...assigned, ...(pkg.tasks ?? []).map((task) => task.assignedPerson)]) if (person) people.set(person.id, person);
    }
    const currentFrames = new Map((catalog?.people ?? []).map(({ id, workTimeFrame }) => [id, workTimeFrame]));
    return {
      plan: snapshotToDraft(base), people: [...people.values()].map((person) => ({ ...person, workTimeFrame: currentFrames.get(person.id) })), taskProfiles: base.taskProfiles, rules: base.organizationRules,
      work: base.strategicVariant ? { intervals: base.strategicVariant.sourceIntervals } : impactWorkFromBaseline(base.workloadBaseline),
      contentTitles: new Map(content.map((item) => [contentKey(item), item.title])),
      chainContents: new Map(content.filter(({ kind, stepId }) => kind === "chain" && !stepId).map((item) => [contentKey(item), item])),
      unresolvedRuleRefs: new Set(content.filter((item) => item.notices.some((notice) => /^(Archiviert|Deaktiviert|Durch neuere .*ersetzt|Kettenschritte fehlen)/.test(notice)))
        .map((item) => `${item.kind}:${item.id}`)),
      replacements: new Map([...savedPackages].map(([id, pkg]) => [id, pkg.replacements ?? []])),
    };
  }, [catalog?.people, draft.baseSnapshot, savedPackages]);
  const baseProfiles = draft.baseSnapshot ? draft.baseSnapshot.taskProfiles : catalog?.taskProfiles;
  const planProfiles = useMemo(() => variant?.people.length ? [...(variant.before.taskProfiles ?? []), ...variant.people.map(({ profile }) => profile)] : variant ? variant.before.taskProfiles : baseProfiles,
    [baseProfiles, variant]);
  const planRules = useMemo(() => variant
    ? draft.baseSnapshot ? variant.before.rules : selectOrganizationPlanRules(variant.draftRules, draft.snapshot)
    : draft.baseSnapshot ? draft.baseSnapshot.organizationRules : selectOrganizationPlanRules(catalog?.organizationRules, draft.snapshot),
    [catalog?.organizationRules, draft.baseSnapshot, draft.snapshot, variant]);
  const planPeople = useMemo(() => {
    const peopleById = new Map((catalog?.people ?? []).map((person) => [person.id, person]));
    for (const person of draft.baseSnapshot?.regularStaffing?.people ?? []) {
      if (!peopleById.has(person.id)) peopleById.set(person.id, person);
    }
    for (const pkg of savedPackages.values()) {
      const people = "people" in pkg ? [...pkg.people, pkg.packagePerson] : [pkg.assignedPerson, pkg.suggestedPerson, ...(pkg.assignments ?? []).map(({ person }) => person)];
      for (const person of [...people, ...(pkg.tasks ?? []).map((task) => task.assignedPerson)]) {
        if (person && !peopleById.has(person.id)) peopleById.set(person.id, person);
      }
    }
    for (const person of variant?.before.people ?? []) {
      if (!peopleById.has(person.id)) peopleById.set(person.id, { ...person, initials: "", color: "#64748b" });
    }
    for (const person of variant?.people ?? []) if (!peopleById.has(person.id)) peopleById.set(person.id, person);
    return [...peopleById.values()];
  }, [catalog?.people, draft.baseSnapshot?.regularStaffing, savedPackages, variant?.before.people, variant?.people]);

  const chainContents = useMemo(() => {
    const chains = new Map((catalog?.library ?? []).filter(({ kind, stepId }) => kind === "chain" && !stepId).map((item) => [contentKey(item), item] as const));
    const frozen = [...savedPackages.values()].flatMap(({ content }) => content);
    for (const item of frozen) if (item.kind === "chain" && !item.stepId) chains.set(contentKey(item), {
      ...item, version: item.version ?? undefined, selectable: false, availableForPlan: true,
    });
    return chains;
  }, [catalog?.library, savedPackages]);
  const operationalSnapshot = useMemo(() => userAbsence ? applyAbsenceToDraft(draft.snapshot, draft.startDate, userAbsence, chainContents,
    draft.baseSnapshot?.regularStaffing ? draft.basePeriod?.timeZone ?? PLANNING_TIME_ZONE : undefined) : draft.snapshot,
    [draft.snapshot, draft.startDate, userAbsence, chainContents, draft.baseSnapshot, draft.basePeriod?.timeZone]);
  const operationalBase = useMemo(() => draft.baseSnapshot && operationalStaffingSnapshot(draft.baseSnapshot,
    draft.basePeriod?.timeZone ?? PLANNING_TIME_ZONE), [draft.baseSnapshot, draft.basePeriod?.timeZone]);
  const operationalTasks = useMemo<OperationalTask[]>(() => {
    const areas = new Map((catalog?.areas ?? []).map((area) => [area.id, area.name]));
    const result: OperationalTask[] = [];
    const assignmentBaseline = draft.baseSnapshot?.operationalPlan?.assignmentBaseline ??
      (operationalBase ? createOrganizationPlanAssignmentBaseline(operationalBase) : undefined);
    const frozenContent = new Map([...savedPackages.values()].flatMap((pkg) => [...pkg.content, ...(pkg.tasks ?? []).map(({ content }) => content)])
      .map((content) => [contentVersionKey(content), content]));
    const originalFunctions = new Map(draft.baseSnapshot?.regularStaffing && operationalBase ?
      [...operationalBase.groups.flatMap(({ functions }) => functions), ...operationalBase.ungroupedFunctions].map((fn) => [fn.id, fn]) : []);
    const originalPeopleByTask = new Map<string, string[]>();
    for (const assignment of assignmentBaseline?.assignments ?? []) {
      const ids = originalPeopleByTask.get(assignment.taskKey) ?? [];
      if (!ids.includes(assignment.personId)) ids.push(assignment.personId);
      originalPeopleByTask.set(assignment.taskKey, ids);
    }
    const appendPackage = (pkg: { id: string; content: OrganizationContentRef[]; tasks?: OrganizationPlanTaskInput[] }, groupName: string,
      date: string, areaIds: string[], inheritedIds: string[], sourceGroupId: string | null, assignments?: FunctionDraft["assignments"], groupStart?: number | null, groupEnd?: number | null) => {
      const tasks = packageTaskInputs(pkg.content, pkg.tasks, (ref) => chainContents.get(contentKey(ref)));
      for (const task of tasks) {
        const taskIdentity = organizationPlanTaskKey(pkg.id, task);
        const personIds = task.assignedPersonId ? [task.assignedPersonId] : task.replacementId || task.needsReassignment ? [] : assignments?.length
          ? assignments.filter((assignment) => planningTaskOverlapsAssignment(task, assignment, { date,
            startMinuteOfDay: groupStart ?? null, endMinuteOfDay: groupEnd ?? null }, draft.basePeriod?.timeZone ?? PLANNING_TIME_ZONE))
            .map(({ personId }) => personId).filter((id) => !task.excludedAssigneeIds?.includes(id))
          : inheritedIds.filter((id) => !task.excludedAssigneeIds?.includes(id));
        const parent = task.ref.stepId ? chainContents.get(contentKey({ kind: "chain", id: task.ref.id })) : undefined;
        const step = parent?.steps?.find(({ id }) => id === task.ref.stepId);
        const item = step ?? frozenContent.get(contentVersionKey(task.ref)) ?? catalog?.library.find((entry) => contentVersionKey(entry) === contentVersionKey(task.ref));
        const original = originalFunctions.get(pkg.id);
        const originalSegments = original?.assignments?.filter((assignment) => planningTaskOverlapsAssignment(task, assignment, { date,
          startMinuteOfDay: groupStart ?? null, endMinuteOfDay: groupEnd ?? null }, draft.basePeriod?.timeZone ?? PLANNING_TIME_ZONE));
        const branches = parent?.chainDefinition ? projectOrganizationChain(parent.chainDefinition) : undefined;
        const available = (id: string) => {
          if (userAbsence && id === userAbsence.personId && date >= userAbsence.startDate && date <= userAbsence.endDate) return false;
          if (!schedule || schedule.status === "demo") return true;
          const coverage = schedule.coverage?.people.find((person) => person.personId === id);
          if (coverage?.status !== "complete" && schedule.status !== "complete" && schedule.status !== "empty") return true;
          if (coverage?.status === "complete" && (coverage.startAt.slice(0, 10) > date || coverage.endAt.slice(0, 10) < date)) return true;
          if (schedule.period && (date < schedule.period.startDate || date > schedule.period.endDate)) return true;
          return schedule.shifts.some((shift) => shift.personId === id && shift.startDate <= date && shift.endDate >= date);
        };
        result.push({
          key: `${pkg.id}:${task.id || contentKey(task.ref)}`, packageId: pkg.id, taskId: task.id, ref: task.ref,
          title: item?.title ?? task.ref.id, context: task.context, date,
          ...(step && parent ? { processId: step.processId, chainTitle: parent.title, possible: step.required === false && !task.chainScheduled,
            eligibleIds: planPeople.filter(({ id }) => available(id) && planTaskSuitability(planProfiles, id, task.ref, "regular", sourceGroupId) === "included").map(({ id }) => id),
            branches: branches?.branches.filter(({ id }) => branches.excludedSteps([id]).includes(step.id)),
          } : {}),
          time: formatOrganizationTaskTime(task, groupStart, groupEnd, assignments?.length ? assignments : originalSegments),
          groupName, areaNames: areaIds.map((id) => areas.get(id) ?? "Bereich nicht auflösbar"),
          personIds: personIds.filter((id) => !task.excludedAssigneeIds?.includes(id) &&
            planTaskSuitability(planProfiles, id, task.ref, "regular", sourceGroupId) !== "excluded"),
          assignedPersonId: task.assignedPersonId,
          originalPersonIds: original ? (originalPeopleByTask.get(taskIdentity) ?? []).filter((id) => originalSegments?.some(({ person }) => person.id === id))
            : originalPeopleByTask.get(taskIdentity) ?? [],
          replacementId: task.replacementId,
          needsReassignment: task.needsReassignment,
          appliedAbsenceResponse: task.appliedAbsenceResponse,
          excludedAssigneeIds: task.excludedAssigneeIds,
          coverageNote: task.assignedPersonId ? undefined : organizationTaskCoverageNote(task, assignments),
          replacements: packageReplacements(pkg as GroupDraft | FunctionDraft, sourceGroupId).map((rule) => ({
            id: rule.id, task: rule.task, action: rule.action, absenceResponse: rule.absenceResponse, actionTitle: rule.action
              ? catalog?.library.find((entry) => contentVersionKey(entry) === contentVersionKey(rule.action!))?.title ?? null : null,
            groupName: rule.groupName, areaName: rule.areaName,
            closureAreaName: rule.closure ? areas.get(rule.closure.areaId) ?? null : null, closure: rule.closure,
          })),
        });
      }
    };
    for (const group of operationalSnapshot.groups) {
      const inherited = group.packagePersonId === undefined ? group.personIds : group.packagePersonId ? [group.packagePersonId] : [];
      appendPackage(group, group.name, group.date, group.areaIds, inherited, group.sourceGroupId, undefined, group.startMinuteOfDay, group.endMinuteOfDay);
      for (const fn of group.functions) appendPackage(fn, `${group.name} · ${fn.title}`, group.date, group.areaIds,
        fn.assignedPersonId ? [fn.assignedPersonId] : [], group.sourceGroupId, fn.assignments, group.startMinuteOfDay, group.endMinuteOfDay);
    }
    for (const fn of operationalSnapshot.ungroupedFunctions) appendPackage(fn, fn.title, draft.startDate, [],
      fn.assignedPersonId ? [fn.assignedPersonId] : [], null, fn.assignments);
    return result;
  }, [catalog?.areas, catalog?.library, operationalSnapshot, operationalBase, draft.startDate, savedPackages, variant, draft.baseSnapshot, draft.basePeriod?.timeZone, catalog?.groups, catalog?.templates, chainContents, planProfiles, planPeople, schedule, userAbsence]);

  function assignOperationalTask(task: OperationalTask, personId: string | null, needsReassignment?: true) {
    const assign = <Package extends GroupDraft | FunctionDraft,>(pkg: Package): Package => {
      const tasks = pkg.tasks ?? [];
      const index = tasks.findIndex((entry) => task.taskId && entry.id === task.taskId || (entry.fromPackage && contentKey(entry.ref) === contentKey(task.ref)));
      return { ...pkg, tasks: index >= 0
        ? tasks.map((entry, position) => position === index ? { ...entry, assignedPersonId: personId, needsReassignment,
          ...(task.ref.stepId && task.excludedAssigneeIds?.length ? { excludedAssigneeIds: task.excludedAssigneeIds } : {}) } : entry)
        : [...tasks, { id: newId(), ref: task.ref, context: task.context, startMinuteOfDay: null,
          endMinuteOfDay: null, flexible: true, fromPackage: true as const, assignedPersonId: personId, needsReassignment }] } as Package;
    };
    updateDraft((current) => ({ ...current, snapshot: {
      ...current.snapshot,
      groups: current.snapshot.groups.map((group) => group.id === task.packageId ? assign(group) : {
        ...group, functions: group.functions.map((fn) => fn.id === task.packageId ? assign(fn) : fn),
      }),
      ungroupedFunctions: current.snapshot.ungroupedFunctions.map((fn) => fn.id === task.packageId ? assign(fn) : fn),
    } }));
    setUserSavedMessage("");
  }
  function adoptOperationalReplacement(task: OperationalTask, replacementId: string) {
    const replacement = task.replacements.find((entry) => entry.id === replacementId);
    if (!replacement?.action) return;
    const appliedAbsenceResponse = replacement.absenceResponse ? { ruleId: replacement.id,
      outcome: replacement.absenceResponse.outcome, ...(replacement.absenceResponse.note ? { note: replacement.absenceResponse.note } : {}) } : undefined;
    const adopt = <Package extends GroupDraft | FunctionDraft,>(pkg: Package): Package => {
      const tasks = pkg.tasks ?? [];
      const target = tasks.find((entry) => entry.id === task.taskId && task.taskId.length > 0) ??
        tasks.find((entry) => entry.fromPackage && contentKey(entry.ref) === contentKey(task.ref));
      if (tasks.some((entry) => entry.replacementId === replacementId && entry.replacesTaskId === target?.id)) return pkg;
      const targetId = target ? target.id || newId() : undefined;
      const sourceTask = target
        ? { ...target, id: targetId!, ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}) }
        : { id: newId(), ref: task.ref, context: "", flexible: true, assignedPersonId: null,
          startMinuteOfDay: null, endMinuteOfDay: null, fromPackage: true as const, ...(appliedAbsenceResponse ? { appliedAbsenceResponse } : {}) };
      return { ...pkg, tasks: [
        ...(target ? tasks.map((entry) => entry === target ? sourceTask : entry) : [...tasks, sourceTask]),
        { id: newId(), ref: replacement.action!, context: target?.context ?? task.context, flexible: true,
          assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null, replacementId,
          replacesTaskId: sourceTask.id, ...(target?.ref.stepId ? { timing: target.timing, flexible: target.flexible,
            startMinuteOfDay: target.startMinuteOfDay, endMinuteOfDay: target.endMinuteOfDay } : {}) },
      ] } as Package;
    };
    updateDraft((current) => ({ ...current, snapshot: {
      ...current.snapshot,
      groups: current.snapshot.groups.map((group) => group.id === task.packageId ? adopt(group) : {
        ...group, functions: group.functions.map((fn) => fn.id === task.packageId ? adopt(fn) : fn),
      }),
      ungroupedFunctions: current.snapshot.ungroupedFunctions.map((fn) => fn.id === task.packageId ? adopt(fn) : fn),
    } }));
    setUserSavedMessage("");
  }
  function activateOperationalAbsence(task: OperationalTask, replacementId: string) {
    const rule = task.replacements.find((entry) => entry.id === replacementId);
    if (!rule?.absenceResponse || task.appliedAbsenceResponse) return;
    if (rule.absenceResponse.outcome === "alternative") {
      adoptOperationalReplacement(task, replacementId);
      return;
    }
    const appliedAbsenceResponse = { ruleId: rule.id, outcome: rule.absenceResponse.outcome,
      ...(rule.absenceResponse.note ? { note: rule.absenceResponse.note } : {}) };
    const apply = <Package extends GroupDraft | FunctionDraft,>(pkg: Package): Package => {
      const tasks = pkg.tasks ?? [];
      const index = tasks.findIndex((entry) => entry.id === task.taskId && task.taskId.length > 0 ||
        entry.fromPackage && contentKey(entry.ref) === contentKey(task.ref));
      return { ...pkg, tasks: index >= 0
        ? tasks.map((entry, position) => position === index ? { ...entry, appliedAbsenceResponse } : entry)
        : [...tasks, { id: newId(), ref: task.ref, context: task.context, startMinuteOfDay: null, endMinuteOfDay: null,
          flexible: true, fromPackage: true as const, assignedPersonId: task.assignedPersonId, appliedAbsenceResponse }] } as Package;
    };
    updateDraft((current) => ({ ...current, snapshot: {
      ...current.snapshot,
      groups: current.snapshot.groups.map((group) => group.id === task.packageId ? apply(group) : {
        ...group, functions: group.functions.map((fn) => fn.id === task.packageId ? apply(fn) : fn),
      }),
      ungroupedFunctions: current.snapshot.ungroupedFunctions.map((fn) => fn.id === task.packageId ? apply(fn) : fn),
    } }));
    setUserSavedMessage("");
  }
  function packageReplacements(pkg: GroupDraft | FunctionDraft, sourceGroupId: string | null): PlanReplacementOption[] {
    const saved = savedPackages.get(pkg.id);
    const template = !draft.baseSnapshot && catalog?.templates.find((item) => item.id === ("originTemplate" in pkg ? pkg.originTemplate?.templateId : null) || item.id === draft.sourceTemplateId);
    const captured = variant?.before.replacements?.get(pkg.id);
    if (captured) return captured as PlanReplacementOption[];
    const rules = saved?.replacements ?? (saved || (variant && draft.baseSnapshot) ? [] : "sourceGroupId" in pkg
      ? parseReplacements(catalog?.groups.find((group) => group.id === sourceGroupId)?.replacement_rules) ?? []
      : (template ? (sourceGroupId ? template.structure.groups.find((group) => group.groupId === sourceGroupId)?.functions : template.structure.ungroupedFunctions)
        ?.find((slot) => slot.id === ("originTemplate" in pkg ? pkg.originTemplate?.slotId : pkg.id))?.replacements ?? [] : []));
    return rules.map((rule) => ({ ...rule,
      available: "content" in rule ? Boolean(rule.content) : undefined,
      groupName: "groupName" in rule ? rule.groupName as string | null : catalog?.groups.find((group) => group.id === rule.groupId)?.name ?? null,
      areaName: "areaName" in rule ? rule.areaName as string | null : catalog?.areas.find((area) => area.id === rule.areaId)?.name ?? null,
    }));
  }
  const planLibrary = useMemo(() => {
    const items = new Map((catalog?.library ?? []).map((item) => [contentVersionKey(item), item]));
    if (draft.baseSnapshot) {
      const packages = [...draft.baseSnapshot.groups, ...draft.baseSnapshot.groups.flatMap((group) => group.functions), ...draft.baseSnapshot.ungroupedFunctions];
      const contents = packages.flatMap((pkg) => [...pkg.content, ...(pkg.tasks ?? []).map((task) => task.content), ...(pkg.replacements ?? []).flatMap((rule) => rule.content ? [rule.content] : [])]);
      for (const content of contents) {
        const key = contentVersionKey(content);
        const current = items.get(key);
        items.set(key, {
          ...content,
          version: content.version ?? undefined,
          selectable: current?.selectable ?? false,
          availableForPlan: true,
          notices: content.notices,
        });
      }
    }
    const draftPackages = [...draft.snapshot.groups, ...draft.snapshot.groups.flatMap((group) => group.functions), ...draft.snapshot.ungroupedFunctions];
    const draftRefs = draftPackages.flatMap((pkg) => [...pkg.content, ...(pkg.tasks ?? []).map((task) => task.ref)]);
    for (const ref of draftRefs) {
      const key = contentVersionKey(ref);
      if (!items.has(key)) items.set(key, {
        ...ref,
        title: `Nicht verfügbar (${ref.kind}) · ${ref.id}`,
        description: null,
        selectable: false,
        availableForPlan: true,
        notices: ["Nicht mehr auflösbar; vor dem Speichern manuell entfernen."],
      });
    }
    return [...items.values()];
  }, [catalog, draft.baseSnapshot, draft.snapshot]);

  function switchPlan(id: string | null) {
    if (variant || saving || pendingPlanId) return;
    if (dirty || userAbsence) {
      if (id) {
        confirmationTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setPendingPlanId(id);
        return;
      }
      if (!window.confirm("Ungespeicherte Änderungen verwerfen?")) return;
    }
    return loadPlan(id);
  }

  function resolvePlanConfirmation(discard: boolean) {
    if (!pendingPlanId) return;
    setPendingPlanId(null);
    if (discard) void loadPlan(pendingPlanId);
  }

  function confirmPickerMutation(id: string, action: "archive" | "delete"): boolean {
    if (selectedId !== id || (!dirty && !userAbsence)) return true;
    const actionLabel = action === "archive" ? "archiviert" : "endgültig gelöscht";
    return window.confirm(`Der geöffnete Plan und seine ungespeicherten Änderungen werden ${actionLabel}. Fortfahren?`);
  }

  function clearSelectedPlan() {
    setSelectedId(null);
    setLoadedPlanTitle(null);
    setVersion(null);
    setDraft(catalog ? currentStandardDraft(catalog, regularDraft.startDate, regularDraft.endDate)
      : emptyDraft(regularDraft.startDate, regularDraft.endDate));
    setDirty(false);
    setVersionConflict(false);
    setStaffingMode(false);
    setVariant(null);
    setUserAbsence(null);
    setUserSavedMessage("");
    setError("");
    setFailedPlan(null);
    setExpandedGroups([]);
    setCopyTarget(null);
    setCopyFeedback("");
    setBaselineFeedback("");
  }

  function updatePickedPlan(plan: OrganizationPlanListItem) {
    setPlans((current) => {
      const existing = current.find(({ id }) => id === plan.id);
      const updated = { id: plan.id, title: plan.title, start_date: plan.start_date, end_date: plan.end_date,
        source_template_title: plan.source_template_title, version: plan.version, updated_at: plan.updated_at };
      return existing ? current.map((entry) => entry.id === plan.id ? updated : entry) : [updated, ...current];
    });
    if (selectedId !== plan.id) return;
    if (plan.archived_at) {
      clearSelectedPlan();
      return;
    }
    setVersion(plan.version);
    if (draft.title === loadedPlanTitle) setDraft((current) => ({ ...current, title: plan.title }));
    setLoadedPlanTitle(plan.title);
  }

  function deletePickedPlan(id: string) {
    setPlans((current) => current.filter((plan) => plan.id !== id));
    if (selectedId === id) clearSelectedPlan();
  }

  async function loadPlan(id: string | null) {
    planRequest.current?.abort();
    setFailedPlan(null);
    if (!id) {
      setOpeningId(null);
      setStaffingMode(false);
      setUserAbsence(null); setUserSavedMessage("");
      setSelectedId(null); setLoadedPlanTitle(null); setVersion(null); setDraft(catalog ? currentStandardDraft(catalog, regularDraft.startDate, regularDraft.endDate) : emptyDraft(regularDraft.startDate, regularDraft.endDate)); setDirty(false); setError(""); setVersionConflict(false); setExpandedGroups([]); setCopyTarget(null); setCopyFeedback("");
      return;
    }
    const request = new AbortController();
    planRequest.current = request;
    setOpeningId(id);
    try {
      const response = await fetch(`/api/office/organization-plans/${encodeURIComponent(id)}`, { cache: "no-store", signal: request.signal });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Der Plan konnte nicht geöffnet werden.");
      if (request.signal.aborted) return;
      const plan = result.plan as PlanRecord;
      const next = planToDraft(plan);
      if (!catalog?.canDelete && plan.snapshot.regularStaffing) next.snapshot = snapshotToDraft(operationalStaffingSnapshot(plan.snapshot, plan.time_zone));
      setSelectedId(plan.id); setLoadedPlanTitle(plan.title); setVersion(plan.version); setDraft(next); setDirty(false); setError(""); setVersionConflict(false);
      setStaffingMode(Boolean(catalog?.canDelete && plan.snapshot.regularStaffing));
      setUserAbsence(null); setUserSavedMessage("");
      if (catalog?.canDelete && plan.snapshot.strategicVariant) {
        const savedVariant = plan.snapshot.strategicVariant;
        setStrategicStep("variants");
        setVariant({ initial: next, draft: next, before: {
          plan: next.snapshot, people: [...catalog.people, ...savedVariant.people], work: { intervals: savedVariant.sourceIntervals },
          taskProfiles: plan.snapshot.taskProfiles, rules: plan.snapshot.organizationRules,
        }, intervals: savedVariant.intervals, people: savedVariant.people, source: savedVariant.source, expandedGroups: [] });
        setVariantSavedMessage("Gespeicherte strategische Variante geöffnet.");
      } else {
        setVariant(null);
        setVariantSavedMessage("");
      }
      setExpandedGroups([]); setCopyTarget(null); setCopyFeedback(""); setBaselineFeedback("");
    } catch (reason) {
      if (!request.signal.aborted) setFailedPlan({ id, message: reason instanceof Error ? reason.message : "Der Plan konnte nicht geöffnet werden." });
    } finally {
      if (!request.signal.aborted) setOpeningId(null);
    }
  }

  function applyCurrentStandards() {
    if (variant || saving || selectedId || !catalog) return;
    if (dirty && !window.confirm("Ungespeicherte Änderungen durch die Standardorganisation für diesen Zeitraum ersetzen?")) return;
    setDraft(currentStandardDraft(catalog, regularDraft.startDate, regularDraft.endDate));
    setDirty(true);
    setError("");
  }

  function updateDraft(update: (current: DraftPlan) => DraftPlan) {
    if (variant) {
      setVariant((current) => current && { ...current, draft: update(current.draft) });
      return;
    }
    setDraft((current) => update(current));
    setDirty(true);
  }

  function updateGroup(groupId: string, update: (group: GroupDraft) => GroupDraft) {
    updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, groups: current.snapshot.groups.map((group) => group.id === groupId ? update(group) : group) } }));
  }

  function updateFunction(groupId: string | null, functionId: string, update: (fn: FunctionDraft) => FunctionDraft) {
    updateDraft((current) => ({
      ...current,
      snapshot: groupId
        ? { ...current.snapshot, groups: current.snapshot.groups.map((group) => group.id === groupId ? { ...group, functions: group.functions.map((fn) => fn.id === functionId ? update(fn) : fn) } : group) }
        : { ...current.snapshot, ungroupedFunctions: current.snapshot.ungroupedFunctions.map((fn) => fn.id === functionId ? update(fn) : fn) },
    }));
  }

  function navigateToFinding(groupId: string | undefined, packageId?: string) {
    if (groupId) setExpandedGroups((current) => current.includes(groupId) ? current : [...current, groupId]);
    requestAnimationFrame(() => {
      const tasks = packageId ? document.getElementById(`organization-plan-tasks-${packageId}`) as HTMLDetailsElement | null : null;
      if (tasks && !tasks.open) {
        tasks.open = true;
        tasks.dispatchEvent(new Event("toggle"));
      }
      const target = tasks ?? (packageId ? document.getElementById(`organization-plan-function-${packageId}`) : null) ??
        (groupId ? document.getElementById(`organization-plan-group-${groupId}`) : null);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    });
  }

  function addGroup() {
    const id = newId();
    updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, groups: [...current.snapshot.groups, {
      id, sourceGroupId: null, date: current.startDate, name: "Neue Gruppe", sortOrder: current.snapshot.groups.length,
      startMinuteOfDay: null, endMinuteOfDay: null, areaIds: [], personIds: [], note: "", content: [], functions: [],
    }] } }));
    setExpandedGroups((current) => [...current, id]);
  }

  function addExistingGroup(sourceId: string) {
    const source = catalog?.groups.find((group) => group.id === sourceId);
    if (!source) return;
    const id = newId();
    updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, groups: [...current.snapshot.groups, {
      id, sourceGroupId: source.id, date: current.startDate, name: source.name, sortOrder: current.snapshot.groups.length,
      startMinuteOfDay: source.start_minute_of_day, endMinuteOfDay: source.end_minute_of_day,
      areaIds: source.areaIds, personIds: source.personIds, note: "", content: source.content_refs, functions: [],
      tasks: materializeTaskTimings(source.task_timings, source.content_refs, source.content_refs, newId),
    }] } }));
    setExpandedGroups((current) => [...current, id]);
  }

  function applyTemplate(template: Template) {
    if (variant || saving) return;
    if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und Vorlage übernehmen?")) return;
    const unavailable = template.structure.groups.find(({ groupId }) => !catalog?.groups.some((group) => group.id === groupId && !group.archived_at));
    if (unavailable) {
      setError(`Die Quellgruppe ${unavailable.groupId} ist nicht verfügbar.`);
      return;
    }
    const next = templateDraft(template, catalog!, draft.startDate);
    if (template.structure.standardWeekdays?.length) {
      const startDate = draft.startDate;
      const endDate = draft.endDate === startDate ? addDays(startDate, 6) : draft.endDate;
      next.snapshot = currentStandardDraft({ ...catalog!, templates: [template] }, startDate, endDate).snapshot;
      next.endDate = endDate;
    }
    setDraft(next); setSelectedId(null); setVersion(null); setDirty(true); setError(""); setVersionConflict(false);
    setTemplateWarning(template.notices.join(" "));
    setExpandedGroups([]);
  }

  function requestBaselineCapture() {
    if (variant) return;
    updateDraft((current) => ({ ...current, workloadBaselineAction: "capture" }));
    setBaselineFeedback("");
  }

  function requestBaselineRemoval() {
    if (variant) return;
    updateDraft((current) => ({ ...current, workloadBaselineAction: "clear" }));
    setBaselineFeedback("");
  }

  const canCaptureBaseline = Boolean(!scheduleLoading && schedule && (schedule.status === "complete" || schedule.status === "empty") &&
    schedule.coverage?.people.some(({ status }) => status === "complete"));

  async function save() {
    if (variant || saving || !regularDraft.title.trim()) return;
    const saveAsWish = Boolean(catalog?.canDelete && strategicStep === "wish" && !regularDraft.baseSnapshot?.regularStaffing);
    const createNew = !selectedId || saveAsWish;
    const title = saveAsWish ? `Wunschorganisation · ${regularDraft.title.replace(/^Wunschorganisation ·\s*/, "")}`.slice(0, 100) : regularDraft.title;
    setSaving(true); setError("");
    try {
      const response = await fetch(!createNew && selectedId ? `/api/office/organization-plans/${selectedId}` : "/api/office/organization-plans", {
        method: createNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          startDate: regularDraft.startDate,
          endDate: regularDraft.endDate,
          note: regularDraft.note,
          sourceTemplateId: regularDraft.sourceTemplateId,
          snapshot: withoutUnassignedSegments(regularDraft.snapshot),
          workloadBaselineAction: saveAsWish ? "clear" : regularDraft.workloadBaselineAction,
          version: version ?? undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setVersionConflict(result?.code === "VERSION_CONFLICT");
        throw new Error(result.error ?? "Plan konnte nicht gespeichert werden.");
      }
      const plan = result.plan as PlanRecord;
      setSelectedId(plan.id); setLoadedPlanTitle(plan.title); setVersion(plan.version); setDraft(planToDraft(plan)); setDirty(false); setVersionConflict(false);
      setBaselineFeedback(result.baselineWarning ?? (draft.workloadBaselineAction === "capture" && plan.snapshot.workloadBaseline
        ? `Dienstplanstand mit ${plan.snapshot.workloadBaseline.intervals.length} geplanten Intervallen bestätigt.`
        : ""));
      await loadPlans();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Plan konnte nicht gespeichert werden.");
    } finally { setSaving(false); }
  }

  async function saveOperationalPlan() {
    if (catalog?.canDelete || !selectedId || (!dirty && !userAbsence) || saving) return;
    const isExistingOperationalPlan = Boolean(draft.baseSnapshot?.operationalPlan);
    const sourceTitle = plans.find((plan) => plan.id === selectedId)?.title ?? draft.title;
    setSaving(true); setError(""); setUserSavedMessage("");
    try {
      const response = await fetch(isExistingOperationalPlan
        ? `/api/office/organization-plans/${encodeURIComponent(selectedId)}`
        : "/api/office/organization-plans", {
        method: isExistingOperationalPlan ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isExistingOperationalPlan ? { version, sourceTemplateId: draft.sourceTemplateId, workloadBaselineAction: "preserve" }
            : { operationalFromId: selectedId }),
          title: isExistingOperationalPlan ? draft.title : `Operativ · ${sourceTitle}`.slice(0, 100),
          startDate: draft.startDate,
          endDate: draft.endDate,
          note: draft.note,
          snapshot: withoutUnassignedSegments(operationalSnapshot),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Operativer Plan konnte nicht separat gespeichert werden.");
      const plan = result.plan as PlanRecord;
      setPlans((current) => [plan, ...current.filter((entry) => entry.id !== plan.id)]);
      setSelectedId(plan.id); setLoadedPlanTitle(plan.title); setVersion(plan.version); setDraft(planToDraft(plan)); setDirty(false);
      setUserAbsence(null);
      setUserSavedMessage(isExistingOperationalPlan
        ? `„${plan.title}“ wurde aktualisiert. Die vorgesehene Organisation blieb unverändert.`
        : `„${plan.title}“ ist separat gespeichert. Die vorgesehene Organisation blieb unverändert.`);
      await loadPlans();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Operativer Plan konnte nicht separat gespeichert werden.");
    } finally { setSaving(false); }
  }

  async function saveVariant() {
    if (!variant || !catalog?.canDelete || saving) return;
    setSaving(true); setError(""); setVariantSavedMessage("");
    const strategicVariant: OrganizationPlanStrategicVariant = {
      source: variant.source,
      sourceIntervals: [...(variant.before.work?.intervals ?? [])],
      intervals: [...variant.intervals],
      people: variant.people.map((person) => ({ ...person, hypothetical: true })),
    };
    try {
      const response = await fetch("/api/office/organization-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Variante · ${variant.draft.title}`.slice(0, 100),
          startDate: variant.draft.startDate,
          endDate: variant.draft.endDate,
          note: variant.draft.note,
          sourceTemplateId: variant.draft.sourceTemplateId,
          snapshot: withoutUnassignedSegments(variant.draft.snapshot),
          workloadBaselineAction: "clear",
          strategicVariant,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Variante konnte nicht separat gespeichert werden.");
      const plan = result.plan as PlanRecord;
      setPlans((current) => [plan, ...current]);
      setVariantSavedMessage(`„${plan.title}“ ist als eigener Organisationsplan gespeichert.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Variante konnte nicht separat gespeichert werden.");
    } finally { setSaving(false); }
  }

  async function copyPlan() {
    if (variant || saving || !selectedId || !copyTarget) return;
    if (dirty && !window.confirm("Die Kopie basiert auf dem gespeicherten Stand. Der aktuelle ungespeicherte Entwurf bleibt geöffnet und unverändert.")) return;
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/office/organization-plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ copyFromId: selectedId, startDate: copyTarget.startDate, endDate: copyTarget.endDate }) });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Kopie konnte nicht angelegt werden.");
      const plan = result.plan as PlanRecord;
      setPlans((current) => [plan, ...current]);
      if (dirty) setCopyFeedback("Kopie aus dem gespeicherten Stand erstellt. Der aktuelle Entwurf blieb unverändert.");
      else { setSelectedId(plan.id); setLoadedPlanTitle(plan.title); setVersion(plan.version); setDraft(planToDraft(plan)); setDirty(false); }
      setCopyTarget(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Kopie konnte nicht angelegt werden."); }
    finally { setSaving(false); }
  }

  async function deletePlan() {
    if (variant || saving || !selectedId || !catalog?.canDelete || !window.confirm("Diesen Organisationsplan endgültig löschen?")) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/office/organization-plans/${selectedId}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Plan konnte nicht gelöscht werden.");
      setPlans((current) => current.filter((plan) => plan.id !== selectedId));
      setSelectedId(null); setVersion(null); setDraft(catalog ? currentStandardDraft(catalog, regularDraft.startDate, regularDraft.endDate) : emptyDraft(regularDraft.startDate, regularDraft.endDate)); setDirty(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Plan konnte nicht gelöscht werden."); }
    finally { setSaving(false); }
  }

  const timeZone = draft.basePeriod?.timeZone ?? catalog?.timeZone ?? PLANNING_TIME_ZONE;
  const period = { startDate: draft.startDate, endDate: draft.endDate, timeZone };
  const duration = Date.parse(draft.endDate) - Date.parse(draft.startDate);

  function assignedTasksFor(personId: string) {
    const functionPackage = (fn: FunctionDraft, groupId?: string, groupName = fn.title, group?: GroupDraft) => ({
      id: fn.id, groupId, groupName, content: fn.content, tasks: fn.tasks, group,
      assignments: fn.assignments,
      assignees: fn.assignments?.length ? [] : fn.assignedPersonId ? [fn.assignedPersonId] : [],
    });
    const packages = draft.snapshot.groups.flatMap((group) => {
      const groupAssignees = group.packagePersonId === undefined ? group.personIds : group.packagePersonId ? [group.packagePersonId] : [];
      return [
        { id: group.id, groupId: group.id, groupName: group.name, content: group.content, tasks: group.tasks, assignees: groupAssignees, group, assignments: undefined },
        ...group.functions.map((fn) => functionPackage(fn, group.id, group.name, group)),
      ];
    });
    return [...packages, ...draft.snapshot.ungroupedFunctions.map((fn) => functionPackage(fn))].flatMap((pkg) => {
      const tasks = packageTaskInputs(pkg.content, pkg.tasks, (ref) => chainContents.get(contentKey(ref)));
      return tasks.flatMap((task) => {
        const step = task.ref.stepId ? chainContents.get(contentKey({ kind: "chain", id: task.ref.id }))?.steps?.find(({ id }) => id === task.ref.stepId) : undefined;
        if (step?.required === false && !task.chainScheduled) return [];
        const taskPeople = task.assignedPersonId ? [task.assignedPersonId] : task.replacementId || task.needsReassignment ? [] :
          pkg.assignments?.length ? pkg.assignments.map(({ personId: id }) => id) : pkg.assignees;
        return taskPeople.filter((id) => id === personId && (task.assignedPersonId || !task.excludedAssigneeIds?.includes(id))).map((id) => {
          const assignment = task.assignedPersonId ? undefined : pkg.assignments?.find((entry) => entry.personId === id);
          const window = task.startMinuteOfDay !== null && task.endMinuteOfDay !== null
            ? `${formatClockTime(task.startMinuteOfDay)}–${formatClockTime(task.endMinuteOfDay)}`
            : assignment ? `${formatClockTime(assignment.startMinuteOfDay)}–${formatClockTime(assignment.endMinuteOfDay)}`
              : pkg.group && pkg.group.startMinuteOfDay !== null && pkg.group.endMinuteOfDay !== null
                ? `${formatClockTime(pkg.group.startMinuteOfDay)}–${formatClockTime(pkg.group.endMinuteOfDay)}` : "Zeitfenster offen";
          const capability = planTaskSuitability(planProfiles, id, task.ref, "regular", pkg.group?.sourceGroupId);
          const capabilityLabel = capability === "included" ? "Fähigkeit bestätigt" : capability === "excluded" ? "ausgeschlossen · offen" :
            capability === "pending" ? "Fähigkeit zu prüfen · offen" : "Profilinformation fehlt · offen";
          return { groupId: pkg.groupId, packageId: pkg.id, groupName: pkg.groupName,
            title: step?.title ?? planLibrary.find((item) => contentKey(item) === contentKey(task.ref))?.title ?? task.ref.id,
            context: `Zuständigkeit vorgesehen · ${task.context ? `${task.context} · ` : ""}${window} · ${task.flexible ? "flexibel" : "durchgehende Besetzung"} · ${capabilityLabel}` };
        });
      });
    });
  }

  function editorImpact(work: ImpactState["work"], plan: OrganizationPlanDraft = draft.snapshot): ImpactState {
    return {
      plan: withoutUnassignedSegments(plan), people: planPeople, work, taskProfiles: planProfiles, rules: planRules,
      contentTitles: new Map(planLibrary.flatMap((item) => [[contentKey(item), item.title] as const,
        ...(organizationChainStepContents(item) ?? []).map((step) => [contentKey(step), step.title] as const)])),
      chainContents,
      unresolvedRuleRefs: frozenImpact?.unresolvedRuleRefs,
      replacements: new Map([
        ...draft.snapshot.groups.flatMap((group) => [group, ...group.functions].map((pkg) => [pkg.id, packageReplacements(pkg, group.sourceGroupId)] as const)),
        ...draft.snapshot.ungroupedFunctions.map((fn) => [fn.id, packageReplacements(fn, null)] as const),
      ]),
    };
  }

  function startVariant() {
    if (variant || saving || !(duration >= 0 && duration <= 6 * 86_400_000)) return;
    setStrategicStep("variants");
    setVariantSavedMessage("");
    const baseline = draft.savedWorkloadBaseline;
    const confirmed = schedule?.provider !== "TIMEMONKEY" && baseline?.period.startDate === period.startDate && baseline.period.endDate === period.endDate && baseline.period.timeZone === timeZone ? baseline : null;
    const work = confirmed ? impactWorkFromBaseline(confirmed) : variantWorkFromSchedule(scheduleLoading ? null : schedule, period);
    const when = (value?: string) => value && Number.isFinite(Date.parse(value)) ? ` · ${formatBaselineInstant(value, timeZone)}` : "";
    const source = confirmed ? `Bestätigte externe Arbeitszeit (${confirmed.source.provider})${when(confirmed.capturedAt)}`
      : work ? `Vorhandener externer Abruf (${schedule?.provider})${when(schedule?.retrievedAt)}` : "Keine nachgewiesenen Arbeitszeiten für diesen Zeitraum";
    const initial = copyPlanData(regularDraft);
    const { replacements, contentTitles, unresolvedRuleRefs, chainContents: previousChains, ...impact } = editorImpact(work);
    const before: ImpactState = {
      ...copyPlanData(impact), plan: initial.snapshot, contentTitles: new Map(contentTitles), unresolvedRuleRefs: new Set(unresolvedRuleRefs),
      chainContents: new Map(copyPlanData([...(previousChains ?? [])])),
      replacements: new Map(copyPlanData([...(replacements ?? [])])),
    };
    setVariant({ initial, draft: initial, before, draftRules: copyPlanData(catalog?.organizationRules), intervals: before.work?.intervals ?? [], people: [], source, expandedGroups });
  }

  function resetVariant() {
    if (!variant) return;
    setExpandedGroups(variant.expandedGroups);
    setVariant({ ...variant, draft: variant.initial, intervals: variant.before.work?.intervals ?? [], people: [] });
    setVariantSavedMessage("");
    setVariantReset((current) => current + 1);
  }

  function endVariant() {
    if (!variant || !window.confirm("Planungsvariante beenden? Hypothetische Änderungen gehen verloren. Die ursprüngliche Planung bleibt unverändert.")) return;
    setExpandedGroups(variant.expandedGroups);
    setVariant(null);
    setVariantSavedMessage("");
  }

  const impactInput = useMemo<ImpactInput>(() => {
    if (variant) return { ...period, before: variant.before, after: editorImpact(variantWork(variant.before.work, variant.intervals)) };
    if (!selectedId) return { ...period, after: editorImpact(scheduleLoading ? undefined : variantWorkFromSchedule(schedule, period)) };
    const before = frozenImpact ?? undefined;
    const savedVariantIntervals = draft.baseSnapshot?.strategicVariant?.intervals;
    const savedWork = savedVariantIntervals ? { intervals: savedVariantIntervals } : draft.workloadBaselineAction === "clear" ? undefined : before?.work;
    const liveWork = variantWorkFromSchedule(scheduleLoading ? null : schedule, period);
    const currentWork = liveWork ?? savedWork;
    const staffing = draft.baseSnapshot?.regularStaffing;
    if (!catalog?.canDelete && userAbsence) {
      const work = staffing ? regularStaffingWork(staffing) : currentWork;
      const before = editorImpact(work);
      const after = editorImpact(assumePersonAbsent(
        work, userAbsence.personId, userAbsence.startDate, userAbsence.endDate, period.timeZone,
      ), operationalSnapshot);
      return { ...period, before: staffing ? { ...before, actualAssignments: actualRegularAssignments(staffing) } : before,
        after: staffing ? { ...after, actualAssignments: timedFunctionAssignments(after.plan, period.timeZone, period.startDate, chainContents) } : after };
    }
    const afterWork = staffing ? regularStaffingWork(staffing) : catalog?.canDelete ? savedWork : currentWork;
    const after = editorImpact(afterWork, draft.snapshot);
    return { before, after: staffing ? { ...after, actualAssignments: actualRegularAssignments(staffing) } : after,
      startDate: draft.startDate, endDate: draft.endDate, beforePeriod: draft.basePeriod,
      timeZone: draft.basePeriod?.timeZone ?? catalog?.timeZone ?? PLANNING_TIME_ZONE };
  }, [variant, selectedId, period.startDate, period.endDate, period.timeZone, scheduleLoading, schedule,
    frozenImpact, draft.snapshot, draft.baseSnapshot, draft.basePeriod, draft.startDate, draft.endDate,
    draft.workloadBaselineAction, draft.sourceTemplateId, planPeople, planProfiles, planRules, planLibrary, catalog, userAbsence, operationalSnapshot, chainContents]);
  const variantFindings = useMemo(() => variant ? analyzeOrganizationImpact(impactInput).findings : [], [variant, impactInput]);

  const liveTimeMonkeyWork = !variant && selectedId && !scheduleLoading && schedule?.provider === "TIMEMONKEY" && variantWorkFromSchedule(schedule, period);
  const ownerStrategy = Boolean(catalog?.canDelete);
  const showPlanEditor = !ownerStrategy || strategicStep === "wish" || (strategicStep === "variants" && Boolean(variant));
  const showExternalContext = !ownerStrategy || strategicStep === "compare" || (strategicStep === "variants" && Boolean(variant));
  const showAnalysis = !ownerStrategy || strategicStep === "compare" || (strategicStep === "variants" && Boolean(variant));
  const selectedWishPlan = selectedId && version !== null && draft.baseSnapshot && !draft.baseSnapshot.regularStaffing &&
    !draft.baseSnapshot.operationalPlan && !draft.baseSnapshot.strategicVariant && !dirty
    ? { id: selectedId, version, title: plans.find((plan) => plan.id === selectedId)?.title ?? draft.title,
      startDate: draft.basePeriod?.startDate ?? draft.startDate, snapshot: draft.baseSnapshot }
    : undefined;
  const savedStaffingPlan = selectedId && version !== null && draft.baseSnapshot?.regularStaffing && draft.basePeriod
    ? { id: selectedId, version, title: draft.title, start_date: draft.basePeriod.startDate,
      end_date: draft.basePeriod.endDate, snapshot: draft.baseSnapshot }
    : undefined;
  const actualComparison = useMemo(() => {
    if (!ownerStrategy || strategicStep !== "compare" || variant) return null;
    const live = draft.baseSnapshot?.regularStaffing ? impactInput.after.work : variantWorkFromSchedule(scheduleLoading ? null : schedule, period);
    const assignments = draft.baseSnapshot?.regularStaffing ? actualRegularAssignments(draft.baseSnapshot.regularStaffing)
      : draft.baseSnapshot?.operationalPlan ? timedFunctionAssignments(draft.snapshot, period.timeZone, period.startDate, chainContents) : [];
    return { ...compareFunctionStaffing({ ...impactInput.after, work: live }, period, assignments), hasWork: Boolean(live) };
  }, [ownerStrategy, strategicStep, variant, scheduleLoading, schedule, period.startDate, period.endDate, period.timeZone, draft.baseSnapshot, draft.snapshot, chainContents, impactInput.after]);
  const functionSelection: FunctionSelectionContext = {
    date: draft.startDate, timeZone, concrete: !ownerStrategy || Boolean(variant),
    work: ownerStrategy ? impactInput.after.work : scheduleLoading ? undefined : variantWorkFromSchedule(schedule, period), chains: chainContents,
    assignments: timedFunctionAssignments(draft.snapshot, timeZone, draft.startDate, chainContents),
  };
  const shareHref = selectedId && draft.baseSnapshot?.operationalPlan ? `/office/organization-plans/${encodeURIComponent(selectedId)}/team` : null;

  if (loading) return <section className="planning-placeholder" role="status">Organisationspläne werden geladen …</section>;
  if (!catalog) return <section className="planning-placeholder" role="alert"><h2>Organisationspläne nicht verfügbar</h2><p>{error}</p><button type="button" onClick={() => { setLoading(true); setListRetry((count) => count + 1); }}>Erneut versuchen</button></section>;
  return <>
    {!catalog.canDelete ? <div inert={!!pendingPlanId}>
    <OrganizationPlanUserResponse
      key={`${selectedId ?? ""}:${draft.startDate}:${draft.endDate}`}
      startDate={draft.startDate}
      endDate={draft.endDate}
      operationalPlanTitle={draft.baseSnapshot?.operationalPlan ? draft.title
        : `Operativ · ${plans.find((plan) => plan.id === selectedId)?.title ?? draft.title}`.slice(0, 100)}
      selectedId={selectedId}
      tasks={operationalTasks}
      people={catalog.people}
      schedule={schedule}
      scheduleLoading={scheduleLoading}
      absence={userAbsence}
      impact={selectedId && <OrganizationPlanImpact title="Ersatzpersonen und verbleibende Probleme" input={impactInput}
        areaNames={catalog.areas} operational={!!userAbsence} defaultOpen={!!userAbsence}
        key={userAbsence ? `${userAbsence.personId}:${userAbsence.startDate}:${userAbsence.endDate}` : "regular"} />}
      dirty={dirty || !!userAbsence}
      saving={saving}
      error={error}
      savedMessage={userSavedMessage}
      onPlanSelect={(id) => void switchPlan(id || null)}
      opening={!!openingId}
      onAssign={assignOperationalTask}
      onAdoptReplacement={adoptOperationalReplacement}
      onActivateAbsenceResponse={activateOperationalAbsence}
      onAbsence={(personId, startDate, endDate) => setUserAbsence({ personId, startDate, endDate })}
      onClearAbsence={() => setUserAbsence(null)}
      onRefresh={() => setScheduleRefresh((count) => count + 1)}
      onSave={() => void saveOperationalPlan()}
      shareHref={shareHref}
      savedVersion={draft.baseSnapshot?.operationalPlan ? version : null}
    />
    {failedPlan && <p role="alert">{failedPlan.message} <button type="button" onClick={() => void switchPlan(failedPlan.id)}>Erneut versuchen</button></p>}
    </div> :
    <section className="organization-plans" aria-labelledby="organization-plans-heading" inert={!!pendingPlanId}>
      <header className="organization-plans-header">
        <div><h2 id="organization-plans-heading">{ownerStrategy ? "Strategische Praxisplanung" : "Direkter Organisationsabgleich"}</h2><p>{ownerStrategy
          ? "Wunschorganisation und Team zuerst klären, anschließend abgleichen und Varianten prüfen."
          : "Wochentagsstandards mit dem aktuell abgerufenen Dienstplan vergleichen."}</p></div>
        {!variant && <div className="organization-plan-actions">{ownerStrategy ? <>
          {shareHref && <a className="button" href={shareHref}>Gespeicherten Teamstand öffnen</a>}
          {strategicStep === "wish" && <>
            {!selectedId && <button type="button" onClick={applyCurrentStandards} disabled={saving || !!openingId}>Wunsch aus Standards aufbauen</button>}
            <a className="button" href="/practice/organization">Organisationsgrundlagen bearbeiten</a>
            {selectedWishPlan && <button type="button" onClick={() => setStaffingMode(true)} disabled={saving || !!openingId}>Reguläre Personalbesetzung erstellen</button>}
          </>}
          {strategicStep === "variants" && <button type="button" onClick={startVariant} disabled={saving || !!openingId || !(duration >= 0 && duration <= 6 * 86_400_000)}>Variante beginnen</button>}
        </> : <>
          {!selectedId && <button type="button" onClick={applyCurrentStandards} disabled={saving || !!openingId}>Standardorganisation anwenden</button>}
          <button type="button" onClick={() => switchPlan(null)}>Direkten Abgleich öffnen</button>
          {selectedId && <button type="button" onClick={() => { setCopyFeedback(""); setCopyTarget({ startDate: addDays(regularDraft.startDate, 7), endDate: addDays(regularDraft.endDate, 7) }); }} disabled={saving || !!openingId}>Wochenkopie</button>}
          {selectedId && catalog.canDelete && <button type="button" className="button-danger" onClick={() => void deletePlan()} disabled={saving || !!openingId}>Löschen</button>}
          <button type="button" onClick={startVariant} disabled={saving || !!openingId || !(duration >= 0 && duration <= 6 * 86_400_000)}>Planungsvariante ausprobieren</button>
        </>}</div>}
      </header>

      {ownerStrategy && <nav className="organization-strategy-steps" aria-label="Strategische Planungsschritte">
        {([
          ["wish", "1 · Wunschorganisation"], ["team", "2 · Tatsächliches Team"],
          ["compare", "3 · Soll–Ist-Abgleich"], ["variants", "4 · Strategische Varianten"],
        ] as const).map(([step, label]) => <button key={step} type="button" aria-pressed={strategicStep === step}
          disabled={Boolean(variant && step !== "variants")} onClick={() => setStrategicStep(step)}>{label}</button>)}
      </nav>}

      {(staffingMode && ownerStrategy || Boolean(savedStaffingPlan && !ownerStrategy)) && <OrganizationPlanStaffingPanel
        key={`${selectedId ?? "new"}:${version ?? 0}`}
        sourceWish={selectedWishPlan}
        savedPlan={savedStaffingPlan}
        people={catalog.people}
        canEdit={ownerStrategy}
        onClose={() => {
          const sourceWishPlanId = savedStaffingPlan?.snapshot.regularStaffing?.sourceWishPlanId;
          if (sourceWishPlanId) void switchPlan(sourceWishPlanId);
          else setStaffingMode(false);
        }}
        onSaved={(plan) => {
          const next = planToDraft(plan);
          setSelectedId(plan.id); setLoadedPlanTitle(plan.title); setVersion(plan.version); setDraft(next); setDirty(false); setStaffingMode(true);
          setPlans((current) => [{ id: plan.id, title: plan.title, start_date: plan.start_date, end_date: plan.end_date,
            source_template_title: plan.source_template_title, version: plan.version, updated_at: plan.updated_at }, ...current.filter(({ id }) => id !== plan.id)]);
          void loadPlans();
        }} />}

      {!variant && selectedId && copyTarget && <section className="organization-plan-context" aria-label="Zielzeitraum der Kopie" inert={!!openingId}>
        <strong>Zielzeitraum der Kopie</strong>
        <label>Von <input type="date" value={copyTarget.startDate} onChange={(event) => setCopyTarget({ ...copyTarget, startDate: event.target.value })} /></label>
        <label>Bis <input type="date" min={copyTarget.startDate} max={addDays(copyTarget.startDate, 6)} value={copyTarget.endDate} onChange={(event) => setCopyTarget({ ...copyTarget, endDate: event.target.value })} /></label>
        <button type="button" onClick={() => void copyPlan()} disabled={saving || copyTarget.endDate < copyTarget.startDate || Date.parse(`${copyTarget.endDate}T00:00:00Z`) - Date.parse(`${copyTarget.startDate}T00:00:00Z`) > 6 * 86_400_000}>Kopie im Zielzeitraum erstellen</button>
        <button type="button" className="button-subtle" onClick={() => setCopyTarget(null)} disabled={saving}>Abbrechen</button>
      </section>}
      {!variant && copyFeedback && <p role="status">{copyFeedback}</p>}

      {ownerStrategy && <section className="organization-strategy-team" hidden={strategicStep !== "team"} aria-labelledby="organization-strategy-team-heading">
        <header><h3 id="organization-strategy-team-heading">Tatsächliches Team</h3><p>{catalog.people.length} Planpersonen · individuelle Profile und Arbeitszeitrahmen</p></header>
        {catalog.people.length ? <ul>{catalog.people.map((person) => {
          const profile = catalog.taskProfiles?.find(({ personId }) => personId === person.id);
          const frame = person.workTimeFrame;
          const profileSummary = profile
            ? `${profile.included.length} geeignet · ${profile.excluded.length} ausgeschlossen · ${profile.pending?.length ?? 0} zu prüfen`
            : "Aufgabenprofil nicht hinterlegt";
          const frameSummary = frame
            ? frame.weeklyMinutes === null ? "Wochenstunden nicht hinterlegt" : `${(frame.weeklyMinutes / 60).toLocaleString("de-DE")} Std./Woche`
            : "Arbeitszeitrahmen nicht hinterlegt";
          return <li key={person.id}><details><summary><span className="planning-person-swatch" style={{ backgroundColor: person.color }} />{person.name} · {profileSummary} · {frameSummary}</summary>
            {profile && <p>Aufgabenprofil: {profileSummary}</p>}
            {!frame && <p>Optionaler Arbeitszeitrahmen nicht hinterlegt. Vertragsgrenzen werden für diese Person nicht geprüft.</p>}
            {frame?.windows.length ? <ul>{frame.windows.map((window, index) => <li key={`${window.weekday}-${index}`}>
              {WEEKDAY_LABELS[window.weekday]} {formatClockTime(window.startMinuteOfDay)}–{formatClockTime(window.endMinuteOfDay)}
            </li>)}</ul> : frame && <p>Keine wiederkehrenden Zeitfenster hinterlegt.</p>}
          </details></li>;
        })}</ul> : <p>Für diese Praxis sind noch keine Planpersonen hinterlegt.</p>}
        <a className="button" href="/practice/organization#planning-people-heading">Team, Profile und Arbeitszeitrahmen bearbeiten</a>
      </section>}

      <div className={variant ? undefined : ownerStrategy && strategicStep === "compare" ? "organization-plan-layout organization-plan-layout-single" : "organization-plan-layout"} hidden={Boolean(staffingMode || savedStaffingPlan) || ownerStrategy && strategicStep === "team"}>
        {!variant && (!ownerStrategy || strategicStep === "wish" || strategicStep === "variants") && <aside className="organization-plan-list" aria-label="Gespeicherte Pläne">
          {ownerStrategy ? <OrganizationPlanPicker canManage selectedId={openingId ?? selectedId} startDate={draft.startDate}
            endDate={draft.endDate} busy={saving || Boolean(pendingPlanId)} opening={Boolean(openingId)} refreshKey={planListRevision}
            onSelect={(id) => void switchPlan(id)} onCreateNew={() => void switchPlan(null)}
            onPlanUpdated={updatePickedPlan} onPlanDeleted={deletePickedPlan}
            onBeforePlanMutation={confirmPickerMutation} /> : <>
            <label htmlFor="organization-plan-select">Plan öffnen</label>
            <select id="organization-plan-select" value={openingId ?? selectedId ?? ""} disabled={saving} onChange={(event) => void switchPlan(event.target.value || null)}>
              <option value="">Neuer Plan</option>
              {plans.map((plan) => <option value={plan.id} key={plan.id}>{organizationPlanOptionLabel(plan)}</option>)}
            </select>
          </>}
          {openingId && <p role="status">Plan wird geöffnet …</p>}
          {failedPlan && <p role="alert">{failedPlan.message} <button type="button" onClick={() => void switchPlan(failedPlan.id)}>Erneut versuchen</button></p>}
          {selectedId && !openingId && <button type="button" disabled={saving} onClick={() => void switchPlan(selectedId)}>Gespeicherten Stand neu laden</button>}
          {strategicStep === "wish" && <div className="organization-template-list" inert={!!openingId}>
            <strong>Vorlage übernehmen</strong>
            {catalog.templates.length ? catalog.templates.map((template) => <button type="button" key={template.id} disabled={!template.selectable} title={template.notices.join(" ")} onClick={() => applyTemplate(template)}><span>{template.title}</span>{template.notices.length > 0 && <small>{template.notices.join(" ")}</small>}</button>) : <span>Keine aktiven Vorlagen</span>}
            {catalog.unavailableTemplateCount > 0 && <small>{catalog.unavailableTemplateCount} Vorlage(n) wegen fehlender oder ungültiger Gruppen gesperrt</small>}
          </div>}
          {selectedId && <p className="organization-plan-version">Version {version} · {plans.find((plan) => plan.id === selectedId)?.source_template_title ?? ""}</p>}
        </aside>}

        <div className="organization-plan-editor" inert={!!openingId} aria-busy={!!openingId}>
          {!variant && (!catalog.people.length || !catalog.templates.some((template) => template.selectable) || catalog.people.some((person) => !catalog.taskProfiles?.some((profile) => profile.personId === person.id))) && <section aria-label="Planungsgrundlagen">
            <h3>Planungsgrundlagen ergänzen</h3>
            <ul>
              {!catalog.people.length && <li>Ohne Planpersonen lässt sich keine Zuständigkeit eintragen. <a href="/practice/organization#planning-people-heading">Planpersonen anlegen</a></li>}
              {!catalog.templates.some((template) => template.selectable) && <li>Ohne verwendbare Vorlage gibt es keinen automatischen Vorschlag für die Wunschorganisation. Manuell planen ist möglich. <a href="/practice/organization#organization-templates-heading">Vorlagen prüfen</a></li>}
              {catalog.people.some((person) => !catalog.taskProfiles?.some((profile) => profile.personId === person.id)) && <li>Ohne bestätigte Aufgabenprofile bleibt die Eignung für einzelne Aufgaben offen. <a href="/practice/organization#planning-people-heading">Aufgabenprofile pflegen</a></li>}
            </ul>
          </section>}
          {variant ? <OrganizationPlanVariantControls key={variantReset} title={variant.initial.title} origin={selectedId ? dirty ? "Entwurf eines gespeicherten Plans" : "Gespeicherter Plan" : "Ungespeicherter Planentwurf"}
            period={period} source={variant.source} sourceIntervals={variant.before.work?.intervals ?? []} intervals={variant.intervals} people={planPeople} temporaryPeople={variant.people} areas={catalog.areas} library={planLibrary} profiles={variant.before.taskProfiles}
            findings={variantFindings} canSave={catalog.canDelete} saving={saving} savedMessage={variantSavedMessage} error={error} onSave={() => void saveVariant()}
            onIntervals={(intervals) => { setVariant((current) => current && { ...current, intervals }); setVariantSavedMessage(""); }}
            onPeople={(people) => { setVariant((current) => current && { ...current, people }); setVariantSavedMessage(""); }} onReset={resetVariant} onEnd={endVariant} /> : <>
          {(!ownerStrategy || strategicStep === "wish") && <div className="organization-plan-fields">
            <label>Titel<input maxLength={100} value={draft.title} onChange={(event) => updateDraft((current) => ({ ...current, title: event.target.value }))} /></label>
            <label>Von<input type="date" value={draft.startDate} onChange={(event) => updateDraft((current) => ({ ...current, startDate: event.target.value, snapshot: { ...current.snapshot, groups: current.snapshot.groups.map((group) => group.date < event.target.value ? { ...group, date: event.target.value } : group) } }))} /></label>
            <label>Bis<input type="date" value={draft.endDate} min={draft.startDate} max={addDays(draft.startDate, 6)} onChange={(event) => updateDraft((current) => ({ ...current, endDate: event.target.value }))} /></label>
          </div>}
          {showExternalContext && <>
          <div className="organization-plan-context" role="status">
            <strong>Aktueller externer Dienstplan</strong>
            {scheduleLoading ? <span>wird geladen …</span> : schedule?.status === "demo" ? <span>Beispieldaten, keine reale Besetzung</span> : schedule && (schedule.status === "complete" || schedule.status === "empty" || schedule.coverageUnproven) ? <span>{schedule.coverageUnproven ? `${schedule.shifts.length} gelieferte Arbeitsintervalle. ${schedule.error ?? "Weitere Zeiten sind unklar."}` : `Nur Leseansicht · ${schedule.shifts.length} Schichten verfügbar`}</span> : <span>{schedule?.error ?? "Keine bestätigten Schichtdaten"}</span>}
            <button type="button" onClick={() => setScheduleRefresh((count) => count + 1)} disabled={scheduleLoading}>Aktualisieren</button>
            {!scheduleLoading && (!schedule?.provider || (schedule.status !== "complete" && schedule.status !== "empty")) &&
              <a href="/practice/calendar-planning">Dienstplanquelle und Zuordnungen prüfen</a>}
            <small>Schichtdaten bleiben eine externe Vergleichsquelle und werden nicht als feste Zuteilung übernommen.</small>
          </div>
          {schedule && schedule.status !== "demo" && schedule.status !== "complete" && schedule.status !== "empty" && <p className="organization-plan-warning">{schedule.error ?? "Der Schichtabruf ist unvollständig oder nicht eingerichtet. Daraus wird keine Abwesenheit abgeleitet."}</p>}
          </>}

          {(!ownerStrategy || strategicStep === "compare") && <section className="organization-plan-baseline" aria-labelledby="organization-plan-baseline-heading">
            <h3 id="organization-plan-baseline-heading">Bestätigter Dienstplanstand</h3>
            <p>Enthält nur extern geplante Zeitintervalle für den gespeicherten Zeitraum. Es werden keine Sollstunden oder tatsächlichen Arbeitszeiten erfasst.</p>
            {draft.savedWorkloadBaseline && draft.workloadBaselineAction !== "clear" && <details className="organization-plan-baseline-details" open>
              <summary>{draft.savedWorkloadBaseline.intervals.length} Intervalle · {draft.savedWorkloadBaseline.source.provider} · bestätigt {formatPlanningDate(draft.savedWorkloadBaseline.period.startDate)} bis {formatPlanningDate(draft.savedWorkloadBaseline.period.endDate)}</summary>
              <ul>{draft.savedWorkloadBaseline.intervals.map((interval, index) => <li key={`${interval.personId}-${interval.startAt}-${index}`}><strong>{interval.personName}</strong> · {formatBaselineInstant(interval.startAt, interval.timeZone)}–{formatBaselineInstant(interval.endAt, interval.timeZone)}</li>)}</ul>
            </details>}
            {draft.workloadBaselineAction === "capture" && <p role="status">Beim Speichern wird die externe Quelle erneut abgerufen. Nur ein vollständiger Abruf ersetzt den bisherigen Dienstplanstand.</p>}
            {draft.workloadBaselineAction === "clear" && <p role="status">Der bestätigte Dienstplanstand wird beim Speichern entfernt.</p>}
            <div className="organization-plan-actions">
              <button type="button" onClick={requestBaselineCapture} disabled={!canCaptureBaseline || saving}>Aktuelle Intervalle ausdrücklich bestätigen</button>
              {draft.workloadBaselineAction !== "preserve" && <button type="button" className="button-subtle" onClick={() => updateDraft((current) => ({ ...current, workloadBaselineAction: "preserve" }))}>Änderung zurücknehmen</button>}
              {draft.savedWorkloadBaseline && draft.workloadBaselineAction !== "clear" && <button type="button" className="button-subtle" onClick={requestBaselineRemoval}>Bestätigten Stand entfernen</button>}
            </div>
            {!canCaptureBaseline && <small>Keine bestätigbare Abdeckung für geplante Arbeitszeit verfügbar. Der Organisationsplan kann trotzdem gespeichert werden.</small>}
            {baselineFeedback && <p role="status">{baselineFeedback}</p>}
          </section>}
          </>}

          {variant && <details className="organization-plan-function"><summary>Gruppen und Zuordnungen der Ausgangsplanung</summary>
            <ul>{variant.before.plan.groups.map((group) => <li key={group.id}>{group.name}: {group.personIds.map((id) => variant.before.people.find((person) => person.id === id)?.name ?? "Nicht auflösbare Planperson").join(", ") || "niemand"}</li>)}</ul>
          </details>}

          <div hidden={!showPlanEditor}>
          {!variant && templateWarning && <p className="organization-plan-warning" role="alert">{templateWarning} Nicht verfügbare Inhalte können in den jeweiligen Inhaltslisten entfernt werden.<button type="button" className="button-subtle" onClick={() => setTemplateWarning("")}>Hinweis schließen</button></p>}
          {!variant && <section className="organization-plan-assignment-index">
            <h3>Aufgaben nach Person</h3>
            {planPeople.map((person) => {
              const tasks = assignedTasksFor(person.id);
              return tasks.length > 0 && <details key={person.id}><summary>{person.name} ({tasks.length})</summary><ul>{tasks.map((task, index) => <li key={`${task.packageId}-${index}`}>
                {task.title}{task.context && ` · ${task.context}`} · {task.groupName} <button type="button" onClick={() => navigateToFinding(task.groupId, task.packageId)}>Im Editor öffnen</button>
              </li>)}</ul></details>;
            })}
            {![...draft.snapshot.groups.flatMap((group) => [group, ...group.functions]), ...draft.snapshot.ungroupedFunctions]
              .some((pkg) => pkg.content.length > 0 || pkg.tasks?.length) && <p>Für den Zeitraum sind keine Aufgaben hinterlegt.</p>}
          </section>}
          <div className="organization-plan-groups-heading"><h3>Gruppen und Funktionen</h3><div className="organization-plan-actions"><select aria-label="Bestehende Gruppe hinzufügen" value="" onChange={(event) => { if (event.target.value) addExistingGroup(event.target.value); }}><option value="">Bestehende Gruppe hinzufügen …</option>{catalog.groups.filter((group) => !group.archived_at).map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}</select><button type="button" onClick={addGroup}>Leere Gruppe hinzufügen</button></div></div>
          {draft.snapshot.groups.map((group, groupIndex) => (
            <fieldset className="organization-plan-group" id={`organization-plan-group-${group.id}`} key={group.id} tabIndex={-1}>
              <legend><button type="button" aria-expanded={expandedGroups.includes(group.id)} onClick={() => setExpandedGroups((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}>{expandedGroups.includes(group.id) ? "▾" : "▸"} {group.name || `Gruppe ${groupIndex + 1}`}</button></legend>
              {expandedGroups.includes(group.id) && <>
                <div className="organization-plan-fields">
                  <label>Gruppenname<input maxLength={100} value={group.name} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, name: event.target.value }))} /></label>
                  <label>Datum<input type="date" min={draft.startDate} max={draft.endDate} value={group.date} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, date: event.target.value }))} /></label>
                  <label>Beginn<input type="time" value={group.startMinuteOfDay === null ? "" : `${String(Math.floor(group.startMinuteOfDay / 60)).padStart(2, "0")}:${String(group.startMinuteOfDay % 60).padStart(2, "0")}`} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, startMinuteOfDay: event.target.value ? Number(event.target.value.slice(0, 2)) * 60 + Number(event.target.value.slice(3)) : null }))} /></label>
                  <label>Ende<input type="time" value={group.endMinuteOfDay === null ? "" : `${String(Math.floor(group.endMinuteOfDay / 60)).padStart(2, "0")}:${String(group.endMinuteOfDay % 60).padStart(2, "0")}`} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, endMinuteOfDay: event.target.value ? Number(event.target.value.slice(0, 2)) * 60 + Number(event.target.value.slice(3)) : null }))} /></label>
                </div>
                {group.sourceGroupId && catalog.groups.find((source) => source.id === group.sourceGroupId)?.archived_at && <p className="organization-plan-warning">Diese Quellgruppe ist archiviert. <button type="button" onClick={() => updateGroup(group.id, (current) => ({ ...current, sourceGroupId: null }))}>Als freie Gruppe übernehmen</button></p>}
                <fieldset className="organization-plan-checks"><legend>Bereiche</legend>{catalog.areas.map((area) => <label key={area.id}><input type="checkbox" checked={group.areaIds.includes(area.id)} onChange={() => updateGroup(group.id, (current) => ({ ...current, areaIds: toggle(current.areaIds, area.id) }))} />{area.name}</label>)}</fieldset>
                <fieldset className="organization-plan-checks"><legend>Team</legend>{planPeople.map((person) => <label key={person.id}><input type="checkbox" checked={group.personIds.includes(person.id)} onChange={() => updateGroup(group.id, (current) => ({ ...current, personIds: toggle(current.personIds, person.id) }))} /><span className="planning-person-swatch" style={{ backgroundColor: person.color }} />{person.name}</label>)}</fieldset>
                <label>Paketzuordnung <select value={group.packagePersonId === undefined ? "team" : group.packagePersonId ?? ""}
                  onChange={(event) => updateGroup(group.id, (current) => ({ ...current, packagePersonId: event.target.value || null }))}>
                  {group.packagePersonId === undefined && <option value="team">Wie bisher: Team</option>}
                  <option value="">Unbesetzt</option>{planPeople.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select></label>
                <label className="organization-plan-note">Gruppennotiz<textarea maxLength={1000} value={group.note} onChange={(event) => updateGroup(group.id, (current) => ({ ...current, note: event.target.value }))} /></label>
                <ContentPicker items={planLibrary} selected={group.content} tasks={group.tasks} onChange={(content) => updateGroup(group.id, (current) => ({ ...current, content }))} label="Gemeinsame Inhalte" />
                <OrganizationPlanTasks id={group.id} sourceGroupId={group.sourceGroupId} content={group.content} entries={group.tasks} projection={projectPlanningTasks(group, group, chainContents)} inheritedIds={group.packagePersonId === undefined ? group.functions.length ? [] : group.personIds : group.packagePersonId ? [group.packagePersonId] : []} people={planPeople} profiles={planProfiles} library={planLibrary}
                  replacements={packageReplacements(group, group.sourceGroupId)} onChange={(tasks) => updateGroup(group.id, (current) => ({ ...current, tasks }))} />
                <div className="organization-plan-functions-heading"><strong>Funktionen</strong><button type="button" onClick={() => updateGroup(group.id, (current) => ({ ...current, functions: [...current.functions, emptyFunction(current.functions.length)] }))}>Funktion hinzufügen</button></div>
                {group.functions.map((fn) => <FunctionEditor key={fn.id} fn={fn} group={group} people={planPeople} items={planLibrary} profiles={planProfiles} selection={functionSelection} replacements={packageReplacements(fn, group.sourceGroupId)} onChange={(next) => updateFunction(group.id, fn.id, () => next)} onRemove={() => updateGroup(group.id, (current) => ({ ...current, functions: current.functions.filter((item) => item.id !== fn.id) }))} />)}
                <button type="button" className="button-subtle" onClick={() => updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, groups: current.snapshot.groups.filter((item) => item.id !== group.id) } }))}>Gruppe entfernen</button>
              </>}
            </fieldset>
          ))}

          <section className="organization-plan-ungrouped"><div className="organization-plan-functions-heading"><h3>Weitere Funktionen</h3><button type="button" onClick={() => updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, ungroupedFunctions: [...current.snapshot.ungroupedFunctions, emptyFunction(current.snapshot.ungroupedFunctions.length)] } }))}>Funktion hinzufügen</button></div>
            {draft.snapshot.ungroupedFunctions.map((fn) => <FunctionEditor key={fn.id} fn={fn} people={planPeople} items={planLibrary} profiles={planProfiles} selection={functionSelection} replacements={packageReplacements(fn, null)} onChange={(next) => updateFunction(null, fn.id, () => next)} onRemove={() => updateDraft((current) => ({ ...current, snapshot: { ...current.snapshot, ungroupedFunctions: current.snapshot.ungroupedFunctions.filter((item) => item.id !== fn.id) } }))} />)}
          </section>
          </div>

          {actualComparison && <FunctionStaffingComparison comparison={actualComparison} timeZone={period.timeZone} people={planPeople} />}
          {showAnalysis && <OrganizationPlanImpact key={variant ? `variant-${variantReset}` : selectedId ?? "regular"} title={ownerStrategy ? variant ? "Auswirkungen der strategischen Variante" : "Aufgaben und Risiken der Organisation" : variant ? "Organisatorische Auswirkungen der Planungsvariante" : undefined} onNavigate={navigateToFinding} input={impactInput} areaNames={catalog.areas} settingsLinks provisional={!variant && !selectedId} />}
          {showExternalContext && liveTimeMonkeyWork && !actualComparison && <OrganizationPlanImpact title="Aktueller Organisationsabgleich mit TimeMonkey" onNavigate={navigateToFinding}
            input={{ ...period, after: editorImpact(liveTimeMonkeyWork) }} />}
          {showExternalContext && !variant && draft.baseSnapshot && draft.basePeriod && <OrganizationPlanWorkloadComparison
            baseline={draft.baseSnapshot.workloadBaseline} current={scheduleLoading ? null : schedule} period={draft.basePeriod}
            organization={frozenImpact!} />}

          {showPlanEditor && <label className="organization-plan-note">Planungsnotiz<textarea maxLength={2000} value={draft.note} onChange={(event) => updateDraft((current) => ({ ...current, note: event.target.value }))} /></label>}
          {!variant && showPlanEditor && error && <p className="organization-plan-warning" role="alert">{error}{versionConflict && <button type="button" onClick={() => void switchPlan(selectedId)} disabled={saving}>Aktuelle Version laden</button>}</p>}
        </div>
      </div>
      {!variant && showPlanEditor && !staffingMode && !savedStaffingPlan && <footer className="organization-plan-savebar" inert={!!openingId}><span>{dirty ? "Ungespeicherte Änderungen" : selectedId ? "Gespeichert" : "Neuer Entwurf"}</span><button type="button" onClick={() => void save()} disabled={saving || !draft.title.trim() || draft.endDate < draft.startDate || Date.parse(`${draft.endDate}T00:00:00Z`) - Date.parse(`${draft.startDate}T00:00:00Z`) > 6 * 86_400_000}>{saving ? "Speichern …" : ownerStrategy && strategicStep === "wish" && !draft.baseSnapshot?.regularStaffing ? "Wunschorganisation separat speichern" : "Plan speichern"}</button></footer>}
    </section>}
    {pendingPlanId && <div className="modal-overlay" onClick={() => resolvePlanConfirmation(false)}>
      <div className="modal-box card" role="dialog" aria-modal="true" aria-labelledby="organization-plan-confirm-title" aria-describedby="organization-plan-confirm-description"
        onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            resolvePlanConfirmation(false);
          } else if (event.key === "Tab") {
            const buttons = event.currentTarget.querySelectorAll("button");
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            if (document.activeElement === (event.shiftKey ? first : last)) {
              event.preventDefault();
              (event.shiftKey ? last : first).focus();
            }
          }
        }}>
        <h3 id="organization-plan-confirm-title">Ungespeicherte Änderungen verwerfen?</h3>
        <p id="organization-plan-confirm-description" className="text-muted">Beim Öffnen des ausgewählten Plans gehen die ungespeicherten Änderungen am aktuellen Entwurf verloren.</p>
        <div className="organization-plan-actions">
          <button type="button" ref={cancelConfirmation} onClick={() => resolvePlanConfirmation(false)}>Abbrechen</button>
          <button type="button" className="btn-destructive" onClick={() => resolvePlanConfirmation(true)}>Änderungen verwerfen</button>
        </div>
      </div>
    </div>}
  </>;
}

type FunctionSelectionContext = { date: string; timeZone: string; concrete: boolean; work: ImpactState["work"];
  chains: ImpactState["chainContents"]; assignments: ReturnType<typeof timedFunctionAssignments> };

function FunctionStaffingComparison({ comparison, timeZone, people }: { comparison: ReturnType<typeof compareFunctionStaffing> & { hasWork: boolean };
  timeZone: string; people: Person[] }) {
  const clock = (value: number) => dateTimeInTimeZone(new Date(value).toISOString(), timeZone).time;
  const time = (start: number, end: number) => `${clock(start)}–${clock(end)}`;
  const names = (ids: string[]) => ids.map((id) => people.find((person) => person.id === id)?.name ?? "Nicht auflösbare Person").join(", ");
  return <section className="organization-plan-baseline" aria-label="Soll–Ist-Abgleich der Funktionen">
    <h3>Soll–Ist-Abgleich</h3>
    {!comparison.hasWork && <p role="status">Arbeitszeitdaten für diesen Zeitraum sind unbekannt.</p>}
    {!comparison.slots.length && <p>Keine Sollbesetzung hinterlegt.</p>}
    {comparison.slots.map(({ id, title, date, count, segments }) => <details key={id}>
      <summary>{formatPlanningDate(date)} · {title} · Soll {count}</summary>
      {!segments.length ? <p>Sollzeitfenster ist unklar.</p> : <ul>{segments.map((part) => <li key={part.start}>
        <strong>{time(part.start, part.end)}</strong> · Bestätigt besetzt: {part.covered.length} von {count}
        {part.unassigned > 0 && <span> · Soll-Plätze unbesetzt: {part.unassigned}</span>}
        {part.conflicts.length > 0 && <span> · Doppelzuordnung: {names(part.conflicts)}</span>}
        {part.unknown.length > 0 && <span> · Abdeckung unbekannt: {names(part.unknown)}</span>}
        {part.notCovered.length > 0 && <span> · Nicht gedeckt: {names(part.notCovered)}</span>}
      </li>)}</ul>}
    </details>)}
    <details open={comparison.free.length > 0}>
      <summary>Bestätigte Arbeitszeit noch nicht zugeteilt ({comparison.free.length})</summary>
      {comparison.free.length > 0 && <ul>{comparison.free.map(({ personId, start, end }) => <li key={`${personId}:${start}`}>
        {formatPlanningDate(dateTimeInTimeZone(new Date(start).toISOString(), timeZone).date)} · {names([personId])} · {time(start, end)}
      </li>)}</ul>}
    </details>
  </section>;
}

function FunctionEditor({ fn, group, people, items, profiles, selection, replacements, onChange, onRemove }: { fn: FunctionDraft; group?: GroupDraft; people: Person[]; items: LibraryItem[]; profiles: OrganizationPlanTaskProfile[] | undefined; selection: FunctionSelectionContext; replacements: PlanReplacementOption[]; onChange: (fn: FunctionDraft) => void; onRemove: () => void }) {
  const { concrete, timeZone, chains, work, assignments } = selection;
  const projectedTasks = projectPlanningTasks(fn, group, chains);
  const inheritedTasks = projectedTasks.filter((task) => task.inheritedPackage);
  const timing = group ?? { date: selection.date, startMinuteOfDay: null, endMinuteOfDay: null };
  const roleWindow = functionAssignmentWindow(timing, timeZone, undefined, { fn, group, chains });
  const time = (point: number) => dateTimeInTimeZone(new Date(point).toISOString(), timeZone).time;
  const start = roleWindow ? minuteOfDay(time(roleWindow.start)) : null;
  const end = roleWindow ? minuteOfDay(time(roleWindow.end)) : null;
  function addSection(startMinuteOfDay: number, endMinuteOfDay: number) {
    onChange({ ...fn, assignedPersonId: null, assignments: [...fn.assignments ?? [], {
      id: newId(), personId: "", startMinuteOfDay, endMinuteOfDay,
    }] });
  }
  function personSelect(label: string, value: string, onSelect: (id: string) => void, segment?: NonNullable<FunctionDraft["assignments"]>[number]) {
    const window = segment ? functionAssignmentWindow(timing, timeZone, segment) : roleWindow;
    const outside = concrete && segment && roleWindow && window && (window.start < roleWindow.start || window.end > roleWindow.end);
    const candidates = people.map((person) => {
      const occupied = assignments.filter((entry) => entry.functionId !== fn.id && entry.personId === person.id).map(({ window }) => window);
      const conflict = window && occupied.some((part) => part.start < window.end && part.end > window.start);
      const { status: suitability, excluded, tasks } = functionSuitabilityDetails(fn, group, person.id, profiles, chains, concrete ? window ?? undefined : undefined, timing.date, timeZone);
      const restrictions = [...new Set(excluded.map((ref) => {
        const chain = chains?.get(contentKey({ kind: ref.kind, id: ref.id }));
        return (chain && organizationChainStepContents(chain)?.find((step) => contentKey(step) === contentKey(ref))?.title) ??
          items.find((item) => contentKey(item) === contentKey(ref))?.title ?? ref.id;
      }))];
      const coverage = functionWorkCoverage(concrete ? work : undefined, person.id, window, occupied);
      const partial = concrete && !outside && coverage.status === "partial" ? coverage.segments.filter((part) =>
        functionSuitability(fn, group, person.id, profiles, chains, part, timing.date, timeZone) === "included") : [];
      return { person, partial, conflict, restrictions, reason: suitability === "excluded" ? "Fachlich ausgeschlossen" : suitability === "pending" ? "Eignung zu prüfen"
        : suitability === "unknown" ? tasks.length ? "Eignung unbekannt" : "Eignung unbekannt: keine aufgelöste Aufgabe im Abschnitt" : conflict ? "Zeitgleich anderweitig besetzt" : outside ? "Außerhalb des Funktionsfensters"
        : segment && !window ? "Zeitfenster fehlt"
        : !concrete || coverage.status === "full" ? null : coverage.status === "none" ? "Nicht eingeplant"
        : coverage.status === "partial" ? "Nur teilweise verfügbar" : "Verfügbarkeit unbekannt" };
    });
    const selected = candidates.find(({ person }) => person.id === value);
    const uncertain = candidates.filter(({ reason }) => reason?.startsWith("Eignung") || reason === "Verfügbarkeit unbekannt");
    const partial = candidates.filter((entry) => entry.partial.length);
    return <>
      <label>{label}<select value={value} onChange={(event) => onSelect(event.target.value)}>
        <option value="">Unbesetzt</option>
        {value && (!selected || selected.reason) && <option value={value} disabled>{selected?.person.name ?? "Bisherige Person"} · {selected?.reason ?? "Nicht auflösbar"}</option>}
        {candidates.filter(({ reason }) => !reason).map(({ person, restrictions }) => <option key={person.id} value={person.id}>{person.name}{restrictions.length ? ` · nicht für ${restrictions.join(", ")}` : ""}</option>)}
      </select></label>
      {outside && <p className="organization-plan-warning">Der Abschnitt liegt außerhalb des Funktionsfensters.</p>}
      {selected?.reason && <p className="organization-plan-warning">{selected.person.name}: {selected.reason}</p>}
      {!!selected?.restrictions.length && <p>{selected.person.name}: persönlich ausgeschlossen für {selected.restrictions.join(", ")}</p>}
      {selected?.conflict && selected.reason !== "Zeitgleich anderweitig besetzt" && <p className="organization-plan-warning">{selected.person.name}: zeitgleich anderweitig besetzt</p>}
      {partial.length > 0 && <details><summary>Passende Teilabschnitte ({partial.length})</summary><ul>{partial.map(({ person, partial: parts }) =>
        <li key={person.id}>{person.name}<ul>{parts.map(({ start, end }) => {
          const from = minuteOfDay(time(Math.ceil(start / 60_000) * 60_000));
          const until = minuteOfDay(time(Math.floor(end / 60_000) * 60_000));
          const dates = from === null || until === null ? null : functionAssignmentWindow(timing, timeZone, { startMinuteOfDay: from, endMinuteOfDay: until });
          return <li key={start}>{time(start)}–{time(end)} {dates && from !== null && until !== null && dates.start >= start && dates.end <= end &&
            <button type="button" onClick={() => segment ? onChange({ ...fn, assignments: fn.assignments?.map((entry) => entry.id === segment.id
              ? { ...entry, personId: "", startMinuteOfDay: from, endMinuteOfDay: until } : entry) }) : addSection(from, until)}>
              {segment ? "Uhrzeit übernehmen" : "Abschnitt anlegen"}
            </button>}</li>;
        })}</ul></li>)}</ul></details>}
      {uncertain.length > 0 && <details><summary>Eignung oder Verfügbarkeit nicht bestätigt ({uncertain.length})</summary><ul>{uncertain.map(({ person, reason }) =>
        <li key={person.id}>{person.name}: {reason}</li>)}</ul></details>}
    </>;
  }
  return <div className="organization-plan-function" id={`organization-plan-function-${fn.id}`} tabIndex={-1}>
    <label>Funktion<input maxLength={100} value={fn.title} onChange={(event) => onChange({ ...fn, title: event.target.value })} /></label>
    {!fn.assignments?.length && personSelect("Manuelle Zuteilung", fn.assignedPersonId ?? "", (id) => onChange({ ...fn, assignedPersonId: id || null }))}
    {(group || fn.staffingRequirement || concrete || Boolean(fn.assignments?.length)) && <fieldset className="organization-plan-checks"><legend>Personelle Zuständigkeit im Zeitverlauf</legend>
      {fn.staffingRequirement && <p>Sollbesetzung: {fn.staffingRequirement.count} · {formatClockTime(fn.staffingRequirement.startMinuteOfDay)}–{formatClockTime(fn.staffingRequirement.endMinuteOfDay)}</p>}
      {fn.assignments?.map((assignment, index) => <div className="organization-plan-fields" key={assignment.id}>
        {personSelect("Person", assignment.personId, (id) => onChange({ ...fn, assignments: fn.assignments?.map((entry, position) => position === index ? { ...entry, personId: id } : entry) }), assignment)}
        <label>Von <input type="time" value={assignment.startMinuteOfDay < 0 ? "" : formatClockTime(assignment.startMinuteOfDay)} onChange={(event) => onChange({ ...fn, assignments: fn.assignments?.map((entry, position) => position === index ? { ...entry, startMinuteOfDay: minuteOfDay(event.target.value) ?? -1 } : entry) })} /></label>
        <label>Bis <input type="time" value={assignment.endMinuteOfDay < 0 ? "" : formatClockTime(assignment.endMinuteOfDay)} onChange={(event) => onChange({ ...fn, assignments: fn.assignments?.map((entry, position) => position === index ? { ...entry, endMinuteOfDay: minuteOfDay(event.target.value) ?? -1 } : entry) })} /></label>
        <button type="button" aria-label={`Zeitabschnitt ${index + 1} entfernen`} onClick={() => onChange({ ...fn, assignments: fn.assignments?.filter((_, position) => position !== index) })}>Entfernen</button>
      </div>)}
      <button type="button" disabled={!people.length} onClick={() => addSection(start ?? -1, end ?? -1)}>{fn.assignments?.length ? "Zeitabschnitt hinzufügen" : "Zeitabschnitte statt Einzelzuweisung verwenden"}</button>
      {fn.assignments?.length ? <p>Die Abschnitte ersetzen die einzelne Funktionszuweisung. Aufgaben werden ihnen zugeordnet, sofern keine manuelle Einzelzuweisung abweicht.</p> : null}
    </fieldset>}
    <label>Unverbindlich vorgeschlagene Person<select value={fn.suggestedPersonId ?? ""} onChange={(event) => onChange({ ...fn, suggestedPersonId: event.target.value || null })}><option value="">Keine Vorgabe</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
    <label>Funktionsnotiz<input maxLength={1000} value={fn.note} onChange={(event) => onChange({ ...fn, note: event.target.value })} /></label>
    <ContentPicker items={items} selected={fn.content} tasks={fn.tasks} onChange={(content) => onChange({ ...fn, content })} label="Inhalte" />
    {inheritedTasks.length > 0 && <p>Aus dem Paket „{group?.name}“ übernommen: {inheritedTasks.length} Aufgaben und mögliche Kettenschritte.</p>}
    <OrganizationPlanTasks id={fn.id} sourceGroupId={group?.sourceGroupId} content={fn.content} entries={fn.tasks} projection={projectedTasks}
      inheritedIds={(task) => fn.assignments?.length ? [...new Set(fn.assignments.filter((part) => part.personId && planningTaskOverlapsAssignment(task, part, timing, timeZone)).map(({ personId }) => personId))] : fn.assignedPersonId ? [fn.assignedPersonId] : []} people={people}
      profiles={profiles} library={items} replacements={replacements} onChange={(tasks) => onChange({ ...fn, tasks })} />
    <button type="button" className="button-subtle" onClick={onRemove}>Entfernen</button>
  </div>;
}

function ContentPicker({ items, selected, tasks, onChange, label }: { items: LibraryItem[]; selected: OrganizationContentRef[]; tasks?: OrganizationPlanTaskInput[]; onChange: (refs: OrganizationContentRef[]) => void; label: string }) {
  const selectedByKey = new Map(selected.map((ref) => [contentKey(ref), ref]));
  const delegated = new Set(tasks?.flatMap((task) => !task.fromPackage && task.ref.kind === "delegated-task" ? [task.ref.id] : []));
  const available = items.filter((item) => {
    const ref = selectedByKey.get(contentKey(item));
    return ref ? contentVersionKey(ref) === contentVersionKey(item) : item.availableForPlan && !item.standardEntryId &&
      (item.kind !== "delegated-task" || !delegated.has(item.id));
  });
  if (!available.length) return <p className="organization-plan-empty-content">Keine verfügbaren Inhalte</p>;
  return <fieldset className="organization-plan-checks organization-plan-content"><legend>{label}</legend>{available.map((item) => {
    const key = contentKey(item);
    const selectedRef = selectedByKey.get(key);
    return <div className="organization-content-option" key={key}>
      <label title={item.notices.join(" · ")}><input type="checkbox" checked={!!selectedRef} onChange={() => onChange(selectedRef ? selected.filter((ref) => contentKey(ref) !== key) : [...selected, contentReference(item)])} />{organizationContentLabel(item, items)}{item.notices.length > 0 && <small>{item.notices.join(", ")}</small>}</label>
      {(item.description || item.standards?.length || item.steps?.length) && <details><summary>Inhalt ansehen</summary>
        {item.description && <p>{item.description}</p>}
        {item.standards?.map((standard, index) => <article key={`${item.id}-standard-${index}`}><strong>{standard.title}</strong>{standard.decision && <span> · {standard.decision}</span>}{standard.criteria.length > 0 && <p>{standard.criteria.join(" · ")}</p>}{standard.implementation && <p>{standard.implementation}</p>}</article>)}
        {item.steps?.map((step) => <article key={step.id}><strong>{step.title}</strong><small>Prozessfassung v{step.version}</small>{step.standards.map((standard, index) => <p key={`${step.id}-${index}`}>{standard.title}: {standard.implementation}</p>)}</article>)}
      </details>}</div>;
  })}</fieldset>;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function minuteOfDay(value: string): number | null {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}
