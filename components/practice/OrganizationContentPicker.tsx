"use client";

import { useState } from "react";
import { contentKey, contentReference, contentVersionKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";

const KIND_LABELS = { process: "Arbeitsprozess", chain: "Prozesskette", block: "Organisationsbaustein", "case-profile": "Zentrales Fallprofil", "delegated-task": "Delegierbare Tätigkeit" };

export function organizationContentLabel(item: OrganizationLibraryItem, relatedItems: readonly OrganizationLibraryItem[] = []): string {
  const version = item.version !== undefined ? `Fassung ${item.version}` : null;
  const baseLabel = [item.title, KIND_LABELS[item.kind], version].filter(Boolean).join(" · ");
  const hasCollision = relatedItems.some((candidate) => candidate !== item &&
    [candidate.title, KIND_LABELS[candidate.kind], candidate.version !== undefined ? `Fassung ${candidate.version}` : null]
      .filter(Boolean).join(" · ") === baseLabel);
  return [item.title, KIND_LABELS[item.kind], hasCollision ? item.origin : null, version].filter(Boolean).join(" · ");
}

export function OrganizationStandardSelect({ reference, library, disabled, onChange }: {
  reference: OrganizationContentRef; library: OrganizationLibraryItem[]; disabled?: boolean; onChange: (ref: OrganizationContentRef) => void;
}) {
  if (reference.kind !== "case-profile") return null;
  const standards = library.filter((item) => item.kind === reference.kind && item.id === reference.id && item.standardEntryId &&
    (item.selectable || item.standardEntryId === reference.standardEntryId));
  if (!standards.length && !reference.standardEntryId) return null;
  return <label>Praxisstandard <select disabled={disabled} value={reference.standardEntryId ?? ""} onChange={(event) =>
    onChange(contentReference({ ...reference, standardEntryId: event.target.value || undefined }))}>
    <option value="">Nicht verknüpft</option>
    {reference.standardEntryId && !standards.some((item) => item.standardEntryId === reference.standardEntryId) &&
      <option value={reference.standardEntryId}>Verknüpfte Fassung nicht verfügbar</option>}
    {standards.map((item) => <option key={item.standardEntryId} value={item.standardEntryId}>{organizationContentLabel(item, library)}</option>)}
  </select></label>;
}

export function OrganizationContentPreview({ item, reference, library = [] }: { item?: OrganizationLibraryItem; reference: OrganizationContentRef; library?: readonly OrganizationLibraryItem[] }) {
  if (!item) return <span>{KIND_LABELS[reference.kind]}: Quelle {reference.id} nicht verfügbar</span>;
  return <details>
    <summary>{organizationContentLabel(item, library)}
      {item.notices.length ? ` · ${item.notices.join(", ")}` : ""}
    </summary>
    {item.description && <p>{item.description}</p>}
    {item.standards && <Standards standards={item.standards} />}
    {item.steps && <ul aria-label="Kettenschritte">
      {item.steps.map((step) => <li key={step.id}><details>
        <summary>{step.title} · Fassung {step.version}</summary>
        <Standards standards={step.standards} />
      </details></li>)}
    </ul>}
  </details>;
}


function Standards({ standards }: { standards: NonNullable<OrganizationLibraryItem["standards"]> }) {
  return standards.length ? <ul aria-label="Praxisstandards">
    {standards.map((standard, index) => <li key={`${standard.title}-${index}`}>
      <strong>{standard.title}</strong>{standard.decision && ` · ${standard.decision}`}
      {standard.criteria.map((criterion, criterionIndex) => <p key={criterionIndex}>{criterion}</p>)}
      {standard.implementation && <p>{standard.implementation}</p>}
    </li>)}
  </ul> : <p>Keine veröffentlichten Praxisstandards.</p>;
}

export default function OrganizationContentPicker({ label, library, selected, excluded = [], disabled, onChange }: {
  label: string;
  library: OrganizationLibraryItem[];
  selected: OrganizationContentRef[];
  excluded?: OrganizationContentRef[];
  disabled: boolean;
  onChange: (refs: OrganizationContentRef[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [choice, setChoice] = useState("");
  const byKey = new Map(library.map((item) => [contentVersionKey(item), item]));
  const occupied = new Set([...selected, ...excluded].map(contentKey));
  const search = query.trim().toLocaleLowerCase("de");
  const options = library.filter((item) => item.selectable && !item.standardEntryId && !occupied.has(contentKey(item)) &&
    (!kind || item.kind === kind) && `${organizationContentLabel(item, library)} ${item.description ?? ""}`.toLocaleLowerCase("de").includes(search));
  const current = options.find((item) => contentKey(item) === choice);

  function move(index: number, offset: number) {
    const reordered = [...selected];
    const [ref] = reordered.splice(index, 1);
    reordered.splice(index + offset, 0, ref);
    onChange(reordered);
  }

  return <fieldset className="practice-organization-content">
    <legend>{label}</legend>
    {selected.length > 0 && <ol>{selected.map((ref, index) => {
      const key = contentKey(ref);
      const item = byKey.get(contentVersionKey(ref));
      const name = item?.title ?? KIND_LABELS[ref.kind];
      return <li key={key}>
        <OrganizationContentPreview item={item} reference={ref} library={library} />
        <OrganizationStandardSelect reference={ref} library={library} disabled={disabled}
          onChange={(next) => onChange(selected.map((entry, position) => position === index ? next : entry))} />
        <div className="practice-organization-actions">
          <button type="button" aria-label={`${name} nach oben`} title="Nach oben" disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={`${name} nach unten`} title="Nach unten" disabled={disabled || index === selected.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" aria-label={`${name} aus Zuordnung entfernen`} disabled={disabled} onClick={() => onChange(selected.filter((_, position) => position !== index))}>Entfernen</button>
        </div>
      </li>;
    })}</ol>}
    <label>Praxisbibliothek durchsuchen <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} /></label>
    <label>Inhaltsart <select value={kind} onChange={(event) => setKind(event.target.value)} disabled={disabled}>
      <option value="">Alle Inhaltsarten</option>
      {Object.entries(KIND_LABELS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
    </select></label>
    <label>Bibliotheksinhalt <select value={current ? choice : ""} onChange={(event) => setChoice(event.target.value)} disabled={disabled}>
      <option value="">{options.length ? "Inhalt auswählen" : "Keine passenden Inhalte"}</option>
      {options.map((item) => <option key={contentKey(item)} value={contentKey(item)}>
        {organizationContentLabel(item, library)}
          {item.notices.length ? ` · ${item.notices.join(", ")}` : ""}
      </option>)}
    </select></label>
    {current && <OrganizationContentPreview item={current} reference={current} library={library} />}
    <button type="button" disabled={disabled || !current || selected.length >= 100} onClick={() => {
      if (!current) return;
      onChange([...selected, contentReference(current)]);
      setChoice("");
    }}>Inhalt hinzufügen</button>
  </fieldset>;
}