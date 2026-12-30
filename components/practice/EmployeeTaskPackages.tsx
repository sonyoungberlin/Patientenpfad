"use client";

import { collectTaskStandards, emptyTaskProfile, type TaskProfile, type TaskProfileGroup } from "@/lib/practiceOrganization/taskProfile";
import { contentKey } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import OrganizationContentPicker from "./OrganizationContentPicker";

export function packageProfile(saved?: TaskProfile | null): TaskProfile {
  return { ...emptyTaskProfile(), version: 2, groupIds: saved?.groupIds ?? [],
    added: saved?.added.filter((ref) => ref.kind === "process") ?? [],
    excluded: saved?.excluded.filter((ref) => ref.kind === "process") ?? [] };
}

export default function EmployeeTaskPackages({ profile, packages, library, disabled, onChange }: {
  profile: TaskProfile;
  packages: TaskProfileGroup[];
  library: OrganizationLibraryItem[];
  disabled: boolean;
  onChange: (profile: TaskProfile) => void;
}) {
  const standards = collectTaskStandards(profile, packages, []);
  const items = new Map(library.map((item) => [contentKey(item), item]));
  const availablePackages = packages.filter((entry) => !entry.archived_at || profile.groupIds.includes(entry.id));
  return <>
    <fieldset disabled={disabled}>
      <legend>Aufgabenpakete</legend>
      {!availablePackages.length && <p>Noch keine Aufgabenpakete vorhanden.</p>}
      {availablePackages.map((entry) => <label key={entry.id}>
        <input type="checkbox" checked={profile.groupIds.includes(entry.id)} onChange={(event) => {
          const next = { ...profile, groupIds: event.target.checked ? [...profile.groupIds, entry.id] : profile.groupIds.filter((id) => id !== entry.id) };
          const nextStandards = collectTaskStandards(next, packages, []);
          onChange({ ...next, added: next.added.filter((ref) => !nextStandards.has(contentKey(ref))),
            excluded: next.excluded.filter((ref) => nextStandards.has(contentKey(ref))) });
        }} disabled={Boolean(entry.archived_at) && !profile.groupIds.includes(entry.id)} /> {entry.name}{entry.archived_at ? " (archiviert)" : ""}
      </label>)}
    </fieldset>
    {standards.size > 0 && <fieldset disabled={disabled}>
      <legend>Aufgaben aus den Paketen</legend>
      <ul>{Array.from(standards, ([key, { ref, origins }]) => {
        const excluded = profile.excluded.some((entry) => contentKey(entry) === key);
        const item = items.get(key);
        return <li key={key}>
          <label><input type="checkbox" checked={!excluded} onChange={(event) => onChange({ ...profile,
            excluded: event.target.checked ? profile.excluded.filter((entry) => contentKey(entry) !== key) : [...profile.excluded, ref],
          })} /> {item?.title ?? "Nicht mehr verfügbare Aufgabe"}</label>
          <span> · Aus Paket: {origins.map(({ label }) => label).join(", ")}{excluded ? " · Persönlich abgewählt" : ""}{item && !item.selectable ? " · Fassung nicht mehr auswählbar" : ""}</span>
        </li>;
      })}</ul>
    </fieldset>}
    <OrganizationContentPicker label="Persönlich ergänzte Aufgaben" library={library} selected={profile.added}
      excluded={Array.from(standards.values(), ({ ref }) => ref)} disabled={disabled}
      onChange={(added) => onChange({ ...profile, added })} />
  </>;
}