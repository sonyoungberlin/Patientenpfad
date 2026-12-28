"use client";

import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { contentKey, type OrganizationContentRef, type OrganizationReplacement } from "@/lib/practiceOrganization/validation";
import OrganizationContentPicker, { OrganizationContentPreview } from "./OrganizationContentPicker";

type Option = { id: string; name: string; archived_at: string | null };

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const parseClock = (value: string) => /^\d{2}:\d{2}$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : null;

export default function OrganizationReplacementEditor({ rules, tasks, groups, areas, library, busy, onChange }: {
  rules: OrganizationReplacement[];
  tasks: OrganizationContentRef[];
  groups: Option[];
  areas: Option[];
  library: OrganizationLibraryItem[];
  busy: boolean;
  onChange: (rules: OrganizationReplacement[]) => void;
}) {
  const itemFor = (ref: OrganizationContentRef) => library.find((item) => contentKey(item) === contentKey(ref) && item.standardEntryId === ref.standardEntryId);
  function change(id: string, update: Partial<OrganizationReplacement>) {
    onChange(rules.map((rule) => rule.id === id ? { ...rule, ...update } : rule));
  }
  return <details>
    <summary>Ersatzvorgaben ({rules.length})</summary>
    {rules.map((rule) => <fieldset key={rule.id} disabled={busy}>
      <legend>{rule.action ? itemFor(rule.action)?.title ?? rule.action.id : "Alternative Zuständigkeit"}</legend>
      {rule.action && <OrganizationContentPreview item={itemFor(rule.action)} reference={rule.action} />}
      <label>Gilt für <select value={rule.task ? contentKey(rule.task) : ""} onChange={(event) => change(rule.id, { task: tasks.find((task) => contentKey(task) === event.target.value) ?? null })}>
        <option value="">Gesamtes Aufgabenpaket</option>
        {rule.task && !tasks.some((task) => contentKey(task) === contentKey(rule.task!)) && <option value={contentKey(rule.task)}>{itemFor(rule.task)?.title ?? rule.task.id} (nicht mehr im Paket)</option>}
        {tasks.map((task) => <option key={contentKey(task)} value={contentKey(task)}>{itemFor(task)?.title ?? task.id}</option>)}
      </select></label>
      {([['Alternative Gruppe', 'groupId', groups], ['Alternativer Funktionsbereich', 'areaId', areas]] as const).map(([label, field, options]) => <label key={field}>{label} <select value={rule[field] ?? ""} onChange={(event) => change(rule.id, { [field]: event.target.value || null })}>
        <option value="">Keine Vorgabe</option>
        {options.filter((option) => !option.archived_at || option.id === rule[field]).map((option) => <option key={option.id} value={option.id}>{option.name}{option.archived_at ? " (archiviert)" : ""}</option>)}
      </select></label>)}
      {rule.closure && <fieldset className="organization-plan-fields"><legend>Zeitweise Bereichsschließung</legend>
        <label>Geschlossener Bereich <select value={rule.closure.areaId} onChange={(event) => change(rule.id, { closure: { ...rule.closure!, areaId: event.target.value } })}>
          {areas.filter((option) => !option.archived_at || option.id === rule.closure?.areaId).map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
        <label>Von <input type="time" value={clock(rule.closure.startMinuteOfDay)} onChange={(event) => {
          const minute = parseClock(event.target.value);
          if (minute !== null) change(rule.id, { closure: { ...rule.closure!, startMinuteOfDay: minute } });
        }} /></label>
        <label>Bis <input type="time" value={clock(rule.closure.endMinuteOfDay)} onChange={(event) => {
          const minute = parseClock(event.target.value);
          if (minute !== null) change(rule.id, { closure: { ...rule.closure!, endMinuteOfDay: minute } });
        }} /></label>
        <button type="button" onClick={() => change(rule.id, { closure: undefined })}>Schließung entfernen</button>
      </fieldset>}
      <button type="button" onClick={() => onChange(rules.filter(({ id }) => id !== rule.id))}>Ersatzvorgabe entfernen</button>
    </fieldset>)}
    {rules.length < 50 && <OrganizationContentPicker label="Ersatzhandlung aus der Bibliothek" library={library} selected={[]} disabled={busy}
      onChange={(refs) => { const action = refs[0]; if (action) onChange([...rules, { id: crypto.randomUUID(), action, task: null, groupId: null, areaId: null }]); }} />}
    {rules.length < 50 && <button type="button" disabled={busy || ![...groups, ...areas].some((option) => !option.archived_at)} onClick={() => onChange([...rules, {
      id: crypto.randomUUID(), action: null, task: null, groupId: null, areaId: null,
    }])}>Alternative Zuständigkeit hinzufügen</button>}
    {rules.length < 50 && areas.some((option) => !option.archived_at) && <button type="button" disabled={busy} onClick={() => {
      const areaId = areas.find((option) => !option.archived_at)!.id;
      onChange([...rules, { id: crypto.randomUUID(), action: null, task: null, groupId: null, areaId: null,
        closure: { areaId, startMinuteOfDay: 480, endMinuteOfDay: 720 } }]);
    }}>Zeitweise Bereichsschließung hinzufügen</button>}
  </details>;
}