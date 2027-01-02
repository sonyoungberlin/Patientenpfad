"use client";

import { useState } from "react";
import { organizationChainStepContents, packageTaskInputs, planTaskSuitability, type OrganizationPlanPersonSnapshot, type OrganizationPlanTaskInput, type OrganizationPlanTaskProfile } from "@/lib/office/planning/organizationPlanSnapshot";
import { projectOrganizationChain } from "@/lib/practiceOrganization/chainProjection";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { contentKey, contentVersionKey, type OrganizationContentRef, type OrganizationReplacement, type TaskTiming } from "@/lib/practiceOrganization/validation";
import OrganizationContentPicker, { OrganizationContentPreview } from "../practice/OrganizationContentPicker";
import OrganizationTaskTimingFields from "../practice/OrganizationTaskTimingFields";

export type PlanReplacementOption = OrganizationReplacement & { groupName: string | null; areaName: string | null; available?: boolean };

const labels = { included: "Fähigkeit bestätigt", excluded: "Ausgeschlossen", pending: "Zu prüfen", unknown: "Profilinformation fehlt" };

function newTask(ref: OrganizationContentRef): OrganizationPlanTaskInput {
  return { id: crypto.randomUUID(), ref, context: "", flexible: true, assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null };
}

function displayTiming(task: OrganizationPlanTaskInput): TaskTiming | undefined {
  if (task.timing) return task.timing;
  const { startMinuteOfDay: start, endMinuteOfDay: end } = task;
  if (task.flexible) return { mode: "flexible", start, end };
  if (start !== null && end !== null) return { mode: "period", start, end, minimum: 1 };
}

export default function OrganizationPlanTasks({ id, sourceGroupId, content, entries, inheritedIds, projection, people, profiles, library, replacements, onChange }: {
  id?: string;
  sourceGroupId?: string | null;
  content: OrganizationContentRef[];
  entries: OrganizationPlanTaskInput[] | undefined;
  inheritedIds: string[] | ((task: OrganizationPlanTaskInput) => string[]);
  projection?: OrganizationPlanTaskInput[];
  people: OrganizationPlanPersonSnapshot[];
  profiles: OrganizationPlanTaskProfile[] | undefined;
  library: OrganizationLibraryItem[];
  replacements: PlanReplacementOption[];
  onChange: (entries: OrganizationPlanTaskInput[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const byKey = new Map(library.map((item) => [contentVersionKey(item), item]));
  const resolve = (ref: OrganizationContentRef) => byKey.get(contentVersionKey(ref));
  const chains = content.flatMap((ref) => {
    const item = resolve(ref);
    return item?.chainDefinition ? [{ item, projection: projectOrganizationChain(item.chainDefinition) }] : [];
  });
  const steps = new Map(chains.flatMap(({ item }) => (organizationChainStepContents(item) ?? []).map((step) => [contentKey(step), step] as const)));
  const resolved = packageTaskInputs(content, entries, resolve);
  const taskKey = (task: OrganizationPlanTaskInput) => task.fromPackage ? contentKey(task.ref) : task.id;
  const projected = projection && new Map(projection.map((task) => [taskKey(task), task]));
  const visible = projected ? resolved.filter((task) => projected.has(taskKey(task))) : resolved;
  const tasks = [...visible.filter((task) => task.fromPackage), ...visible.filter((task) => !task.fromPackage)];
  const applicableRules = replacements.filter(({ task }) => !task || tasks.some((entry) => !entry.replacementId && contentKey(entry.ref) === contentKey(task)));
  const suitability = (task: OrganizationPlanTaskInput, personId: string) => {
    const ref = steps.get(contentKey(task.ref)) ?? task.ref;
    return planTaskSuitability(profiles, personId, ref, task.fromPackage ? "regular" : "additional", sourceGroupId);
  };
  const statuses = (task: OrganizationPlanTaskInput) => {
    const effective = projected?.get(taskKey(task)) ?? task;
    const ids = task.assignedPersonId ? [task.assignedPersonId] : task.replacementId || task.needsReassignment ? []
      : typeof inheritedIds === "function" ? inheritedIds(effective) : inheritedIds;
    return ids.filter((id) => task.assignedPersonId || !effective.excludedAssigneeIds?.includes(id))
      .map((id) => ({ id, label: labels[suitability(effective, id)] }));
  };
  const deviations = tasks.filter((task) => task.assignedPersonId && !task.replacementId).length;
  const review = tasks.filter((task) => statuses(task).some(({ label }) => label !== labels.included)).length;

  function changeTasks(next: OrganizationPlanTaskInput[]) {
    const hidden = projected ? (entries ?? []).filter((task) => !projected.has(taskKey(task))) : [];
    onChange([...hidden, ...next].map((task) => task.id ? task : { ...task, id: crypto.randomUUID() }));
  }

  return <details id={id ? `organization-plan-tasks-${id}` : undefined} className="organization-plan-tasks" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Einzelaufgaben ({tasks.length}){deviations > 0 && ` · ${deviations} einzeln zugeordnet`}{review > 0 && ` · ${review} mit Profilhinweis`}{applicableRules.length > 0 && ` · ${applicableRules.length} Ersatzvorgaben`}</summary>
    {open && <>
    {chains.map(({ item, projection }) => <details key={item.id}><summary>{item.title} · Fassung {item.version}</summary>
      {projection.branches.map(({ id: branchId, label }) => {
        const stepIds = new Set(projection.excludedSteps([branchId]));
        const targets = tasks.filter(({ ref }) => ref.id === item.id && ref.stepId && stepIds.has(ref.stepId));
        if (!targets.length) return null;
        return <label key={branchId}>{label} <select aria-label={`Zweig ${label} zuordnen`} value="" onChange={(event) => {
          const personId = event.target.value;
          if (personId) changeTasks(tasks.map((task) => targets.includes(task) ? { ...task, assignedPersonId: personId, needsReassignment: undefined } : task));
        }}><option value="">Zweig zuordnen</option>{people.filter(({ id }) => targets.every((task) =>
          suitability(task, id) === "included" && !task.excludedAssigneeIds?.includes(id))).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>;
      })}
      {tasks.map((task, index) => task.ref.stepId && task.ref.id === item.id ? taskFields(task, index) : null)}
    </details>)}
    {tasks.map((task, index) => !task.ref.stepId ? taskFields(task, index) : null)}
    {tasks.length < 200 && <OrganizationContentPicker label="Weitere Aufgabeninstanz" library={library.filter(({ kind }) => kind !== "chain")} selected={[]} disabled={false}
      excluded={tasks.flatMap(({ ref }) => ref.kind === "delegated-task" ? [ref] : [])}
      onChange={(refs) => { if (refs[0]) changeTasks([...tasks, newTask(refs[0])]); }} />}
    {applicableRules.length > 0 && replacementFields()}
    </>}
  </details>;

  function taskFields(task: OrganizationPlanTaskInput, index: number) {
      const step = steps.get(contentKey(task.ref));
      const projection = step ? chains.find(({ item }) => item.id === task.ref.id)?.projection : undefined;
      const incompatible = step && !task.chainScheduled && projection && !projection.canScheduleTogether([
        step.stepId, ...tasks.flatMap(({ ref, chainScheduled }) => chainScheduled && ref.id === step.id && ref.stepId ? [ref.stepId] : []),
      ]);
      const item = step ? { ...step, selectable: false, availableForPlan: true } : resolve(task.ref);
      const title = item?.title ?? task.ref.id;
      const update = (fields: Partial<OrganizationPlanTaskInput>) => changeTasks(tasks.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...fields } : entry));
      return <fieldset key={task.fromPackage ? `standard:${contentKey(task.ref)}` : task.id} className="organization-plan-function">
        <legend>{title}{task.replacementId ? " (Ersatzhandlung)" : ""}</legend>
        <OrganizationContentPreview item={item} reference={task.ref} library={library} />
        {step && <a href={`/practice/catalog/${encodeURIComponent(step.processId)}`}>Arbeitsprozess öffnen</a>}
        {step?.required === false && <label><input type="checkbox" checked={!!task.chainScheduled} disabled={!!incompatible}
          onChange={(event) => update({ chainScheduled: event.target.checked ? true : undefined })} /> Schritt ausdrücklich einplanen{incompatible && " · Anderer Zweig ist eingeplant"}</label>}
        <label>Kontext<input value={task.context} maxLength={200} onChange={(event) => update({ context: event.target.value })} /></label>
        <label>Aufgabenzuständigkeit<select value={task.assignedPersonId ?? (task.needsReassignment ? "__open__" : "")} onChange={(event) => {
          const value = event.target.value;
          update({ assignedPersonId: value === "__open__" ? null : value || null, needsReassignment: value === "__open__" ? true : undefined });
        }}>
          <option value="">{task.replacementId ? "Unbesetzt" : "Vom Aufgabenpaket übernehmen"}</option>
          <option value="__open__">Offen · neu zu verteilen</option>
          {people.map((person) => <option key={person.id} value={person.id} disabled={!!step && (suitability(task, person.id) !== "included" || task.excludedAssigneeIds?.includes(person.id))}>{person.name} · {labels[suitability(task, person.id)]}</option>)}
        </select></label>
        <OrganizationTaskTimingFields timing={displayTiming(task)} onChange={(timing) => update({ timing, flexible: undefined, startMinuteOfDay: null, endMinuteOfDay: null })} />
        {statuses(task).map(({ id, label }) => <small key={id}>{people.find((person) => person.id === id)?.name ?? id}: {label}</small>)}
        {!task.fromPackage && <button type="button" onClick={() => changeTasks(tasks.filter((_, entryIndex) => entryIndex !== index))}>Aufgabe entfernen</button>}
      </fieldset>;
  }
  function replacementFields() {
    return <fieldset><legend>Vorbereitete Ersatzvorgaben</legend>
      {applicableRules.flatMap((rule) => {
        const actionRef = rule.action;
        const action = actionRef && byKey.get(contentVersionKey(actionRef));
        const targetRef = rule.task;
        const targetTitle = targetRef && (byKey.get(contentVersionKey(targetRef))?.title ?? targetRef.id);
        const targets = targetRef ? tasks.filter((task) => !task.replacementId && contentKey(task.ref) === contentKey(targetRef)) : [null];
        return targets.map((target) => {
          const adopted = tasks.some((task) => task.replacementId === rule.id && task.replacesTaskId === target?.id);
          return <div key={JSON.stringify([rule.id, target?.id])}>
          {actionRef && <OrganizationContentPreview item={rule.available === false ? undefined : action ?? undefined} reference={actionRef} library={library} />}
          <p>{targetTitle ?? "Gesamtes Aufgabenpaket"}{target?.context && ` · ${target.context}`}{rule.groupName && ` · Alternative Gruppe: ${rule.groupName}`}{rule.areaName && ` · Alternativer Funktionsbereich: ${rule.areaName}`}</p>
          {actionRef && <button type="button" disabled={adopted || rule.available === false || !action?.availableForPlan || tasks.length >= 200 ||
            (actionRef.kind === "delegated-task" && tasks.some(({ ref }) => contentKey(ref) === contentKey(actionRef)))}
            onClick={() => {
              const replacesTaskId = target ? target.id || crypto.randomUUID() : undefined;
              changeTasks([
                ...tasks.map((task) => task === target && replacesTaskId ? { ...task, id: replacesTaskId } : task),
                { ...newTask(actionRef), replacementId: rule.id, replacesTaskId, context: target?.context ?? "",
                  ...(target?.ref.stepId ? { timing: target.timing, flexible: target.flexible,
                    startMinuteOfDay: target.startMinuteOfDay, endMinuteOfDay: target.endMinuteOfDay } : {}) },
              ]);
            }}>{adopted ? "Übernommen" : "Ersatzhandlung übernehmen"}</button>}
          </div>;
        });
      })}
    </fieldset>;
  }
}