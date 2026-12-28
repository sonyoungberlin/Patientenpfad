"use client";

import { useState } from "react";
import { analyzeOrganizationImpact, type ImpactFinding, type ImpactInput } from "@/lib/office/planning/impactAnalysis";

const sections: { title: string; changes: ImpactFinding["change"][] }[] = [
  { title: "Bestehende organisatorische Lücken", changes: ["existing", "continuing"] },
  { title: "Neu entstandene Lücken", changes: ["new"] },
  { title: "Geschlossene Lücken", changes: ["closed"] },
  { title: "Geänderte Zuständigkeiten und Besetzungen", changes: ["changed"] },
  { title: "Zeitlich verschiebbare Aufgaben", changes: ["movable"] },
  { title: "Nicht ausreichend beurteilbar", changes: ["uncertain"] },
];
const suitability = { included: "Fähigkeit bestätigt", excluded: "Ausgeschlossen", pending: "Zu prüfen", unknown: "Profilinformation fehlt" };
const availability = { planned: "zeitlich eingeplant", not_planned: "zeitlich nicht eingeplant", unknown: "zeitliche Verfügbarkeit unbekannt" };

export default function OrganizationPlanImpact({ input, provisional = false, title = "Organisatorische Auswirkungsanalyse", onNavigate }: {
  input: () => ImpactInput; provisional?: boolean; title?: string; onNavigate?: (groupId: string | undefined, packageId?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const model = open ? input() : null;
  const result = model && analyzeOrganizationImpact(model);
  const time = model && new Intl.DateTimeFormat("de-DE", { timeZone: model.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" });
  return <details className="organization-plan-function" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{title}</summary>
    {result && <>
      {provisional && <p role="status">Vorläufige Analyse mit aktuell verfügbaren Organisationsregeln und Aufgabenprofilen. Beim erstmaligen Speichern werden diese Grundlagen erneut im Snapshot aufgelöst; Änderungen bis dahin können das Ergebnis beeinflussen.</p>}
      {result.missing.length > 0 && <section><h3>Fehlende Grundlagen</h3><ul>{result.missing.map((message) => <li key={message}>{message}</li>)}</ul></section>}
      {sections.map(({ title, changes }) => {
        const findings = result.findings.filter((entry) => changes.includes(entry.change));
        const groups = new Map<string, ImpactFinding[]>();
        for (const entry of findings) {
          const key = JSON.stringify([entry.title, entry.context, entry.change, entry.status, entry.reason, entry.required, entry.triggerRequired, entry.point]);
          const group = groups.get(key) ?? [];
          group.push(entry);
          groups.set(key, group);
        }
        return findings.length > 0 && <details key={title}>
          <summary>{title} ({groups.size})</summary>
          {[...groups].map(([key, entries]) => <details key={key}>
            <summary>{entries[0].title}{entries[0].context && ` (${entries[0].context})`}{entries.length > 1 ? ` · ${entries.length} Einträge` : formatInterval(entries[0], time)}</summary>
            <p>{entries[0].reason}</p>
            {entries.map((entry) => <div key={`${entry.key}:${entry.interval?.start ?? "untimed"}`}>
            {entries.length > 1 && <p>{formatInterval(entry, time).slice(2) || "Ohne festes Zeitfenster"}</p>}
            {(entry.groupId || entry.packageId) && onNavigate && <button type="button" onClick={() => onNavigate(entry.groupId, entry.packageId)}>Zuständigkeit manuell bearbeiten</button>}
            {entry.previousPeople && <p>Vorher zugeordnet: {entry.previousPeople.join(", ") || "niemand"}</p>}
            {entry.triggerRequired !== undefined && entry.triggerPlanned !== undefined && <p>Auslöser: mindestens {entry.triggerRequired}; {count(entry.triggerPlanned, entry.triggerPossible)}.</p>}
            {entry.required !== undefined && entry.planned !== undefined && <p>Besetzung: mindestens {entry.required} erforderlich; {count(entry.planned, entry.possible)}{entry.previousPlanned === undefined ? "" : `, vorher ${entry.previousPlanned} zeitlich belegt`}.</p>}
            {!!entry.people?.length && <p>Zugeordnete Planpersonen: {entry.people.join(", ")}</p>}
            {!!entry.candidates?.length && <details><summary>Eignung und mögliche Ersatzpersonen</summary><ul>{entry.candidates.map((person) => <li key={person.id}>
              {person.name}: {suitability[person.suitability]}, {availability[person.availability]}
              {person.otherAssignments.length > 0 && `. Weitere Zuordnungen: ${person.otherAssignments.join(", ")}`}
            </li>)}</ul></details>}
            {!!entry.replacements?.length && <details><summary>Vorbereitete Ersatzvorgaben</summary><ul>{entry.replacements.map((rule) => <li key={rule.id}>
              {[rule.content?.title ?? (rule.action ? model?.after.contentTitles?.get(`${rule.action.kind}:${rule.action.id}`) ?? "Bibliotheksinhalt nicht auflösbar" : null),
                rule.groupName ?? (rule.groupId ? "Gruppe nicht auflösbar" : null), rule.areaName ?? (rule.areaId ? "Bereich nicht auflösbar" : null)].filter(Boolean).join(" · ")}
            </li>)}</ul></details>}
            {!!entry.prerequisites?.length && <p>Manuell prüfen: {entry.prerequisites.join("; ")}</p>}
            </div>)}
          </details>)}
        </details>;
      })}
      {result.manualChecks.length > 0 && <details><summary>Manuell zu prüfende Voraussetzungen ({result.manualChecks.length})</summary><ul>
        {result.manualChecks.map(({ id, instruction, scope, unresolved }) => <li key={id}>{instruction}{scope && ` (${scope})`}{unresolved && ": Bezug nicht beurteilbar"}</li>)}
      </ul></details>}
      {result.findings.length === 0 && <p>Keine organisatorischen Lücken oder Änderungen aus den verfügbaren Angaben ableitbar.</p>}
    </>}
  </details>;
}

function formatInterval(entry: ImpactFinding, time: Intl.DateTimeFormat | null): string {
  if (!entry.interval || !time) return "";
  const start = time.format(entry.interval.start);
  return entry.point ? `: ${start}` : `: ${start} bis ${time.format(entry.interval.end)}`;
}

function count(planned: number, possible?: number): string {
  return possible !== undefined && possible !== planned ? `${planned} zeitlich belegt, bis zu ${possible} möglich` : `${planned} zeitlich belegt`;
}