"use client";

import { useState } from "react";
import { contentKey, type OrganizationContentRef } from "@/lib/practiceOrganization/validation";
import type { OrganizationLibraryItem } from "@/lib/practiceOrganization/library";

const KIND_LABELS = { process: "Arbeitsprozess", chain: "Prozesskette", block: "Organisationsbaustein" };

export function OrganizationContentPreview({ item, reference }: { item?: OrganizationLibraryItem; reference: OrganizationContentRef }) {
  if (!item) return <span>{KIND_LABELS[reference.kind]}: Quelle {reference.id} nicht verfügbar</span>;
  return <details>
    <summary>{item.title} · {KIND_LABELS[item.kind]}{item.version !== undefined ? ` · Fassung ${item.version}` : ""}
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
  const byKey = new Map(library.map((item) => [contentKey(item), item]));
  const occupied = new Set([...selected, ...excluded].map(contentKey));
  const search = query.trim().toLocaleLowerCase("de");
  const options = library.filter((item) => item.selectable && !occupied.has(contentKey(item)) &&
    (!kind || item.kind === kind) && `${item.title} ${item.description ?? ""}`.toLocaleLowerCase("de").includes(search));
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
      const item = byKey.get(key);
      const name = item?.title ?? KIND_LABELS[ref.kind];
      return <li key={key}>
        <OrganizationContentPreview item={item} reference={ref} />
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
        {item.title} · {KIND_LABELS[item.kind]}{item.version !== undefined ? ` · Fassung ${item.version}` : ""}
          {item.notices.length ? ` · ${item.notices.join(", ")}` : ""}
      </option>)}
    </select></label>
    {current && <OrganizationContentPreview item={current} reference={current} />}
    <button type="button" disabled={disabled || !current || selected.length >= 100} onClick={() => {
      if (!current) return;
      onChange([...selected, { kind: current.kind, id: current.id }]);
      setChoice("");
    }}>Inhalt hinzufügen</button>
  </fieldset>;
}