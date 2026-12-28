"use client";

import { useState } from "react";
import { planTaskSuitability, type OrganizationPlanPersonSnapshot, type OrganizationPlanTaskInput, type OrganizationPlanTaskProfile } from "@/lib/office/planning/organizationPlanSnapshot";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { contentKey, contentVersionKey, formatClockTime, type OrganizationContentRef, type OrganizationReplacement } from "@/lib/practiceOrganization/validation";
import OrganizationContentPicker, { OrganizationContentPreview, OrganizationStandardSelect } from "../practice/OrganizationContentPicker";

export type PlanReplacementOption = OrganizationReplacement & { groupName: string | null; areaName: string | null; available?: boolean };

const labels = { included: "Fähigkeit bestätigt", excluded: "Ausgeschlossen", pending: "Zu prüfen", unknown: "Profilinformation fehlt" };

function newTask(ref: OrganizationContentRef): OrganizationPlanTaskInput {
  return { id: crypto.randomUUID(), ref, context: "", flexible: true, assignedPersonId: null, startMinuteOfDay: null, endMinuteOfDay: null };
}

function timeValue(value: string) {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export default function OrganizationPlanTasks({ id, content, entries, inheritedIds, people, profiles, library, replacements, onChange }: {
  id?: string;
  content: OrganizationContentRef[];
  entries: OrganizationPlanTaskInput[] | undefined;
  inheritedIds: string[];
  people: OrganizationPlanPersonSnapshot[];
  profiles: OrganizationPlanTaskProfile[] | undefined;
  library: OrganizationLibraryItem[];
  replacements: PlanReplacementOption[];
  onChange: (entries: OrganizationPlanTaskInput[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const packageRefs = new Map(content.map((ref) => [contentKey(ref), ref]));
  const explicit = (entries ?? []).filter((task) => !task.fromPackage || packageRefs.has(contentKey(task.ref)))
    .map((task) => task.fromPackage ? { ...task, ref: packageRefs.get(contentKey(task.ref))! } : task);
  const implicit = content.filter((ref) => !explicit.some((task) => task.fromPackage && contentKey(task.ref) === contentKey(ref)))
    .map((ref): OrganizationPlanTaskInput => ({ id: "", ref, context: "", flexible: true, startMinuteOfDay: null, endMinuteOfDay: null, assignedPersonId: null, fromPackage: true }));
  const tasks = [...explicit.filter((task) => task.fromPackage), ...implicit, ...explicit.filter((task) => !task.fromPackage)];
  const applicableRules = replacements.filter(({ task }) => !task || tasks.some((entry) => !entry.replacementId && contentKey(entry.ref) === contentKey(task)));
  const byKey = new Map(library.map((item) => [contentVersionKey(item), item]));
  const statuses = (task: OrganizationPlanTaskInput) => (task.assignedPersonId ? [task.assignedPersonId] : task.replacementId ? [] : inheritedIds)
    .map((id) => ({ id, label: labels[planTaskSuitability(profiles, id, task.ref)] }));
  const deviations = tasks.filter((task) => task.assignedPersonId && !task.replacementId).length;
  const review = tasks.filter((task) => statuses(task).some(({ label }) => label !== labels.included)).length;

  function changeTasks(next: OrganizationPlanTaskInput[]) {
    onChange(next.map((task) => task.id ? task : { ...task, id: crypto.randomUUID() }));
  }

  return <details id={id ? `organization-plan-tasks-${id}` : undefined} className="organization-plan-tasks" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Einzelaufgaben ({tasks.length}){deviations > 0 && ` · ${deviations} einzeln zugeordnet`}{review > 0 && ` · ${review} mit Profilhinweis`}{applicableRules.length > 0 && ` · ${applicableRules.length} Ersatzvorgaben`}</summary>
    {open && <>
    {tasks.map((task, index) => {
      const item = byKey.get(contentVersionKey(task.ref));
      const title = item?.title ?? task.ref.id;
      const update = (fields: Partial<OrganizationPlanTaskInput>) => changeTasks(tasks.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...fields } : entry));
      return <fieldset key={task.fromPackage ? `standard:${contentKey(task.ref)}` : task.id} className="organization-plan-function">
        <legend>{title}{task.replacementId ? " (Ersatzhandlung)" : ""}</legend>
        <OrganizationContentPreview item={item} reference={task.ref} />
        {!task.fromPackage && !task.replacementId && <OrganizationStandardSelect reference={task.ref} library={library} onChange={(ref) => update({ ref })} />}
        <label>Kontext<input value={task.context} maxLength={200} onChange={(event) => update({ context: event.target.value })} /></label>
        <label><input type="checkbox" checked={task.flexible ?? false} onChange={(event) => update({ flexible: event.target.checked })} /> Flexible Aufgabe ohne durchgehende Besetzung</label>
        <label>Beginn der Aufgabe<input type="time" value={formatClockTime(task.startMinuteOfDay)} onChange={(event) => update({ startMinuteOfDay: timeValue(event.target.value) })} /></label>
        <label>Ende der Aufgabe<input type="time" value={formatClockTime(task.endMinuteOfDay)} onChange={(event) => update({ endMinuteOfDay: timeValue(event.target.value) })} /></label>
        <label>Aufgabenzuständigkeit<select value={task.assignedPersonId ?? ""} onChange={(event) => update({ assignedPersonId: event.target.value || null })}>
          <option value="">{task.replacementId ? "Unbesetzt" : "Vom Aufgabenpaket übernehmen"}</option>
          {people.map((person) => <option key={person.id} value={person.id}>{person.name} · {labels[planTaskSuitability(profiles, person.id, task.ref)]}</option>)}
        </select></label>
        {statuses(task).map(({ id, label }) => <small key={id}>{people.find((person) => person.id === id)?.name ?? id}: {label}</small>)}
        {!task.fromPackage && <button type="button" onClick={() => changeTasks(tasks.filter((_, entryIndex) => entryIndex !== index))}>Aufgabe entfernen</button>}
      </fieldset>;
    })}
    {tasks.length < 200 && <OrganizationContentPicker label="Weitere Aufgabeninstanz" library={library} selected={[]} disabled={false}
      excluded={tasks.flatMap(({ ref }) => ref.kind === "delegated-task" ? [ref] : [])}
      onChange={(refs) => { if (refs[0]) changeTasks([...tasks, newTask(refs[0])]); }} />}
    {applicableRules.length > 0 && <fieldset><legend>Vorbereitete Ersatzvorgaben</legend>
      {applicableRules.flatMap((rule) => {
        const actionRef = rule.action;
        const action = actionRef && byKey.get(contentVersionKey(actionRef));
        const targetRef = rule.task;
        const targetTitle = targetRef && (byKey.get(contentVersionKey(targetRef))?.title ?? targetRef.id);
        const targets = targetRef ? tasks.filter((task) => !task.replacementId && contentKey(task.ref) === contentKey(targetRef)) : [null];
        return targets.map((target) => {
          const adopted = tasks.some((task) => task.replacementId === rule.id && task.replacesTaskId === target?.id);
          return <div key={JSON.stringify([rule.id, target?.id])}>
          {actionRef && <OrganizationContentPreview item={rule.available === false ? undefined : action ?? undefined} reference={actionRef} />}
          <p>{targetTitle ?? "Gesamtes Aufgabenpaket"}{target?.context && ` · ${target.context}`}{rule.groupName && ` · Alternative Gruppe: ${rule.groupName}`}{rule.areaName && ` · Alternativer Funktionsbereich: ${rule.areaName}`}</p>
          {actionRef && <button type="button" disabled={adopted || rule.available === false || !action?.availableForPlan || tasks.length >= 200 ||
            (actionRef.kind === "delegated-task" && tasks.some(({ ref }) => contentKey(ref) === contentKey(actionRef)))}
            onClick={() => {
              const replacesTaskId = target ? target.id || crypto.randomUUID() : undefined;
              changeTasks([
                ...tasks.map((task) => task === target && replacesTaskId ? { ...task, id: replacesTaskId } : task),
                { ...newTask(actionRef), replacementId: rule.id, replacesTaskId, context: target?.context ?? "" },
              ]);
            }}>{adopted ? "Übernommen" : "Ersatzhandlung übernehmen"}</button>}
          </div>;
        });
      })}
    </fieldset>}
    </>}
  </details>;
}