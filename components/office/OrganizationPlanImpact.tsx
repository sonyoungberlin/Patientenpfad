"use client";

import { useState } from "react";
import { analyzeOrganizationImpact, type ImpactCause, type ImpactFinding, type ImpactInput } from "@/lib/office/planning/impactAnalysis";
import { formatPlanningDate } from "@/lib/office/planning/dates";

const analysisCache = new WeakMap<ImpactInput, ReturnType<typeof analyzeOrganizationImpact>>();

const sections: { title: string; changes: ImpactFinding["change"][] }[] = [
  { title: "Neu entstandene Lücken", changes: ["new"] },
  { title: "Bestätigte Lücken mit unklarem Verlauf", changes: ["uncertain"] },
  { title: "Bestehende organisatorische Lücken", changes: ["existing", "continuing"] },
  { title: "Zeitlich verschiebbare Aufgaben", changes: ["movable"] },
  { title: "Geänderte Zuständigkeiten und Besetzungen", changes: ["changed"] },
  { title: "Geschlossene Lücken", changes: ["closed"] },
  { title: "Nicht ausreichend beurteilbar", changes: ["uncertain"] },
];
const suitability = { included: "Fähigkeit bestätigt", excluded: "Ausgeschlossen", pending: "Zu prüfen", unknown: "Profilinformation fehlt" };
const availability = { planned: "zeitlich eingeplant", not_planned: "zeitlich nicht eingeplant", unknown: "zeitliche Verfügbarkeit unbekannt" };
const causeLabels: Record<ImpactCause, string> = {
  missing_task_profile: "Aufgabenprofile fehlen",
  pending_task_profile: "Fähigkeiten noch zu prüfen",
  work_coverage_unknown: "Zeitliche Abdeckung nicht belegt",
  overlapping_assignment: "Zeitgleiche konkurrierende Zuordnung",
  work_time_frame_exceeded: "Zeit außerhalb des vertraglichen Zeitrahmens",
  weekly_work_limit_exceeded: "Wochenrahmen überschritten",
  ambiguous_area: "Bereichszuordnung mehrdeutig",
  unresolved_rule_reference: "Regelbezug nicht auflösbar",
  unclear_rule_time: "Regelzeit nicht bestimmbar",
  trigger_coverage_unknown: "Auslöseschwelle nicht sicher belegt",
  care_restricted: "Versorgung eingeschränkt",
  other_uncertainty: "Weitere offene Grundlage",
};

export default function OrganizationPlanImpact({ input, provisional = false, title = "Organisatorische Auswirkungsanalyse", onNavigate, defaultOpen = false,
  areaNames = [], settingsLinks = false, operational = false }: {
  input: ImpactInput; provisional?: boolean; title?: string; onNavigate?: (groupId: string | undefined, packageId?: string) => void; defaultOpen?: boolean;
  areaNames?: { id: string; name: string }[]; settingsLinks?: boolean; operational?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const model = open ? input : null;
  let result: ReturnType<typeof analyzeOrganizationImpact> | null = null;
  if (model) {
    result = analysisCache.get(model) ?? analyzeOrganizationImpact(model);
    analysisCache.set(model, result);
  }
  const time = model && new Intl.DateTimeFormat("de-DE", { timeZone: model.timeZone, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset" });
  const groupAreas = new Map([...(model?.before?.plan.groups ?? []), ...(model?.after.plan.groups ?? [])].map((group) => [group.id, group.areaIds]));
  const areas = new Map(areaNames.map(({ id, name }) => [id, name]));
  const areaLabel = (entry: ImpactFinding) => (groupAreas.get(entry.groupId ?? "") ?? []).map((id) => areas.get(id) ?? "Nicht mehr hinterlegter Bereich").join(", ");
  return <details className="organization-plan-function" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{title}</summary>
    {result && <>
      {provisional && <p role="status">Vorläufige Analyse mit aktuell verfügbaren Organisationsregeln und Aufgabenprofilen. Beim ersten Speichern werden die dann gültigen Grundlagen mit dem Plan festgehalten.</p>}
      {operational && !result.findings.some((entry) => entry.change === "new" || entry.change === "changed" || (entry.change === "uncertain" && entry.status === "gap")) &&
        <p>Für die Ausfallannahme ist keine zusätzliche Lücke sicher nachweisbar. Bereits offene Zuständigkeiten und unklare Grundlagen bleiben unten sichtbar.</p>}
      {sections.map(({ title, changes }, index) => {
        const uncertainty = index === sections.length - 1;
        const findings = result.findings.filter((entry) => changes.includes(entry.change) &&
          (entry.change !== "uncertain" || (entry.status !== "gap") === uncertainty));
        const groups = new Map<string, ImpactFinding[]>();
        for (const entry of findings) {
          const key = uncertainty
            ? JSON.stringify(["cause", ...(entry.causes ?? ["other_uncertainty"])])
            : JSON.stringify([entry.title, entry.context, areaLabel(entry), entry.change, entry.status, entry.reason, entry.required, entry.triggerRequired, entry.point]);
          const group = groups.get(key) ?? [];
          group.push(entry);
          groups.set(key, group);
        }
        return findings.length > 0 && <details key={title} open={findings.some((entry) => entry.status === "gap")}>
          <summary>{title} ({uncertainty ? `${findings.length} Punkte · ${groups.size} ${groups.size === 1 ? "Ursache" : "Ursachengruppen"}` : groups.size})</summary>
          {[...groups].map(([key, entries]) => {
            const causes = uncertainty ? entries[0].causes ?? ["other_uncertainty"] : null;
            const groupTitle = causes
              ? [...new Set(causes)].map((cause) => causeLabels[cause]).join(" · ")
              : [entries[0].title, entries[0].context, areaLabel(entries[0])].filter(Boolean).join(" · ");
            return <details key={key} open={operational && entries.some((entry) => entry.status === "gap" || entry.change === "movable") && !causes ? true : undefined}>
              <summary>{groupTitle}{entries.length > 1 ? ` · ${entries.length} Einträge` : causes ? "" : describeWhen(entries[0], time)}</summary>
              {!causes && <p>{entries[0].reason}</p>}
              {entries.map((entry) => {
                const details = <>
                  {!causes && entries.length > 1 && <p>{describeWhen(entry, time).slice(2) || "Ohne festes Zeitfenster"}</p>}
                  {causes && <p>{entry.reason}</p>}
                  {(entry.groupId || entry.packageId) && onNavigate && <button type="button" onClick={() => onNavigate(entry.groupId, entry.packageId)}>Zuständigkeit manuell bearbeiten</button>}
                  {entry.previousPeople && <p>Vorher zugeordnet: {entry.previousPeople.join(", ") || "niemand"}</p>}
                  {entry.triggerRequired !== undefined && entry.triggerPlanned !== undefined && <p>Auslöser: mindestens {entry.triggerRequired}; {count(entry.triggerPlanned, entry.triggerPossible)}.</p>}
                  {entry.required !== undefined && entry.planned !== undefined && <p>Besetzung: mindestens {entry.required} erforderlich; {count(entry.planned, entry.possible)}{entry.previousPlanned === undefined ? "" : `, vorher ${count(entry.previousPlanned)}`}.</p>}
                  {!!entry.people?.length && <p>Zugeordnete Planpersonen: {entry.people.join(", ")}</p>}
                  {!!entry.candidates?.length && <details open={operational && (entry.status === "gap" || entry.change === "movable") ? true : undefined}><summary>Mögliche Ersatzpersonen (nicht zugeteilt)</summary>
                    {operational && !entry.candidates.some(readyCandidate) && <p>Kein Ersatz ist zugleich als geeignet, zeitlich eingeplant und ohne weitere Zuordnung bestätigt.</p>}
                    <ul>{[...entry.candidates].sort((left, right) => Number(readyCandidate(right)) - Number(readyCandidate(left))).map((person) => <li key={person.id}>
                    <strong>{person.name}</strong> · {suitability[person.suitability]} · {availability[person.availability]}
                    {person.otherAssignments.length > 0 && <details><summary>Weitere Zuordnungen ({person.otherAssignments.length})</summary>
                      <ul>{[...new Set(person.otherAssignments)].map((assignment) => <li key={assignment}>{assignment}</li>)}</ul>
                    </details>}
                  </li>)}</ul></details>}
                  {!!entry.replacements?.length && <details open={operational && entry.status === "gap" ? true : undefined}><summary>Vorbereitete Ersatzvorgaben</summary><ul>{entry.replacements.map((rule) => <li key={rule.id}>
                    {[rule.content?.title ?? (rule.action ? model?.after.contentTitles?.get(`${rule.action.kind}:${rule.action.id}`) ?? "Bibliotheksinhalt nicht auflösbar" : null),
                      rule.groupName ?? (rule.groupId ? "Gruppe nicht auflösbar" : null), rule.areaName ?? (rule.areaId ? "Bereich nicht auflösbar" : null),
                      rule.closure ? `${rule.closureAreaName ?? "Bereich"} geschlossen ${formatClock(rule.closure.startMinuteOfDay)}–${formatClock(rule.closure.endMinuteOfDay)}` : null].filter(Boolean).join(" · ")}
                      {rule.content?.kind === "process" && <a href={`/practice/catalog/${encodeURIComponent(rule.content.id)}`}>Arbeitsprozess öffnen</a>}
                  </li>)}</ul></details>}
                  {!!entry.prerequisites?.length && <p>Manuell prüfen: {entry.prerequisites.join("; ")}</p>}
                </>;
                return causes ? <details key={`${entry.key}:${entry.interval?.start ?? "untimed"}`}>
                  <summary>{[entry.title, entry.context, areaLabel(entry)].filter(Boolean).join(" · ")}{describeWhen(entry, time)}</summary>{details}
                </details> : <div key={`${entry.key}:${entry.interval?.start ?? "untimed"}`}>{details}</div>;
              })}
            </details>;
          })}
        </details>;
      })}
      {result.missing.length > 0 && <details><summary>Offene Planungsgrundlagen ({result.missing.length})</summary><ul>{result.missing.map((message) => {
        const href = message.includes("Organisationsregeln") ? "/practice/organization#organization-rules-heading"
          : message.includes("Arbeitszeitrahmen") || message.includes("Aufgabenprofile") ? "/practice/organization#planning-people-heading" : "/practice/calendar-planning";
        return <li key={message}>{message}{settingsLinks && <> <a href={href}>Zu den Einstellungen</a></>}</li>;
      })}</ul></details>}
      {result.manualChecks.length > 0 && <details><summary>Manuell zu prüfende Voraussetzungen ({result.manualChecks.length})</summary><ul>
        {result.manualChecks.map(({ id, instruction, scope, unresolved }) => <li key={id}>{instruction}{scope && ` (${scope})`}{unresolved && ": Bezug nicht beurteilbar"}</li>)}
      </ul></details>}
      {!!result.potentialGaps?.length && <details open><summary>Mögliche organisatorische Lücken in offenen Zweigen ({result.potentialGaps.length})</summary><ul>
        {result.potentialGaps.map(({ key, title, context, date }) => <li key={key}>{title} · {context}{date ? ` · ${date}` : ""}: Keine geeignete verfügbare Abdeckung belegt.</li>)}
      </ul></details>}
      {result.findings.length === 0 && !result.potentialGaps?.length && <p>Keine organisatorischen Lücken oder Änderungen aus den verfügbaren Angaben ableitbar.</p>}
    </>}
  </details>;
}

function readyCandidate(person: NonNullable<ImpactFinding["candidates"]>[number]): boolean {
  return person.suitability === "included" && person.availability === "planned" && !person.otherAssignments.length;
}

function describeWhen(entry: ImpactFinding, time: Intl.DateTimeFormat | null): string {
  return formatInterval(entry, time) || (entry.date ? ` · ${formatPlanningDate(entry.date, { weekday: "short", day: "numeric", month: "short" })}` : "");
}

function formatInterval(entry: ImpactFinding, time: Intl.DateTimeFormat | null): string {
  if (!entry.interval || !time) return "";
  const start = time.format(entry.interval.start);
  return entry.point ? `: ${start}` : `: ${start} bis ${time.format(entry.interval.end)}`;
}

function count(planned: number, possible?: number): string {
  return possible !== undefined && possible !== planned ? `${planned} bestätigt besetzt, bis zu ${possible} möglich` : `${planned} bestätigt besetzt`;
}

function formatClock(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}