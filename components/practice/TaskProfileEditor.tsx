"use client";

import { useState } from "react";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import { collectTaskStandards, confirmTaskStandard, emptyTaskProfile, taskProfileStatus, type TaskProfile, type TaskProfileGroup, type TaskProfileTemplate, type TaskStandard } from "@/lib/practiceOrganization/taskProfile";
import { contentKey, contentVersionKey, validateTemplateStructure, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import OrganizationContentPicker, { OrganizationContentPreview } from "./OrganizationContentPicker";

export default function TaskProfileEditor({ saved, groups, templates, library, busy, onSave }: {
  saved: TaskProfile | null;
  groups: TaskProfileGroup[];
  templates: TaskProfileTemplate[];
  library: OrganizationLibraryItem[];
  busy: boolean;
  onSave: (profile: TaskProfile) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<TaskProfile | null>(null);
  const [visited, setVisited] = useState(false);
  const profile = draft ?? saved ?? emptyTaskProfile();

  function changeBasis(field: "groupIds" | "templateIds", id: string, checked: boolean) {
    setDraft({ ...profile, [field]: checked ? [...profile[field], id] : profile[field].filter((entry) => entry !== id) });
  }

  function exclude(ref: OrganizationContentRef) {
    const key = contentKey(ref);
    setDraft({ ...profile, confirmed: profile.confirmed.filter((entry) => contentKey(entry.ref) !== key),
      excluded: [...profile.excluded, ref], added: profile.added.filter((entry) => contentKey(entry) !== key) });
  }

  function confirm(entries: TaskStandard[]) {
    const keys = new Set(entries.map(({ ref }) => contentKey(ref)));
    setDraft({ ...profile, excluded: profile.excluded.filter((ref) => !keys.has(contentKey(ref))),
      added: profile.added.filter((ref) => !keys.has(contentKey(ref))),
      confirmed: [...profile.confirmed.filter((entry) => !keys.has(contentKey(entry.ref))), ...entries.map(confirmTaskStandard)] });
  }

  const standards = visited ? collectTaskStandards(profile, groups, templates) : new Map<string, TaskStandard>();
  const byKey = new Map(visited ? library.map((item) => [contentVersionKey(item), item] as const) : []);
  const current = [...standards.values()];
  const status = (standard: TaskStandard) => taskProfileStatus(profile, standard);
  const pending = current.filter((standard) => byKey.get(contentVersionKey(standard.ref))?.selectable &&
    (status(standard) === "unknown" || status(standard) === "added"));
  const confirmationCount = new Set([...profile.confirmed, ...pending].map(({ ref }) => contentKey(ref))).size;
  const confirmed = current.filter((standard) => byKey.get(contentVersionKey(standard.ref))?.selectable && status(standard) === "confirmed");
  const excluded = current.filter((standard) => status(standard) === "excluded");
  const previousExclusions = profile.excluded.filter((ref) => !standards.has(contentKey(ref)))
    .map((ref) => ({ ref, origins: [] }));
  const unavailable = [
    ...current.filter((standard) => !byKey.get(contentVersionKey(standard.ref))?.selectable && status(standard) !== "excluded"),
    ...profile.confirmed.filter(({ ref }) => !standards.has(contentKey(ref))).map(({ ref }) => ({ ref, origins: [] })),
  ];

  function renderStandard(standard: TaskStandard, display: "pending" | "confirmed" | "excluded" | "previousExclusions" | "unavailable") {
    const { ref, origins } = standard;
    const key = contentKey(ref);
    const item = byKey.get(contentVersionKey(ref));
    const name = item?.title ?? ref.id;
    const wasConfirmed = profile.confirmed.some((entry) => contentKey(entry.ref) === key);
    const canConfirm = !busy && (profile.confirmed.length < 500 || wasConfirmed);
    const canExclude = !busy && profile.excluded.length < 500;
    return <li key={key}>
      <OrganizationContentPreview item={item} reference={ref} />
      {origins.length > 0 ? <p>Herkunft: {origins.map(({ label }) => label).join(" · ")}</p> : <p>Nicht mehr in den gewählten Grundlagen.</p>}
      {display === "pending" && <div className="practice-organization-actions">
        {wasConfirmed && <span>Herkunft geändert</span>}
        {status(standard) === "added" && <span>Bereits persönlich ergänzt</span>}
        <button type="button" aria-label={`${name} aus Standard übernehmen`} disabled={!canConfirm} onClick={() => confirm([standard])}>Übernehmen</button>
        <button type="button" aria-label={`${name} ausschließen`} disabled={!canExclude} onClick={() => exclude(ref)}>Ausschließen</button>
      </div>}
      {(display === "confirmed" || display === "excluded") && <label>
        <input type="checkbox" checked={display === "confirmed"} disabled={display === "confirmed" ? !canExclude : !origins.length || !item?.selectable || !canConfirm}
          onChange={(event) => event.target.checked ? confirm([standard]) : exclude(ref)} /> {name} übernehmen
      </label>}
      {display === "previousExclusions" && <button type="button" aria-label={`${name}: bisherigen Ausschluss entfernen`} disabled={busy}
        onClick={() => setDraft({ ...profile, excluded: profile.excluded.filter((entry) => contentKey(entry) !== key) })}>Ausschluss entfernen</button>}
      {display === "unavailable" && <div className="practice-organization-actions">
        <button type="button" aria-label={`${name} ausschließen`} disabled={!canExclude} onClick={() => exclude(ref)}>Ausschließen</button>
        {wasConfirmed && <button type="button" disabled={busy} onClick={() => setDraft({ ...profile,
          confirmed: profile.confirmed.filter((entry) => contentKey(entry.ref) !== key) })}>Bestätigung entfernen</button>}
      </div>}
    </li>;
  }

  return <details onToggle={(event) => { if (event.currentTarget.open) setVisited(true); }}>
    <summary>Individuelles Aufgabenprofil{!saved && " · nicht eingerichtet"}</summary>
    {visited && <form aria-label="Individuelles Aufgabenprofil" onSubmit={async (event) => {
      event.preventDefault();
      if (draft && await onSave(draft)) setDraft(null);
    }}>
      <fieldset className="practice-organization-content" disabled={busy}>
        <legend>Standardgrundlagen</legend>
        <strong>Organisationsgruppen</strong>
        {groups.filter((group) => !group.archived_at || profile.groupIds.includes(group.id)).map((group) => <label key={group.id}>
          <input type="checkbox" checked={profile.groupIds.includes(group.id)} disabled={profile.groupIds.length >= 100 && !profile.groupIds.includes(group.id)}
            onChange={(event) => changeBasis("groupIds", group.id, event.target.checked)} /> {group.name}{group.archived_at ? " (archiviert)" : ""}
        </label>)}
        <strong>Organisationsvorlagen</strong>
        {templates.filter((template) => (!template.archived_at && validateTemplateStructure(template.structure)) || profile.templateIds.includes(template.id)).map((template) => <label key={template.id}>
          <input type="checkbox" checked={profile.templateIds.includes(template.id)} disabled={profile.templateIds.length >= 100 && !profile.templateIds.includes(template.id)}
            onChange={(event) => changeBasis("templateIds", template.id, event.target.checked)} /> {template.title}{template.archived_at ? " (archiviert)" : ""}
        </label>)}
      </fieldset>
      {([
        ["pending", "Zu prüfen", pending],
        ["confirmed", "Übernommene Standardaufgaben", confirmed],
        ["excluded", "Persönlich ausgeschlossen", excluded],
        ["previousExclusions", "Bisherige Ausschlüsse zur Prüfung", previousExclusions],
        ["unavailable", "Entfallen oder nicht mehr auswählbar", unavailable],
      ] as const).map(([display, title, entries]) => entries.length > 0 && <fieldset key={display} className="practice-organization-content">
        <legend>{title} ({entries.length})</legend>
        {display === "pending" && entries.length > 1 && <button type="button" disabled={busy || confirmationCount > 500}
          onClick={() => confirm(pending)}>Alle Aufgaben dieser Liste übernehmen</button>}
        <ul>{entries.map((standard) => renderStandard(standard, display))}</ul>
      </fieldset>)}
      <OrganizationContentPicker label="Persönliche Ergänzungen" library={library} selected={profile.added}
        excluded={[...profile.excluded, ...current.map(({ ref }) => ref)]} disabled={busy}
        onChange={(added) => setDraft({ ...profile, added })} />
      <div className="practice-organization-actions">
        <button type="submit" disabled={busy || !draft}>Aufgabenprofil speichern</button>
        <button type="button" disabled={busy || !draft} onClick={() => setDraft(null)}>Änderungen verwerfen</button>
      </div>
    </form>}
  </details>;
}