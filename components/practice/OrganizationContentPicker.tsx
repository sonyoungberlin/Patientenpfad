"use client";

import { useState } from "react";
import { contentKey, contentReference, contentVersionKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";

const KIND_LABELS = { process: "Arbeitsprozess", chain: "Prozesskette", block: "Organisationsbaustein", "case-profile": "Zentrale Arbeitsprozessvorlage", "delegated-task": "Delegierbare Tätigkeit" };

export function organizationContentLabel(item: OrganizationLibraryItem, relatedItems: readonly OrganizationLibraryItem[] = []): string {
  const version = item.version !== undefined ? `Fassung ${item.version}` : null;
  const baseLabel = [item.title, KIND_LABELS[item.kind], version].filter(Boolean).join(" · ");
  const hasCollision = relatedItems.some((candidate) => candidate !== item &&
    [candidate.title, KIND_LABELS[candidate.kind], candidate.version !== undefined ? `Fassung ${candidate.version}` : null]
      .filter(Boolean).join(" · ") === baseLabel);
  return [item.title, KIND_LABELS[item.kind], hasCollision ? item.origin : null, version].filter(Boolean).join(" · ");
}

export function OrganizationContentPreview({ item, reference, library = [] }: { item?: OrganizationLibraryItem; reference: OrganizationContentRef; library?: readonly OrganizationLibraryItem[] }) {
  if (!item) return <span>{KIND_LABELS[reference.kind]}: Quelle nicht verfügbar</span>;
  return <details>
    <summary>{organizationContentLabel(item, library)}
      {item.notices.length ? ` · ${item.notices.join(", ")}` : ""}
    </summary>
    {item.description && <p>{item.description}</p>}
    {item.standards && <Standards standards={item.standards} />}
    {item.steps && <ul aria-label="Kettenschritte">
      {item.steps.map((step) => <li key={step.id}><details>
        <summary>{step.title} · Fassung {step.version}{step.required === false ? " · Möglicher Schritt" : ""}</summary>
        <a href={`/practice/catalog/${encodeURIComponent(step.processId)}`}>Arbeitsprozess öffnen</a>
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

export default function OrganizationContentPicker({ label, library, selected, excluded = [], disabled, onChange, packageOnly = false }: {
  label: string;
  library: OrganizationLibraryItem[];
  selected: OrganizationContentRef[];
  excluded?: OrganizationContentRef[];
  disabled: boolean;
  packageOnly?: boolean;
  onChange: (refs: OrganizationContentRef[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [choice, setChoice] = useState("");
  const byKey = new Map(library.map((item) => [contentVersionKey(item), item]));
  const occupied = new Set([...selected, ...excluded].map(contentKey));
  const search = query.trim().toLocaleLowerCase("de");
  const available = library.filter((item) => (packageOnly ? item.availableForPlan :
    (item.kind === "process" || item.kind === "chain" && !item.stepId) && item.selectable) && !occupied.has(contentKey(item)));
  const categories = [...new Set(available.flatMap((item) => item.categories ?? []))].sort((left, right) => left.localeCompare(right, "de"));
  const effectiveCategory = category === "__none__" || categories.includes(category) ? category : "";
  const options = available.filter((item) => (!effectiveCategory || (effectiveCategory === "__none__" ? !item.categories?.length : item.categories?.includes(effectiveCategory))) &&
    [organizationContentLabel(item, library), item.description, ...item.categories ?? []].some((value) => value?.toLocaleLowerCase("de").includes(search)));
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
        <div className="practice-organization-actions">
          <button type="button" aria-label={`${name} nach oben`} title="Nach oben" disabled={disabled || index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={`${name} nach unten`} title="Nach unten" disabled={disabled || index === selected.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" aria-label={`${name} aus Zuordnung entfernen`} disabled={disabled} onClick={() => onChange(selected.filter((_, position) => position !== index))}>Entfernen</button>
        </div>
      </li>;
    })}</ol>}
    <label>Prozessbibliothek durchsuchen <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} disabled={disabled} /></label>
    {categories.length > 0 && <label>Kategorie <select value={effectiveCategory} onChange={(event) => setCategory(event.target.value)} disabled={disabled}>
      <option value="">Alle Kategorien</option>
      {categories.map((name) => <option key={name}>{name}</option>)}
      <option value="__none__">Ohne Zuordnung</option>
    </select></label>}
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