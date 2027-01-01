"use client";

import { collectTaskStandards, emptyTaskProfile, type ChainProfileException, type TaskProfile, type TaskProfileGroup } from "@/lib/practiceOrganization/taskProfile";
import { projectOrganizationChain } from "@/lib/practiceOrganization/chainProjection";
import { contentKey } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";
import OrganizationContentPicker from "./OrganizationContentPicker";

export function packageProfile(saved?: TaskProfile | null): TaskProfile {
  return { ...emptyTaskProfile(), version: 2, groupIds: saved?.groupIds ?? [],
    added: saved?.added.filter((ref) => ref.kind === "process") ?? [],
    excluded: saved?.excluded.filter((ref) => ref.kind === "process") ?? [], chainExceptions: saved?.chainExceptions };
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
            excluded: next.excluded.filter((ref) => nextStandards.has(contentKey(ref))),
            chainExceptions: next.chainExceptions?.filter(({ groupId }) => next.groupIds.includes(groupId)) });
        }} disabled={Boolean(entry.archived_at) && !profile.groupIds.includes(entry.id)} /> {entry.name}{entry.archived_at ? " (archiviert)" : ""}
      </label>)}
    </fieldset>
    {standards.size > 0 && <fieldset disabled={disabled}>
      <legend>Aufgaben aus den Paketen</legend>
      <ul>{Array.from(standards, ([key, { ref, origins }]) => {
        const excluded = profile.excluded.some((entry) => contentKey(entry) === key);
        const item = items.get(key);
        if (ref.kind === "chain" && item?.chainDefinition) {
          const definition = item.chainDefinition;
          return <li key={key}>{origins.flatMap(({ id, label }) => {
            const group = packages.find((entry) => JSON.stringify(["group", entry.id]) === id);
            return group ? [<ChainProfileFields key={group.id} item={item} definition={definition} label={label} groupId={group.id} profile={profile} onChange={onChange} />] : [];
          })}</li>;
        }
        return <li key={key}>
          <label><input type="checkbox" checked={!excluded} onChange={(event) => onChange({ ...profile,
            excluded: event.target.checked ? profile.excluded.filter((entry) => contentKey(entry) !== key) : [...profile.excluded, ref],
          })} /> {item?.title ?? "Nicht mehr verfügbare Aufgabe"}</label>
          <span> · Aus Paket: {origins.map(({ label }) => label).join(", ")}{excluded ? " · Persönlich abgewählt" : ""}{item && !item.selectable ? " · Fassung nicht mehr auswählbar" : ""}</span>
        </li>;
      })}</ul>
    </fieldset>}
    <OrganizationContentPicker label="Persönlich ergänzte Aufgaben" library={library.filter(({ kind }) => kind === "process")} selected={profile.added}
      excluded={Array.from(standards.values(), ({ ref }) => ref)} disabled={disabled}
      onChange={(added) => onChange({ ...profile, added })} />
  </>;
}

function ChainProfileFields({ item, definition, label, groupId, profile, onChange }: {
  item: OrganizationLibraryItem; definition: NonNullable<OrganizationLibraryItem["chainDefinition"]>; label: string; groupId: string;
  profile: TaskProfile; onChange: (profile: TaskProfile) => void;
}) {
  const projection = projectOrganizationChain(definition);
  const previous = profile.chainExceptions ?? [];
  const current: ChainProfileException = previous.find(({ groupId: source, chain }) => source === groupId && chain.id === item.id) ??
    { groupId, chain: { kind: "chain", id: item.id }, stepIds: [], branchIds: [] };
  const branchExcluded = new Set(projection.excludedSteps(current.branchIds));
  function setExcluded(field: "stepIds" | "branchIds", id: string, excluded: boolean) {
    const next = { ...current, [field]: excluded ? [...current[field], id] : current[field].filter((value) => value !== id) };
    onChange({ ...profile, chainExceptions: [...previous.filter((entry) => entry !== current), ...(next.stepIds.length || next.branchIds.length ? [next] : [])] });
  }
  return <details><summary>{item.title} · Fassung {item.version} · {label}</summary>
    {projection.branches.length > 0 && <fieldset><legend>Zweige</legend>{projection.branches.map(({ id, label, prompt }) =>
      <label key={id}><input type="checkbox" checked={!current.branchIds.includes(id)} onChange={(event) => setExcluded("branchIds", id, !event.target.checked)} /> {label} · {prompt}</label>)}</fieldset>}
    <fieldset><legend>Tätigkeiten</legend>{item.steps?.map(({ id, title, processId }) =>
      <label key={id}><input type="checkbox" checked={!branchExcluded.has(id) && !current.stepIds.includes(id)} disabled={branchExcluded.has(id)}
        onChange={(event) => setExcluded("stepIds", id, !event.target.checked)} /> <a href={`/practice/catalog/${encodeURIComponent(processId)}`}>{title}</a>
        {branchExcluded.has(id) && " · Zweig abgewählt"}</label>)}</fieldset>
  </details>;
}