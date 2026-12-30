"use client";

import { useEffect, useState, type FormEvent } from "react";
import { contentKey, contentVersionKey, parseReplacements, parseTaskTimingAssignments, type OrganizationContentRef, type OrganizationFunctionSlot, type OrganizationReplacement, type OrganizationRuleDefinition, type OrganizationRuleRef, type OrganizationTemplateGroup, type OrganizationTemplateStructure, type TaskTimingAssignment } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { emptyTaskProfile, type TaskProfile } from "@/lib/practiceOrganization/taskProfile";
import OrganizationContentPicker, { organizationContentLabel, OrganizationContentPreview } from "./OrganizationContentPicker";
import TaskProfileEditor from "./TaskProfileEditor";
import OrganizationReplacementEditor from "./OrganizationReplacementEditor";
import OrganizationTaskTimingFields from "./OrganizationTaskTimingFields";
import type { OrganizationWorkTimeFrame, OrganizationWorkWindow } from "@/lib/practiceOrganization/validation";

function matchingTimings(bindings: TaskTimingAssignment[], content: OrganizationContentRef[]) {
  const keys = new Set(content.map(contentKey));
  return bindings.filter(({ ref }) => keys.has(contentKey(ref)));
}

function TaskTimingList({ content, bindings, label, disabled, onChange }: {
  content: OrganizationContentRef[]; bindings: TaskTimingAssignment[]; label: (ref: OrganizationContentRef) => string;
  disabled: boolean; onChange: (bindings: TaskTimingAssignment[]) => void;
}) {
  if (!content.length) return null;
  return <details><summary>Zeitbindung der Aufgaben</summary>{content.map((ref) => {
    const key = contentKey(ref);
    return <fieldset key={key}><legend>{label(ref)}</legend><OrganizationTaskTimingFields
      timing={bindings.find((entry) => contentKey(entry.ref) === key)?.timing} disabled={disabled}
      onChange={(timing) => onChange([...bindings.filter((entry) => contentKey(entry.ref) !== key), ...(timing ? [{ ref, timing }] : [])])} />
    </fieldset>;
  })}</details>;
}
type Area = { id: string; name: string; sort_order: number; archived_at: string | null };
type Group = {
  task_timings?: unknown;
  replacement_rules?: unknown;
  id: string;
  name: string;
  sort_order: number;
  start_minute_of_day: number | null;
  end_minute_of_day: number | null;
  archived_at: string | null;
  areaIds: string[];
  personIds: string[];
  content_refs: OrganizationContentRef[];
};
type Person = { id: string; name: string; initials: string; color: string; position: number; archived_at: string | null; areaIds: string[]; groupIds: string[]; taskProfile: TaskProfile | null; workTimeFrame?: OrganizationWorkTimeFrame | null };
type Block = { id: string; title: string; description: string | null; sort_order: number; archived_at: string | null };
type Template = {
  id: string;
  title: string;
  description: string | null;
  sort_order: number;
  structure: OrganizationTemplateStructure;
  groupIds: string[];
  archived_at: string | null;
};
type OrganizationRule = { id: string; is_active: boolean; archived_at: string | null; definition: OrganizationRuleDefinition | null };
type RuleOption = { value: string; label: string; ref: OrganizationRuleRef; selectable: boolean };
type Settings = { people: Person[]; areas: Area[]; groups: Group[]; blocks: Block[]; templates: Template[]; rules: OrganizationRule[]; library: OrganizationLibraryItem[] };

function activeAndRetained<T extends { id: string; archived_at: string | null }>(items: T[], retainedIds: string[]): T[] {
  const retained = new Set(retainedIds);
  return items.filter((item) => !item.archived_at || retained.has(item.id));
}

const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const EMPTY_STRUCTURE: OrganizationTemplateStructure = { version: 3, standardWeekdays: [], groups: [], ungroupedFunctions: [] };

export default function OrganizationSettingsClient() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [blockSearch, setBlockSearch] = useState("");
  const [templateSearch, setTemplateSearch] = useState("");
  const [showArchivedEntries, setShowArchivedEntries] = useState(false);
  const [newGroupContent, setNewGroupContent] = useState<OrganizationContentRef[]>([]);
  const [groupContentEdits, setGroupContentEdits] = useState<Record<string, OrganizationContentRef[]>>({});
  const [newGroupReplacements, setNewGroupReplacements] = useState<OrganizationReplacement[]>([]);
  const [newGroupTimings, setNewGroupTimings] = useState<TaskTimingAssignment[]>([]);
  const [groupTimingEdits, setGroupTimingEdits] = useState<Record<string, TaskTimingAssignment[]>>({});
  const [groupReplacementEdits, setGroupReplacementEdits] = useState<Record<string, OrganizationReplacement[]>>({});
  const [bulkProfilePersonIds, setBulkProfilePersonIds] = useState<string[]>([]);
  const [bulkProfileGroupIds, setBulkProfileGroupIds] = useState<string[]>([]);
  const [bulkProfileTemplateIds, setBulkProfileTemplateIds] = useState<string[]>([]);

  async function loadSettings() {
    const response = await fetch("/api/practice/organization", { cache: "no-store" });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(payload) || payload.ok !== true) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Organisationsdaten konnten nicht geladen werden.");
    }
    setSettings(payload as unknown as Settings);
  }

  useEffect(() => {
    let active = true;
    void fetch("/api/practice/organization", { cache: "no-store" })
      .then(async (response) => {
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok || !isRecord(payload) || payload.ok !== true) {
          throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Organisationsdaten konnten nicht geladen werden.");
        }
        if (active) setSettings(payload as unknown as Settings);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Organisationsdaten konnten nicht geladen werden.");
      });
    return () => { active = false; };
  }, []);

  async function mutate(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown, resetForm?: HTMLFormElement, successMessage = "Änderungen gespeichert.") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(path, {
        method,
        ...(body === undefined ? {} : {
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok || !isRecord(payload) || payload.ok !== true) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Änderung konnte nicht gespeichert werden.");
      }
      await loadSettings();
      resetForm?.reset();
      setMessage(successMessage);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Änderung konnte nicht gespeichert werden.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function createEntity(event: FormEvent<HTMLFormElement>, kind: string, getData: (data: FormData) => Record<string, unknown>) {
    event.preventDefault();
    const form = event.currentTarget;
    void mutate("/api/practice/organization", "POST", { kind, ...getData(new FormData(form)) }, form);
  }

  function updateEntity(kind: string, item: { id: string }, data: Record<string, unknown>) {
    void mutate(`/api/practice/organization/${kind}/${encodeURIComponent(item.id)}`, "PATCH", data);
  }

  function archiveEntity(kind: string, item: { id: string }, data: Record<string, unknown>, archived: boolean) {
    updateEntity(kind, item, { ...data, archived });
  }

  function deleteArchivedEntity(kind: string, item: { id: string }, label: string) {
    if (!window.confirm(`${label} endgültig löschen? Das kann nicht rückgängig gemacht werden. Bestehende Zuordnungen und Plansnapshots können die Löschung blockieren.`)) return;
    void mutate(`/api/practice/organization/${kind}/${encodeURIComponent(item.id)}`, "DELETE", undefined, undefined, `${label} endgültig gelöscht.`);
  }

  const selectedProfiles = (settings?.people ?? [])
    .filter((person) => bulkProfilePersonIds.includes(person.id))
    .map((person) => {
      const profile = person.taskProfile ?? emptyTaskProfile();
      return {
        person, profile,
        groupsChanged: JSON.stringify([...profile.groupIds].sort()) !== JSON.stringify([...bulkProfileGroupIds].sort()),
        templatesChanged: JSON.stringify([...profile.templateIds].sort()) !== JSON.stringify([...bulkProfileTemplateIds].sort()),
      };
    });

  async function applySharedProfileBasis() {
    if (busy || !selectedProfiles.length) return;
    const changed = selectedProfiles.filter(({ groupsChanged, templatesChanged }) => groupsChanged || templatesChanged);
    if (!changed.length) { setMessage("Die gewählte Standardbasis ist für alle ausgewählten Personen bereits übernommen."); return; }
    const differences = changed.map(({ person }) => person.name).join(", ");
    if (!window.confirm(`Für ${differences} weicht die Standardbasis ab. Nur Gruppen und Vorlagen werden ersetzt; persönliche Bestätigungen, Ausschlüsse und Ergänzungen bleiben erhalten. Fortfahren?`)) return;
    setBusy(true);
    setMessage("");
    const succeeded: string[] = [];
    const failed: string[] = [];
    for (const { person, profile } of changed) {
      try {
        const response = await fetch(`/api/practice/organization/task-profile/${encodeURIComponent(person.id)}`, {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...profile, groupIds: bulkProfileGroupIds, templateIds: bulkProfileTemplateIds }),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (response.ok && isRecord(payload) && payload.ok === true) succeeded.push(person.name);
        else failed.push(person.name);
      } catch {
        failed.push(person.name);
      }
    }
    let refreshWarning = "";
    try { await loadSettings(); } catch { refreshWarning = " Die Anzeige konnte nicht aktualisiert werden. Bitte Seite neu laden, bevor Sie es erneut versuchen."; }
    setMessage((failed.length
      ? `Standardbasis für ${succeeded.length} von ${changed.length} Personen gespeichert. Nicht gespeichert: ${failed.join(", ")}.`
      : `Standardbasis für ${succeeded.length === 1 ? "eine Person" : `${succeeded.length} Personen`} gespeichert. Persönliche Bestätigungen, Ausschlüsse und Ergänzungen blieben erhalten.`) + refreshWarning);
    setBusy(false);
  }

  if (!settings) {
    return <div className="practice-organization-settings">
      {message && <p role="alert">{message}</p>}
      {!message && <p role="status">Organisationsgrundlagen werden geladen …</p>}
    </div>;
  }

  const activeAreas = settings.areas.filter((area) => !area.archived_at);
  const activeGroups = settings.groups.filter((group) => !group.archived_at);
  const activePeople = settings.people.filter((person) => !person.archived_at);
  const activeTemplates = settings.templates.filter((template) => !template.archived_at);
  const visiblePeople = settings.people.filter((person) => showArchivedEntries || !person.archived_at);
  const visibleAreas = settings.areas.filter((area) => showArchivedEntries || !area.archived_at);
  const visibleGroups = settings.groups.filter((group) => showArchivedEntries || !group.archived_at);
  const visibleBlocks = settings.blocks.filter((block) => (showArchivedEntries || !block.archived_at) &&
    `${block.title} ${block.description ?? ""}`.toLocaleLowerCase("de").includes(blockSearch.toLocaleLowerCase("de")));
  const visibleTemplates = settings.templates.filter((template) => (showArchivedEntries || !template.archived_at) &&
    `${template.title} ${template.description ?? ""}`.toLocaleLowerCase("de").includes(templateSearch.toLocaleLowerCase("de")));
  const visibleRules = settings.rules.filter((rule) => showArchivedEntries || !rule.archived_at);
  const archivedEntryCount = [...settings.people, ...settings.areas, ...settings.groups, ...settings.blocks, ...settings.templates, ...settings.rules]
    .filter((entry) => Boolean(entry.archived_at)).length;
  const library = settings.library;

  const teamSection = (
      <section aria-labelledby="planning-people-heading">
        <h2 id="planning-people-heading">Team und Arbeitszeitrahmen</h2>
        <p className="text-muted">Planpersonen können ohne Google-Verbindung angelegt werden. Bestehende Kalenderzuordnungen bleiben erhalten.</p>
        <form onSubmit={(event) => createEntity(event, "person", (data) => ({
          name: text(data, "name"),
          areaIds: values(data, "areaIds"),
          groupIds: values(data, "groupIds"),
        }))}>
          <label>Name <input name="name" maxLength={80} required disabled={busy} /></label>
          <button type="submit" disabled={busy}>Planperson hinzufügen</button>
        </form>
        <details className="practice-organization-bulk-profile">
          <summary>Gemeinsame Standardbasis für mehrere Personen</summary>
          <p>Nur Gruppen und Vorlagen werden vereinheitlicht. Persönliche Bestätigungen, Ausschlüsse und Ergänzungen bleiben pro Person erhalten.</p>
          <MultiSelect label="Personen auswählen" name="bulkProfilePeople" options={activePeople.map((person) => ({ id: person.id, label: person.name }))}
            selected={bulkProfilePersonIds} disabled={busy} onChange={setBulkProfilePersonIds} />
          <MultiSelect label="Gemeinsame Organisationsgruppen" name="bulkProfileGroups" options={activeGroups.map((group) => ({ id: group.id, label: group.name }))}
            selected={bulkProfileGroupIds} disabled={busy} onChange={setBulkProfileGroupIds} />
          <MultiSelect label="Gemeinsame Organisationsvorlagen" name="bulkProfileTemplates" options={activeTemplates.map((template) => ({ id: template.id, label: template.title }))}
            selected={bulkProfileTemplateIds} disabled={busy} onChange={setBulkProfileTemplateIds} />
          {selectedProfiles.map(({ person, profile, groupsChanged, templatesChanged }) => {
            const groupNames = (ids: string[]) => ids.map((id) => settings.groups.find((group) => group.id === id)?.name ?? "Archivierte Gruppe").join(", ") || "keine";
            const templateNames = (ids: string[]) => ids.map((id) => settings.templates.find((template) => template.id === id)?.title ?? "Archivierte Vorlage").join(", ") || "keine";
            return <p key={person.id}>{person.name}: {groupsChanged || templatesChanged ? "Standardbasis weicht ab und wird ersetzt." : "Standardbasis bereits gleich."}
              {groupsChanged && ` Gruppen: ${groupNames(profile.groupIds)} → ${groupNames(bulkProfileGroupIds)}.`}
              {templatesChanged && ` Vorlagen: ${templateNames(profile.templateIds)} → ${templateNames(bulkProfileTemplateIds)}.`}
              {" Persönliche Aufgabenregeln bleiben bestehen."}</p>;
          })}
          <button type="button" onClick={() => void applySharedProfileBasis()} disabled={busy || !bulkProfilePersonIds.length}>Gemeinsame Basis übernehmen</button>
        </details>
        <div className="practice-organization-list">
          {visiblePeople.map((person) => (
            <details key={person.id}>
              <summary>{person.name}{person.archived_at ? " · archiviert" : ""}</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                updateEntity("person", person, {
                  name: text(data, "name"),
                  color: text(data, "color"),
                  position: number(data, "position"),
                  areaIds: values(data, "areaIds"),
                  groupIds: values(data, "groupIds"),
                  archived: Boolean(person.archived_at),
                  workTimeFrame: readWorkTimeFrame(data),
                });
              }}>
                <label>Name <input name="name" defaultValue={person.name} maxLength={80} required disabled={busy} /></label>
                <label>Farbe <input name="color" type="color" defaultValue={person.color} disabled={busy} /></label>
                <label>Reihenfolge <input name="position" type="number" min={0} defaultValue={person.position} required disabled={busy} /></label>
                <MultiSelect label="Berufs- und Funktionsbereiche" name="areaIds" options={activeAndRetained(settings.areas, person.areaIds).map((area) => ({ id: area.id, label: `${area.name}${area.archived_at ? " (archiviert)" : ""}` }))} selected={person.areaIds} disabled={busy} />
                <MultiSelect label="Organisationsgruppen" name="groupIds" options={activeAndRetained(settings.groups, person.groupIds).map((group) => ({ id: group.id, label: `${group.name}${group.archived_at ? " (archiviert)" : ""}` }))} selected={person.groupIds} disabled={busy} />
                <WorkTimeFrameFields key={JSON.stringify(person.workTimeFrame)} frame={person.workTimeFrame} busy={busy} />
                <button type="submit" disabled={busy}>Speichern</button>
                {person.archived_at
                  ? <button type="button" disabled={busy} onClick={() => deleteArchivedEntity("person", person, `Planperson „${person.name}“`)}>Endgültig löschen</button>
                  : <button type="button" disabled={busy} onClick={() => archiveEntity("person", person, {
                    name: person.name, color: person.color, position: person.position,
                    areaIds: person.areaIds, groupIds: person.groupIds,
                  }, true)}>Archivieren</button>}
              </form>
              <TaskProfileEditor saved={person.taskProfile} groups={settings.groups} templates={settings.templates} library={library} busy={busy}
                onSave={(profile) => mutate(`/api/practice/organization/task-profile/${encodeURIComponent(person.id)}`, "PATCH", profile)} />
            </details>
          ))}
        </div>
      </section>
  );

  return (
    <div className="practice-organization-settings">
      {message && <p role="status">{message}</p>}
      <h2>Wunschorganisation</h2>
      <label><input name="showArchivedEntries" type="checkbox" checked={showArchivedEntries} onChange={(event) => setShowArchivedEntries(event.target.checked)} disabled={busy} /> Archivierte Einträge anzeigen ({archivedEntryCount})</label>
      <section aria-labelledby="planning-areas-heading">
        <h2 id="planning-areas-heading">Berufs- und Funktionsbereiche</h2>
        <form onSubmit={(event) => createEntity(event, "area", (data) => ({ name: text(data, "name"), sortOrder: number(data, "sortOrder") }))}>
          <label>Bezeichnung <input name="name" maxLength={100} required disabled={busy} /></label>
          <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={settings.areas.length} disabled={busy} /></label>
          <button type="submit" disabled={busy}>Bereich hinzufügen</button>
        </form>
        <div className="practice-organization-list">
          {visibleAreas.map((area) => (
            <details key={area.id}>
              <summary>{area.name}{area.archived_at ? " · archiviert" : ""}</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                updateEntity("area", area, { name: text(data, "name"), sortOrder: number(data, "sortOrder"), archived: Boolean(area.archived_at) });
              }}>
                <label>Bezeichnung <input name="name" defaultValue={area.name} maxLength={100} required disabled={busy} /></label>
                <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={area.sort_order} required disabled={busy} /></label>
                <button type="submit" disabled={busy}>Speichern</button>
                <button type="button" disabled={busy} onClick={() => archiveEntity("area", area, { name: area.name, sortOrder: area.sort_order }, !area.archived_at)}> {area.archived_at ? "Reaktivieren" : "Archivieren"}</button>
                {area.archived_at && <button type="button" disabled={busy} onClick={() => deleteArchivedEntity("area", area, `Funktionsbereich „${area.name}“`)}>Endgültig löschen</button>}
              </form>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="organization-groups-heading">
        <h2 id="organization-groups-heading">Organisationsgruppen</h2>
        <p className="text-muted">Ein Endzeitpunkt vor dem Startzeitpunkt bezeichnet ein Zeitfenster über Mitternacht.</p>
        <form onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          if (await mutate("/api/practice/organization", "POST", {
            kind: "group", name: text(data, "name"), sortOrder: number(data, "sortOrder"),
            startTime: text(data, "startTime"), endTime: text(data, "endTime"),
            areaIds: values(data, "areaIds"), personIds: values(data, "personIds"), content: newGroupContent, replacements: newGroupReplacements,
            taskTimings: matchingTimings(newGroupTimings, newGroupContent),
          }, form)) { setNewGroupContent([]); setNewGroupReplacements([]); setNewGroupTimings([]); }
        }}>
          <label>Bezeichnung <input name="name" maxLength={100} required disabled={busy} /></label>
          <label>Start <input name="startTime" type="time" disabled={busy} /></label>
          <label>Ende <input name="endTime" type="time" disabled={busy} /></label>
          <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={settings.groups.length} disabled={busy} /></label>
          <MultiSelect label="Bereiche (optional)" name="areaIds" options={activeAreas.map((area) => ({ id: area.id, label: area.name }))} selected={[]} disabled={busy} />
          <MultiSelect label="Planpersonen (optional)" name="personIds" options={activePeople.map((person) => ({ id: person.id, label: person.name }))} selected={[]} disabled={busy} />
          <OrganizationContentPicker label="Standardinhalte" library={library} selected={newGroupContent} onChange={setNewGroupContent} disabled={busy} />
          <TaskTimingList content={newGroupContent} bindings={newGroupTimings} label={(ref) => library.find((item) => contentKey(item) === contentKey(ref))?.title ?? ref.id} disabled={busy} onChange={setNewGroupTimings} />
          <OrganizationReplacementEditor rules={newGroupReplacements} tasks={newGroupContent} groups={settings.groups} areas={settings.areas} library={library} busy={busy} onChange={setNewGroupReplacements} />
          <button type="submit" disabled={busy}>Gruppe hinzufügen</button>
        </form>
        <div className="practice-organization-list">
          {visibleGroups.map((group) => (
            <details key={group.id}>
              <summary>{group.name}{group.archived_at ? " · archiviert" : ""}</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                updateEntity("group", group, {
                  name: text(data, "name"),
                  sortOrder: number(data, "sortOrder"),
                  startTime: text(data, "startTime"),
                  endTime: text(data, "endTime"),
                  areaIds: values(data, "areaIds"),
                  personIds: values(data, "personIds"),
                  content: groupContentEdits[group.id] ?? group.content_refs,
                  replacements: groupReplacementEdits[group.id] ?? parseReplacements(group.replacement_rules) ?? [],
                  ...(groupTimingEdits[group.id] ? { taskTimings: matchingTimings(groupTimingEdits[group.id], groupContentEdits[group.id] ?? group.content_refs) } : {}),
                  archived: Boolean(group.archived_at),
                });
              }}>
                <label>Bezeichnung <input name="name" defaultValue={group.name} maxLength={100} required disabled={busy} /></label>
                <label>Start <input name="startTime" type="time" defaultValue={minuteToTime(group.start_minute_of_day)} disabled={busy} /></label>
                <label>Ende <input name="endTime" type="time" defaultValue={minuteToTime(group.end_minute_of_day)} disabled={busy} /></label>
                <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={group.sort_order} required disabled={busy} /></label>
                <MultiSelect label="Bereiche" name="areaIds" options={activeAndRetained(settings.areas, group.areaIds).map((area) => ({ id: area.id, label: `${area.name}${area.archived_at ? " (archiviert)" : ""}` }))} selected={group.areaIds} disabled={busy} />
                <MultiSelect label="Planpersonen" name="personIds" options={activeAndRetained(settings.people, group.personIds).map((person) => ({ id: person.id, label: `${person.name}${person.archived_at ? " (archiviert)" : ""}` }))} selected={group.personIds} disabled={busy} />
                <OrganizationContentPicker label="Standardinhalte" library={library} selected={groupContentEdits[group.id] ?? group.content_refs} disabled={busy}
                  onChange={(content) => setGroupContentEdits((current) => ({ ...current, [group.id]: content }))} />
                <TaskTimingList content={groupContentEdits[group.id] ?? group.content_refs} bindings={groupTimingEdits[group.id] ?? parseTaskTimingAssignments(group.task_timings, group.content_refs) ?? []}
                  label={(ref) => library.find((item) => contentKey(item) === contentKey(ref))?.title ?? ref.id} disabled={busy}
                  onChange={(bindings) => setGroupTimingEdits((current) => ({ ...current, [group.id]: bindings }))} />
                <OrganizationReplacementEditor rules={groupReplacementEdits[group.id] ?? parseReplacements(group.replacement_rules) ?? []}
                  tasks={groupContentEdits[group.id] ?? group.content_refs} groups={settings.groups} areas={settings.areas} library={library} busy={busy}
                  onChange={(rules) => setGroupReplacementEdits((current) => ({ ...current, [group.id]: rules }))} />
                <button type="submit" disabled={busy}>Speichern</button>
                <button type="button" disabled={busy} onClick={() => archiveEntity("group", group, {
                  name: group.name,
                  sortOrder: group.sort_order,
                  startTime: minuteToTime(group.start_minute_of_day),
                  endTime: minuteToTime(group.end_minute_of_day),
                  areaIds: group.areaIds,
                  personIds: group.personIds,
                }, !group.archived_at)}>{group.archived_at ? "Reaktivieren" : "Archivieren"}</button>
              </form>
              {group.archived_at && <button type="button" disabled={busy} onClick={() => deleteArchivedEntity("group", group, `Organisationsgruppe „${group.name}“`)}>Endgültig löschen</button>}
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="organization-blocks-heading">
        <h2 id="organization-blocks-heading">Organisationsbausteine</h2>
        <form onSubmit={(event) => createEntity(event, "block", (data) => ({
          title: text(data, "title"), description: text(data, "description"), sortOrder: number(data, "sortOrder"),
        }))}>
          <label>Titel <input name="title" maxLength={100} required disabled={busy} /></label>
          <label>Beschreibung (optional) <textarea name="description" maxLength={2000} rows={2} disabled={busy} /></label>
          <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={settings.blocks.length} disabled={busy} /></label>
          <button type="submit" disabled={busy}>Baustein hinzufügen</button>
        </form>
        <label>Bausteine suchen <input type="search" value={blockSearch} onChange={(event) => setBlockSearch(event.target.value)} /></label>
        <div className="practice-organization-list">
          {visibleBlocks.map((block) => (
            <details key={block.id}>
              <summary>{block.title}{block.archived_at ? " · archiviert" : ""}</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                updateEntity("block", block, {
                  title: text(data, "title"), description: text(data, "description"), sortOrder: number(data, "sortOrder"), archived: Boolean(block.archived_at),
                });
              }}>
                <label>Titel <input name="title" defaultValue={block.title} maxLength={100} required disabled={busy} /></label>
                <label>Beschreibung <textarea name="description" defaultValue={block.description ?? ""} maxLength={2000} rows={2} disabled={busy} /></label>
                <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={block.sort_order} required disabled={busy} /></label>
                <button type="submit" disabled={busy}>Speichern</button>
                <button type="button" disabled={busy} onClick={() => void mutate(`/api/practice/organization/block/${encodeURIComponent(block.id)}`, "POST")}>Duplizieren</button>
                <button type="button" disabled={busy} onClick={() => archiveEntity("block", block, {
                  title: block.title, description: block.description, sortOrder: block.sort_order,
                }, !block.archived_at)}>{block.archived_at ? "Reaktivieren" : "Archivieren"}</button>
                {block.archived_at && <button type="button" disabled={busy} onClick={() => deleteArchivedEntity("block", block, `Organisationsbaustein „${block.title}“`)}>Endgültig löschen</button>}
              </form>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="organization-templates-heading">
        <h2 id="organization-templates-heading">Organisationsvorlagen</h2>
        <p className="text-muted">Vorlagen legen Gruppen und Funktionen vor. Die spätere Besetzung eines konkreten Plans bleibt manuell.</p>
        <TemplateEditor
          groups={settings.groups}
          areas={settings.areas}
          library={library}
          blocks={settings.blocks}
          people={settings.people}
          busy={busy}
          submitLabel="Vorlage hinzufügen"
          onSave={(data, form) => mutate("/api/practice/organization", "POST", { kind: "template", ...data }, form)}
        />
        <label>Vorlagen suchen <input type="search" value={templateSearch} onChange={(event) => setTemplateSearch(event.target.value)} /></label>
        <div className="practice-organization-list">
          {visibleTemplates.map((template) => (
            <details key={template.id}>
              <summary>{template.title}{template.archived_at ? " · archiviert" : ""}</summary>
              <TemplateEditor
                template={template}
                library={library}
                groups={settings.groups}
                areas={settings.areas}
                blocks={settings.blocks}
                people={settings.people}
                busy={busy}
                submitLabel="Vorlage speichern"
                onSave={(data) => mutate(`/api/practice/organization/template/${encodeURIComponent(template.id)}`, "PATCH", { ...data, archived: Boolean(template.archived_at) })}
                onDuplicate={() => void mutate(`/api/practice/organization/template/${encodeURIComponent(template.id)}`, "POST")}
                onArchive={() => archiveEntity("template", template, {
                  title: template.title, description: template.description, sortOrder: template.sort_order, structure: template.structure,
                }, !template.archived_at)}
                onDelete={() => deleteArchivedEntity("template", template, `Organisationsvorlage „${template.title}“`)}
              />
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="organization-rules-heading">
        <h2 id="organization-rules-heading">Organisationsregeln</h2>
        {(() => {
          const ruleOptions: RuleOption[] = [
            ...activeAreas.map((area) => ({ value: `area:${area.id}`, label: `Bereich · ${area.name}`, ref: { kind: "area" as const, id: area.id }, selectable: true })),
            ...activeGroups.map((group) => ({ value: `group:${group.id}`, label: `Gruppe · ${group.name}`, ref: { kind: "group" as const, id: group.id }, selectable: true })),
            ...library.filter((item) => item.selectable && !item.standardEntryId).map((item) => ({ value: contentKey(item), label: organizationContentLabel(item), ref: { kind: item.kind, id: item.id }, selectable: true })),
          ];
          return <>
            <OrganizationRuleEditor options={ruleOptions} busy={busy} submitLabel="Regel hinzufügen"
              onSave={(definition, isActive, form) => mutate("/api/practice/organization", "POST", { kind: "rule", definition, isActive }, form)} />
            <div className="practice-organization-list">
              {visibleRules.map((rule) => <details key={rule.id}>
                <summary>{rule.definition ? organizationRuleSummary(rule.definition, organizationRuleOptions(rule.definition, ruleOptions, settings.areas, settings.groups, library)) : "Ungültige Regeldefinition"}{rule.is_active ? " · aktiv" : " · inaktiv"}{rule.archived_at ? " · archiviert" : ""}</summary>
                {rule.definition && <OrganizationRuleEditor key={`${rule.id}:${JSON.stringify(rule.definition)}:${rule.is_active}`} initial={rule.definition}
                  initialActive={rule.is_active} options={organizationRuleOptions(rule.definition, ruleOptions, settings.areas, settings.groups, library)} busy={busy} submitLabel="Regel speichern"
                  onSave={(definition, isActive) => mutate(`/api/practice/organization/rule/${encodeURIComponent(rule.id)}`, "PATCH", { definition, isActive })} />}
                {rule.definition && <button type="button" disabled={busy} onClick={() => archiveEntity("rule", rule, { definition: rule.definition, isActive: rule.is_active }, !rule.archived_at)}>{rule.archived_at ? "Reaktivieren" : "Archivieren"}</button>}
                {rule.archived_at && <button type="button" disabled={busy} onClick={() => deleteArchivedEntity("rule", rule, "Organisationsregel")}>Endgültig löschen</button>}
              </details>)}
            </div>
          </>;
        })()}
      </section>
      {teamSection}
    </div>
  );
}

function OrganizationRuleEditor({
  initial,
  initialActive = true,
  options,
  busy,
  submitLabel,
  onSave,
}: {
  initial?: OrganizationRuleDefinition;
  initialActive?: boolean;
  options: RuleOption[];
  busy: boolean;
  submitLabel: string;
  onSave: (definition: OrganizationRuleDefinition, isActive: boolean, form?: HTMLFormElement) => Promise<boolean>;
}) {
  const [type, setType] = useState<OrganizationRuleDefinition["type"]>(initial?.type ?? "minimum_count");
  const [active, setActive] = useState(initialActive);
  const [instruction, setInstruction] = useState(initial?.type === "prerequisite_check" ? initial.instruction : "");
  const [trigger, setTrigger] = useState(initial?.type === "minimum_count" ? ruleRefKey(initial.trigger) : "");
  const [triggerCount, setTriggerCount] = useState(initial?.type === "minimum_count" ? initial.triggerCount : 1);
  const [target, setTarget] = useState(initial?.type === "minimum_count" ? ruleRefKey(initial.target) : "");
  const [requiredCount, setRequiredCount] = useState(initial?.type === "minimum_count" ? initial.requiredCount : 1);
  const [scope, setScope] = useState(initial?.type === "prerequisite_check" && initial.scope ? ruleRefKey(initial.scope) : "");
  const [startTime, setStartTime] = useState(initial?.type === "minimum_count" ? minuteToTime(initial.startMinuteOfDay) : "");
  const [endTime, setEndTime] = useState(initial?.type === "minimum_count" ? minuteToTime(initial.endMinuteOfDay) : "");

  function resolveRef(value: string) {
    return options.find((option) => option.value === value)?.ref ?? null;
  }

  return <form onSubmit={(event) => {
    event.preventDefault();
    const form = event.currentTarget;
    let definition: OrganizationRuleDefinition;
    if (type === "minimum_count") {
      const triggerRef = resolveRef(trigger);
      const targetRef = resolveRef(target);
      if (!triggerRef || !targetRef) return;
      definition = {
        type, trigger: triggerRef, triggerCount, target: targetRef, requiredCount,
        startMinuteOfDay: timeToMinute(startTime), endMinuteOfDay: timeToMinute(endTime),
      };
    } else {
      const scopeRef = scope ? resolveRef(scope) : null;
      if (scope && !scopeRef) return;
      definition = { type, instruction: instruction.trim(), scope: scopeRef };
    }
    void onSave(definition, active, initial ? undefined : form);
  }}>
    <label>Regeltyp
      <select value={type} onChange={(event) => setType(event.target.value as OrganizationRuleDefinition["type"])} disabled={busy}>
        <option value="minimum_count">Mindestbesetzung</option>
        <option value="prerequisite_check">Manuelle Voraussetzung</option>
      </select>
    </label>
    {type === "minimum_count" ? <>
      <label>Auslöserbezug
        <select value={trigger} onChange={(event) => setTrigger(event.target.value)} required disabled={busy}>
          <option value="">Referenz wählen</option>{options.map((option) => <option key={option.value} value={option.value} disabled={!option.selectable}>{option.label}</option>)}
        </select>
      </label>
      <label>Ab welcher Anzahl? <input type="number" min={1} max={1000} value={triggerCount} onChange={(event) => setTriggerCount(Number(event.target.value))} required disabled={busy} /></label>
      <label>Zielbezug
        <select value={target} onChange={(event) => setTarget(event.target.value)} required disabled={busy}>
          <option value="">Referenz wählen</option>{options.map((option) => <option key={option.value} value={option.value} disabled={!option.selectable}>{option.label}</option>)}
        </select>
      </label>
      <label>Erforderliche Mindestanzahl <input type="number" min={1} max={1000} value={requiredCount} onChange={(event) => setRequiredCount(Number(event.target.value))} required disabled={busy} /></label>
      <label>Zeitfenster von <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} disabled={busy} /></label>
      <label>Zeitfenster bis <input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} disabled={busy} /></label>
    </> : <>
      <label>Prüfhinweis <textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} maxLength={500} required rows={2} disabled={busy} /></label>
      <label>Bezug (optional)
        <select value={scope} onChange={(event) => setScope(event.target.value)} disabled={busy}>
          <option value="">Kein bestimmter Bezug</option>{options.map((option) => <option key={option.value} value={option.value} disabled={!option.selectable}>{option.label}</option>)}
        </select>
      </label>
    </>}
    <label className="practice-organization-check"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} disabled={busy} />Aktiv</label>
    <button type="submit" disabled={busy}>{submitLabel}</button>
  </form>;
}

function organizationRuleSummary(definition: OrganizationRuleDefinition, options: RuleOption[]): string {
  const label = (ref: OrganizationRuleRef) => options.find((option) => option.value === ruleRefKey(ref))?.label ?? "nicht mehr verfügbarer Bezug";
  if (definition.type === "prerequisite_check") {
    return `Manuell prüfen: ${definition.instruction}${definition.scope ? ` · ${label(definition.scope)}` : ""}`;
  }
  return `Wenn mindestens ${definition.triggerCount} × ${label(definition.trigger)} vorliegen, mindestens ${definition.requiredCount} × ${label(definition.target)} einplanen`;
}

function organizationRuleOptions(
  definition: OrganizationRuleDefinition,
  selectableOptions: RuleOption[],
  areas: Area[],
  groups: Group[],
  library: OrganizationLibraryItem[],
): RuleOption[] {
  const refs = definition.type === "minimum_count"
    ? [definition.trigger, definition.target]
    : definition.scope ? [definition.scope] : [];
  const options = [...selectableOptions];
  for (const ref of refs) {
    const value = ruleRefKey(ref);
    if (options.some((option) => option.value === value)) continue;
    const area = ref.kind === "area" ? areas.find((entry) => entry.id === ref.id) : undefined;
    const group = ref.kind === "group" ? groups.find((entry) => entry.id === ref.id) : undefined;
    const item = ref.kind !== "area" && ref.kind !== "group"
      ? library.find((entry) => entry.kind === ref.kind && entry.id === ref.id)
      : undefined;
    const label = area ? `Bereich · ${area.name} (archiviert)`
      : group ? `Gruppe · ${group.name} (archiviert)`
        : item ? `Bibliothek · ${item.title} (${item.notices.join("; ") || "nicht mehr auswählbar"})`
          : `Nicht mehr verfügbar · ${ref.kind}:${ref.id}`;
    options.push({ value, label, ref, selectable: false });
  }
  return options;
}

function ruleRefKey(ref: OrganizationRuleRef): string {
  return `${ref.kind}:${ref.id}`;
}

function timeToMinute(value: string): number | null {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

type TemplateEditorProps = {
  template?: Template;
  groups: Group[];
  areas: Area[];
  library: OrganizationLibraryItem[];
  blocks: Block[];
  people: Person[];
  busy: boolean;
  submitLabel: string;
  onSave: (data: { title: string; description: string; sortOrder: number; structure: OrganizationTemplateStructure }, form?: HTMLFormElement) => Promise<boolean>;
  onDuplicate?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
};

function TemplateEditor({ template, groups, areas, library, blocks, people, busy, submitLabel, onSave, onDuplicate, onArchive, onDelete }: TemplateEditorProps) {
  const [structure, setStructure] = useState(template?.structure ?? EMPTY_STRUCTURE);
  const [targetGroupId, setTargetGroupId] = useState("");
  const [newFunctionTitle, setNewFunctionTitle] = useState("");
  const [newFunctionBlockIds, setNewFunctionBlockIds] = useState<string[]>([]);
  const [newSuggestedPersonId, setNewSuggestedPersonId] = useState("");
  const [newAssignedPersonId, setNewAssignedPersonId] = useState("");
  const availableGroups = activeAndRetained(groups, structure.groups.map((group) => group.groupId));
  const activeBlockOptions = activeAndRetained(blocks, []).map((block) => ({ id: block.id, label: block.title }));
  const blockOptionsFor = (ids: string[]) => activeAndRetained(blocks, ids).map((block) => ({
    id: block.id, label: `${block.title}${block.archived_at ? " (archiviert)" : ""}`,
  }));
  const activePeople = activeAndRetained(people, []);
  const libraryByKey = new Map(library.map((item) => [contentVersionKey(item), item]));

  function changeContent(groupId: string, update: Pick<OrganizationTemplateGroup, "additionalContent" | "omittedContent">) {
    setStructure((current) => ({ ...current, version: current.version < 2 ? 2 : current.version, groups: current.groups.map((group) =>
      group.groupId === groupId ? { ...group, ...update } : group),
    }));
  }

  function changeWeekday(day: number, checked: boolean) {
    setStructure((current) => ({
      ...current,
      version: 3,
      standardWeekdays: checked
        ? [...new Set([...(current.standardWeekdays ?? []), day])].sort((left, right) => left - right)
        : (current.standardWeekdays ?? []).filter((value) => value !== day),
    }));
  }

  function toggleGroup(groupId: string, selected: boolean) {
    setStructure((current) => {
      if (selected) {
        if (current.groups.some((group) => group.groupId === groupId)) return current;
        return { ...current, groups: [...current.groups, { groupId, sortOrder: current.groups.length, sharedBlockIds: [], functions: [] }] };
      }
      return { ...current, groups: current.groups.filter((group) => group.groupId !== groupId) };
    });
  }

  function addFunction() {
    const title = newFunctionTitle.trim();
    if (!title) return;
    const slot: OrganizationFunctionSlot = {
      id: crypto.randomUUID(),
      title,
      blockIds: newFunctionBlockIds,
      suggestedPersonId: newSuggestedPersonId || null,
      ...(newAssignedPersonId ? { assignedPersonId: newAssignedPersonId } : {}),
      sortOrder: targetGroupId
        ? (structure.groups.find((group) => group.groupId === targetGroupId)?.functions.length ?? 0)
        : structure.ungroupedFunctions.length,
    };
    setStructure((current) => ({
      ...current,
      ...(newAssignedPersonId ? { version: 3 as const } : {}),
      ...(targetGroupId
        ? { groups: current.groups.map((group) => group.groupId === targetGroupId ? { ...group, functions: [...group.functions, slot] } : group) }
        : { ungroupedFunctions: [...current.ungroupedFunctions, slot] }),
    }));
    setNewFunctionTitle("");
    setNewFunctionBlockIds([]);
    setNewSuggestedPersonId("");
    setNewAssignedPersonId("");
    setTargetGroupId("");
  }

  function changeSlot(groupId: string | null, slotId: string, update: Partial<OrganizationFunctionSlot>) {
    setStructure((current) => ({
      ...current,
      ...(Object.hasOwn(update, "assignedPersonId") ? { version: 3 as const } : {}),
      ...(groupId
        ? { groups: current.groups.map((group) => group.groupId === groupId ? { ...group, functions: group.functions.map((slot) => slot.id === slotId ? { ...slot, ...update } : slot) } : group) }
        : { ungroupedFunctions: current.ungroupedFunctions.map((slot) => slot.id === slotId ? { ...slot, ...update } : slot) }),
    }));
  }

  function removeSlot(groupId: string | null, slotId: string) {
    setStructure((current) => groupId
      ? { ...current, groups: current.groups.map((group) => group.groupId === groupId ? { ...group, functions: group.functions.filter((slot) => slot.id !== slotId) } : group) }
      : { ...current, ungroupedFunctions: current.ungroupedFunctions.filter((slot) => slot.id !== slotId) });
  }

  function renderSlot(slot: OrganizationFunctionSlot, groupId: string | null) {
    const staffing = slot.staffingRequirement;
    const slotPeople = activeAndRetained(people, [slot.assignedPersonId, slot.suggestedPersonId].filter((id): id is string => Boolean(id)));
    const slotBlockOptions = blockOptionsFor(slot.blockIds);
    return <fieldset key={slot.id} className="practice-organization-slot">
      <legend>Funktionsplatz</legend>
      <label>Funktion <input value={slot.title} maxLength={100} required onChange={(event) => changeSlot(groupId, slot.id, { title: event.target.value })} disabled={busy} /></label>
      <label><input type="checkbox" checked={!!staffing} disabled={busy}
        onChange={(event) => changeSlot(groupId, slot.id, { staffingRequirement: event.target.checked ? { count: 0, startMinuteOfDay: -1, endMinuteOfDay: -1 } : undefined })} /> Sollbesetzung hinterlegen</label>
      {staffing && <fieldset>
        <legend>Personenneutrale Sollbesetzung</legend>
        <label>Gleichzeitig benötigte Personen <input type="number" min={1} max={100} required value={staffing.count || ""} disabled={busy}
          onChange={(event) => changeSlot(groupId, slot.id, { staffingRequirement: { ...staffing, count: Number(event.target.value) } })} /></label>
        <label>Beginn der Sollbesetzung <input type="time" required value={staffing.startMinuteOfDay < 0 ? "" : minuteToTime(staffing.startMinuteOfDay)} disabled={busy}
          onChange={(event) => changeSlot(groupId, slot.id, { staffingRequirement: { ...staffing, startMinuteOfDay: timeToMinute(event.target.value) ?? -1 } })} /></label>
        <label>Ende der Sollbesetzung <input type="time" required value={staffing.endMinuteOfDay < 0 ? "" : minuteToTime(staffing.endMinuteOfDay)} disabled={busy}
          onChange={(event) => changeSlot(groupId, slot.id, { staffingRequirement: { ...staffing, endMinuteOfDay: timeToMinute(event.target.value) ?? -1 } })} /></label>
      </fieldset>}
      <MultiSelect label="Organisationsbausteine" name={`slot-${slot.id}`} options={slotBlockOptions} selected={slot.blockIds} disabled={busy} onChange={(ids) => changeSlot(groupId, slot.id, { blockIds: ids, taskTimings: slot.taskTimings?.filter(({ ref }) => ids.includes(ref.id)) })} />
      <TaskTimingList content={slot.blockIds.map((id) => ({ kind: "block", id }))} bindings={slot.taskTimings ?? []}
        label={(ref) => slotBlockOptions.find(({ id }) => id === ref.id)?.label ?? ref.id} disabled={busy} onChange={(taskTimings) => changeSlot(groupId, slot.id, { taskTimings })} />
      <OrganizationReplacementEditor rules={slot.replacements ?? []} tasks={slot.blockIds.map((id) => ({ kind: "block", id }))}
        groups={groups} areas={areas} library={library} busy={busy} onChange={(replacements) => changeSlot(groupId, slot.id, { replacements })} />
      <details>
      <summary>Personenvorgaben{slot.assignedPersonId || slot.suggestedPersonId ? " (hinterlegt)" : ""}</summary>
      <label>Optionale Personenvorgabe
        <select value={slot.suggestedPersonId ?? ""} onChange={(event) => changeSlot(groupId, slot.id, { suggestedPersonId: event.target.value || null })} disabled={busy}>
          <option value="">Keine Vorgabe</option>
          {slotPeople.map((person) => <option key={person.id} value={person.id}>{person.name}{person.archived_at ? " (archiviert)" : ""}</option>)}
        </select>
      </label>
      <label>Feste Wunschzuständigkeit
        <select value={slot.assignedPersonId ?? ""} onChange={(event) => changeSlot(groupId, slot.id, { assignedPersonId: event.target.value || null })} disabled={busy}>
          <option value="">Keine feste Person</option>
          {slotPeople.map((person) => <option key={person.id} value={person.id}>{person.name}{person.archived_at ? " (archiviert)" : ""}</option>)}
        </select>
      </label>
      </details>
      <label>Reihenfolge <input type="number" min={0} value={slot.sortOrder} onChange={(event) => changeSlot(groupId, slot.id, { sortOrder: Number(event.target.value) })} disabled={busy} /></label>
      <button type="button" onClick={() => removeSlot(groupId, slot.id)} disabled={busy}>Funktionsplatz entfernen</button>
    </fieldset>;
  }

  return <form className="practice-organization-template-editor" onSubmit={async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const saved = await onSave({
      title: text(data, "title"),
      description: text(data, "description"),
      sortOrder: number(data, "sortOrder"),
      structure,
    }, template ? undefined : form);
    if (saved && !template) {
      setStructure(EMPTY_STRUCTURE);
      setTargetGroupId("");
      setNewFunctionTitle("");
      setNewFunctionBlockIds([]);
      setNewSuggestedPersonId("");
    }
  }}>
    <label>Titel <input name="title" defaultValue={template?.title ?? ""} maxLength={100} required disabled={busy} /></label>
    <label>Beschreibung (optional) <textarea name="description" defaultValue={template?.description ?? ""} maxLength={2000} rows={2} disabled={busy} /></label>
    <label>Reihenfolge <input name="sortOrder" type="number" min={0} defaultValue={template?.sort_order ?? 0} disabled={busy} /></label>
    <fieldset>
      <legend>Als Standardorganisation an Wochentagen verwenden</legend>
      <p className="text-muted">Ohne Auswahl wird diese Vorlage nicht automatisch angewendet.</p>
      {WEEKDAYS.map((day, index) => <label key={day} className="practice-organization-check">
        <input type="checkbox" checked={(structure.standardWeekdays ?? []).includes(index)} onChange={(event) => changeWeekday(index, event.target.checked)} disabled={busy} />{day}
      </label>)}
    </fieldset>
    <fieldset>
      <legend>Organisationsgruppen</legend>
      {availableGroups.length === 0 ? <p className="text-muted">Legen Sie zuerst eine aktive Gruppe an.</p> : availableGroups.map((group) => (
        <label key={group.id} className="practice-organization-check">
          <input type="checkbox" checked={structure.groups.some((item) => item.groupId === group.id)} onChange={(event) => toggleGroup(group.id, event.target.checked)} disabled={busy} />
          {group.name}{group.archived_at ? " (archiviert)" : ""}{group.start_minute_of_day !== null ? ` · ${minuteToTime(group.start_minute_of_day)}–${minuteToTime(group.end_minute_of_day)}` : ""}
        </label>
      ))}
    </fieldset>
    {structure.groups.map((placement) => {
      const group = groups.find((item) => item.id === placement.groupId);
      const defaults = group?.content_refs ?? [];
      const omitted = placement.omittedContent ?? [];
      const defaultKeys = new Set(defaults.map(contentKey));
      const omissionsByKey = new Set(omitted.map(contentKey));
      const legacyBlocks = placement.sharedBlockIds.map((id): OrganizationContentRef => ({ kind: "block", id }));
      return <fieldset key={placement.groupId}>
        <legend>{group?.name ?? "Archivierte Gruppe"}</legend>
        <label>Reihenfolge <input type="number" min={0} value={placement.sortOrder} onChange={(event) => setStructure((current) => ({
          ...current,
          groups: current.groups.map((item) => item.groupId === placement.groupId ? { ...item, sortOrder: Number(event.target.value) } : item),
        }))} disabled={busy} /></label>
        {placement.sharedBlockIds.length > 0 && <MultiSelect label="Bestehende gemeinsame Organisationsbausteine" name={`shared-${placement.groupId}`} options={blockOptionsFor(placement.sharedBlockIds)} selected={placement.sharedBlockIds} disabled={busy} onChange={(ids) => setStructure((current) => ({
          ...current,
          groups: current.groups.map((item) => item.groupId === placement.groupId ? { ...item, sharedBlockIds: ids } : item),
        }))} />}
        {(defaults.length > 0 || omitted.length > 0) && <fieldset>
          <legend>Standardinhalte der Gruppe</legend>
          {[...defaults, ...omitted.filter((ref) => !defaultKeys.has(contentKey(ref)))].map((ref) => {
            const key = contentKey(ref);
            const item = libraryByKey.get(contentVersionKey(ref));
            const isOmitted = omissionsByKey.has(key);
            return <div key={key}>
              <OrganizationContentPreview reference={ref} item={item} library={library} />
              <label className="practice-organization-check"><input type="checkbox" checked={isOmitted} disabled={busy}
                onChange={(event) => changeContent(placement.groupId, { omittedContent: event.target.checked ? [...omitted, ref] : omitted.filter((entry) => contentKey(entry) !== key) })} />
                {item?.title ?? "Inhalt"} in dieser Vorlage auslassen{!defaultKeys.has(key) ? " (nicht mehr in der Gruppe)" : ""}
              </label>
            </div>;
          })}
        </fieldset>}
        <OrganizationContentPicker label="Ergänzungen dieser Vorlage" library={library} selected={placement.additionalContent ?? []}
          excluded={[...defaults, ...legacyBlocks]} disabled={busy}
          onChange={(additionalContent) => changeContent(placement.groupId, { additionalContent })} />
        {placement.functions.map((slot) => renderSlot(slot, placement.groupId))}
      </fieldset>;
    })}
    <fieldset>
      <legend>Funktionsplätze und individuelle Zuständigkeiten</legend>
      <label>Zuordnung
        <select value={targetGroupId} onChange={(event) => setTargetGroupId(event.target.value)} disabled={busy}>
          <option value="">Außerhalb einer Gruppe</option>
          {structure.groups.filter((placement) => !groups.find((group) => group.id === placement.groupId)?.archived_at).map((placement) => <option key={placement.groupId} value={placement.groupId}>{groups.find((group) => group.id === placement.groupId)?.name}</option>)}
        </select>
      </label>
      <div>
        <label>Funktionsplatz <input value={newFunctionTitle} onChange={(event) => setNewFunctionTitle(event.target.value)} onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            addFunction();
          }
        }} maxLength={100} disabled={busy} /></label>
        <MultiSelect label="Organisationsbausteine" name="functionBlockIds" options={activeBlockOptions} selected={newFunctionBlockIds} disabled={busy} onChange={setNewFunctionBlockIds} />
        <label>Optionale Personenvorgabe
          <select value={newSuggestedPersonId} onChange={(event) => setNewSuggestedPersonId(event.target.value)} disabled={busy}>
            <option value="">Keine Vorgabe</option>
            {activePeople.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>Feste Wunschzuständigkeit
          <select value={newAssignedPersonId} onChange={(event) => setNewAssignedPersonId(event.target.value)} disabled={busy}>
            <option value="">Keine feste Person</option>
            {activePeople.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={addFunction} disabled={busy || !newFunctionTitle.trim()}>Funktionsplatz hinzufügen</button>
      </div>
      {structure.ungroupedFunctions.map((slot) => renderSlot(slot, null))}
    </fieldset>
    <div className="practice-organization-actions">
      <button type="submit" disabled={busy}>{submitLabel}</button>
      {onDuplicate && <button type="button" onClick={onDuplicate} disabled={busy}>Duplizieren</button>}
      {onArchive && <button type="button" onClick={onArchive} disabled={busy}>{template?.archived_at ? "Reaktivieren" : "Archivieren"}</button>}
      {onDelete && template?.archived_at && <button type="button" onClick={onDelete} disabled={busy}>Endgültig löschen</button>}
    </div>
  </form>;
}

function MultiSelect({
  label,
  name,
  options,
  selected,
  disabled,
  onChange,
}: {
  label: string;
  name: string;
  options: Array<{ id: string; label: string }>;
  selected: string[];
  disabled: boolean;
  onChange?: (ids: string[]) => void;
}) {
  return <label>{label}
    <select
      key={onChange ? name : `${name}:${JSON.stringify(selected)}`}
      name={name}
      multiple
      size={onChange ? Math.min(Math.max(options.length, 2), 5) : 4}
      value={onChange ? selected : undefined}
      defaultValue={onChange ? undefined : selected}
      onChange={onChange ? (event) => onChange(Array.from(event.currentTarget.selectedOptions, (option) => option.value)) : undefined}
      disabled={disabled}
    >
      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  </label>;
}

function WorkTimeFrameFields({ frame, busy }: { frame?: OrganizationWorkTimeFrame | null; busy: boolean }) {
  const [rows, setRows] = useState<{ id: number; window?: OrganizationWorkWindow }[]>(() =>
    (frame?.windows ?? []).map((window, id) => ({ id, window })));
  const weekly = frame?.weeklyMinutes;
  return <fieldset disabled={busy}>
    <legend>Vertraglicher Arbeitszeitrahmen (optional)</legend>
    <label>Wochenstunden <input name="weeklyHours" type="number" min={0} max={168} step={1} defaultValue={weekly == null ? "" : Math.floor(weekly / 60)} /></label>
    <label>Zusätzliche Wochenminuten <input name="weeklyExtraMinutes" type="number" min={0} max={59} step={1} defaultValue={weekly == null ? "" : weekly % 60} /></label>
    {rows.map(({ id, window }, index) => <fieldset key={id}>
      <legend>Einsatzfenster {index + 1}</legend>
      <label>Wochentag <select name="workWeekday" required defaultValue={window?.weekday ?? ""}>
        <option value="">Wählen</option>
        {[1, 2, 3, 4, 5, 6, 7].map((day) => <option key={day} value={day}>{WEEKDAYS[day % 7]}</option>)}
      </select></label>
      <label>Beginn <input name="workStart" type="time" required defaultValue={minuteToTime(window?.startMinuteOfDay ?? null)} /></label>
      <label>Ende <input name="workEnd" type="time" required defaultValue={minuteToTime(window?.endMinuteOfDay ?? null)} /></label>
      <button type="button" onClick={() => setRows((current) => current.filter((row) => row.id !== id))}>Fenster entfernen</button>
    </fieldset>)}
    <button type="button" disabled={rows.length >= 35} onClick={() => setRows((current) => [...current, { id: (current.at(-1)?.id ?? -1) + 1 }])}>Einsatzfenster hinzufügen</button>
  </fieldset>;
}

function readWorkTimeFrame(data: FormData) {
  const hours = text(data, "weeklyHours");
  const minutes = text(data, "weeklyExtraMinutes");
  const starts = values(data, "workStart");
  const ends = values(data, "workEnd");
  return {
    weeklyMinutes: hours || minutes ? 60 * Number(hours) + Number(minutes) : null,
    windows: values(data, "workWeekday").map((day, index) => ({
      weekday: Number(day), startMinuteOfDay: timeToMinute(starts[index] ?? ""), endMinuteOfDay: timeToMinute(ends[index] ?? ""),
    })),
  };
}

function text(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function values(data: FormData, key: string): string[] {
  return data.getAll(key).filter((value): value is string => typeof value === "string");
}

function number(data: FormData, key: string): number {
  const value = Number(text(data, key));
  return Number.isInteger(value) && value >= 0 ? value : -1;
}

function minuteToTime(value: number | null): string {
  if (value === null) return "";
  return `${Math.floor(value / 60).toString().padStart(2, "0")}:${(value % 60).toString().padStart(2, "0")}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
